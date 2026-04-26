import { Router, Request, Response } from 'express';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { logger } from '../utils/logger';
import { asyncHandler, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env['AWS_REGION'] || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const REVIEWS_TABLE = process.env['REVIEWS_TABLE'] || 'reputation-reviews';
const RATINGS_TABLE = process.env['RATINGS_TABLE'] || 'reputation-ratings';

// Get aggregate ratings
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const productId = req.query['productId'] as string;
    const category = req.query['category'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Try to get cached aggregation first
    const cacheKey = productId || category || tenantId;
    const cachedResult = await docClient.send(
      new GetCommand({
        TableName: RATINGS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `AGGREGATE#${cacheKey}`,
        },
      })
    );

    if (cachedResult.Item && isRecentCache(cachedResult.Item['updatedAt'] as string)) {
      res.json({
        success: true,
        data: cachedResult.Item,
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: new Date().toISOString(),
          cached: true,
        },
      });
      return;
    }

    // Calculate ratings from reviews
    let params: Record<string, unknown>;

    if (productId) {
      params = {
        TableName: REVIEWS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':gsi1pk': `PRODUCT#${productId}`,
          ':status': 'approved',
        },
      };
    } else {
      params = {
        TableName: REVIEWS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'REVIEW#',
          ':status': 'approved',
        },
      };

      if (category) {
        params['FilterExpression'] += ' AND category = :category';
        (params['ExpressionAttributeValues'] as Record<string, unknown>)[':category'] = category;
      }
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const reviews = result.Items || [];

    // Calculate aggregates
    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const sentimentDistribution: Record<string, number> = {
      POSITIVE: 0,
      NEGATIVE: 0,
      NEUTRAL: 0,
      MIXED: 0,
    };
    let totalRating = 0;
    let verifiedCount = 0;
    let withMediaCount = 0;

    for (const review of reviews) {
      const rating = review['rating'] as number;
      ratingDistribution[rating] = (ratingDistribution[rating] || 0) + 1;
      totalRating += rating;

      const sentiment = review['sentiment'] as string;
      if (sentiment) {
        sentimentDistribution[sentiment] = (sentimentDistribution[sentiment] || 0) + 1;
      }

      if (review['verifiedPurchase']) {
        verifiedCount++;
      }
      if (review['media'] && (review['media'] as unknown[]).length > 0) {
        withMediaCount++;
      }
    }

    const totalReviews = reviews.length;
    const averageRating = totalReviews > 0 ? totalRating / totalReviews : 0;

    const aggregateData = {
      pk: `TENANT#${tenantId}`,
      sk: `AGGREGATE#${cacheKey}`,
      tenantId,
      productId: productId || null,
      category: category || null,
      totalReviews,
      averageRating: Math.round(averageRating * 100) / 100,
      ratingDistribution,
      ratingPercentages: {
        5: totalReviews > 0 ? Math.round((ratingDistribution[5] ?? 0 / totalReviews) * 100) : 0,
        4: totalReviews > 0 ? Math.round((ratingDistribution[4] ?? 0 / totalReviews) * 100) : 0,
        3: totalReviews > 0 ? Math.round((ratingDistribution[3] ?? 0 / totalReviews) * 100) : 0,
        2: totalReviews > 0 ? Math.round((ratingDistribution[2] ?? 0 / totalReviews) * 100) : 0,
        1: totalReviews > 0 ? Math.round((ratingDistribution[1] ?? 0 / totalReviews) * 100) : 0,
      },
      sentimentDistribution,
      sentimentPercentages: {
        positive: totalReviews > 0 ? Math.round((sentimentDistribution['POSITIVE'] ?? 0 / totalReviews) * 100) : 0,
        negative: totalReviews > 0 ? Math.round((sentimentDistribution['NEGATIVE'] ?? 0 / totalReviews) * 100) : 0,
        neutral: totalReviews > 0 ? Math.round((sentimentDistribution['NEUTRAL'] ?? 0 / totalReviews) * 100) : 0,
        mixed: totalReviews > 0 ? Math.round((sentimentDistribution['MIXED'] ?? 0 / totalReviews) * 100) : 0,
      },
      verifiedPurchaseCount: verifiedCount,
      verifiedPurchasePercentage: totalReviews > 0 ? Math.round((verifiedCount / totalReviews) * 100) : 0,
      withMediaCount,
      recommendationScore: calculateRecommendationScore(ratingDistribution, totalReviews),
      updatedAt: new Date().toISOString(),
    };

    // Cache the aggregation
    await docClient.send(
      new PutCommand({
        TableName: RATINGS_TABLE,
        Item: aggregateData,
      })
    );

    logger.info('Ratings aggregated', {
      tenantId,
      productId,
      category,
      totalReviews,
      averageRating: aggregateData.averageRating,
    });

    res.json({
      success: true,
      data: aggregateData,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
        cached: false,
      },
    });
  })
);

