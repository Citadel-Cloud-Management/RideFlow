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
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const HASHTAGS_TABLE = process.env.HASHTAGS_TABLE || 'social-hashtags';
const HASHTAG_METRICS_TABLE = process.env.HASHTAG_METRICS_TABLE || 'social-hashtag-metrics';
const HASHTAG_GROUPS_TABLE = process.env.HASHTAG_GROUPS_TABLE || 'social-hashtag-groups';

const Platform = z.enum(['twitter', 'facebook', 'instagram', 'linkedin', 'tiktok']);

const CreateHashtagSchema = z.object({
  tag: z.string().min(1).max(100).transform((val) => val.startsWith('#') ? val : `#${val}`),
  platforms: z.array(Platform).optional(),
  category: z.string().max(50).optional(),
  description: z.string().max(500).optional(),
  isTracked: z.boolean().default(true),
});

const UpdateHashtagSchema = z.object({
  platforms: z.array(Platform).optional(),
  category: z.string().max(50).optional(),
  description: z.string().max(500).optional(),
  isTracked: z.boolean().optional(),
});

const RecordHashtagMetricSchema = z.object({
  tag: z.string().min(1).max(100),
  platform: Platform,
  postCount: z.number().min(0).optional(),
  reach: z.number().min(0).optional(),
  engagement: z.number().min(0).optional(),
  trendingScore: z.number().min(0).max(100).optional(),
  timestamp: z.string().datetime().optional(),
});

const CreateHashtagGroupSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  hashtags: z.array(z.string().min(1).max(100)).min(1).max(50),
  category: z.string().max(50).optional(),
});

const SearchHashtagsSchema = z.object({
  query: z.string().min(1).max(100),
  platform: Platform.optional(),
  category: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
});

const HashtagSuggestionsSchema = z.object({
  content: z.string().min(1).max(5000),
  platform: Platform,
  count: z.coerce.number().min(1).max(30).default(10),
});

interface Hashtag {
  hashtagId: string;
  organizationId: string;
  tag: string;
  tagLower: string;
  platforms: string[];
  category?: string;
  description?: string;
  isTracked: boolean;
  usageCount: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface HashtagMetric {
  metricId: string;
  organizationId: string;
  tag: string;
  platform: string;
  postCount: number;
  reach: number;
  engagement: number;
  trendingScore: number;
  dateKey: string;
  timestamp: string;
  createdAt: string;
}

interface HashtagGroup {
  groupId: string;
  organizationId: string;
  name: string;
  description?: string;
  hashtags: string[];
  category?: string;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

// Create or track a hashtag
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = CreateHashtagSchema.parse(req.body);

    const hashtagId = uuidv4();
    const now = new Date().toISOString();

    const hashtag: Hashtag = {
      hashtagId,
      organizationId,
      tag: validatedData.tag,
      tagLower: validatedData.tag.toLowerCase(),
      platforms: validatedData.platforms || [],
      category: validatedData.category,
      description: validatedData.description,
      isTracked: validatedData.isTracked,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: HASHTAGS_TABLE,
        Item: hashtag,
        ConditionExpression: 'attribute_not_exists(hashtagId)',
      })
    );

    logger.info('Hashtag created', { hashtagId, tag: validatedData.tag, organizationId });

    res.status(201).json({
      success: true,
      data: hashtag,
    });
  })
);

