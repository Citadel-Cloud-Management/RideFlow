import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  CloudWatchClient,
  PutMetricDataCommand,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION || 'us-east-1' });

const ANALYTICS_TABLE = process.env.ANALYTICS_TABLE || 'social-analytics';
const POSTS_TABLE = process.env.POSTS_TABLE || 'social-posts';

const Platform = z.enum(['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok']);
const MetricType = z.enum([
  'impressions',
  'reach',
  'engagement',
  'clicks',
  'shares',
  'comments',
  'likes',
  'saves',
  'views',
  'followers',
]);

const DateRangeSchema = z.object({
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

const RecordMetricSchema = z.object({
  postId: z.string().uuid().optional(),
  platform: Platform,
  metricType: MetricType,
  value: z.number().min(0),
  timestamp: z.string().datetime().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const BatchRecordMetricsSchema = z.object({
  metrics: z.array(RecordMetricSchema).min(1).max(100),
});

const GetMetricsQuerySchema = z.object({
  platform: Platform.optional(),
  metricType: MetricType.optional(),
  postId: z.string().uuid().optional(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  granularity: z.enum(['hour', 'day', 'week', 'month']).default('day'),
});

interface AnalyticsRecord {
  recordId: string;
  organizationId: string;
  postId?: string;
  platform: string;
  metricType: string;
  value: number;
  timestamp: string;
  dateKey: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface AggregatedMetric {
  platform: string;
  metricType: string;
  total: number;
  average: number;
  min: number;
  max: number;
  dataPoints: number;
}

// Record a single metric
router.post(
  '/metrics',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = RecordMetricSchema.parse(req.body);

    const recordId = uuidv4();
    const timestamp = validatedData.timestamp || new Date().toISOString();
    const dateKey = timestamp.split('T')[0] ?? '';

    const record: AnalyticsRecord = {
      recordId,
      organizationId,
      postId: validatedData.postId,
      platform: validatedData.platform,
      metricType: validatedData.metricType,
      value: validatedData.value,
      timestamp,
      dateKey: dateKey || '',
      metadata: validatedData.metadata || {},
      createdAt: new Date().toISOString(),
    };

    await docClient.send(
      new PutCommand({
        TableName: ANALYTICS_TABLE,
        Item: record,
      })
    );

    // Also publish to CloudWatch for monitoring
    await cloudWatchClient.send(
      new PutMetricDataCommand({
        Namespace: 'SocialService/Analytics',
        MetricData: [
          {
            MetricName: validatedData.metricType,
            Dimensions: [
              { Name: 'OrganizationId', Value: organizationId },
              { Name: 'Platform', Value: validatedData.platform },
            ],
            Value: validatedData.value,
            Timestamp: new Date(timestamp),
            Unit: 'Count',
          },
        ],
      })
    );

    logger.info('Metric recorded', {
      recordId,
      platform: validatedData.platform,
      metricType: validatedData.metricType,
      organizationId,
    });

    res.status(201).json({
      success: true,
      data: record,
    });
  })
);

// Batch record metrics
router.post(
  '/metrics/batch',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = BatchRecordMetricsSchema.parse(req.body);

    const records: AnalyticsRecord[] = validatedData.metrics.map((metric) => {
      const timestamp = metric.timestamp || new Date().toISOString();
      const dateKey = timestamp.split('T')[0] ?? '';
      return {
        recordId: uuidv4(),
        organizationId,
        postId: metric.postId,
        platform: metric.platform,
        metricType: metric.metricType,
        value: metric.value,
        timestamp,
        dateKey: dateKey || '',
        metadata: metric.metadata || {},
        createdAt: new Date().toISOString(),
      };
    });

    // Batch write to DynamoDB (max 25 items per batch)
    const batches = [];
    for (let i = 0; i < records.length; i += 25) {
      batches.push(records.slice(i, i + 25));
    }

    for (const batch of batches) {
      await docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [ANALYTICS_TABLE]: batch.map((record) => ({
              PutRequest: { Item: record },
            })),
          },
        })
      );
    }

    logger.info('Batch metrics recorded', {
      count: records.length,
      organizationId,
    });

    res.status(201).json({
      success: true,
      data: {
        recorded: records.length,
        recordIds: records.map((r) => r.recordId),
      },
    });
  })
);

