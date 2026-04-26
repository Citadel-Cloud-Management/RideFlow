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
import { ComprehendClient, DetectSentimentCommand } from '@aws-sdk/client-comprehend';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { logger } from '../utils/logger';
import { asyncHandler, NotFoundError, ValidationError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env['AWS_REGION'] || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const comprehendClient = new ComprehendClient({ region: process.env['AWS_REGION'] || 'us-east-1' });
const snsClient = new SNSClient({ region: process.env['AWS_REGION'] || 'us-east-1' });

const REVIEWS_TABLE = process.env['REVIEWS_TABLE'] || 'reputation-reviews';
const REVIEW_TOPIC_ARN = process.env['REVIEW_TOPIC_ARN'];

// Schemas
const createReviewSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  userName: z.string().optional(),
  userEmail: z.string().email().optional(),
  productId: z.string().optional(),
  productName: z.string().optional(),
  category: z.string().optional(),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(255).optional(),
  content: z.string().min(1).max(5000),
  pros: z.array(z.string()).optional(),
  cons: z.array(z.string()).optional(),
  verifiedPurchase: z.boolean().default(false),
  media: z.array(z.object({
    type: z.enum(['image', 'video']),
    url: z.string().url(),
    thumbnail: z.string().url().optional(),
  })).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().max(255).optional(),
  content: z.string().min(1).max(5000).optional(),
  pros: z.array(z.string()).optional(),
  cons: z.array(z.string()).optional(),
  media: z.array(z.object({
    type: z.enum(['image', 'video']),
    url: z.string().url(),
    thumbnail: z.string().url().optional(),
  })).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const moderationSchema = z.object({
  action: z.enum(['approve', 'reject', 'flag', 'unflag']),
  reason: z.string().optional(),
  moderatorId: z.string().optional(),
});

// Analyze sentiment using AWS Comprehend
async function analyzeSentiment(text: string): Promise<{
  sentiment: string;
  scores: { positive: number; negative: number; neutral: number; mixed: number };
}> {
  try {
    const response = await comprehendClient.send(
      new DetectSentimentCommand({
        Text: text,
        LanguageCode: 'en',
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

// Publish review event
async function publishReviewEvent(review: Record<string, unknown>, eventType: string): Promise<void> {
  if (!REVIEW_TOPIC_ARN) return;

  try {
    await snsClient.send(
      new PublishCommand({
        TopicArn: REVIEW_TOPIC_ARN,
        Message: JSON.stringify({
          eventType,
          review,
          timestamp: new Date().toISOString(),
        }),
        MessageAttributes: {
          eventType: { DataType: 'String', StringValue: eventType },
          tenantId: { DataType: 'String', StringValue: review['tenantId'] as string },
          rating: { DataType: 'Number', StringValue: String(review['rating']) },
        },
      })
    );
  } catch (error) {
    logger.error('Failed to publish review event', { error, eventType });
  }
}

// Create review
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createReviewSchema.parse(req.body);
    const reviewId = uuidv4();
    const now = new Date().toISOString();

    // Analyze sentiment
    const sentiment = await analyzeSentiment(data.content);

    const review = {
      reviewId,
      pk: `TENANT#${data.tenantId}`,
      sk: `REVIEW#${reviewId}`,
      gsi1pk: data.productId ? `PRODUCT#${data.productId}` : `TENANT#${data.tenantId}`,
      gsi1sk: `REVIEW#${now}`,
      gsi2pk: `USER#${data.userId}`,
      gsi2sk: `TENANT#${data.tenantId}#${now}`,
      ...data,
      sentiment: sentiment.sentiment,
      sentimentScores: sentiment.scores,
      status: 'pending', // pending, approved, rejected
      isFlagged: false,
      helpfulCount: 0,
      reportCount: 0,
      responseCount: 0,
      responses: [],
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: REVIEWS_TABLE,
        Item: review,
      })
    );

    // Publish event
    await publishReviewEvent(review, 'REVIEW_CREATED');

    logger.info('Review created', {
      reviewId,
      tenantId: data.tenantId,
      userId: data.userId,
      rating: data.rating,
      sentiment: sentiment.sentiment,
    });

    res.status(201).json({
      success: true,
      data: review,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List reviews
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const productId = req.query['productId'] as string;
    const status = req.query['status'] as string;
    const minRating = parseInt(req.query['minRating'] as string);
    const maxRating = parseInt(req.query['maxRating'] as string);
    const limit = parseInt(req.query['limit'] as string) || 50;
    const cursor = req.query['cursor'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let params: Record<string, unknown>;

    if (productId) {
      // Query by product
      params = {
        TableName: REVIEWS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk',
        ExpressionAttributeValues: {
          ':gsi1pk': `PRODUCT#${productId}`,
        },
        Limit: limit,
        ScanIndexForward: false, // Newest first
      };
    } else {
      // Query by tenant
      params = {
        TableName: REVIEWS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'REVIEW#',
        },
        Limit: limit,
      };
    }

    // Add filters
    const filterExpressions: string[] = [];
    if (status) {
      filterExpressions.push('#status = :status');
      params['ExpressionAttributeNames'] = { ...(params['ExpressionAttributeNames'] as Record<string, string> || {}), '#status': 'status' };
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':status'] = status;
    }
    if (minRating) {
      filterExpressions.push('rating >= :minRating');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':minRating'] = minRating;
    }
    if (maxRating) {
      filterExpressions.push('rating <= :maxRating');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':maxRating'] = maxRating;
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

// Get review by ID
router.get(
  '/:reviewId',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Review');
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

// Update review
router.put(
  '/:reviewId',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const data = updateReviewSchema.parse(req.body);

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const updateExpressions: string[] = ['#updatedAt = :updatedAt'];
    const expressionAttributeNames: Record<string, string> = { '#updatedAt': 'updatedAt' };
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': new Date().toISOString(),
    };

    // Re-analyze sentiment if content changed
    if (data.content) {
      const sentiment = await analyzeSentiment(data.content);
      updateExpressions.push('#sentiment = :sentiment', '#sentimentScores = :sentimentScores');
      expressionAttributeNames['#sentiment'] = 'sentiment';
      expressionAttributeNames['#sentimentScores'] = 'sentimentScores';
      expressionAttributeValues[':sentiment'] = sentiment.sentiment;
      expressionAttributeValues[':sentimentScores'] = sentiment.scores;
    }

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) {
        updateExpressions.push(`#${key} = :${key}`);
        expressionAttributeNames[`#${key}`] = key;
        expressionAttributeValues[`:${key}`] = value;
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    await publishReviewEvent(result.Attributes as Record<string, unknown>, 'REVIEW_UPDATED');

    logger.info('Review updated', { reviewId, tenantId });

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

// Delete review
router.delete(
  '/:reviewId',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get review first for event
    const existing = await docClient.send(
      new GetCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
      })
    );

    await docClient.send(
      new DeleteCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    if (existing.Item) {
      await publishReviewEvent(existing.Item as Record<string, unknown>, 'REVIEW_DELETED');
    }

    logger.info('Review deleted', { reviewId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, reviewId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Moderate review
router.post(
  '/:reviewId/moderate',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const data = moderationSchema.parse(req.body);
    const now = new Date().toISOString();

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let updateExpression: string;
    const expressionAttributeValues: Record<string, unknown> = {
      ':updatedAt': now,
      ':moderatedAt': now,
      ':moderatorId': data.moderatorId || 'system',
      ':reason': data.reason || '',
    };
    const expressionAttributeNames: Record<string, string> = {
      '#updatedAt': 'updatedAt',
      '#status': 'status',
    };

    switch (data.action) {
      case 'approve':
        updateExpression = `SET #updatedAt = :updatedAt, #status = :status, moderatedAt = :moderatedAt, moderatorId = :moderatorId`;
        expressionAttributeValues[':status'] = 'approved';
        break;
      case 'reject':
        updateExpression = `SET #updatedAt = :updatedAt, #status = :status, moderatedAt = :moderatedAt, moderatorId = :moderatorId, rejectionReason = :reason`;
        expressionAttributeValues[':status'] = 'rejected';
        break;
      case 'flag':
        updateExpression = `SET #updatedAt = :updatedAt, isFlagged = :isFlagged, flaggedAt = :moderatedAt, flagReason = :reason`;
        expressionAttributeNames['#isFlagged'] = 'isFlagged';
        expressionAttributeValues[':isFlagged'] = true;
        break;
      case 'unflag':
        updateExpression = `SET #updatedAt = :updatedAt, isFlagged = :isFlagged REMOVE flaggedAt, flagReason`;
        expressionAttributeNames['#isFlagged'] = 'isFlagged';
        expressionAttributeValues[':isFlagged'] = false;
        break;
      default:
        throw new ValidationError('Invalid moderation action');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
        UpdateExpression: updateExpression,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    await publishReviewEvent(
      result.Attributes as Record<string, unknown>,
      `REVIEW_${data.action.toUpperCase()}`
    );

    logger.info('Review moderated', { reviewId, tenantId, action: data.action });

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

// Mark review as helpful
router.post(
  '/:reviewId/helpful',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
        UpdateExpression: 'SET helpfulCount = helpfulCount + :one, #updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':one': 1,
          ':updatedAt': new Date().toISOString(),
        },
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    res.json({
      success: true,
      data: {
        reviewId,
        helpfulCount: result.Attributes?.['helpfulCount'],
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Add response to review (business owner reply)
router.post(
  '/:reviewId/respond',
  asyncHandler(async (req: Request, res: Response) => {
    const { reviewId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const { content, responderId, responderName } = req.body;
    const now = new Date().toISOString();

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    if (!content || typeof content !== 'string') {
      throw new ValidationError('Response content is required');
    }

    const response = {
      responseId: uuidv4(),
      content,
      responderId,
      responderName,
      createdAt: now,
    };

    const result = await docClient.send(
      new UpdateCommand({
        TableName: REVIEWS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `REVIEW#${reviewId}`,
        },
        UpdateExpression: `
          SET responses = list_append(if_not_exists(responses, :empty), :response),
              responseCount = responseCount + :one,
              #updatedAt = :updatedAt
        `,
        ExpressionAttributeNames: {
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':response': [response],
          ':empty': [],
          ':one': 1,
          ':updatedAt': now,
        },
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Response added to review', { reviewId, tenantId, responseId: response.responseId });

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

export const reviewRoutes = router;
