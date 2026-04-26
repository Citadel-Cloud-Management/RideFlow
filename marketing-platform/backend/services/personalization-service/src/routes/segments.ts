import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
  DeleteCommand,
  BatchGetCommand,
} from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const SEGMENTS_TABLE = process.env.SEGMENTS_TABLE || 'personalization-segments';
const PROFILES_TABLE = process.env.PROFILES_TABLE || 'personalization-profiles';

// Schemas
const conditionSchema = z.object({
  field: z.string(),
  operator: z.enum([
    'equals',
    'not_equals',
    'contains',
    'not_contains',
    'greater_than',
    'less_than',
    'greater_than_or_equals',
    'less_than_or_equals',
    'in',
    'not_in',
    'exists',
    'not_exists',
    'between',
    'regex',
  ]),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.unknown())]),
});

const createSegmentSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  type: z.enum(['static', 'dynamic', 'computed']).default('dynamic'),
  conditions: z.object({
    operator: z.enum(['and', 'or']).default('and'),
    rules: z.array(conditionSchema),
  }),
  priority: z.number().int().min(0).max(100).default(50),
  isActive: z.boolean().default(true),
  metadata: z.record(z.unknown()).optional(),
});

const updateSegmentSchema = createSegmentSchema.partial().omit({ tenantId: true });

const evaluateSegmentSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  context: z.record(z.unknown()).optional(),
});