// Get metrics with aggregation
router.get(
  '/metrics',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const query = GetMetricsQuerySchema.parse(req.query);

    let keyConditionExpression = 'organizationId = :orgId AND #timestamp BETWEEN :start AND :end';
    const expressionValues: Record<string, unknown> = {
      ':orgId': organizationId,
      ':start': query.startDate,
      ':end': query.endDate,
    };
    const expressionNames: Record<string, string> = {
      '#timestamp': 'timestamp',
    };

    let filterExpression: string | undefined;
    const filterParts: string[] = [];

    if (query.platform) {
      filterParts.push('platform = :platform');
      expressionValues[':platform'] = query.platform;
    }

    if (query.metricType) {
      filterParts.push('metricType = :metricType');
      expressionValues[':metricType'] = query.metricType;
    }

    if (query.postId) {
      filterParts.push('postId = :postId');
      expressionValues[':postId'] = query.postId;
    }

    if (filterParts.length > 0) {
      filterExpression = filterParts.join(' AND ');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression: keyConditionExpression,
        FilterExpression: filterExpression,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: expressionNames,
      })
    );

    // Aggregate metrics
    const aggregations = aggregateMetrics(result.Items || [], query.granularity);

    res.json({
      success: true,
      data: {
        startDate: query.startDate,
        endDate: query.endDate,
        granularity: query.granularity,
        aggregations,
        rawCount: result.Items?.length || 0,
      },
    });
  })
);

// Get engagement metrics for a specific post
router.get(
  '/posts/:postId',
  asyncHandler(async (req: Request, res: Response) => {
    const { postId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'postId-timestamp-index',
        KeyConditionExpression: 'postId = :postId',
        FilterExpression: 'organizationId = :orgId',
        ExpressionAttributeValues: {
          ':postId': postId,
          ':orgId': organizationId,
        },
      })
    );

    if (!result.Items || result.Items.length === 0) {
      throw new NotFoundError('Analytics for post');
    }

    // Group by metric type
    const metricsByType: Record<string, number[]> = {};
    result.Items.forEach((item) => {
      const metricType = item.metricType as string;
      if (!metricsByType[metricType]) {
        metricsByType[metricType] = [];
      }
      metricsByType[metricType]?.push(item.value as number);
    });

    const summary: Record<string, { total: number; average: number; latest: number }> = {};
    Object.entries(metricsByType).forEach(([metricType, values]) => {
      const total = values.reduce((sum, v) => sum + v, 0);
      summary[metricType] = {
        total,
        average: total / values.length,
        latest: values[values.length - 1] || 0,
      };
    });

    res.json({
      success: true,
      data: {
        postId,
        summary,
        dataPoints: result.Items.length,
      },
    });
  })
);

