import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';
import logger from '../utils/logger';

const router = Router();

// AWS Clients
const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION || 'us-east-1' });

// Table names
const VIRAL_TABLE = process.env.VIRAL_TABLE || 'growth-viral';

// Validation schemas
const CreateViralLoopSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  type: z.enum(['invite', 'share', 'content', 'referral', 'social', 'gamification']),
  channel: z.enum(['email', 'sms', 'social', 'in-app', 'push', 'multi-channel']),
  incentive: z.object({
    enabled: z.boolean(),
    type: z.enum(['none', 'credits', 'discount', 'unlock', 'badge', 'points']).optional(),
    value: z.number().nonnegative().optional(),
    description: z.string().optional(),
  }),
  triggers: z.array(z.object({
    event: z.string(),
    delay: z.number().nonnegative().optional(),
    conditions: z.record(z.unknown()).optional(),
  })),
  messageTemplate: z.object({
    subject: z.string().optional(),
    body: z.string(),
    cta: z.string().optional(),
    mediaUrl: z.string().url().optional(),
  }),
  targeting: z.object({
    segments: z.array(z.string()).optional(),
    excludeSegments: z.array(z.string()).optional(),
    frequency: z.object({
      maxPerUser: z.number().positive().optional(),
      cooldownHours: z.number().positive().optional(),
    }).optional(),
  }).optional(),
  status: z.enum(['active', 'paused', 'ended']).default('active'),
});

