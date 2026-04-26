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

const MESSAGES_TABLE = process.env.INAPP_MESSAGES_TABLE || 'commerce-inapp-messages';
const MESSAGE_EVENTS_TABLE = process.env.MESSAGE_EVENTS_TABLE || 'commerce-message-events';

// Schemas
const createMessageSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(255),
  type: z.enum([
    'modal',
    'banner',
    'tooltip',
    'slideout',
    'fullscreen',
    'toast',
    'announcement_bar',
  ]),
  trigger: z.object({
    type: z.enum([
      'page_load',
      'scroll_depth',
      'time_on_page',
      'exit_intent',
      'event',
      'segment_entry',
      'inactivity',
      'click',
      'api_call',
    ]),
    value: z.union([z.string(), z.number()]).optional(),
    eventName: z.string().optional(),
    delay: z.number().int().min(0).optional(),
  }),
  content: z.object({
    headline: z.string().optional(),
    body: z.string().optional(),
    imageUrl: z.string().url().optional(),
    videoUrl: z.string().url().optional(),
    primaryCta: z.object({
      text: z.string(),
      action: z.enum(['url', 'dismiss', 'event', 'upgrade', 'contact']),
      url: z.string().optional(),
      eventName: z.string().optional(),
    }).optional(),
    secondaryCta: z.object({
      text: z.string(),
      action: z.enum(['url', 'dismiss', 'event']),
      url: z.string().optional(),
      eventName: z.string().optional(),
    }).optional(),
    dismissible: z.boolean().default(true),
  }),
  targeting: z.object({
    pages: z.array(z.string()).optional(),
    excludePages: z.array(z.string()).optional(),
    userSegments: z.array(z.string()).optional(),
    excludeSegments: z.array(z.string()).optional(),
    subscriptionPlans: z.array(z.string()).optional(),
    trialStatus: z.enum(['active', 'expired', 'converting', 'any']).optional(),
    deviceTypes: z.array(z.enum(['desktop', 'mobile', 'tablet'])).optional(),
    newUsersOnly: z.boolean().optional(),
    countries: z.array(z.string()).optional(),
  }).optional(),
  frequency: z.object({
    type: z.enum(['once', 'once_per_session', 'every_time', 'custom']),
    maxPerDay: z.number().int().min(1).optional(),
    maxPerWeek: z.number().int().min(1).optional(),
    maxTotal: z.number().int().min(1).optional(),
    cooldownHours: z.number().int().min(0).optional(),
  }).default({ type: 'once' }),
  schedule: z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
    hoursOfDay: z.object({
      start: z.number().int().min(0).max(23),
      end: z.number().int().min(0).max(23),
    }).optional(),
    timezone: z.string().optional(),
  }).optional(),
  style: z.object({
    backgroundColor: z.string().optional(),
    textColor: z.string().optional(),
    buttonColor: z.string().optional(),
    position: z.enum(['center', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right']).optional(),
    animation: z.enum(['fade', 'slide', 'bounce', 'none']).optional(),
    overlay: z.boolean().optional(),
    customCss: z.string().optional(),
  }).optional(),
  priority: z.number().int().min(0).max(100).default(50),
  isActive: z.boolean().default(true),
  metadata: z.record(z.unknown()).optional(),
});

const triggerMessageSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  sessionId: z.string().optional(),
  context: z.object({
    page: z.string().optional(),
    deviceType: z.enum(['desktop', 'mobile', 'tablet']).optional(),
    userSegments: z.array(z.string()).optional(),
    subscriptionPlan: z.string().optional(),
    trialStatus: z.string().optional(),
    isNewUser: z.boolean().optional(),
    country: z.string().optional(),
    customAttributes: z.record(z.unknown()).optional(),
  }).optional(),
});

// Create in-app message
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createMessageSchema.parse(req.body);
    const messageId = uuidv4();
    const now = new Date().toISOString();

    const message = {
      messageId,
      pk: `TENANT#${data.tenantId}`,
      sk: `MESSAGE#${messageId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `TRIGGER#${data.trigger.type}#${messageId}`,
      ...data,
      impressions: 0,
      clicks: 0,
      dismissals: 0,
      conversions: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: MESSAGES_TABLE,
        Item: message,
      })
    );

    logger.info('In-app message created', {
      messageId,
      tenantId: data.tenantId,
      type: data.type,
      trigger: data.trigger.type,
    });

    res.status(201).json({
      success: true,
      data: message,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List messages
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const triggerType = req.query.trigger as string;
    const activeOnly = req.query.activeOnly !== 'false';
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let params: Record<string, unknown>;

    if (triggerType) {
      params = {
        TableName: MESSAGES_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :triggerPrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':triggerPrefix': `TRIGGER#${triggerType}#`,
        },
        Limit: limit,
      };
    } else {
      params = {
        TableName: MESSAGES_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'MESSAGE#',
        },
        Limit: limit,
      };
    }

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

