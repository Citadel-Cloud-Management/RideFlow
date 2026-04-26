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
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const snsClient = new SNSClient({ region: process.env.AWS_REGION || 'us-east-1' });

const MENTIONS_TABLE = process.env.MENTIONS_TABLE || 'social-mentions';
const ALERTS_TABLE = process.env.ALERTS_TABLE || 'social-mention-alerts';
const MENTIONS_TOPIC_ARN = process.env.MENTIONS_TOPIC_ARN || '';

const Platform = z.enum(['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'reddit', 'news', 'blog']);
const Sentiment = z.enum(['positive', 'negative', 'neutral', 'mixed']);
const MentionStatus = z.enum(['new', 'reviewed', 'responded', 'archived', 'flagged']);

const CreateMentionSchema = z.object({
  platform: Platform,
  sourceUrl: z.string().url().optional(),
  sourceId: z.string().optional(),
  authorName: z.string().max(200),
  authorHandle: z.string().max(100).optional(),
  authorAvatarUrl: z.string().url().optional(),
  content: z.string().max(10000),
  sentiment: Sentiment.optional(),
  sentimentScore: z.number().min(-1).max(1).optional(),
  reach: z.number().min(0).optional(),
  engagement: z.number().min(0).optional(),
  mentionedAt: z.string().datetime(),
  keywords: z.array(z.string()).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const UpdateMentionSchema = z.object({
  status: MentionStatus.optional(),
  sentiment: Sentiment.optional(),
  sentimentScore: z.number().min(-1).max(1).optional(),
  notes: z.string().max(2000).optional(),
  assignedTo: z.string().optional(),
  responseContent: z.string().max(5000).optional(),
  respondedAt: z.string().datetime().optional(),
});

const CreateAlertSchema = z.object({
  name: z.string().min(1).max(100),
  keywords: z.array(z.string()).min(1).max(50),
  platforms: z.array(Platform).optional(),
  sentiment: z.array(Sentiment).optional(),
  minReach: z.number().min(0).optional(),
  notifyEmail: z.boolean().default(false),
  notifySlack: z.boolean().default(false),
  notifyWebhook: z.string().url().optional(),
  isActive: z.boolean().default(true),
});

const ListMentionsQuerySchema = z.object({
  platform: Platform.optional(),
  sentiment: Sentiment.optional(),
  status: MentionStatus.optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  keyword: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  nextToken: z.string().optional(),
});

interface Mention {
  mentionId: string;
  organizationId: string;
  platform: string;
  sourceUrl?: string;
  sourceId?: string;
  authorName: string;
  authorHandle?: string;
  authorAvatarUrl?: string;
  content: string;
  sentiment?: string;
  sentimentScore?: number;
  status: string;
  reach?: number;
  engagement?: number;
  mentionedAt: string;
  keywords: string[];
  notes?: string;
  assignedTo?: string;
  responseContent?: string;
  respondedAt?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface MentionAlert {
  alertId: string;
  organizationId: string;
  name: string;
  keywords: string[];
  platforms?: string[];
  sentiment?: string[];
  minReach?: number;
  notifyEmail: boolean;
  notifySlack: boolean;
  notifyWebhook?: string;
  isActive: boolean;
  triggeredCount: number;
  lastTriggeredAt?: string;
  createdAt: string;
  updatedAt: string;
}

// Create a new mention record
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = CreateMentionSchema.parse(req.body);

    const mentionId = uuidv4();
    const now = new Date().toISOString();

    const mention: Mention = {
      mentionId,
      organizationId,
      platform: validatedData.platform,
      sourceUrl: validatedData.sourceUrl,
      sourceId: validatedData.sourceId,
      authorName: validatedData.authorName,
      authorHandle: validatedData.authorHandle,
      authorAvatarUrl: validatedData.authorAvatarUrl,
      content: validatedData.content,
      sentiment: validatedData.sentiment,
      sentimentScore: validatedData.sentimentScore,
      status: 'new',
      reach: validatedData.reach,
      engagement: validatedData.engagement,
      mentionedAt: validatedData.mentionedAt,
      keywords: validatedData.keywords || [],
      metadata: validatedData.metadata || {},
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: MENTIONS_TABLE,
        Item: mention,
      })
    );

    // Check alerts and trigger notifications
    await checkAndTriggerAlerts(organizationId, mention);

    logger.info('Mention recorded', { mentionId, platform: validatedData.platform, organizationId });

    res.status(201).json({
      success: true,
      data: mention,
    });
  })
);

