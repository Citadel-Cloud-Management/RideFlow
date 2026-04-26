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
} from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const PROFILES_TABLE = process.env.PROFILES_TABLE || 'personalization-profiles';
const TRAITS_TABLE = process.env.TRAITS_TABLE || 'personalization-traits';

// Schemas
const createProfileSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  email: z.string().email().optional(),
  attributes: z.record(z.unknown()).optional(),
  traits: z.array(z.string()).optional(),
  preferences: z.object({
    language: z.string().optional(),
    timezone: z.string().optional(),
    notifications: z.object({
      email: z.boolean().optional(),
      push: z.boolean().optional(),
      sms: z.boolean().optional(),
    }).optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updateProfileSchema = z.object({
  email: z.string().email().optional(),
  attributes: z.record(z.unknown()).optional(),
  traits: z.array(z.string()).optional(),
  preferences: z.object({
    language: z.string().optional(),
    timezone: z.string().optional(),
    notifications: z.object({
      email: z.boolean().optional(),
      push: z.boolean().optional(),
      sms: z.boolean().optional(),
    }).optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updateTraitsSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  traits: z.record(z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])),
  context: z.object({
    source: z.string().optional(),
    timestamp: z.string().optional(),
  }).optional(),
});

// Create profile
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createProfileSchema.parse(req.body);
    const profileId = uuidv4();
    const now = new Date().toISOString();

    const profile = {
      profileId,
      pk: `TENANT#${data.tenantId}`,
      sk: `PROFILE#${profileId}`,
      gsi1pk: `USER#${data.userId}`,
      gsi1sk: `TENANT#${data.tenantId}`,
      userId: data.userId,
      tenantId: data.tenantId,
      email: data.email,
      attributes: data.attributes || {},
      traits: data.traits || [],
      preferences: data.preferences || {},
      metadata: data.metadata || {},
      computedSegments: [],
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: PROFILES_TABLE,
        Item: profile,
        ConditionExpression: 'attribute_not_exists(pk)',
      })
    );

    logger.info('Profile created', { profileId, userId: data.userId, tenantId: data.tenantId });

    res.status(201).json({
      success: true,
      data: profile,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List profiles
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: PROFILES_TABLE,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
      },
      Limit: limit,
    };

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

// Get profile by ID
router.get(
  '/:profileId',
  asyncHandler(async (req: Request, res: Response) => {
    const { profileId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: PROFILES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `PROFILE#${profileId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Profile');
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

// Update profile
router.put(
  '/:profileId',
  asyncHandler(async (req: Request, res: Response) => {
    const { profileId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = updateProfileSchema.parse(req.body);

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    if (data.email !== undefined) {
      updateExpressions.push('#email = :email');
      expressionAttributeNames['#email'] = 'email';
      expressionAttributeValues[':email'] = data.email;
    }

    if (data.attributes !== undefined) {
      updateExpressions.push('#attributes = :attributes');
      expressionAttributeNames['#attributes'] = 'attributes';
      expressionAttributeValues[':attributes'] = data.attributes;
    }

    if (data.traits !== undefined) {
      updateExpressions.push('#traits = :traits');
      expressionAttributeNames['#traits'] = 'traits';
      expressionAttributeValues[':traits'] = data.traits;
    }

    if (data.preferences !== undefined) {
      updateExpressions.push('#preferences = :preferences');
      expressionAttributeNames['#preferences'] = 'preferences';
      expressionAttributeValues[':preferences'] = data.preferences;
    }

    if (data.metadata !== undefined) {
      updateExpressions.push('#metadata = :metadata');
      expressionAttributeNames['#metadata'] = 'metadata';
      expressionAttributeValues[':metadata'] = data.metadata;
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: PROFILES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `PROFILE#${profileId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Profile updated', { profileId, tenantId });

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

// Delete profile
router.delete(
  '/:profileId',
  asyncHandler(async (req: Request, res: Response) => {
    const { profileId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: PROFILES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `PROFILE#${profileId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Profile deleted', { profileId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, profileId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Update traits
router.post(
  '/traits',
  asyncHandler(async (req: Request, res: Response) => {
    const data = updateTraitsSchema.parse(req.body);
    const now = new Date().toISOString();

    // Store trait updates
    const traitEntries = Object.entries(data.traits).map(([key, value]) => ({
      pk: `USER#${data.userId}`,
      sk: `TRAIT#${key}`,
      tenantId: data.tenantId,
      userId: data.userId,
      traitKey: key,
      traitValue: value,
      source: data.context?.source || 'api',
      updatedAt: data.context?.timestamp || now,
    }));

    // Batch write traits
    for (const trait of traitEntries) {
      await docClient.send(
        new PutCommand({
          TableName: TRAITS_TABLE,
          Item: trait,
        })
      );
    }

    logger.info('Traits updated', {
      userId: data.userId,
      tenantId: data.tenantId,
      traitCount: traitEntries.length,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        traitsUpdated: Object.keys(data.traits),
        timestamp: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get user traits
router.get(
  '/traits/:userId',
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: TRAITS_TABLE,
        KeyConditionExpression: 'pk = :pk',
        FilterExpression: 'tenantId = :tenantId',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
          ':tenantId': tenantId,
        },
      })
    );

    const traits = (result.Items || []).reduce((acc, item) => {
      acc[item.traitKey] = item.traitValue;
      return acc;
    }, {} as Record<string, unknown>);

    res.json({
      success: true,
      data: {
        userId,
        tenantId,
        traits,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const profileRoutes = router;