// Get ratings breakdown by time period
router.get(
  '/trends',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const productId = req.query['productId'] as string;
    const period = (req.query['period'] as string) || '30d'; // 7d, 30d, 90d, 1y

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const startDate = new Date(Date.now() - periodMs).toISOString();

    let params: Record<string, unknown>;

    if (productId) {
      params = {
        TableName: REVIEWS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk >= :startDate',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':gsi1pk': `PRODUCT#${productId}`,
          ':startDate': `REVIEW#${startDate}`,
          ':status': 'approved',
        },
      };
    } else {
      params = {
        TableName: REVIEWS_TABLE,
        KeyConditionExpression: 'pk = :pk AND sk >= :skStart',
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skStart': `REVIEW#`,
          ':status': 'approved',
        },
      };
    }

    const result = await docClient.send(new QueryCommand(params as never));
    const reviews = (result.Items || []).filter((r) => {
      const createdAt = r['createdAt'] as string;
      return createdAt >= startDate;
    });

    // Group by time buckets
    const bucketSize = getBucketSize(period);
    const buckets: Record<string, { count: number; totalRating: number; ratings: number[] }> = {};

    for (const review of reviews) {
      const date = new Date(review['createdAt'] as string);
      const bucketKey = getBucketKey(date, bucketSize);

      if (!buckets[bucketKey]) {
        buckets[bucketKey] = { count: 0, totalRating: 0, ratings: [] };
      }

      buckets[bucketKey].count++;
      buckets[bucketKey].totalRating += review['rating'] as number;
      buckets[bucketKey].ratings.push(review['rating'] as number);
    }

    const trends = Object.entries(buckets)
      .map(([date, data]) => ({
        date,
        reviewCount: data.count,
        averageRating: Math.round((data.totalRating / data.count) * 100) / 100,
        ratingDistribution: {
          5: data.ratings.filter((r) => r === 5).length,
          4: data.ratings.filter((r) => r === 4).length,
          3: data.ratings.filter((r) => r === 3).length,
          2: data.ratings.filter((r) => r === 2).length,
          1: data.ratings.filter((r) => r === 1).length,
        },
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      success: true,
      data: {
        tenantId,
        productId,
        period,
        startDate,
        endDate: new Date().toISOString(),
        totalReviews: reviews.length,
        trends,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get comparison ratings (vs previous period)
router.get(
  '/comparison',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const period = (req.query['period'] as string) || '30d';

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const periodMs = parsePeriod(period);
    const now = Date.now();
    const currentStart = new Date(now - periodMs).toISOString();
    const previousStart = new Date(now - periodMs * 2).toISOString();

    // Get current period reviews
    const currentResult = await docClient.send(
      new QueryCommand({
        TableName: REVIEWS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: '#status = :status AND createdAt >= :startDate',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'REVIEW#',
          ':status': 'approved',
          ':startDate': currentStart,
        },
      })
    );

    // Get previous period reviews
    const previousResult = await docClient.send(
      new QueryCommand({
        TableName: REVIEWS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: '#status = :status AND createdAt >= :startDate AND createdAt < :endDate',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'REVIEW#',
          ':status': 'approved',
          ':startDate': previousStart,
          ':endDate': currentStart,
        },
      })
    );

    const currentReviews = currentResult.Items || [];
    const previousReviews = previousResult.Items || [];

    const currentAvg = calculateAverage(currentReviews);
    const previousAvg = calculateAverage(previousReviews);

    const ratingChange = currentAvg - previousAvg;
    const reviewCountChange = currentReviews.length - previousReviews.length;
    const reviewCountChangePercent = previousReviews.length > 0
      ? Math.round((reviewCountChange / previousReviews.length) * 100)
      : currentReviews.length > 0 ? 100 : 0;

    res.json({
      success: true,
      data: {
        tenantId,
        period,
        current: {
          startDate: currentStart,
          endDate: new Date().toISOString(),
          reviewCount: currentReviews.length,
          averageRating: currentAvg,
        },
        previous: {
          startDate: previousStart,
          endDate: currentStart,
          reviewCount: previousReviews.length,
          averageRating: previousAvg,
        },
        changes: {
          ratingChange: Math.round(ratingChange * 100) / 100,
          ratingChangeDirection: ratingChange > 0 ? 'up' : ratingChange < 0 ? 'down' : 'stable',
          reviewCountChange,
          reviewCountChangePercent,
          reviewCountDirection: reviewCountChange > 0 ? 'up' : reviewCountChange < 0 ? 'down' : 'stable',
        },
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
function isRecentCache(updatedAt: string): boolean {
  const cacheAge = Date.now() - new Date(updatedAt).getTime();
  const maxCacheAge = 5 * 60 * 1000; // 5 minutes
  return cacheAge < maxCacheAge;
}

function calculateRecommendationScore(distribution: Record<number, number>, total: number): number {
  if (total === 0) return 0;
  // Recommendation score: percentage of 4 and 5 star reviews
  const positive = (distribution[4] || 0) + (distribution[5] || 0);
  return Math.round((positive / total) * 100);
}

function parsePeriod(period: string): number {
  const match = period.match(/^(\d+)([dmy])$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000; // Default 30 days

  const value = parseInt(match[1] ?? '0');
  const unit = match[2] ?? 'd';

  switch (unit) {
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    case 'm':
      return value * 30 * 24 * 60 * 60 * 1000;
    case 'y':
      return value * 365 * 24 * 60 * 60 * 1000;
    default:
      return 30 * 24 * 60 * 60 * 1000;
  }
}

function getBucketSize(period: string): 'day' | 'week' | 'month' {
  const match = period.match(/^(\d+)([dmy])$/);
  if (!match) return 'day';

  const value = parseInt(match[1] ?? '0');
  const unit = match[2] ?? 'd';

  if (unit === 'y' || (unit === 'm' && value > 3)) return 'month';
  if (unit === 'm' || (unit === 'd' && value > 14)) return 'week';
  return 'day';
}

function getBucketKey(date: Date, bucketSize: 'day' | 'week' | 'month'): string {
  switch (bucketSize) {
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

function calculateAverage(reviews: Record<string, unknown>[]): number {
  if (reviews.length === 0) return 0;
  const total = reviews.reduce((sum, r) => sum + (r['rating'] as number), 0);
  return Math.round((total / reviews.length) * 100) / 100;
}

export const ratingRoutes = router;
