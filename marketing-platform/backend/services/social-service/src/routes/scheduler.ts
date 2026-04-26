import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
  DeleteCommand,
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  EventBridgeClient,
  PutRuleCommand,
  PutTargetsCommand,
  DeleteRuleCommand,
  RemoveTargetsCommand,
} from '@aws-sdk/client-eventbridge';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const eventBridgeClient = new EventBridgeClient({ region: process.env.AWS_REGION || 'us-east-1' });

const SCHEDULE_TABLE = process.env.SCHEDULE_TABLE || 'social-schedules';
const POSTS_TABLE = process.env.POSTS_TABLE || 'social-posts';
const SCHEDULER_LAMBDA_ARN = process.env.SCHEDULER_LAMBDA_ARN || '';

const DayOfWeek = z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);
const Platform = z.enum(['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok']);

const ScheduleSlotSchema = z.object({
  dayOfWeek: DayOfWeek,
  time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  platforms: z.array(Platform).min(1),
  timezone: z.string().default('UTC'),
});

const CreateScheduleSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  slots: z.array(ScheduleSlotSchema).min(1).max(50),
  isActive: z.boolean().default(true),
  campaignId: z.string().optional(),
});

const UpdateScheduleSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  slots: z.array(ScheduleSlotSchema).min(1).max(50).optional(),
  isActive: z.boolean().optional(),
});

const QueuePostSchema = z.object({
  postId: z.string().uuid(),
  priority: z.number().min(1).max(10).default(5),
  scheduledAt: z.string().datetime().optional(),
});

const OptimalTimesQuerySchema = z.object({
  platform: Platform,
  timezone: z.string().default('UTC'),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

interface Schedule {
  scheduleId: string;
  organizationId: string;
  name: string;
  description?: string;
  slots: Array<{
    dayOfWeek: string;
    time: string;
    platforms: string[];
    timezone: string;
  }>;
  isActive: boolean;
  campaignId?: string;
  createdAt: string;
  updatedAt: string;
}

interface QueuedPost {
  queueId: string;
  organizationId: string;
  postId: string;
  priority: number;
  scheduledAt: string;
  status: string;
  createdAt: string;
}

// Create a new posting schedule
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = CreateScheduleSchema.parse(req.body);

    const scheduleId = uuidv4();
    const now = new Date().toISOString();

    const schedule: Schedule = {
      scheduleId,
      organizationId,
      name: validatedData.name,
      description: validatedData.description,
      slots: validatedData.slots,
      isActive: validatedData.isActive,
      campaignId: validatedData.campaignId,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: SCHEDULE_TABLE,
        Item: schedule,
        ConditionExpression: 'attribute_not_exists(scheduleId)',
      })
    );

    // Create EventBridge rules for each slot if active
    if (validatedData.isActive && SCHEDULER_LAMBDA_ARN) {
      for (let i = 0; i < validatedData.slots.length; i++) {
        const slot = validatedData.slots[i];
        if (!slot) continue;
        const ruleName = `social-schedule-${scheduleId}-${i}`;
        const cronExpression = buildCronExpression(slot.dayOfWeek, slot.time);

        await eventBridgeClient.send(
          new PutRuleCommand({
            Name: ruleName,
            ScheduleExpression: cronExpression,
            State: 'ENABLED',
            Description: `Schedule rule for ${schedule.name} - ${slot.dayOfWeek} ${slot.time}`,
          })
        );

        await eventBridgeClient.send(
          new PutTargetsCommand({
            Rule: ruleName,
            Targets: [
              {
                Id: `target-${scheduleId}-${i}`,
                Arn: SCHEDULER_LAMBDA_ARN,
                Input: JSON.stringify({
                  scheduleId,
                  organizationId,
                  slotIndex: i,
                  platforms: slot.platforms,
                }),
              },
            ],
          })
        );
      }
    }

    logger.info('Schedule created', { scheduleId, organizationId });

    res.status(201).json({
      success: true,
      data: schedule,
    });
  })
);