const TrackShareEventSchema = z.object({
  loopId: z.string().uuid(),
  userId: z.string().min(1),
  shareType: z.enum(['invite', 'content', 'achievement', 'milestone', 'offer']),
  channel: z.enum(['facebook', 'twitter', 'linkedin', 'whatsapp', 'email', 'sms', 'copy_link', 'other']),
  contentId: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const TrackViralConversionSchema = z.object({
  shareId: z.string().uuid(),
  newUserId: z.string().min(1),
  conversionType: z.enum(['signup', 'install', 'purchase', 'engagement']),
  attributionData: z.object({
    source: z.string().optional(),
    medium: z.string().optional(),
    campaign: z.string().optional(),
    landingPage: z.string().optional(),
  }).optional(),
});

const CalculateKFactorSchema = z.object({
  loopId: z.string().uuid().optional(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  granularity: z.enum(['hourly', 'daily', 'weekly', 'monthly']).default('daily'),
});

// Helper functions
const calculateViralMetrics = (
  invites: number,
  conversions: number,
  activeUsers: number
): {
  kFactor: number;
  invitesPerUser: number;
  conversionRate: number;
  viralCycleTime: number;
} => {
  const invitesPerUser = activeUsers > 0 ? invites / activeUsers : 0;
  const conversionRate = invites > 0 ? conversions / invites : 0;
  const kFactor = invitesPerUser * conversionRate;

  return {
    kFactor: Math.round(kFactor * 1000) / 1000,
    invitesPerUser: Math.round(invitesPerUser * 100) / 100,
    conversionRate: Math.round(conversionRate * 10000) / 10000,
    viralCycleTime: 0, // Would need time series data to calculate
  };
};

const publishMetricToCloudWatch = async (
  metricName: string,
  value: number,
  dimensions: { Name: string; Value: string }[]
) => {
  try {
    await cloudWatchClient.send(
      new PutMetricDataCommand({
        Namespace: 'RideFlow/Growth/Viral',
        MetricData: [
          {
            MetricName: metricName,
            Value: value,
            Unit: 'None',
            Dimensions: dimensions,
            Timestamp: new Date(),
          },
        ],
      })
    );
  } catch (error) {
    logger.warn('Failed to publish CloudWatch metric', { metricName, error });
  }
};

// Routes

// Create a new viral loop
router.post(
  '/loops',
  asyncHandler(async (req: Request, res: Response) => {
    const data = CreateViralLoopSchema.parse(req.body);
    const loopId = uuidv4();
    const now = new Date().toISOString();

    const viralLoop = {
      PK: `LOOP#${loopId}`,
      SK: 'METADATA',
      GSI1PK: 'LOOPS',
      GSI1SK: `${data.status}#${now}`,
      loopId,
      ...data,
      createdAt: now,
      updatedAt: now,
      metrics: {
        totalShares: 0,
        totalInvites: 0,
        totalConversions: 0,
        uniqueSharers: 0,
        kFactor: 0,
      },
    };

    await docClient.send(
      new PutCommand({
        TableName: VIRAL_TABLE,
        Item: viralLoop,
        ConditionExpression: 'attribute_not_exists(PK)',
      })
    );

    logger.info('Viral loop created', { loopId, name: data.name, type: data.type });

    res.status(201).json({
      success: true,
      data: {
        loopId,
        ...data,
        createdAt: now,
      },
    });
  })
);

// Get viral loop by ID
router.get(
  '/loops/:loopId',
  asyncHandler(async (req: Request, res: Response) => {
    const { loopId } = req.params;

    const result = await docClient.send(
      new GetCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${loopId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Viral loop', loopId);
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List all viral loops
router.get(
  '/loops',
  asyncHandler(async (req: Request, res: Response) => {
    const { status, type, limit = '50' } = req.query;

    let filterExpression: string | undefined;
    const expressionAttributeValues: Record<string, unknown> = {
      ':pk': 'LOOPS',
    };
    const expressionAttributeNames: Record<string, string> = {};

    const filters: string[] = [];

    if (status) {
      filters.push('#status = :status');
      expressionAttributeNames['#status'] = 'status';
      expressionAttributeValues[':status'] = status;
    }

    if (type) {
      filters.push('#type = :type');
      expressionAttributeNames['#type'] = 'type';
      expressionAttributeValues[':type'] = type;
    }

    if (filters.length > 0) {
      filterExpression = filters.join(' AND ');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: VIRAL_TABLE,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk',
        FilterExpression: filterExpression,
        ExpressionAttributeNames: Object.keys(expressionAttributeNames).length > 0
          ? expressionAttributeNames
          : undefined,
        ExpressionAttributeValues: expressionAttributeValues,
        Limit: parseInt(limit as string, 10),
        ScanIndexForward: false,
      })
    );

    res.json({
      success: true,
      data: result.Items || [],
      count: result.Count || 0,
    });
  })
);

// Update viral loop status
router.patch(
  '/loops/:loopId/status',
  asyncHandler(async (req: Request, res: Response) => {
    const { loopId } = req.params;
    const { status } = z.object({
      status: z.enum(['active', 'paused', 'ended']),
    }).parse(req.body);

    const now = new Date().toISOString();

    await docClient.send(
      new UpdateCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${loopId}`,
          SK: 'METADATA',
        },
        UpdateExpression: 'SET #status = :status, updatedAt = :now, GSI1SK = :gsi1sk',
        ExpressionAttributeNames: {
          '#status': 'status',
        },
        ExpressionAttributeValues: {
          ':status': status,
          ':now': now,
          ':gsi1sk': `${status}#${now}`,
        },
        ConditionExpression: 'attribute_exists(PK)',
      })
    );

    logger.info('Viral loop status updated', { loopId, status });

    res.json({
      success: true,
      data: {
        loopId,
        status,
        updatedAt: now,
      },
    });
  })
);

// Track share event
router.post(
  '/shares',
  asyncHandler(async (req: Request, res: Response) => {
    const data = TrackShareEventSchema.parse(req.body);
    const shareId = uuidv4();
    const now = new Date().toISOString();

    // Verify loop exists
    const loopResult = await docClient.send(
      new GetCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${data.loopId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!loopResult.Item) {
      throw new NotFoundError('Viral loop', data.loopId);
    }

    // Store share event
    const shareEvent = {
      PK: `SHARE#${shareId}`,
      SK: 'METADATA',
      GSI1PK: `LOOP#${data.loopId}`,
      GSI1SK: `SHARE#${now}`,
      GSI2PK: `USER#${data.userId}`,
      GSI2SK: `SHARE#${now}`,
      shareId,
      loopId: data.loopId,
      userId: data.userId,
      shareType: data.shareType,
      channel: data.channel,
      contentId: data.contentId,
      metadata: data.metadata || {},
      createdAt: now,
      conversions: 0,
      clicks: 0,
      status: 'active',
    };

    await docClient.send(
      new PutCommand({
        TableName: VIRAL_TABLE,
        Item: shareEvent,
      })
    );

    // Update loop metrics
    await docClient.send(
      new UpdateCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${data.loopId}`,
          SK: 'METADATA',
        },
        UpdateExpression: `
          SET metrics.totalShares = metrics.totalShares + :inc,
              updatedAt = :now
        `,
        ExpressionAttributeValues: {
          ':inc': 1,
          ':now': now,
        },
      })
    );

    // Publish metrics to CloudWatch
    await publishMetricToCloudWatch('Shares', 1, [
      { Name: 'LoopId', Value: data.loopId },
      { Name: 'Channel', Value: data.channel },
    ]);

    logger.info('Share event tracked', {
      shareId,
      loopId: data.loopId,
      userId: data.userId,
      channel: data.channel,
    });

    res.status(201).json({
      success: true,
      data: {
        shareId,
        shareLink: `${process.env.APP_URL || 'https://app.rideflow.com'}/s/${shareId}`,
        createdAt: now,
      },
    });
  })
);

// Track viral conversion (when someone converts from a share)
router.post(
  '/conversions',
  asyncHandler(async (req: Request, res: Response) => {
    const data = TrackViralConversionSchema.parse(req.body);
    const conversionId = uuidv4();
    const now = new Date().toISOString();

    // Get share event
    const shareResult = await docClient.send(
      new GetCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `SHARE#${data.shareId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!shareResult.Item) {
      throw new NotFoundError('Share event', data.shareId);
    }

    const shareEvent = shareResult.Item;

    // Store conversion event
    const conversionEvent = {
      PK: `CONVERSION#${conversionId}`,
      SK: 'METADATA',
      GSI1PK: `SHARE#${data.shareId}`,
      GSI1SK: `CONVERSION#${now}`,
      GSI2PK: `LOOP#${shareEvent.loopId}`,
      GSI2SK: `CONVERSION#${now}`,
      conversionId,
      shareId: data.shareId,
      loopId: shareEvent.loopId,
      sharerId: shareEvent.userId,
      newUserId: data.newUserId,
      conversionType: data.conversionType,
      attributionData: data.attributionData || {},
      createdAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: VIRAL_TABLE,
        Item: conversionEvent,
      })
    );

    // Update share event conversions
    await docClient.send(
      new UpdateCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `SHARE#${data.shareId}`,
          SK: 'METADATA',
        },
        UpdateExpression: 'SET conversions = conversions + :inc',
        ExpressionAttributeValues: {
          ':inc': 1,
        },
      })
    );

    // Update loop metrics
    await docClient.send(
      new UpdateCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${shareEvent.loopId}`,
          SK: 'METADATA',
        },
        UpdateExpression: `
          SET metrics.totalConversions = metrics.totalConversions + :inc,
              updatedAt = :now
        `,
        ExpressionAttributeValues: {
          ':inc': 1,
          ':now': now,
        },
      })
    );

    // Publish metrics to CloudWatch
    await publishMetricToCloudWatch('Conversions', 1, [
      { Name: 'LoopId', Value: shareEvent.loopId as string },
      { Name: 'ConversionType', Value: data.conversionType },
    ]);

    logger.info('Viral conversion tracked', {
      conversionId,
      shareId: data.shareId,
      loopId: shareEvent.loopId,
      newUserId: data.newUserId,
    });

    res.status(201).json({
      success: true,
      data: {
        conversionId,
        shareId: data.shareId,
        loopId: shareEvent.loopId,
        sharerId: shareEvent.userId,
        createdAt: now,
      },
    });
  })
);

// Calculate K-Factor
router.post(
  '/k-factor',
  asyncHandler(async (req: Request, res: Response) => {
    const data = CalculateKFactorSchema.parse(req.body);

    // Build query based on whether loopId is specified
    const queryParams: {
      TableName: string;
      IndexName?: string;
      KeyConditionExpression: string;
      FilterExpression?: string;
      ExpressionAttributeValues: Record<string, unknown>;
    } = {
      TableName: VIRAL_TABLE,
      KeyConditionExpression: '',
      ExpressionAttributeValues: {},
    };

    if (data.loopId) {
      // Query for specific loop
      queryParams.IndexName = 'GSI1';
      queryParams.KeyConditionExpression = 'GSI1PK = :pk AND GSI1SK BETWEEN :start AND :end';
      queryParams.ExpressionAttributeValues = {
        ':pk': `LOOP#${data.loopId}`,
        ':start': `SHARE#${data.startDate}`,
        ':end': `SHARE#${data.endDate}`,
      };
    } else {
      throw new ValidationError('loopId is required for K-factor calculation');
    }

    // Get shares in date range
    const sharesResult = await docClient.send(new QueryCommand(queryParams));
    const shares = sharesResult.Items || [];

    // Get conversions in date range
    const conversionsParams = {
      ...queryParams,
      ExpressionAttributeValues: {
        ':pk': `LOOP#${data.loopId}`,
        ':start': `CONVERSION#${data.startDate}`,
        ':end': `CONVERSION#${data.endDate}`,
      },
    };
    conversionsParams.KeyConditionExpression = 'GSI1PK = :pk AND GSI1SK BETWEEN :start AND :end';

    // Use GSI2 for conversions
    conversionsParams.IndexName = 'GSI2';
    conversionsParams.KeyConditionExpression = 'GSI2PK = :pk AND GSI2SK BETWEEN :start AND :end';

    const conversionsResult = await docClient.send(new QueryCommand(conversionsParams));
    const conversions = conversionsResult.Items || [];

    // Get unique sharers count
    const uniqueSharers = new Set(shares.map((s) => s.userId)).size;

    // Calculate metrics
    const metrics = calculateViralMetrics(
      shares.length,
      conversions.length,
      uniqueSharers
    );

    // Calculate time series if requested
    const timeSeries: {
      period: string;
      shares: number;
      conversions: number;
      kFactor: number;
    }[] = [];

    if (data.granularity === 'daily') {
      const start = new Date(data.startDate);
      const end = new Date(data.endDate);

      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const dayStart = d.toISOString().split('T')[0];
        const dayEnd = new Date(d);
        dayEnd.setDate(dayEnd.getDate() + 1);
        const dayEndStr = dayEnd.toISOString().split('T')[0];

        const dayShares = shares.filter((s) => {
          const created = s.createdAt as string;
          return dayStart && dayEndStr && created >= dayStart && created < dayEndStr;
        });

        const dayConversions = conversions.filter((c) => {
          const created = c.createdAt as string;
          return dayStart && dayEndStr && created >= dayStart && created < dayEndStr;
        });

        const dayUniqueSharers = new Set(dayShares.map((s) => s.userId)).size;
        const dayMetrics = calculateViralMetrics(
          dayShares.length,
          dayConversions.length,
          dayUniqueSharers
        );

        timeSeries.push({
          period: dayStart ?? '',
          shares: dayShares.length,
          conversions: dayConversions.length,
          kFactor: dayMetrics.kFactor,
        });
      }
    }

    // Publish K-factor to CloudWatch
    if (data.loopId) {
      await publishMetricToCloudWatch('KFactor', metrics.kFactor, [
        { Name: 'LoopId', Value: data.loopId },
      ]);
    }

    logger.info('K-factor calculated', {
      loopId: data.loopId,
      kFactor: metrics.kFactor,
      shares: shares.length,
      conversions: conversions.length,
    });

    res.json({
      success: true,
      data: {
        loopId: data.loopId,
        period: {
          start: data.startDate,
          end: data.endDate,
        },
        metrics: {
          ...metrics,
          totalShares: shares.length,
          totalConversions: conversions.length,
          uniqueSharers,
        },
        timeSeries: timeSeries.length > 0 ? timeSeries : undefined,
        interpretation: {
          isViral: metrics.kFactor >= 1,
          growthPotential:
            metrics.kFactor >= 1
              ? 'exponential'
              : metrics.kFactor >= 0.5
              ? 'sustainable'
              : metrics.kFactor >= 0.2
              ? 'moderate'
              : 'low',
          recommendation:
            metrics.kFactor < 0.5
              ? 'Focus on increasing invite rate or conversion rate'
              : metrics.kFactor < 1
              ? 'Close to viral threshold - optimize funnel'
              : 'Viral growth achieved - scale channels',
        },
      },
    });
  })
);

