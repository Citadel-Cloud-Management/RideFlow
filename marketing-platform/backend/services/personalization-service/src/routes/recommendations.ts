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

const RECOMMENDATIONS_TABLE = process.env.RECOMMENDATIONS_TABLE || 'personalization-recommendations';
const RULES_TABLE = process.env.RULES_TABLE || 'personalization-rules';
const PROFILES_TABLE = process.env.PROFILES_TABLE || 'personalization-profiles';

// Schemas
const recommendRequestSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  type: z.enum(['content', 'product', 'action', 'feature', 'offer']),
  context: z.object({
    page: z.string().optional(),
    category: z.string().optional(),
    tags: z.array(z.string()).optional(),
    currentItem: z.string().optional(),
    excludeItems: z.array(z.string()).optional(),
    filters: z.record(z.unknown()).optional(),
  }).optional(),
  limit: z.number().int().min(1).max(50).default(10),
  strategy: z.enum([
    'collaborative',
    'content_based',
    'popularity',
    'trending',
    'personalized',
    'similar_items',
    'frequently_together',
  ]).default('personalized'),
});

const nextBestActionSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  context: z.object({
    currentAction: z.string().optional(),
    stage: z.string().optional(),
    intent: z.string().optional(),
    sessionData: z.record(z.unknown()).optional(),
  }).optional(),
  actionTypes: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(10).default(3),
});

const personalizedContentSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  contentId: z.string().min(1),
  variants: z.array(z.object({
    variantId: z.string(),
    conditions: z.record(z.unknown()).optional(),
    priority: z.number().optional(),
  })),
  context: z.record(z.unknown()).optional(),
});

const createRuleSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  type: z.enum(['recommendation', 'content', 'action', 'promotion']),
  conditions: z.object({
    operator: z.enum(['and', 'or']).default('and'),
    rules: z.array(z.object({
      field: z.string(),
      operator: z.string(),
      value: z.unknown(),
    })),
  }),
  actions: z.array(z.object({
    type: z.string(),
    params: z.record(z.unknown()),
  })),
  priority: z.number().int().min(0).max(100).default(50),
  isActive: z.boolean().default(true),
  schedule: z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    dayOfWeek: z.array(z.number()).optional(),
    hourOfDay: z.array(z.number()).optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Get recommendations