// Get a schedule by ID
router.get(
  '/:scheduleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: SCHEDULE_TABLE,
        Key: { scheduleId, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Schedule');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List all schedules
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: SCHEDULE_TABLE,
        IndexName: 'organizationId-index',
        KeyConditionExpression: 'organizationId = :orgId',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
        },
      })
    );

    res.json({
      success: true,
      data: {
        schedules: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Update a schedule
router.put(
  '/:scheduleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = UpdateScheduleSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: SCHEDULE_TABLE,
        Key: { scheduleId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Schedule');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };
    const expressionNames: Record<string, string> = {
      '#updatedAt': 'updatedAt',
    };

    Object.entries(validatedData).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionValues[`:${key}`] = value;
        expressionNames[`#${key}`] = key;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: SCHEDULE_TABLE,
        Key: { scheduleId, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: expressionNames,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Schedule updated', { scheduleId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// Delete a schedule
router.delete(
  '/:scheduleId',
  asyncHandler(async (req: Request, res: Response) => {
    const { scheduleId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: SCHEDULE_TABLE,
        Key: { scheduleId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Schedule');
    }

    // Remove EventBridge rules
    const schedule = existing.Item as Schedule;
    for (let i = 0; i < schedule.slots.length; i++) {
      const ruleName = `social-schedule-${scheduleId}-${i}`;
      try {
        await eventBridgeClient.send(
          new RemoveTargetsCommand({
            Rule: ruleName,
            Ids: [`target-${scheduleId}-${i}`],
          })
        );
        await eventBridgeClient.send(
          new DeleteRuleCommand({
            Name: ruleName,
          })
        );
      } catch (error) {
        logger.warn('Failed to delete EventBridge rule', { ruleName, error });
      }
    }

    await docClient.send(
      new DeleteCommand({
        TableName: SCHEDULE_TABLE,
        Key: { scheduleId, organizationId },
      })
    );

    logger.info('Schedule deleted', { scheduleId, organizationId });

    res.json({
      success: true,
      message: 'Schedule deleted successfully',
    });
  })
);

// Get calendar view of scheduled posts
router.get(
  '/calendar',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { startDate, endDate } = req.query;

    const start = startDate ? new Date(startDate as string) : new Date();
    const end = endDate
      ? new Date(endDate as string)
      : new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);

    const result = await docClient.send(
      new QueryCommand({
        TableName: POSTS_TABLE,
        IndexName: 'organizationId-scheduledAt-index',
        KeyConditionExpression:
          'organizationId = :orgId AND scheduledAt BETWEEN :start AND :end',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': start.toISOString(),
          ':end': end.toISOString(),
        },
      })
    );

    // Group posts by date
    const calendar: Record<string, unknown[]> = {};
    (result.Items || []).forEach((post) => {
      const date = (post.scheduledAt as string).split('T')[0] ?? '';
      if (!calendar[date]) {
        calendar[date] = [];
      }
      calendar[date]?.push({
        postId: post.postId,
        title: post.title,
        scheduledAt: post.scheduledAt,
        platforms: post.platforms,
        status: post.status,
      });
    });

    res.json({
      success: true,
      data: {
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        calendar,
        totalPosts: result.Items?.length || 0,
      },
    });
  })
);

// Add post to queue
router.post(
  '/queue',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = QueuePostSchema.parse(req.body);

    // Verify post exists
    const postResult = await docClient.send(
      new GetCommand({
        TableName: POSTS_TABLE,
        Key: { postId: validatedData.postId, organizationId },
      })
    );

    if (!postResult.Item) {
      throw new NotFoundError('Post');
    }

    if (postResult.Item.status === 'published') {
      throw new ValidationError('Cannot queue a published post');
    }

    const queueId = uuidv4();
    const now = new Date().toISOString();

    const queuedPost: QueuedPost = {
      queueId,
      organizationId,
      postId: validatedData.postId,
      priority: validatedData.priority,
      scheduledAt: validatedData.scheduledAt || now,
      status: 'queued',
      createdAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: `${SCHEDULE_TABLE}-queue`,
        Item: queuedPost,
      })
    );

    // Update post status
    await docClient.send(
      new UpdateCommand({
        TableName: POSTS_TABLE,
        Key: { postId: validatedData.postId, organizationId },
        UpdateExpression: 'SET #status = :status, updatedAt = :now',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':status': 'scheduled',
          ':now': now,
        },
      })
    );

    logger.info('Post queued', { queueId, postId: validatedData.postId, organizationId });

    res.status(201).json({
      success: true,
      data: queuedPost,
    });
  })
);