// Batch create mentions
router.post(
  '/batch',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { mentions: mentionsData } = req.body;

    if (!Array.isArray(mentionsData) || mentionsData.length === 0 || mentionsData.length > 100) {
      throw new ValidationError('mentions must be an array with 1-100 items');
    }

    const now = new Date().toISOString();
    const mentions: Mention[] = mentionsData.map((data) => {
      const validated = CreateMentionSchema.parse(data);
      return {
        mentionId: uuidv4(),
        organizationId,
        platform: validated.platform,
        sourceUrl: validated.sourceUrl,
        sourceId: validated.sourceId,
        authorName: validated.authorName,
        authorHandle: validated.authorHandle,
        authorAvatarUrl: validated.authorAvatarUrl,
        content: validated.content,
        sentiment: validated.sentiment,
        sentimentScore: validated.sentimentScore,
        status: 'new',
        reach: validated.reach,
        engagement: validated.engagement,
        mentionedAt: validated.mentionedAt,
        keywords: validated.keywords || [],
        metadata: validated.metadata || {},
        createdAt: now,
        updatedAt: now,
      };
    });

    // Batch write to DynamoDB
    const batches = [];
    for (let i = 0; i < mentions.length; i += 25) {
      batches.push(mentions.slice(i, i + 25));
    }

    for (const batch of batches) {
      await docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [MENTIONS_TABLE]: batch.map((mention) => ({
              PutRequest: { Item: mention },
            })),
          },
        })
      );
    }

    logger.info('Batch mentions recorded', { count: mentions.length, organizationId });

    res.status(201).json({
      success: true,
      data: {
        created: mentions.length,
        mentionIds: mentions.map((m) => m.mentionId),
      },
    });
  })
);

// Get a single mention
router.get(
  '/:mentionId',
  asyncHandler(async (req: Request, res: Response) => {
    const { mentionId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: MENTIONS_TABLE,
        Key: { mentionId, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Mention');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List mentions with filters
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const query = ListMentionsQuerySchema.parse(req.query);

    const filterParts: string[] = [];
    const expressionValues: Record<string, unknown> = {
      ':orgId': organizationId,
    };
    const expressionNames: Record<string, string> = {};

    if (query.platform) {
      filterParts.push('platform = :platform');
      expressionValues[':platform'] = query.platform;
    }

    if (query.sentiment) {
      filterParts.push('sentiment = :sentiment');
      expressionValues[':sentiment'] = query.sentiment;
    }

    if (query.status) {
      filterParts.push('#status = :status');
      expressionValues[':status'] = query.status;
      expressionNames['#status'] = 'status';
    }

    let keyConditionExpression = 'organizationId = :orgId';
    if (query.startDate && query.endDate) {
      keyConditionExpression += ' AND mentionedAt BETWEEN :start AND :end';
      expressionValues[':start'] = query.startDate;
      expressionValues[':end'] = query.endDate;
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: MENTIONS_TABLE,
        IndexName: 'organizationId-mentionedAt-index',
        KeyConditionExpression: keyConditionExpression,
        FilterExpression: filterParts.length > 0 ? filterParts.join(' AND ') : undefined,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: Object.keys(expressionNames).length > 0 ? expressionNames : undefined,
        Limit: query.limit,
        ExclusiveStartKey: query.nextToken
          ? JSON.parse(Buffer.from(query.nextToken, 'base64').toString())
          : undefined,
        ScanIndexForward: false,
      })
    );

    const nextToken = result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64')
      : undefined;

    res.json({
      success: true,
      data: {
        mentions: result.Items || [],
        nextToken,
        count: result.Items?.length || 0,
      },
    });
  })
);