// Get a hashtag by ID
router.get(
  '/:hashtagId',
  asyncHandler(async (req: Request, res: Response) => {
    const { hashtagId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: HASHTAGS_TABLE,
        Key: { hashtagId, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Hashtag');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// List tracked hashtags
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { category, tracked } = req.query;

    let filterExpression: string | undefined;
    const expressionValues: Record<string, unknown> = {
      ':orgId': organizationId,
    };
    const filterParts: string[] = [];

    if (category) {
      filterParts.push('category = :category');
      expressionValues[':category'] = category;
    }

    if (tracked !== undefined) {
      filterParts.push('isTracked = :tracked');
      expressionValues[':tracked'] = tracked === 'true';
    }

    if (filterParts.length > 0) {
      filterExpression = filterParts.join(' AND ');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: HASHTAGS_TABLE,
        IndexName: 'organizationId-usageCount-index',
        KeyConditionExpression: 'organizationId = :orgId',
        FilterExpression: filterExpression,
        ExpressionAttributeValues: expressionValues,
        ScanIndexForward: false,
      })
    );

    res.json({
      success: true,
      data: {
        hashtags: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Update a hashtag
router.put(
  '/:hashtagId',
  asyncHandler(async (req: Request, res: Response) => {
    const { hashtagId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = UpdateHashtagSchema.parse(req.body);

    const existing = await docClient.send(
      new GetCommand({
        TableName: HASHTAGS_TABLE,
        Key: { hashtagId, organizationId },
      })
    );

    if (!existing.Item) {
      throw new NotFoundError('Hashtag');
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
        TableName: HASHTAGS_TABLE,
        Key: { hashtagId, organizationId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeValues: expressionValues,
        ExpressionAttributeNames: expressionNames,
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Hashtag updated', { hashtagId, organizationId });

    res.json({
      success: true,
      data: result.Attributes,
    });
  })
);

// Delete a hashtag
router.delete(
  '/:hashtagId',
  asyncHandler(async (req: Request, res: Response) => {
    const { hashtagId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    await docClient.send(
      new DeleteCommand({
        TableName: HASHTAGS_TABLE,
        Key: { hashtagId, organizationId },
      })
    );

    logger.info('Hashtag deleted', { hashtagId, organizationId });

    res.json({
      success: true,
      message: 'Hashtag deleted successfully',
    });
  })
);

// Search hashtags
router.get(
  '/search',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const query = SearchHashtagsSchema.parse(req.query);

    const searchTerm = query.query.toLowerCase();

    const result = await docClient.send(
      new QueryCommand({
        TableName: HASHTAGS_TABLE,
        IndexName: 'organizationId-tagLower-index',
        KeyConditionExpression: 'organizationId = :orgId AND begins_with(tagLower, :search)',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':search': searchTerm.startsWith('#') ? searchTerm : `#${searchTerm}`,
        },
        Limit: query.limit,
      })
    );

    res.json({
      success: true,
      data: {
        hashtags: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Record hashtag metrics
router.post(
  '/metrics',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = RecordHashtagMetricSchema.parse(req.body);

    const metricId = uuidv4();
    const timestamp = validatedData.timestamp || new Date().toISOString();
    const dateKey = timestamp.split('T')[0] ?? '';

    const metric: HashtagMetric = {
      metricId,
      organizationId,
      tag: validatedData.tag.startsWith('#') ? validatedData.tag : `#${validatedData.tag}`,
      platform: validatedData.platform,
      postCount: validatedData.postCount || 0,
      reach: validatedData.reach || 0,
      engagement: validatedData.engagement || 0,
      trendingScore: validatedData.trendingScore || 0,
      dateKey: dateKey || '',
      timestamp,
      createdAt: new Date().toISOString(),
    };

    await docClient.send(
      new PutCommand({
        TableName: HASHTAG_METRICS_TABLE,
        Item: metric,
      })
    );

    logger.info('Hashtag metric recorded', { metricId, tag: metric.tag, organizationId });

    res.status(201).json({
      success: true,
      data: metric,
    });
  })
);

// Get hashtag performance
router.get(
  '/:hashtagId/performance',
  asyncHandler(async (req: Request, res: Response) => {
    const { hashtagId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { days = '30' } = req.query;

    // Get hashtag details
    const hashtagResult = await docClient.send(
      new GetCommand({
        TableName: HASHTAGS_TABLE,
        Key: { hashtagId, organizationId },
      })
    );

    if (!hashtagResult.Item) {
      throw new NotFoundError('Hashtag');
    }

    const hashtag = hashtagResult.Item as Hashtag;
    const daysNum = parseInt(days as string, 10);
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - daysNum * 24 * 60 * 60 * 1000);

    // Get metrics
    const metricsResult = await docClient.send(
      new QueryCommand({
        TableName: HASHTAG_METRICS_TABLE,
        IndexName: 'tag-timestamp-index',
        KeyConditionExpression: 'tag = :tag AND #timestamp BETWEEN :start AND :end',
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: {
          ':tag': hashtag.tag,
          ':start': startDate.toISOString(),
          ':end': endDate.toISOString(),
        },
      })
    );

    const metrics = metricsResult.Items || [];

    // Aggregate by platform
    const byPlatform: Record<string, { postCount: number; reach: number; engagement: number; avgTrendingScore: number }> = {};
    const dailyTrend: Record<string, { postCount: number; reach: number; engagement: number }> = {};

    metrics.forEach((metric) => {
      const platform = metric.platform as string;
      const dateKey = metric.dateKey as string;
      const postCount = metric.postCount as number;
      const reach = metric.reach as number;
      const engagement = metric.engagement as number;

      // By platform
      if (!byPlatform[platform]) {
        byPlatform[platform] = { postCount: 0, reach: 0, engagement: 0, avgTrendingScore: 0 };
      }
      const platformData = byPlatform[platform];
      if (platformData) {
        platformData.postCount += postCount;
        platformData.reach += reach;
        platformData.engagement += engagement;
      }

      // Daily trend
      if (!dailyTrend[dateKey]) {
        dailyTrend[dateKey] = { postCount: 0, reach: 0, engagement: 0 };
      }
      const dayData = dailyTrend[dateKey];
      if (dayData) {
        dayData.postCount += postCount;
        dayData.reach += reach;
        dayData.engagement += engagement;
      }
    });

    // Calculate totals
    const totals = {
      postCount: 0,
      reach: 0,
      engagement: 0,
      avgEngagementRate: 0,
    };

    Object.values(byPlatform).forEach((p) => {
      totals.postCount += p.postCount;
      totals.reach += p.reach;
      totals.engagement += p.engagement;
    });

    totals.avgEngagementRate = totals.reach > 0 ? (totals.engagement / totals.reach) * 100 : 0;

    res.json({
      success: true,
      data: {
        hashtag: hashtag.tag,
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          days: daysNum,
        },
        totals,
        byPlatform,
        dailyTrend,
      },
    });
  })
);

// Get trending hashtags
router.get(
  '/trending',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { platform, limit = '20' } = req.query;

    const limitNum = parseInt(limit as string, 10);
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

    let filterExpression: string | undefined;
    const expressionValues: Record<string, unknown> = {
      ':orgId': organizationId,
      ':start': startDate.toISOString(),
      ':end': endDate.toISOString(),
    };

    if (platform) {
      filterExpression = 'platform = :platform';
      expressionValues[':platform'] = platform;
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: HASHTAG_METRICS_TABLE,
        IndexName: 'organizationId-timestamp-index',
        KeyConditionExpression:
          'organizationId = :orgId AND #timestamp BETWEEN :start AND :end',
        FilterExpression: filterExpression,
        ExpressionAttributeNames: {
          '#timestamp': 'timestamp',
        },
        ExpressionAttributeValues: expressionValues,
      })
    );

    // Aggregate by hashtag
    const hashtagScores: Record<string, { tag: string; score: number; postCount: number; engagement: number }> = {};

    (result.Items || []).forEach((metric) => {
      const tag = metric.tag as string;
      const trendingScore = metric.trendingScore as number;
      const postCount = metric.postCount as number;
      const engagement = metric.engagement as number;

      if (!hashtagScores[tag]) {
        hashtagScores[tag] = {
          tag,
          score: 0,
          postCount: 0,
          engagement: 0,
        };
      }
      const tagData = hashtagScores[tag];
      if (tagData) {
        tagData.score += trendingScore;
        tagData.postCount += postCount;
        tagData.engagement += engagement;
      }
    });

    // Sort by score and return top N
    const trending = Object.values(hashtagScores)
      .sort((a, b) => b.score - a.score)
      .slice(0, limitNum);

    res.json({
      success: true,
      data: {
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        platform: platform || 'all',
        trending,
      },
    });
  })
);

// Get hashtag suggestions based on content
router.post(
  '/suggestions',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';
    const { content, platform, count } = HashtagSuggestionsSchema.parse(req.body);

    // Extract words from content for matching
    const words = content.toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter((word) => word.length > 3);

    // Get organization's tracked hashtags
    const hashtagsResult = await docClient.send(
      new QueryCommand({
        TableName: HASHTAGS_TABLE,
        IndexName: 'organizationId-usageCount-index',
        KeyConditionExpression: 'organizationId = :orgId',
        FilterExpression: 'isTracked = :tracked',
        ExpressionAttributeValues: {
          ':orgId': organizationId,
          ':tracked': true,
        },
        ScanIndexForward: false,
        Limit: 100,
      })
    );

    const hashtags = (hashtagsResult.Items || []) as Hashtag[];

    // Score hashtags based on relevance
    const scoredHashtags = hashtags.map((hashtag) => {
      let score = 0;
      const tagWords = hashtag.tag.toLowerCase().replace('#', '').split(/[_-]/);

      // Match against content words
      tagWords.forEach((tagWord: string) => {
        if (words.some((w) => w.includes(tagWord) || tagWord.includes(w))) {
          score += 10;
        }
      });

      // Bonus for platform match
      if (hashtag.platforms && hashtag.platforms.includes(platform)) {
        score += 5;
      }

      // Bonus for usage
      score += Math.min(hashtag.usageCount * 0.1, 5);

      return { ...hashtag, relevanceScore: score };
    });

    // Sort by relevance and return top suggestions
    const suggestions = scoredHashtags
      .filter((h) => h.relevanceScore > 0)
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, count)
      .map((h) => ({
        tag: h.tag,
        category: h.category,
        usageCount: h.usageCount,
        relevanceScore: h.relevanceScore,
      }));

    // Add some popular generic suggestions if not enough matches
    const genericSuggestions = getGenericSuggestions(platform, content);
    const finalSuggestions = [...suggestions];

    if (finalSuggestions.length < count) {
      const remaining = count - finalSuggestions.length;
      finalSuggestions.push(
        ...genericSuggestions.slice(0, remaining).map((tag) => ({
          tag,
          category: 'suggested',
          usageCount: 0,
          relevanceScore: 1,
        }))
      );
    }

    res.json({
      success: true,
      data: {
        suggestions: finalSuggestions,
        platform,
        contentLength: content.length,
      },
    });
  })
);

// Create hashtag group
router.post(
  '/groups',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const validatedData = CreateHashtagGroupSchema.parse(req.body);

    const groupId = uuidv4();
    const now = new Date().toISOString();

    // Normalize hashtags
    const normalizedHashtags = validatedData.hashtags.map((tag) =>
      tag.startsWith('#') ? tag : `#${tag}`
    );

    const group: HashtagGroup = {
      groupId,
      organizationId,
      name: validatedData.name,
      description: validatedData.description,
      hashtags: normalizedHashtags,
      category: validatedData.category,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: HASHTAG_GROUPS_TABLE,
        Item: group,
      })
    );

    logger.info('Hashtag group created', { groupId, organizationId });

    res.status(201).json({
      success: true,
      data: group,
    });
  })
);