// Get user's viral activity
router.get(
  '/users/:userId/activity',
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;
    const { limit = '50' } = req.query;

    // Get user's shares
    const sharesResult = await docClient.send(
      new QueryCommand({
        TableName: VIRAL_TABLE,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
        },
        Limit: parseInt(limit as string, 10),
        ScanIndexForward: false,
      })
    );

    const shares = sharesResult.Items || [];

    // Calculate user's viral impact
    const totalShares = shares.length;
    const totalConversions = shares.reduce(
      (sum, share) => sum + ((share.conversions as number) || 0),
      0
    );
    const conversionRate = totalShares > 0 ? totalConversions / totalShares : 0;

    res.json({
      success: true,
      data: {
        userId,
        summary: {
          totalShares,
          totalConversions,
          conversionRate: Math.round(conversionRate * 10000) / 10000,
          averageConversionsPerShare:
            totalShares > 0
              ? Math.round((totalConversions / totalShares) * 100) / 100
              : 0,
        },
        shares: shares.map((share) => ({
          shareId: share.shareId,
          loopId: share.loopId,
          channel: share.channel,
          shareType: share.shareType,
          conversions: share.conversions || 0,
          clicks: share.clicks || 0,
          createdAt: share.createdAt,
        })),
      },
    });
  })
);