// Get message by ID
router.get(
  '/:messageId',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Message');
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

// Trigger message (get eligible messages for user)
router.post(
  '/:messageId/trigger',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const data = triggerMessageSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get specific message
    const messageResult = await docClient.send(
      new GetCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
      })
    );

    if (!messageResult.Item) {
      throw new NotFoundError('Message');
    }

    const message = messageResult.Item;

    // Check if eligible
    const eligibility = await checkMessageEligibility(message, data, now);

    if (!eligibility.eligible) {
      res.json({
        success: true,
        data: {
          triggered: false,
          reason: eligibility.reason,
        },
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: now,
        },
      });
      return;
    }

    // Track impression
    await trackMessageEvent(data.tenantId, messageId!, data.userId, 'impression', data.sessionId);

    // Update impression count
    await docClient.send(
      new UpdateCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
        UpdateExpression: 'SET impressions = impressions + :one',
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

    logger.info('Message triggered', {
      messageId,
      tenantId: data.tenantId,
      userId: data.userId,
    });

    res.json({
      success: true,
      data: {
        triggered: true,
        message: {
          messageId: message.messageId,
          type: message.type,
          content: message.content,
          style: message.style,
        },
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get eligible messages for user context
router.post(
  '/eligible',
  asyncHandler(async (req: Request, res: Response) => {
    const data = triggerMessageSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get all active messages
    const result = await docClient.send(
      new QueryCommand({
        TableName: MESSAGES_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'isActive = :isActive',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${data.tenantId}`,
          ':skPrefix': 'MESSAGE#',
          ':isActive': true,
        },
      })
    );

    const allMessages = result.Items || [];

    // Filter eligible messages
    const eligibleMessages = [];
    for (const message of allMessages) {
      const eligibility = await checkMessageEligibility(message, data, now);
      if (eligibility.eligible) {
        eligibleMessages.push({
          messageId: message.messageId,
          type: message.type,
          trigger: message.trigger,
          priority: message.priority,
          content: message.content,
          style: message.style,
        });
      }
    }

    // Sort by priority
    eligibleMessages.sort((a, b) => (b.priority as number) - (a.priority as number));

    res.json({
      success: true,
      data: eligibleMessages,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
        totalEligible: eligibleMessages.length,
      },
    });
  })
);

// Track message event
router.post(
  '/:messageId/event',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const { tenantId, userId, sessionId, eventType } = req.body;
    const now = new Date().toISOString();

    if (!tenantId || !userId || !eventType) {
      throw new ValidationError('tenantId, userId, and eventType are required');
    }

    const validEvents = ['impression', 'click', 'dismiss', 'conversion', 'primary_cta', 'secondary_cta'];
    if (!validEvents.includes(eventType)) {
      throw new ValidationError(`eventType must be one of: ${validEvents.join(', ')}`);
    }

    await trackMessageEvent(tenantId, messageId!, userId, eventType, sessionId);

    // Update message stats
    const updateField = eventType === 'primary_cta' || eventType === 'secondary_cta' ? 'clicks' : `${eventType}s`;
    await docClient.send(
      new UpdateCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
        UpdateExpression: `SET ${updateField} = ${updateField} + :one`,
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

    logger.info('Message event tracked', { messageId, tenantId, userId, eventType });

    res.json({
      success: true,
      data: { tracked: true, eventType },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Update message
router.put(
  '/:messageId',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = createMessageSchema.partial().omit({ tenantId: true }).parse(req.body);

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
        if (key === 'type' || key === 'name') {
          updateExpressions.push(`#${key} = :${key}`);
          expressionAttributeNames[`#${key}`] = key;
          expressionAttributeValues[`:${key}`] = value;
        } else {
          updateExpressions.push(`${key} = :${key}`);
          expressionAttributeValues[`:${key}`] = value;
        }
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Message updated', { messageId, tenantId });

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

// Delete message
router.delete(
  '/:messageId',
  asyncHandler(async (req: Request, res: Response) => {
    const { messageId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: MESSAGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MESSAGE#${messageId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Message deleted', { messageId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, messageId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
async function checkMessageEligibility(
  message: Record<string, unknown>,
  data: z.infer<typeof triggerMessageSchema>,
  now: string
): Promise<{ eligible: boolean; reason?: string }> {
  // Check if active
  if (!message.isActive) {
    return { eligible: false, reason: 'message_inactive' };
  }

  // Check schedule
  const schedule = message.schedule as Record<string, unknown> | undefined;
  if (schedule) {
    if (schedule.startDate && (schedule.startDate as string) > now) {
      return { eligible: false, reason: 'not_yet_scheduled' };
    }
    if (schedule.endDate && (schedule.endDate as string) < now) {
      return { eligible: false, reason: 'schedule_ended' };
    }
  }

  // Check targeting
  const targeting = message.targeting as Record<string, unknown> | undefined;
  if (targeting) {
    // Check pages
    if (targeting.pages && (targeting.pages as string[]).length > 0) {
      const currentPage = data.context?.page || '';
      if (!(targeting.pages as string[]).some(p => currentPage.includes(p))) {
        return { eligible: false, reason: 'page_not_targeted' };
      }
    }

    // Check exclude pages
    if (targeting.excludePages && (targeting.excludePages as string[]).length > 0) {
      const currentPage = data.context?.page || '';
      if ((targeting.excludePages as string[]).some(p => currentPage.includes(p))) {
        return { eligible: false, reason: 'page_excluded' };
      }
    }

    // Check device type
    if (targeting.deviceTypes && (targeting.deviceTypes as string[]).length > 0) {
      const deviceType = data.context?.deviceType;
      if (!deviceType || !(targeting.deviceTypes as string[]).includes(deviceType)) {
        return { eligible: false, reason: 'device_not_targeted' };
      }
    }

    // Check user segments
    if (targeting.userSegments && (targeting.userSegments as string[]).length > 0) {
      const userSegments = data.context?.userSegments || [];
      if (!(targeting.userSegments as string[]).some(s => userSegments.includes(s))) {
        return { eligible: false, reason: 'segment_not_targeted' };
      }
    }

    // Check subscription plan
    if (targeting.subscriptionPlans && (targeting.subscriptionPlans as string[]).length > 0) {
      const plan = data.context?.subscriptionPlan;
      if (!plan || !(targeting.subscriptionPlans as string[]).includes(plan)) {
        return { eligible: false, reason: 'plan_not_targeted' };
      }
    }

    // Check trial status
    if (targeting.trialStatus && targeting.trialStatus !== 'any') {
      const trialStatus = data.context?.trialStatus;
      if (trialStatus !== targeting.trialStatus) {
        return { eligible: false, reason: 'trial_status_not_matching' };
      }
    }

    // Check new users only
    if (targeting.newUsersOnly && !data.context?.isNewUser) {
      return { eligible: false, reason: 'new_users_only' };
    }
  }

  // Check frequency
  const frequency = message.frequency as Record<string, unknown>;
  if (frequency.type !== 'every_time') {
    const userEvents = await docClient.send(
      new QueryCommand({
        TableName: MESSAGE_EVENTS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'eventType = :eventType',
        ExpressionAttributeValues: {
          ':pk': `USER#${data.userId}`,
          ':skPrefix': `MESSAGE#${message.messageId}#`,
          ':eventType': 'impression',
        },
      })
    );

    const impressionCount = userEvents.Items?.length || 0;

    if (frequency.type === 'once' && impressionCount > 0) {
      return { eligible: false, reason: 'already_shown_once' };
    }

    if (frequency.maxTotal && impressionCount >= (frequency.maxTotal as number)) {
      return { eligible: false, reason: 'max_impressions_reached' };
    }
  }

  return { eligible: true };
}

async function trackMessageEvent(
  tenantId: string,
  messageId: string,
  userId: string,
  eventType: string,
  sessionId: string | undefined
): Promise<void> {
  const now = new Date().toISOString();

  await docClient.send(
    new PutCommand({
      TableName: MESSAGE_EVENTS_TABLE,
      Item: {
        pk: `USER#${userId}`,
        sk: `MESSAGE#${messageId}#${now}`,
        tenantId,
        messageId,
        userId,
        sessionId,
        eventType,
        timestamp: now,
        ttl: Math.floor(Date.now() / 1000) + 90 * 24 * 60 * 60, // 90 days TTL
      },
    })
  );
}

export const inappRoutes = router;
