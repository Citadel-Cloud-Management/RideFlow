import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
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
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const FLAGS_TABLE = process.env.FLAGS_TABLE || 'personalization-flags';

// Schemas
const targetingRuleSchema = z.object({
  id: z.string().optional(),
  conditions: z.array(z.object({
    attribute: z.string(),
    operator: z.enum([
      'equals',
      'not_equals',
      'contains',
      'not_contains',
      'in',
      'not_in',
      'greater_than',
      'less_than',
      'regex',
      'semver_equals',
      'semver_greater',
      'semver_less',
    ]),
    value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
  })),
  rolloutPercentage: z.number().min(0).max(100).default(100),
  variation: z.string(),
});

const createFlagSchema = z.object({
  tenantId: z.string().min(1),
  key: z.string().min(1).max(255).regex(/^[a-z0-9_-]+$/i, 'Key must be alphanumeric with underscores or hyphens'),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  type: z.enum(['boolean', 'string', 'number', 'json']).default('boolean'),
  variations: z.array(z.object({
    id: z.string(),
    name: z.string(),
    value: z.unknown(),
  })).min(1),
  defaultVariation: z.string(),
  offVariation: z.string(),
  targetingRules: z.array(targetingRuleSchema).optional(),
  isEnabled: z.boolean().default(false),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updateFlagSchema = createFlagSchema.partial().omit({ tenantId: true, key: true });

const evaluateFlagSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  context: z.record(z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])).optional(),
});

const bulkEvaluateSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  flagKeys: z.array(z.string()).optional(),
  context: z.record(z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])).optional(),
});

// Helper functions
function hashUserForRollout(userId: string, flagKey: string): number {
  const hash = createHash('sha256')
    .update(`flag:${flagKey}:${userId}`)
    .digest('hex');
  const hashValue = parseInt(hash.substring(0, 8), 16);
  return (hashValue / 0xffffffff) * 100;
}

function evaluateCondition(
  condition: { attribute: string; operator: string; value: unknown },
  context: Record<string, unknown>
): boolean {
  const actualValue = context[condition.attribute];

  switch (condition.operator) {
    case 'equals':
      return actualValue === condition.value;
    case 'not_equals':
      return actualValue !== condition.value;
    case 'contains':
      if (typeof actualValue === 'string' && typeof condition.value === 'string') {
        return actualValue.includes(condition.value);
      }
      return false;
    case 'not_contains':
      if (typeof actualValue === 'string' && typeof condition.value === 'string') {
        return !actualValue.includes(condition.value);
      }
      return true;
    case 'in':
      if (Array.isArray(condition.value)) {
        return condition.value.includes(actualValue);
      }
      return false;
    case 'not_in':
      if (Array.isArray(condition.value)) {
        return !condition.value.includes(actualValue);
      }
      return true;
    case 'greater_than':
      return Number(actualValue) > Number(condition.value);
    case 'less_than':
      return Number(actualValue) < Number(condition.value);
    case 'regex':
      if (typeof actualValue === 'string' && typeof condition.value === 'string') {
        try {
          return new RegExp(condition.value).test(actualValue);
        } catch {
          return false;
        }
      }
      return false;
    case 'semver_equals':
    case 'semver_greater':
    case 'semver_less':
      return compareSemver(String(actualValue), String(condition.value), condition.operator);
    default:
      return false;
  }
}

function compareSemver(actual: string, target: string, operator: string): boolean {
  const parseVersion = (v: string) => {
    const parts = v.replace(/^v/, '').split('.').map(Number);
    return { major: parts[0] || 0, minor: parts[1] || 0, patch: parts[2] || 0 };
  };

  const a = parseVersion(actual);
  const t = parseVersion(target);

  const compare = (): number => {
    if (a.major !== t.major) return a.major - t.major;
    if (a.minor !== t.minor) return a.minor - t.minor;
    return a.patch - t.patch;
  };

  const result = compare();

  switch (operator) {
    case 'semver_equals':
      return result === 0;
    case 'semver_greater':
      return result > 0;
    case 'semver_less':
      return result < 0;
    default:
      return false;
  }
}