// Get queue
router.get(
  '/queue',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: `${SCHEDULE_TABLE}-queue`,
        IndexName: 'organizationId-scheduledAt-index',
        KeyConditionExpression: 'organizationId = :orgId',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':status': 'queued',
        },
        ScanIndexForward: true,
      })
    );

    res.json({
      success: true,
      data: {
        queue: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Remove from queue
router.delete(
  '/queue/:queueId',
  asyncHandler(async (req: Request, res: Response) => {
    const { queueId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: `${SCHEDULE_TABLE}-queue`,
        Key: { queueId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Queued post');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: `${SCHEDULE_TABLE}-queue`,
        Key: { queueId, organizationId },
      })
    );

    // Update post status back to draft
    await docClient.send(
      new UpdateCommand({
        TableName: POSTS_TABLE,
        Key: { postId: existing.Item.postId, organizationId },
        UpdateExpression: 'SET #status = :status, updatedAt = :now',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':status': 'draft',
          ':now': new Date().toISOString(),
        },
      })
    );

    logger.info('Post removed from queue', { queueId, organizationId });

    res.json({
      success: true,
      message: 'Post removed from queue',
    });
  })
);

// Get optimal posting times based on historical data
router.get(
  '/optimal-times',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { platform, timezone } = OptimalTimesQuerySchema.parse(req.query);

    // In a real implementation, this would analyze historical engagement data
    // For now, return industry-standard optimal times
    const optimalTimes: Record<string, string[]> = {
      twitter: ['09:00', '12:00', '15:00', '18:00'],
      facebook: ['09:00', '13:00', '16:00'],
      instagram: ['11:00', '13:00', '19:00', '21:00'],
      linkedin: ['07:30', '12:00', '17:00'],
      tiktok: ['07:00', '10:00', '19:00', '22:00'],
    };

    const optimalDays: Record<string, string[]> = {
      twitter: ['tuesday', 'wednesday', 'thursday'],
      facebook: ['wednesday', 'thursday', 'friday'],
      instagram: ['tuesday', 'wednesday', 'friday'],
      linkedin: ['tuesday', 'wednesday', 'thursday'],
      tiktok: ['tuesday', 'thursday', 'friday'],
    };

    res.json({
      success: true,
      data: {
        platform,
        timezone,
        optimalTimes: optimalTimes[platform] || [],
        optimalDays: optimalDays[platform] || [],
        recommendation: `Best times to post on ${platform} are ${(optimalTimes[platform] || []).join(', ')} on ${(optimalDays[platform] || []).join(', ')}`,
      },
    });
  })
);

// Helper function to build cron expression
function buildCronExpression(dayOfWeek: string, time: string): string {
  const days: Record<string, string> = {
    sunday: 'SUN',
    monday: 'MON',
    tuesday: 'TUE',
    wednesday: 'WED',
    thursday: 'THU',
    friday: 'FRI',
    saturday: 'SAT',
  };

  const timeParts = time.split(':');
  const hours = timeParts[0] ?? '00';
  const minutes = timeParts[1] ?? '00';
  return `cron(${minutes} ${hours} ? * ${days[dayOfWeek] ?? 'MON'} *)`;
}

export default router;