router.post(
  '/recommend',
  asyncHandler(async (req: Request, res: Response) => {
    const data = recommendRequestSchema.parse(req.body);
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

    // Get recommendation rules
    const rulesResult = await docClient.send(
      new QueryCommand({
        TableName: RULES_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'isActive = :isActive AND #type = :type',
        ExpressionAttributeNames: {
          '#type': 'type',
        },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${data.tenantId}`,
          ':skPrefix': 'RULE#',
          ':isActive': true,
          ':type': 'recommendation',
        },
      })
    );

    const rules = rulesResult.Items || [];

    // Generate recommendations based on strategy
    const recommendations = generateRecommendations({
      profile,
      rules,
      type: data.type,
      strategy: data.strategy,
      context: data.context || {},
      limit: data.limit,
    });

    // Log recommendation event
    await docClient.send(
      new PutCommand({
        TableName: RECOMMENDATIONS_TABLE,
        Item: {
          pk: `USER#${data.userId}`,
          sk: `REC#${now}#${uuidv4()}`,
          tenantId: data.tenantId,
          userId: data.userId,
          type: data.type,
          strategy: data.strategy,
          recommendations: recommendations.map((r) => r.itemId),
          context: data.context,
          createdAt: now,
          ttl: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days TTL
        },
      })
    );

    logger.info('Recommendations generated', {
      userId: data.userId,
      tenantId: data.tenantId,
      type: data.type,
      strategy: data.strategy,
      count: recommendations.length,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        type: data.type,
        strategy: data.strategy,
        recommendations,
        generatedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get next best action
router.post(
  '/next-best-action',
  asyncHandler(async (req: Request, res: Response) => {
    const data = nextBestActionSchema.parse(req.body);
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

    // Get action rules
    const rulesResult = await docClient.send(
      new QueryCommand({
        TableName: RULES_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'isActive = :isActive AND #type = :type',
        ExpressionAttributeNames: {
          '#type': 'type',
        },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${data.tenantId}`,
          ':skPrefix': 'RULE#',
          ':isActive': true,
          ':type': 'action',
        },
      })
    );

    const rules = rulesResult.Items || [];

    // Generate next best actions
    const actions = generateNextBestActions({
      profile,
      rules,
      context: data.context || {},
      actionTypes: data.actionTypes,
      limit: data.limit,
    });

    logger.info('Next best actions generated', {
      userId: data.userId,
      tenantId: data.tenantId,
      count: actions.length,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        actions,
        generatedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get personalized content
router.post(
  '/content',
  asyncHandler(async (req: Request, res: Response) => {
    const data = personalizedContentSchema.parse(req.body);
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
    const userData = {
      ...profile,
      ...profile?.attributes,
      ...profile?.traits,
      ...data.context,
    };

    // Select best variant
    const selectedVariant = selectBestVariant(data.variants, userData);

    logger.info('Personalized content selected', {
      userId: data.userId,
      tenantId: data.tenantId,
      contentId: data.contentId,
      selectedVariant: selectedVariant?.variantId,
    });

    res.json({
      success: true,
      data: {
        userId: data.userId,
        contentId: data.contentId,
        selectedVariant: selectedVariant?.variantId || data.variants[0]?.variantId,
        reason: selectedVariant ? 'conditions_matched' : 'default_fallback',
        evaluatedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// CRUD for personalization rules
router.post(
  '/rules',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createRuleSchema.parse(req.body);
    const ruleId = uuidv4();
    const now = new Date().toISOString();

    const rule = {
      ruleId,
      pk: `TENANT#${data.tenantId}`,
      sk: `RULE#${ruleId}`,
      ...data,
      executionCount: 0,
      lastExecutedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: RULES_TABLE,
        Item: rule,
        ConditionExpression: 'attribute_not_exists(pk)',
      })
    );

    logger.info('Rule created', { ruleId, name: data.name, tenantId: data.tenantId });

    res.status(201).json({
      success: true,
      data: rule,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

router.get(
  '/rules',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const type = req.query.type as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: RULES_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'RULE#',
      },
      Limit: limit,
    };

    if (type) {
      params.FilterExpression = '#type = :type';
      params.ExpressionAttributeNames = { '#type': 'type' };
      (params.ExpressionAttributeValues as Record<string, unknown>)[':type'] = type;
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

router.get(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { ruleId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: RULES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `RULE#${ruleId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Rule');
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

router.put(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { ruleId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = createRuleSchema.partial().omit({ tenantId: true }).parse(req.body);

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
        if (key === 'type') {
          updateExpressions.push('#ruleType = :ruleType');
          expressionAttributeNames['#ruleType'] = 'type';
          expressionAttributeValues[':ruleType'] = value;
        } else {
          updateExpressions.push(`#${key} = :${key}`);
          expressionAttributeNames[`#${key}`] = key;
          expressionAttributeValues[`:${key}`] = value;
        }
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: RULES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `RULE#${ruleId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Rule updated', { ruleId, tenantId });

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

router.delete(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { ruleId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: RULES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `RULE#${ruleId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Rule deleted', { ruleId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, ruleId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
function generateRecommendations(params: {
  profile: Record<string, unknown> | undefined;
  rules: Array<Record<string, unknown>>;
  type: string;
  strategy: string;
  context: Record<string, unknown>;
  limit: number;
}): Array<{ itemId: string; score: number; reason: string; metadata: Record<string, unknown> }> {
  const { profile, rules, type, strategy, limit } = params;
  const recommendations: Array<{
    itemId: string;
    score: number;
    reason: string;
    metadata: Record<string, unknown>;
  }> = [];

  // Generate mock recommendations based on strategy
  // In production, this would integrate with ML models or recommendation engines
  const baseItems = Array.from({ length: limit }, (_, i) => ({
    itemId: `${type}-${strategy}-${i + 1}`,
    score: Math.random() * 100,
    reason: `${strategy}_algorithm`,
    metadata: {
      type,
      strategy,
      profileBased: !!profile,
      rulesApplied: rules.length,
    },
  }));

  // Sort by score descending
  return baseItems.sort((a, b) => b.score - a.score);
}

function generateNextBestActions(params: {
  profile: Record<string, unknown> | undefined;
  rules: Array<Record<string, unknown>>;
  context: Record<string, unknown>;
  actionTypes?: string[];
  limit: number;
}): Array<{
  actionId: string;
  type: string;
  priority: number;
  reason: string;
  params: Record<string, unknown>;
}> {
  const { profile, rules, limit } = params;
  const actions: Array<{
    actionId: string;
    type: string;
    priority: number;
    reason: string;
    params: Record<string, unknown>;
  }> = [];

  // Generate next best actions based on rules and user state
  // In production, this would use sophisticated decision logic
  const actionTemplates = [
    { type: 'upgrade_prompt', priority: 90, reason: 'user_engagement_high' },
    { type: 'feature_tour', priority: 70, reason: 'new_feature_available' },
    { type: 'feedback_request', priority: 60, reason: 'milestone_reached' },
    { type: 'referral_invite', priority: 50, reason: 'satisfaction_high' },
    { type: 'content_suggestion', priority: 40, reason: 'learning_opportunity' },
  ];

  for (let i = 0; i < Math.min(limit, actionTemplates.length); i++) {
    const template = actionTemplates[i];
    if (template) {
      actions.push({
        actionId: uuidv4(),
        type: template.type,
        priority: template.priority,
        reason: template.reason,
        params: {
          profileId: profile?.profileId,
          rulesEvaluated: rules.length,
        },
      });
    }
  }

  return actions.sort((a, b) => b.priority - a.priority);
}

function selectBestVariant(
  variants: Array<{ variantId: string; conditions?: Record<string, unknown>; priority?: number }>,
  userData: Record<string, unknown>
): { variantId: string; conditions?: Record<string, unknown>; priority?: number } | null {
  // Sort by priority (highest first)
  const sortedVariants = [...variants].sort((a, b) => (b.priority || 0) - (a.priority || 0));

  // Find first variant that matches conditions
  for (const variant of sortedVariants) {
    if (!variant.conditions || Object.keys(variant.conditions).length === 0) {
      return variant;
    }

    // Simple condition matching
    const matches = Object.entries(variant.conditions).every(([key, value]) => {
      const userValue = userData[key];
      if (Array.isArray(value)) {
        return value.includes(userValue);
      }
      return userValue === value;
    });

    if (matches) {
      return variant;
    }
  }

  return null;
}

export const recommendationRoutes = router;