// Update a mention
router.put(
  '/:mentionId',
  asyncHandler(async (req: Request, res: Response) => {
    const { mentionId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = UpdateMentionSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: MENTIONS_TABLE,
        Key: { mentionId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Mention');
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
        TableName: MENTIONS_TABLE,
        Key: { mentionId, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: expressionNames,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Mention updated', { mentionId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// Delete a mention
router.delete(
  '/:mentionId',
  asyncHandler(async (req: Request, res: Response) => {
    const { mentionId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const existing = await docClient.send(
      new GetCommand({
        TableName: MENTIONS_TABLE,
        Key: { mentionId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Mention');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: MENTIONS_TABLE,
        Key: { mentionId, organizationId },
      })
    );

    logger.info('Mention deleted', { mentionId, organizationId });

    res.json({
      success: true,
      message: 'Mention deleted successfully',
    });
  })
);

// Get mention statistics
router.get(
  '/stats/summary',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

    const result = await docClient.send(
      new QueryCommand({
        TableName: MENTIONS_TABLE,
        IndexName: 'organizationId-mentionedAt-index',
        KeyConditionExpression:
          'organizationId = :orgId AND mentionedAt BETWEEN :start AND :end',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': startDate.toISOString(),
          ':end': endDate.toISOString(),
        },
      })
    );

    const mentions = result.Items || [];

    // Calculate statistics
    const stats = {
      total: mentions.length,
      byPlatform: {} as Record<string, number>,
      bySentiment: {} as Record<string, number>,
      byStatus: {} as Record<string, number>,
      totalReach: 0,
      totalEngagement: 0,
      averageSentimentScore: 0,
    };

    let sentimentScoreSum = 0;
    let sentimentScoreCount = 0;

    mentions.forEach((mention) => {
      const platform = mention.platform as string;
      const sentiment = mention.sentiment as string | undefined;
      const status = mention.status as string;

      // By platform
      stats.byPlatform[platform] = (stats.byPlatform[platform] ?? 0) + 1;

      // By sentiment
      if (sentiment) {
        stats.bySentiment[sentiment] = (stats.bySentiment[sentiment] ?? 0) + 1;
      }

      // By status
      stats.byStatus[status] = (stats.byStatus[status] ?? 0) + 1;

      // Totals
      stats.totalReach += (mention.reach as number) || 0;
      stats.totalEngagement += (mention.engagement as number) || 0;

      // Sentiment score
      const sentimentScore = mention.sentimentScore as number | undefined;
      if (sentimentScore !== undefined) {
        sentimentScoreSum += sentimentScore;
        sentimentScoreCount++;
      }
    });

    stats.averageSentimentScore = sentimentScoreCount > 0
      ? sentimentScoreSum / sentimentScoreCount
      : 0;

    res.json({
      success: true,
      data: {
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        stats,
      },
    });
  })
);

// Get sentiment trend
router.get(
  '/stats/sentiment-trend',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { days = '30' } = req.query;

    const daysNum = parseInt(days as string, 10);
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - daysNum * 24 * 60 * 60 * 1000);

    const result = await docClient.send(
      new QueryCommand({
        TableName: MENTIONS_TABLE,
        IndexName: 'organizationId-mentionedAt-index',
        KeyConditionExpression:
          'organizationId = :orgId AND mentionedAt BETWEEN :start AND :end',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': startDate.toISOString(),
          ':end': endDate.toISOString(),
        },
      })
    );

    // Group by date
    const dailySentiment: Record<string, { positive: number; negative: number; neutral: number; mixed: number }> = {};

    (result.Items || []).forEach((mention) => {
      const date = (mention.mentionedAt as string).split('T')[0] ?? '';
      if (!dailySentiment[date]) {
        dailySentiment[date] = { positive: 0, negative: 0, neutral: 0, mixed: 0 };
      }
      const dateEntry = dailySentiment[date];
      if (mention.sentiment && dateEntry) {
        const sentiment = mention.sentiment as 'positive' | 'negative' | 'neutral' | 'mixed';
        dateEntry[sentiment]++;
      }
    });

    res.json({
      success: true,
      data: {
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        trend: dailySentiment,
      },
    });
  })
);

// Create mention alert
router.post(
  '/alerts',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = CreateAlertSchema.parse(req.body);

    const alertId = uuidv4();
    const now = new Date().toISOString();

    const alert: MentionAlert = {
      alertId,
      organizationId,
      name: validatedData.name,
      keywords: validatedData.keywords,
      platforms: validatedData.platforms,
      sentiment: validatedData.sentiment,
      minReach: validatedData.minReach,
      notifyEmail: validatedData.notifyEmail,
      notifySlack: validatedData.notifySlack,
      notifyWebhook: validatedData.notifyWebhook,
      isActive: validatedData.isActive,
      triggeredCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: ALERTS_TABLE,
        Item: alert,
      })
    );

    logger.info('Mention alert created', { alertId, organizationId });

    res.status(201).json({
      success: true,
      data: alert,
    });
  })
);