function evaluateTargetingRules(
  rules: Array<z.infer<typeof targetingRuleSchema>>,
  userId: string,
  flagKey: string,
  context: Record<string, unknown>
): { matched: boolean; variation: string | null; rule: z.infer<typeof targetingRuleSchema> | null } {
  for (const rule of rules) {
    // Check all conditions (AND logic)
    const allConditionsMatch = rule.conditions.every((condition) =>
      evaluateCondition(condition, { ...context, userId })
    );

    if (allConditionsMatch) {
      // Check rollout percentage
      const rolloutBucket = hashUserForRollout(userId, flagKey);
      if (rolloutBucket < rule.rolloutPercentage) {
        return { matched: true, variation: rule.variation, rule };
      }
    }
  }

  return { matched: false, variation: null, rule: null };
}

// Create flag
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createFlagSchema.parse(req.body);
    const flagId = uuidv4();
    const now = new Date().toISOString();

    // Validate variations
    const variationIds = data.variations.map((v) => v.id);
    if (!variationIds.includes(data.defaultVariation)) {
      throw new ValidationError('defaultVariation must reference an existing variation id');
    }
    if (!variationIds.includes(data.offVariation)) {
      throw new ValidationError('offVariation must reference an existing variation id');
    }

    // Check for duplicate key
    const existingFlag = await docClient.send(
      new GetCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `FLAG#${data.key}`,
        },
      })
    );

    if (existingFlag.Item) {
      throw new ConflictError(`Flag with key "${data.key}" already exists`);
    }

    const flag = {
      flagId,
      pk: `TENANT#${data.tenantId}`,
      sk: `FLAG#${data.key}`,
      ...data,
      evaluationCount: 0,
      lastEvaluatedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: FLAGS_TABLE,
        Item: flag,
      })
    );

    logger.info('Feature flag created', {
      flagId,
      key: data.key,
      tenantId: data.tenantId,
    });

    res.status(201).json({
      success: true,
      data: flag,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List flags
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const tag = req.query.tag as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: FLAGS_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'FLAG#',
      },
      Limit: limit,
    };

    if (tag) {
      params.FilterExpression = 'contains(tags, :tag)';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':tag'] = tag;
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

// Get flag by key
router.get(
  '/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `FLAG#${key}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Feature flag');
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