// List hashtag groups
router.get(
  '/groups',
  asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new QueryCommand({
        TableName: HASHTAG_GROUPS_TABLE,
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
        groups: result.Items || [],
        count: result.Items?.length || 0,
      },
    });
  })
);

// Get a hashtag group
router.get(
  '/groups/:groupId',
  asyncHandler(async (req: Request, res: Response) => {
    const { groupId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    const result = await docClient.send(
      new GetCommand({
        TableName: HASHTAG_GROUPS_TABLE,
        Key: { groupId, organizationId },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Hashtag group');
    }

    res.json({
      success: true,
      data: result.Item,
    });
  })
);

// Delete a hashtag group
router.delete(
  '/groups/:groupId',
  asyncHandler(async (req: Request, res: Response) => {
    const { groupId } = req.params;
    const organizationId = req.headers['x-organization-id'] as string || 'default';

    await docClient.send(
      new DeleteCommand({
        TableName: HASHTAG_GROUPS_TABLE,
        Key: { groupId, organizationId },
      })
    );

    logger.info('Hashtag group deleted', { groupId, organizationId });

    res.json({
      success: true,
      message: 'Hashtag group deleted successfully',
    });
  })
);

// Helper function for generic hashtag suggestions
function getGenericSuggestions(platform: string, content: string): string[] {
  const platformSuggestions: Record<string, string[]> = {
    twitter: ['#trending', '#viral', '#news', '#breaking', '#mustread'],
    instagram: ['#instagood', '#photooftheday', '#love', '#beautiful', '#happy'],
    facebook: ['#community', '#share', '#support', '#together', '#family'],
    linkedin: ['#business', '#leadership', '#innovation', '#career', '#success'],
    tiktok: ['#fyp', '#foryou', '#viral', '#trending', '#tiktokviral'],
  };

  const contentLower = content.toLowerCase();
  const suggestions: string[] = [];

  // Add platform-specific suggestions
  suggestions.push(...(platformSuggestions[platform] || []));

  // Add content-based generic suggestions
  if (contentLower.includes('tip') || contentLower.includes('advice')) {
    suggestions.push('#tips', '#howto', '#tutorial');
  }
  if (contentLower.includes('new') || contentLower.includes('launch')) {
    suggestions.push('#new', '#launch', '#announcement');
  }
  if (contentLower.includes('sale') || contentLower.includes('discount')) {
    suggestions.push('#sale', '#deal', '#offer');
  }

  return [...new Set(suggestions)];
}

export default router;