// List alerts
router.get(
  '/alerts',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: ALERTS_TABLE,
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
        alerts: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Delete alert
router.delete(
  '/alerts/:alertId',
  asyncHandler(async (req: Request, res: Response) => {
    const { alertId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    await docClient.send(
      new DeleteCommand({
        TableName: ALERTS_TABLE,
        Key: { alertId, organizationId },
      })
    );

    logger.info('Mention alert deleted', { alertId, organizationId });

    res.json({
      success: true,
      message: 'Alert deleted successfully',
    });
  })
);

// Helper function to check and trigger alerts
async function checkAndTriggerAlerts(organizationId: string, mention: Mention): Promise<void> {
  try {
    const alertsResult = await docClient.send(
      new QueryCommand({
        TableName: ALERTS_TABLE,
        IndexName: 'organizationId-index',
        KeyConditionExpression: 'organizationId = :orgId',
        FilterExpression: 'isActive = :active',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':active': true,
        },
      })
    );

    const alerts = alertsResult.Items || [];

    for (const alert of alerts) {
      const matches = checkAlertMatch(alert as MentionAlert, mention);

      if (matches) {
        // Update alert trigger count
        await docClient.send(
          new UpdateCommand({
            TableName: ALERTS_TABLE,
            Key: { alertId: alert.alertId, organizationId },
            UpdateExpression: 'SET triggeredCount = triggeredCount + :one, lastTriggeredAt = :now',
            ExpressionAttributeValues: {
              ':one': 1,
              ':now': new Date().toISOString(),
            },
          })
        );

        // Send notification via SNS
        if (MENTIONS_TOPIC_ARN) {
          await snsClient.send(
            new PublishCommand({
              TopicArn: MENTIONS_TOPIC_ARN,
              Message: JSON.stringify({
                eventType: 'MENTION_ALERT_TRIGGERED',
                alertId: alert.alertId,
                alertName: alert.name,
                mentionId: mention.mentionId,
                platform: mention.platform,
                content: mention.content,
                sentiment: mention.sentiment,
                organizationId,
              }),
              MessageAttributes: {
                eventType: {
                  DataType: 'String',
                  StringValue: 'MENTION_ALERT_TRIGGERED',
                },
              },
            })
          );
        }

        logger.info('Alert triggered', {
          alertId: alert.alertId,
          mentionId: mention.mentionId,
          organizationId,
        });
      }
    }
  } catch (error) {
    logger.error('Error checking alerts', { error, organizationId });
  }
}

// Helper function to check if a mention matches an alert
function checkAlertMatch(alert: MentionAlert, mention: Mention): boolean {
  // Check platform filter
  if (alert.platforms && alert.platforms.length > 0) {
    if (!alert.platforms.includes(mention.platform)) {
      return false;
    }
  }

  // Check sentiment filter
  if (alert.sentiment && alert.sentiment.length > 0 && mention.sentiment) {
    if (!alert.sentiment.includes(mention.sentiment)) {
      return false;
    }
  }

  // Check minimum reach
  if (alert.minReach && (mention.reach || 0) < alert.minReach) {
    return false;
  }

  // Check keywords
  const contentLower = mention.content.toLowerCase();
  const hasKeyword = alert.keywords.some((keyword) =>
    contentLower.includes(keyword.toLowerCase())
  );

  return hasKeyword;
}

export default router;