// Get platform overview
router.get(
  '/platforms/:platform',
  asyncHandler(async (req: Request, res: Response) => {
    const { platform } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validPlatforms = ['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok'];
    if (!platform || !validPlatforms.includes(platform)) {
      throw new ValidationError('Invalid platform');
    }

    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

    const result = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression:
          'organizationId = :orgId AND #timestamp BETWEEN :start AND :end',
        FilterExpression: 'platform = :platform',
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':platform': platform,
          ':start': startDate.toISOString(),
          ':end': endDate.toISOString(),
        },
      })
    );

    // Calculate platform-specific metrics
    const metricTotals: Record<string, number> = {};
    const dailyData: Record<string, Record<string, number>> = {};

    (result.Items || []).forEach((item) => {
      const metricType = item.metricType as string;
      const dateKey = item.dateKey as string;
      const value = item.value as number;

      // Aggregate totals
      metricTotals[metricType] = (metricTotals[metricType] ?? 0) + value;

      // Aggregate daily
      if (!dailyData[dateKey]) {
        dailyData[dateKey] = {};
      }
      const dayData = dailyData[dateKey];
      if (dayData) {
        dayData[metricType] = (dayData[metricType] ?? 0) + value;
      }
    });

    // Calculate engagement rate
    const impressions = metricTotals['impressions'] || 0;
    const engagements =
      (metricTotals['likes'] || 0) +
      (metricTotals['comments'] || 0) +
      (metricTotals['shares'] || 0);
    const engagementRate = impressions > 0 ? (engagements / impressions) * 100 : 0;

    res.json({
      success: true,
      data: {
        platform,
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        totals: metricTotals,
        engagementRate: engagementRate.toFixed(2) + '%',
        dailyBreakdown: dailyData,
        dataPoints: result.Items?.length || 0,
      },
    });
  })
);

// Get dashboard summary
router.get(
  '/dashboard',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    const previousStartDate = new Date(startDate.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Get current period data
    const currentResult = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression:
          'organizationId = :orgId AND #timestamp BETWEEN :start AND :end',
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': startDate.toISOString(),
          ':end': endDate.toISOString(),
        },
      })
    );

    // Get previous period data for comparison
    const previousResult = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression:
          'organizationId = :orgId AND #timestamp BETWEEN :start AND :end',
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': previousStartDate.toISOString(),
          ':end': startDate.toISOString(),
        },
      })
    );

    const currentMetrics = calculateSummary(currentResult.Items || []);
    const previousMetrics = calculateSummary(previousResult.Items || []);

    // Calculate changes
    const changes: Record<string, { value: number; change: number; changePercent: string }> = {};
    Object.keys(currentMetrics).forEach((metric) => {
      const current = currentMetrics[metric] || 0;
      const previous = previousMetrics[metric] || 0;
      const change = current - previous;
      const changePercent = previous > 0 ? ((change / previous) * 100).toFixed(1) : '0';

      changes[metric] = {
        value: current,
        change,
        changePercent: `${change >= 0 ? '+' : ''}${changePercent}%`,
      };
    });

    // Get platform breakdown
    const platformBreakdown: Record<string, Record<string, number>> = {};
    (currentResult.Items || []).forEach((item) => {
      const platform = item.platform as string;
      const metricType = item.metricType as string;
      const value = item.value as number;

      if (!platformBreakdown[platform]) {
        platformBreakdown[platform] = {};
      }
      const platformData = platformBreakdown[platform];
      if (platformData) {
        platformData[metricType] = (platformData[metricType] ?? 0) + value;
      }
    });

    res.json({
      success: true,
      data: {
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        summary: changes,
        platformBreakdown,
        topPerforming: getTopPerforming(currentResult.Items || []),
      },
    });
  })
);

// Get reach metrics
router.get(
  '/reach',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { startDate, endDate } = DateRangeSchema.parse(req.query);

    const result = await docClient.send(
      new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression:
          'organizationId = :orgId AND #timestamp BETWEEN :start AND :end',
        FilterExpression: 'metricType IN (:reach, :impressions)',
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':start': startDate,
          ':end': endDate,
          ':reach': 'reach',
          ':impressions': 'impressions',
        },
      })
    );

    const reachByPlatform: Record<string, { reach: number; impressions: number }> = {};
    const dailyReach: Record<string, number> = {};

    (result.Items || []).forEach((item) => {
      const platform = item.platform as string;
      const metricType = item.metricType as string;
      const dateKey = item.dateKey as string;
      const value = item.value as number;

      if (!reachByPlatform[platform]) {
        reachByPlatform[platform] = { reach: 0, impressions: 0 };
      }
      const platformData = reachByPlatform[platform];
      if (platformData) {
        if (metricType === 'reach') {
          platformData.reach += value;
        } else {
          platformData.impressions += value;
        }
      }

      if (metricType === 'reach') {
        dailyReach[dateKey] = (dailyReach[dateKey] ?? 0) + value;
      }
    });

    const totalReach = Object.values(reachByPlatform).reduce((sum, p) => sum + p.reach, 0);
    const totalImpressions = Object.values(reachByPlatform).reduce(
      (sum, p) => sum + p.impressions,
      0
    );

    res.json({
      success: true,
      data: {
        period: { startDate, endDate },
        totals: {
          reach: totalReach,
          impressions: totalImpressions,
          frequency: totalReach > 0 ? (totalImpressions / totalReach).toFixed(2) : '0',
        },
        byPlatform: reachByPlatform,
        dailyTrend: dailyReach,
      },
    });
  })
);