// Get viral loop analytics
router.get(
  '/loops/:loopId/analytics',
  asyncHandler(async (req: Request, res: Response) => {
    const { loopId } = req.params;
    const { startDate, endDate } = req.query;

    // Get loop metadata
    const loopResult = await docClient.send(
      new GetCommand({
        TableName: VIRAL_TABLE,
        Key: {
          PK: `LOOP#${loopId}`,
          SK: 'METADATA',
        },
      })
    );

    if (!loopResult.Item) {
      throw new NotFoundError('Viral loop', loopId);
    }

    const loop = loopResult.Item;

    // Get shares
    const sharesResult = await docClient.send(
      new QueryCommand({
        TableName: VIRAL_TABLE,
        IndexName: 'GSI1',
        KeyConditionExpression: startDate && endDate
          ? 'GSI1PK = :pk AND GSI1SK BETWEEN :start AND :end'
          : 'GSI1PK = :pk AND begins_with(GSI1SK, :prefix)',
        ExpressionAttributeValues: startDate && endDate
          ? {
              ':pk': `LOOP#${loopId}`,
              ':start': `SHARE#${startDate}`,
              ':end': `SHARE#${endDate}`,
            }
          : {
              ':pk': `LOOP#${loopId}`,
              ':prefix': 'SHARE#',
            },
      })
    );

    const shares = sharesResult.Items || [];

    // Calculate channel breakdown
    const channelBreakdown = shares.reduce((acc, share) => {
      const channel = share.channel as string;
      if (!acc[channel]) {
        acc[channel] = { shares: 0, conversions: 0 };
      }
      acc[channel].shares += 1;
      acc[channel].conversions += (share.conversions as number) || 0;
      return acc;
    }, {} as Record<string, { shares: number; conversions: number }>);

    // Calculate unique sharers
    const uniqueSharers = new Set(shares.map((s) => s.userId)).size;
    const totalConversions = shares.reduce(
      (sum, s) => sum + ((s.conversions as number) || 0),
      0
    );

    const metrics = calculateViralMetrics(shares.length, totalConversions, uniqueSharers);

    res.json({
      success: true,
      data: {
        loopId,
        name: loop.name,
        type: loop.type,
        status: loop.status,
        analytics: {
          ...metrics,
          totalShares: shares.length,
          totalConversions,
          uniqueSharers,
        },
        channelBreakdown: Object.entries(channelBreakdown).map(([channel, data]) => ({
          channel,
          shares: data.shares,
          conversions: data.conversions,
          conversionRate:
            data.shares > 0
              ? Math.round((data.conversions / data.shares) * 10000) / 10000
              : 0,
        })),
        topSharers: shares
          .reduce((acc, share) => {
            const userId = share.userId as string;
            const existing = acc.find((u: { userId: string; shares: number; conversions: number }) => u.userId === userId);
            if (existing) {
              existing.shares += 1;
              existing.conversions += (share.conversions as number) || 0;
            } else {
              acc.push({
                userId,
                shares: 1,
                conversions: (share.conversions as number) || 0,
              });
            }
            return acc;
          }, [] as { userId: string; shares: number; conversions: number }[])
          .sort((a: { userId: string; shares: number; conversions: number }, b: { userId: string; shares: number; conversions: number }) => b.conversions - a.conversions)
          .slice(0, 10),
      },
    });
  })
);

export default router;