// Update flag
router.put(
  '/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = updateFlagSchema.parse(req.body);

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    Object.entries(data).forEach(([attrKey, value]) => {
      if (value !== undefined) {
        if (attrKey === 'type') {
          updateExpressions.push('#flagType = :flagType');
          expressionAttributeNames['#flagType'] = 'type';
          expressionAttributeValues[':flagType'] = value;
        } else if (attrKey === 'name') {
          updateExpressions.push('#flagName = :flagName');
          expressionAttributeNames['#flagName'] = 'name';
          expressionAttributeValues[':flagName'] = value;
        } else {
          updateExpressions.push(`#${attrKey} = :${attrKey}`);
          expressionAttributeNames[`#${attrKey}`] = attrKey;
          expressionAttributeValues[`:${attrKey}`] = value;
        }
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `FLAG#${key}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Feature flag updated', { key, tenantId });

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

// Delete flag
router.delete(
  '/:key',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `FLAG#${key}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Feature flag deleted', { key, tenantId });

    res.json({
      success: true,
      data: { deleted: true, key },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Evaluate flag for user
router.post(
  '/:key/evaluate',
  asyncHandler(async (req: Request, res: Response) => {
    const { key } = req.params;
    const data = evaluateFlagSchema.parse(req.body);
    const now = new Date().toISOString();

    const flagResult = await docClient.send(
      new GetCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `FLAG#${key}`,
        },
      })
    );

    if (!flagResult.Item) {
      throw new NotFoundError('Feature flag');
    }

    const flag = flagResult.Item;
    let variation: unknown;
    let variationId: string = flag.defaultVariation as string;
    let reason: string = 'default_variation';
    let matchedRule: z.infer<typeof targetingRuleSchema> | null = null;

    if (!flag.isEnabled) {
      // Flag is off, return off variation
      variationId = flag.offVariation;
      reason = 'flag_off';
    } else if (flag.targetingRules && flag.targetingRules.length > 0) {
      // Evaluate targeting rules
      const evaluation = evaluateTargetingRules(
        flag.targetingRules,
        data.userId,
        key || '',
        data.context || {}
      );

      if (evaluation.matched && evaluation.variation) {
        variationId = evaluation.variation;
        matchedRule = evaluation.rule;
        reason = 'targeting_rule_matched';
      } else {
        variationId = flag.defaultVariation;
        reason = 'default_variation';
      }
    } else {
      // No targeting rules, use default
      variationId = flag.defaultVariation;
      reason = 'default_variation';
    }

    // Get variation value
    const variationObj = flag.variations.find((v: Record<string, unknown>) => v.id === variationId);
    variation = variationObj?.value;

    // Update evaluation count (fire and forget)
    docClient.send(
      new UpdateCommand({
        TableName: FLAGS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `FLAG#${key}`,
        },
        UpdateExpression: 'SET evaluationCount = evaluationCount + :one, lastEvaluatedAt = :now',
        ExpressionAttributeValues: {
          ':one': 1,
          ':now': now,
        },
      })
    ).catch((err) => logger.error('Failed to update evaluation count', { error: err }));

    logger.debug('Flag evaluated', {
      key,
      userId: data.userId,
      tenantId: data.tenantId,
      variationId,
      reason,
    });

    res.json({
      success: true,
      data: {
        key,
        variationId,
        variation,
        reason,
        ruleId: matchedRule?.id,
        evaluatedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Bulk evaluate flags
router.post(
  '/bulk-evaluate',
  asyncHandler(async (req: Request, res: Response) => {
    const data = bulkEvaluateSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get all flags or specified flags
    let flags: Array<Record<string, unknown>> = [];

    if (data.flagKeys && data.flagKeys.length > 0) {
      // Get specific flags
      const flagPromises = data.flagKeys.map((key) =>
        docClient.send(
          new GetCommand({
            TableName: FLAGS_TABLE,
            Key: {
              pk: `TENANT#${data.tenantId}`,
              sk: `FLAG#${key}`,
            },
          })
        )
      );

      const results = await Promise.all(flagPromises);
      flags = results.filter((r) => r.Item).map((r) => r.Item as Record<string, unknown>);
    } else {
      // Get all flags for tenant
      const result = await docClient.send(
        new QueryCommand({
          TableName: FLAGS_TABLE,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
          ExpressionAttributeValues: {
            ':pk': `TENANT#${data.tenantId}`,
            ':skPrefix': 'FLAG#',
          },
        })
      );
      flags = result.Items || [];
    }

    // Evaluate each flag
    const evaluations: Record<string, unknown> = {};

    for (const flag of flags) {
      let variation: unknown;
      let variationId: string;
      let reason: string;

      if (!flag.isEnabled) {
        variationId = flag.offVariation as string;
        reason = 'flag_off';
      } else if (flag.targetingRules && (flag.targetingRules as unknown[]).length > 0) {
        const evaluation = evaluateTargetingRules(
          flag.targetingRules as z.infer<typeof targetingRuleSchema>[],
          data.userId,
          flag.key as string,
          data.context || {}
        );

        if (evaluation.matched && evaluation.variation) {
          variationId = evaluation.variation;
          reason = 'targeting_rule_matched';
        } else {
          variationId = flag.defaultVariation as string;
          reason = 'default_variation';
        }
      } else {
        variationId = flag.defaultVariation as string;
        reason = 'default_variation';
      }

      const variationObj = (flag.variations as Array<Record<string, unknown>>).find(
        (v) => v.id === variationId
      );
      variation = variationObj?.value;

      evaluations[flag.key as string] = {
        variationId,
        variation,
        reason,
      };
    }

    logger.info('Bulk flag evaluation', {
      userId: data.userId,
      tenantId: data.tenantId,
      flagsEvaluated: Object.keys(evaluations).length,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        evaluations,
        evaluatedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

export const flagRoutes = router;