// Helper function to aggregate metrics
function aggregateMetrics(
  items: Record<string, unknown>[],
  granularity: string
): Record<string, AggregatedMetric[]> {
  const grouped: Record<string, Record<string, number[]>> = {};

  items.forEach((item) => {
    const key = `${item.platform}-${item.metricType}`;
    if (!grouped[key]) {
      grouped[key] = {};
    }

    let timeKey: string;
    const timestamp = new Date(item.timestamp as string);

    switch (granularity) {
      case 'hour':
        timeKey = `${(item.dateKey as string)}T${timestamp.getHours().toString().padStart(2, '0')}:00`;
        break;
      case 'week': {
        const weekStart = new Date(timestamp);
        weekStart.setDate(timestamp.getDate() - timestamp.getDay());
        timeKey = weekStart.toISOString().split('T')[0] ?? '';
        break;
      }
      case 'month':
        timeKey = (item.dateKey as string).substring(0, 7);
        break;
      default:
        timeKey = item.dateKey as string;
    }

    const keyGroup = grouped[key];
    if (keyGroup) {
      if (!keyGroup[timeKey]) {
        keyGroup[timeKey] = [];
      }
      keyGroup[timeKey]?.push(item.value as number);
    }
  });

  const result: Record<string, AggregatedMetric[]> = {};

  Object.entries(grouped).forEach(([key, timeData]) => {
    const keyParts = key.split('-');
    const platform = keyParts[0] ?? '';
    const metricType = keyParts[1] ?? '';
    if (!result[platform]) {
      result[platform] = [];
    }

    Object.entries(timeData).forEach(([_timeKey, values]) => {
      const total = values.reduce((sum, v) => sum + v, 0);
      result[platform]?.push({
        platform,
        metricType,
        total,
        average: total / values.length,
        min: Math.min(...values),
        max: Math.max(...values),
        dataPoints: values.length,
      });
    });
  });

  return result;
}

// Helper function to calculate summary
function calculateSummary(items: Record<string, unknown>[]): Record<string, number> {
  const summary: Record<string, number> = {};

  items.forEach((item) => {
    const metricType = item.metricType as string;
    const value = item.value as number;
    summary[metricType] = (summary[metricType] ?? 0) + value;
  });

  return summary;
}

// Helper function to get top performing posts
function getTopPerforming(
  items: Record<string, unknown>[]
): Array<{ postId: string; totalEngagement: number }> {
  const postEngagement: Record<string, number> = {};

  items.forEach((item) => {
    if (!item.postId) return;
    const postId = item.postId as string;
    const metricType = item.metricType as string;
    const value = item.value as number;

    if (['likes', 'comments', 'shares', 'engagement'].includes(metricType)) {
      postEngagement[postId] = (postEngagement[postId] ?? 0) + value;
    }
  });

  return Object.entries(postEngagement)
    .map(([postId, totalEngagement]) => ({ postId, totalEngagement }))
    .sort((a, b) => b.totalEngagement - a.totalEngagement)
    .slice(0, 10);
}

export default router;