// Helper to evaluate conditions
function evaluateCondition(
  condition: z.infer<typeof conditionSchema>,
  userData: Record<string, unknown>
): boolean {
  const fieldValue = getNestedValue(userData, condition.field);

  switch (condition.operator) {
    case 'equals':
      return fieldValue === condition.value;
    case 'not_equals':
      return fieldValue !== condition.value;
    case 'contains':
      if (typeof fieldValue === 'string') {
        return fieldValue.includes(String(condition.value));
      }
      if (Array.isArray(fieldValue)) {
        return fieldValue.includes(condition.value);
      }
      return false;
    case 'not_contains':
      if (typeof fieldValue === 'string') {
        return !fieldValue.includes(String(condition.value));
      }
      if (Array.isArray(fieldValue)) {
        return !fieldValue.includes(condition.value);
      }
      return true;
    case 'greater_than':
      return Number(fieldValue) > Number(condition.value);
    case 'less_than':
      return Number(fieldValue) < Number(condition.value);
    case 'greater_than_or_equals':
      return Number(fieldValue) >= Number(condition.value);
    case 'less_than_or_equals':
      return Number(fieldValue) <= Number(condition.value);
    case 'in':
      if (Array.isArray(condition.value)) {
        return condition.value.includes(fieldValue);
      }
      return false;
    case 'not_in':
      if (Array.isArray(condition.value)) {
        return !condition.value.includes(fieldValue);
      }
      return true;
    case 'exists':
      return fieldValue !== undefined && fieldValue !== null;
    case 'not_exists':
      return fieldValue === undefined || fieldValue === null;
    case 'between':
      if (Array.isArray(condition.value) && condition.value.length === 2) {
        const numValue = Number(fieldValue);
        return numValue >= Number(condition.value[0]) && numValue <= Number(condition.value[1]);
      }
      return false;
    case 'regex':
      if (typeof fieldValue === 'string' && typeof condition.value === 'string') {
        try {
          const regex = new RegExp(condition.value);
          return regex.test(fieldValue);
        } catch {
          return false;
        }
      }
      return false;
    default:
      return false;
  }
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce((current: unknown, key) => {
    if (current && typeof current === 'object') {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

function evaluateSegmentConditions(
  conditions: { operator: 'and' | 'or'; rules: z.infer<typeof conditionSchema>[] },
  userData: Record<string, unknown>
): boolean {
  const results = conditions.rules.map((rule) => evaluateCondition(rule, userData));

  if (conditions.operator === 'and') {
    return results.every((r) => r);
  }
  return results.some((r) => r);
}

// Create segment
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createSegmentSchema.parse(req.body);
    const segmentId = uuidv4();
    const now = new Date().toISOString();

    const segment = {
      segmentId,
      pk: `TENANT#${data.tenantId}`,
      sk: `SEGMENT#${segmentId}`,
      ...data,
      memberCount: 0,
      lastComputedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SEGMENTS_TABLE,
        Item: segment,
        ConditionExpression: 'attribute_not_exists(pk)',
      })
    );

    logger.info('Segment created', { segmentId, name: data.name, tenantId: data.tenantId });

    res.status(201).json({
      success: true,
      data: segment,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List segments
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;
    const activeOnly = req.query.activeOnly === 'true';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: SEGMENTS_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'SEGMENT#',
      },
      Limit: limit,
    };

    if (activeOnly) {
      params.FilterExpression = 'isActive = :isActive';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':isActive'] = true;
    }

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
    }

    const result = await docClient.send(new QueryCommand(params as never));

    const nextCursor = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : null;

    res.json({
      success: true,
      data: result.Items || [],
      pagination: {
        total: result.Count || 0,
        nextCursor,
        limit,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get segment by ID
router.get(
  '/:segmentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { segmentId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `SEGMENT#${segmentId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Segment');
    }

    res.json({
      success: true,
      data: result.Item,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Update segment
router.put(
  '/:segmentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { segmentId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = updateSegmentSchema.parse(req.body);

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionAttributeNames[`#${key}`] = key;
        expressionAttributeValues[`:${key}`] = value;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: SEGMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `SEGMENT#${segmentId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Segment updated', { segmentId, tenantId });

    res.json({
      success: true,
      data: result.Attributes,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Delete segment
router.delete(
  '/:segmentId',
  asyncHandler(async (req: Request, res: Response) => {
    const { segmentId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: SEGMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `SEGMENT#${segmentId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Segment deleted', { segmentId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, segmentId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Evaluate segment membership for a user
router.post(
  '/evaluate',
  asyncHandler(async (req: Request, res: Response) => {
    const data = evaluateSegmentSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get user profile
    const profileResult = await docClient.send(
      new QueryCommand({
        TableName: PROFILES_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk = :gsi1sk',
        ExpressionAttributeValues: {
          ':gsi1pk': `USER#${data.userId}`,
          ':gsi1sk': `TENANT#${data.tenantId}`,
        },
      })
    );

    const profile = profileResult.Items?.[0];
    if (!profile) {
      throw new NotFoundError('Profile');
    }

    // Get all active segments for tenant
    const segmentsResult = await docClient.send(
      new QueryCommand({
        TableName: SEGMENTS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'isActive = :isActive',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${data.tenantId}`,
          ':skPrefix': 'SEGMENT#',
          ':isActive': true,
        },
      })
    );

    const segments = segmentsResult.Items || [];

    // Merge profile data with context
    const userData = {
      ...profile,
      ...profile.attributes,
      ...profile.traits,
      ...data.context,
    };

    // Evaluate each segment
    const memberOf: Array<{ segmentId: string; name: string; priority: number }> = [];
    const notMemberOf: Array<{ segmentId: string; name: string; reason: string }> = [];

    for (const segment of segments) {
      const isMember = evaluateSegmentConditions(segment.conditions, userData);

      if (isMember) {
        memberOf.push({
          segmentId: segment.segmentId,
          name: segment.name,
          priority: segment.priority,
        });
      } else {
        notMemberOf.push({
          segmentId: segment.segmentId,
          name: segment.name,
          reason: 'Conditions not met',
        });
      }
    }

    // Sort by priority
    memberOf.sort((a, b) => b.priority - a.priority);

    logger.info('Segment evaluation completed', {
      userId: data.userId,
      tenantId: data.tenantId,
      segmentsEvaluated: segments.length,
      memberOf: memberOf.length,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        tenantId: data.tenantId,
        memberOf,
        notMemberOf,
        evaluatedAt: now,
        totalSegments: segments.length,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get segment members
router.get(
  '/:segmentId/members',
  asyncHandler(async (req: Request, res: Response) => {
    const { segmentId } = req.params;
    const tenantId = req.query.tenantId as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get segment
    const segmentResult = await docClient.send(
      new GetCommand({
        TableName: SEGMENTS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `SEGMENT#${segmentId}`,
        },
      })
    );

    if (!segmentResult.Item) {
      throw new NotFoundError('Segment');
    }

    const segment = segmentResult.Item;

    // Get all profiles for tenant
    const params: Record<string, unknown> = {
      TableName: PROFILES_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'PROFILE#',
      },
      Limit: limit * 2, // Get more to account for filtering
    };

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
    }

    const profilesResult = await docClient.send(new QueryCommand(params as never));
    const profiles = profilesResult.Items || [];

    // Filter profiles that match segment conditions
    const members = profiles
      .filter((profile) => {
        const userData = {
          ...profile,
          ...profile.attributes,
          ...profile.traits,
        };
        return evaluateSegmentConditions(segment.conditions, userData);
      })
      .slice(0, limit);

    const nextCursor =
      profilesResult.LastEvaluatedKey && members.length === limit
        ? Buffer.from(JSON.stringify(profilesResult.LastEvaluatedKey)).toString('base64')
        : null;

    res.json({
      success: true,
      data: {
        segmentId,
        segmentName: segment.name,
        members: members.map((m) => ({
          profileId: m.profileId,
          userId: m.userId,
          email: m.email,
        })),
      },
      pagination: {
        total: members.length,
        nextCursor,
        limit,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const segmentRoutes = router;
