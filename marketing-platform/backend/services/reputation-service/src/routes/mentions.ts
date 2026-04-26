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
} from '@aws-sdk/lib-dynamodb';
import { ComprehendClient, DetectSentimentCommand, LanguageCode } from '@aws-sdk/client-comprehend';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env['AWS_REGION'] || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const comprehendClient = new ComprehendClient({ region: process.env['AWS_REGION'] || 'us-east-1' });

const MENTIONS_TABLE = process.env['MENTIONS_TABLE'] || 'reputation-mentions';

// Schemas
const createMentionSchema = z.object({
  tenantId: z.string().min(1),
  source: z.enum([
    'twitter',
    'facebook',
    'linkedin',
    'reddit',
    'news',
    'blog',
    'forum',
    'review_site',
    'other',
  ]),
  sourceUrl: z.string().url(),
  sourceName: z.string().optional(),
  authorName: z.string().optional(),
  authorHandle: z.string().optional(),
  authorUrl: z.string().url().optional(),
  content: z.string().min(1).max(10000),
  title: z.string().max(500).optional(),
  publishedAt: z.string(),
  reachEstimate: z.number().int().min(0).optional(),
  engagementCount: z.number().int().min(0).optional(),
  keywords: z.array(z.string()).optional(),
  entities: z.array(z.string()).optional(),
  language: z.string().default('en'),
  country: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Analyze sentiment using AWS Comprehend
async function analyzeSentiment(text: string, language: string = 'en'): Promise<{
  sentiment: string;
  scores: { positive: number; negative: number; neutral: number; mixed: number };
}> {
  try {
    const langCode = language.split('-')[0] ?? 'en'; // Convert 'en-US' to 'en'
    const supportedLanguages = ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar', 'hi', 'ja', 'ko', 'zh'];

    if (!supportedLanguages.includes(langCode)) {
      return {
        sentiment: 'NEUTRAL',
        scores: { positive: 0, negative: 0, neutral: 1, mixed: 0 },
      };
    }

    const response = await comprehendClient.send(
      new DetectSentimentCommand({
        Text: text.substring(0, 5000), // Comprehend limit
        LanguageCode: langCode as LanguageCode,
      })
    );

    return {
      sentiment: response.Sentiment || 'NEUTRAL',
      scores: {
        positive: response.SentimentScore?.Positive || 0,
        negative: response.SentimentScore?.Negative || 0,
        neutral: response.SentimentScore?.Neutral || 0,
        mixed: response.SentimentScore?.Mixed || 0,
      },
    };
  } catch (error) {
    logger.error('Sentiment analysis failed', { error });
    return {
      sentiment: 'NEUTRAL',
      scores: { positive: 0, negative: 0, neutral: 1, mixed: 0 },
    };
  }
}

// Create mention (typically from crawler/webhook)
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createMentionSchema.parse(req.body);
    const mentionId = uuidv4();
    const now = new Date().toISOString();

    // Analyze sentiment
    const sentiment = await analyzeSentiment(data.content, data.language);

    const mention = {
      mentionId,
      pk: `TENANT#${data.tenantId}`,
      sk: `MENTION#${data.publishedAt}#${mentionId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `SOURCE#${data.source}#${data.publishedAt}`,
      gsi2pk: `TENANT#${data.tenantId}`,
      gsi2sk: `SENTIMENT#${sentiment.sentiment}#${data.publishedAt}`,
      ...data,
      sentiment: sentiment.sentiment,
      sentimentScores: sentiment.scores,
      status: 'new', // new, reviewed, responded, archived
      isActionable: sentiment.sentiment === 'NEGATIVE' || (data.reachEstimate || 0) > 10000,
      responseStatus: 'none', // none, pending, responded
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: MENTIONS_TABLE,
        Item: mention,
      })
    );

    logger.info('Mention created', {
      mentionId,
      tenantId: data.tenantId,
      source: data.source,
      sentiment: sentiment.sentiment,
    });

    res.status(201).json({
      success: true,
      data: mention,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List mentions
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const source = req.query['source'] as string;
    const sentiment = req.query['sentiment'] as string;
    const status = req.query['status'] as string;
    const startDate = req.query['startDate'] as string;
    const endDate = req.query['endDate'] as string;
    const limit = parseInt(req.query['limit'] as string) || 50;
    const cursor = req.query['cursor'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let params: Record<string, unknown>;

    if (source) {
      params = {
        TableName: MENTIONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :sourcePrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':sourcePrefix': `SOURCE#${source}#`,
        },
        Limit: limit,
        ScanIndexForward: false,
      };
    } else if (sentiment) {
      params = {
        TableName: MENTIONS_TABLE,
        IndexName: 'gsi2',
        KeyConditionExpression: 'gsi2pk = :gsi2pk AND begins_with(gsi2sk, :sentimentPrefix)',
        ExpressionAttributeValues: {
          ':gsi2pk': `TENANT#${tenantId}`,
          ':sentimentPrefix': `SENTIMENT#${sentiment}#`,
        },
        Limit: limit,
        ScanIndexForward: false,
      };
    } else {
      params = {
        TableName: MENTIONS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'MENTION#',
        },
        Limit: limit,
        ScanIndexForward: false,
      };
    }

    const filterExpressions: string[] = [];

    if (status) {
      filterExpressions.push('#status = :status');
      params['ExpressionAttributeNames'] = { ...(params['ExpressionAttributeNames'] as Record<string, string> || {}), '#status': 'status' };
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':status'] = status;
    }

    if (startDate) {
      filterExpressions.push('publishedAt >= :startDate');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':startDate'] = startDate;
    }

    if (endDate) {
      filterExpressions.push('publishedAt <= :endDate');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':endDate'] = endDate;
    }

    if (filterExpressions.length > 0) {
      params['FilterExpression'] = filterExpressions.join(' AND ');
    }

    if (cursor) {
      params['ExclusiveStartKey'] = JSON.parse(Buffer.from(cursor, 'base64').toString());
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

// Get mention by ID
router.get(
  '/:mentionId',
  asyncHandler(async (req: Request, res: Response) => {
    const { mentionId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const publishedAt = req.query['publishedAt'] as string;

    if (!tenantId || !publishedAt) {
      throw new ValidationError('tenantId and publishedAt are required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: MENTIONS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MENTION#${publishedAt}#${mentionId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Mention');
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

// Update mention status
router.patch(
  '/:mentionId/status',
  asyncHandler(async (req: Request, res: Response) => {
    const { mentionId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const publishedAt = req.query['publishedAt'] as string;
    const { status, notes } = req.body;
    const now = new Date().toISOString();

    if (!tenantId || !publishedAt) {
      throw new ValidationError('tenantId and publishedAt are required');
    }

    const validStatuses = ['new', 'reviewed', 'responded', 'archived'];
    if (!validStatuses.includes(status)) {
      throw new ValidationError(`status must be one of: ${validStatuses.join(', ')}`);
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: MENTIONS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `MENTION#${publishedAt}#${mentionId}`,
        },
        UpdateExpression: `
          SET #status = :status,
              #updatedAt = :updatedAt
              ${notes ? ', notes = :notes' : ''}
        `,
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': status,
          ':updatedAt': now,
          ...(notes && { ':notes': notes }),
        },
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Mention status updated', { mentionId, tenantId, status });

    res.json({
      success: true,
      data: result.Attributes,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Get mentions summary/analytics
router.get(
  '/analytics/summary',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '30d';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const result = await docClient.send(
      new QueryCommand({
        TableName: MENTIONS_TABLE,
        KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skStart': `MENTION#${startDate}`,
        },
      })
    );

    const mentions = result.Items || [];

    // Calculate summary statistics
    const summary = {
      totalMentions: mentions.length,
      bySource: {} as Record<string, number>,
      bySentiment: {
        POSITIVE: 0,
        NEGATIVE: 0,
        NEUTRAL: 0,
        MIXED: 0,
      } as Record<string, number>,
      byStatus: {
        new: 0,
        reviewed: 0,
        responded: 0,
        archived: 0,
      } as Record<string, number>,
      actionableCount: 0,
      totalReach: 0,
      totalEngagement: 0,
      averageSentimentScores: {
        positive: 0,
        negative: 0,
        neutral: 0,
        mixed: 0,
      },
    };

    for (const mention of mentions) {
      // By source
      const source = mention['source'] as string;
      summary.bySource[source] = (summary.bySource[source] || 0) + 1;

      // By sentiment
      const sentiment = mention['sentiment'] as string;
      if (summary.bySentiment[sentiment] !== undefined) {
        summary.bySentiment[sentiment]++;
      }

      // By status
      const status = mention['status'] as string;
      if (summary.byStatus[status] !== undefined) {
        summary.byStatus[status]++;
      }

      // Actionable
      if (mention['isActionable']) {
        summary.actionableCount++;
      }

      // Reach and engagement
      summary.totalReach += (mention['reachEstimate'] as number) || 0;
      summary.totalEngagement += (mention['engagementCount'] as number) || 0;

      // Sentiment scores
      const scores = mention['sentimentScores'] as Record<string, number>;
      if (scores) {
        summary.averageSentimentScores.positive += scores['positive'] || 0;
        summary.averageSentimentScores.negative += scores['negative'] || 0;
        summary.averageSentimentScores.neutral += scores['neutral'] || 0;
        summary.averageSentimentScores.mixed += scores['mixed'] || 0;
      }
    }

    // Calculate averages
    if (mentions.length > 0) {
      summary.averageSentimentScores.positive /= mentions.length;
      summary.averageSentimentScores.negative /= mentions.length;
      summary.averageSentimentScores.neutral /= mentions.length;
      summary.averageSentimentScores.mixed /= mentions.length;
    }

    // Calculate sentiment percentages
    const sentimentPercentages = {
      positive: mentions.length > 0 ? Math.round((summary.bySentiment['POSITIVE'] ?? 0 / mentions.length) * 100) : 0,
      negative: mentions.length > 0 ? Math.round((summary.bySentiment['NEGATIVE'] ?? 0 / mentions.length) * 100) : 0,
      neutral: mentions.length > 0 ? Math.round((summary.bySentiment['NEUTRAL'] ?? 0 / mentions.length) * 100) : 0,
      mixed: mentions.length > 0 ? Math.round((summary.bySentiment['MIXED'] ?? 0 / mentions.length) * 100) : 0,
    };

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        startDate,
        endDate: new Date().toISOString(),
        summary,
        sentimentPercentages,
        healthScore: calculateHealthScore(summary),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get mentions trends
router.get(
  '/analytics/trends',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '30d';
    const groupBy = (req.query['groupBy'] as string) || 'day';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    const result = await docClient.send(
      new QueryCommand({
        TableName: MENTIONS_TABLE,
        KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skStart': `MENTION#${startDate}`,
        },
      })
    );

    const mentions = result.Items || [];

    // Group by time bucket
    const buckets: Record<string, {
      count: number;
      positive: number;
      negative: number;
      neutral: number;
      reach: number;
    }> = {};

    for (const mention of mentions) {
      const date = new Date(mention['publishedAt'] as string);
      const key = getBucketKey(date, groupBy as 'day' | 'week' | 'month');

      if (!buckets[key]) {
        buckets[key] = { count: 0, positive: 0, negative: 0, neutral: 0, reach: 0 };
      }

      buckets[key].count++;
      buckets[key].reach += (mention['reachEstimate'] as number) || 0;

      const sentiment = mention['sentiment'] as string;
      if (sentiment === 'POSITIVE') buckets[key].positive++;
      else if (sentiment === 'NEGATIVE') buckets[key].negative++;
      else buckets[key].neutral++;
    }

    const trends = Object.entries(buckets)
      .map(([date, data]) => ({
        date,
        mentionCount: data.count,
        positiveCount: data.positive,
        negativeCount: data.negative,
        neutralCount: data.neutral,
        totalReach: data.reach,
        sentimentRatio: data.count > 0 ? Math.round(((data.positive - data.negative) / data.count) * 100) : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        groupBy,
        trends,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
function parsePeriod(period: string): number {
  const match = period.match(/^(\d+)([dmy])$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000;

  const value = parseInt(match[1] ?? '0');
  const unit = match[2] ?? 'd';

  switch (unit) {
    case 'd': return value * 24 * 60 * 60 * 1000;
    case 'm': return value * 30 * 24 * 60 * 60 * 1000;
    case 'y': return value * 365 * 24 * 60 * 60 * 1000;
    default: return 30 * 24 * 60 * 60 * 1000;
  }
}

function getBucketKey(date: Date, groupBy: 'day' | 'week' | 'month'): string {
  switch (groupBy) {
    case 'day':
      return date.toISOString().split('T')[0] ?? '';
    case 'week':
      const weekStart = new Date(date);
      weekStart.setDate(date.getDate() - date.getDay());
      return weekStart.toISOString().split('T')[0] ?? '';
    case 'month':
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    default:
      return date.toISOString().split('T')[0] ?? '';
  }
}

function calculateHealthScore(summary: {
  totalMentions: number;
  bySentiment: Record<string, number>;
  actionableCount: number;
}): { score: number; rating: string; description: string } {
  if (summary.totalMentions === 0) {
    return { score: 50, rating: 'neutral', description: 'No mentions to analyze' };
  }

  const positiveRatio = (summary.bySentiment['POSITIVE'] ?? 0) / summary.totalMentions;
  const negativeRatio = (summary.bySentiment['NEGATIVE'] ?? 0) / summary.totalMentions;

  // Score from 0-100
  const score = Math.round((positiveRatio - negativeRatio + 1) * 50);

  let rating: string;
  let description: string;

  if (score >= 80) {
    rating = 'excellent';
    description = 'Strong positive brand sentiment';
  } else if (score >= 60) {
    rating = 'good';
    description = 'Generally positive brand perception';
  } else if (score >= 40) {
    rating = 'neutral';
    description = 'Mixed brand sentiment';
  } else if (score >= 20) {
    rating = 'concerning';
    description = 'Negative sentiment needs attention';
  } else {
    rating = 'critical';
    description = 'Significant reputation issues';
  }

  return { score, rating, description };
}

export const mentionRoutes = router;
