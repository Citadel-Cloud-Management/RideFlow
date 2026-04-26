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
  region: process.env['AWS_REGION'] || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const TESTIMONIALS_TABLE = process.env['TESTIMONIALS_TABLE'] || 'reputation-testimonials';

// Schemas
const createTestimonialSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().optional(),
  authorName: z.string().min(1).max(255),
  authorTitle: z.string().max(255).optional(),
  authorCompany: z.string().max(255).optional(),
  authorEmail: z.string().email().optional(),
  authorAvatar: z.string().url().optional(),
  content: z.string().min(10).max(2000),
  rating: z.number().int().min(1).max(5).optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  featured: z.boolean().default(false),
  media: z.object({
    type: z.enum(['image', 'video', 'audio']),
    url: z.string().url(),
    thumbnail: z.string().url().optional(),
    duration: z.number().optional(),
  }).optional(),
  source: z.enum(['manual', 'review', 'survey', 'social', 'interview']).default('manual'),
  sourceUrl: z.string().url().optional(),
  useCases: z.array(z.string()).optional(),
  results: z.object({
    metric: z.string(),
    value: z.string(),
    improvement: z.string().optional(),
  }).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updateTestimonialSchema = createTestimonialSchema.partial().omit({ tenantId: true });

// Create testimonial
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createTestimonialSchema.parse(req.body);
    const testimonialId = uuidv4();
    const now = new Date().toISOString();

    const testimonial = {
      testimonialId,
      pk: `TENANT#${data.tenantId}`,
      sk: `TESTIMONIAL#${testimonialId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `STATUS#pending#${now}`,
      ...data,
      status: 'pending', // pending, approved, rejected
      displayOrder: 0,
      viewCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: TESTIMONIALS_TABLE,
        Item: testimonial,
      })
    );

    logger.info('Testimonial created', {
      testimonialId,
      tenantId: data.tenantId,
      authorName: data.authorName,
    });

    res.status(201).json({
      success: true,
      data: testimonial,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List testimonials
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const status = req.query['status'] as string;
    const featured = req.query['featured'] === 'true';
    const category = req.query['category'] as string;
    const limit = parseInt(req.query['limit'] as string) || 50;
    const cursor = req.query['cursor'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: TESTIMONIALS_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'TESTIMONIAL#',
      },
      Limit: limit,
    };

    const filterExpressions: string[] = [];

    if (status) {
      filterExpressions.push('#status = :status');
      params['ExpressionAttributeNames'] = { ...(params['ExpressionAttributeNames'] as Record<string, string> || {}), '#status': 'status' };
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':status'] = status;
    }

    if (featured) {
      filterExpressions.push('featured = :featured');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':featured'] = true;
    }

    if (category) {
      filterExpressions.push('category = :category');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':category'] = category;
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

    // Sort by display order and then by creation date
    const items = (result.Items || []).sort((a, b) => {
      if (a['displayOrder'] !== b['displayOrder']) {
        return (a['displayOrder'] as number) - (b['displayOrder'] as number);
      }
      return (b['createdAt'] as string).localeCompare(a['createdAt'] as string);
    });

    res.json({
      success: true,
      data: items,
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

// Get testimonial by ID
router.get(
  '/:testimonialId',
  asyncHandler(async (req: Request, res: Response) => {
    const { testimonialId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Testimonial');
    }

    // Increment view count
    await docClient.send(
      new UpdateCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
        UpdateExpression: 'SET viewCount = viewCount + :one',
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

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

// Update testimonial
router.put(
  '/:testimonialId',
  asyncHandler(async (req: Request, res: Response) => {
    const { testimonialId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const data = updateTestimonialSchema.parse(req.body);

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
        if (key === 'source') {
          updateExpressions.push('#src = :src');
          expressionAttributeNames['#src'] = 'source';
          expressionAttributeValues[':src'] = value;
        } else {
          updateExpressions.push(`#${key} = :${key}`);
          expressionAttributeNames[`#${key}`] = key;
          expressionAttributeValues[`:${key}`] = value;
        }
      }
    });

    const result = await docClient.send(
      new UpdateCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Testimonial updated', { testimonialId, tenantId });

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

// Delete testimonial
router.delete(
  '/:testimonialId',
  asyncHandler(async (req: Request, res: Response) => {
    const { testimonialId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Testimonial deleted', { testimonialId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, testimonialId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Approve testimonial
router.post(
  '/:testimonialId/approve',
  asyncHandler(async (req: Request, res: Response) => {
    const { testimonialId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const { displayOrder, featured } = req.body;
    const now = new Date().toISOString();

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const updateExpression = `
      SET #status = :status,
          #updatedAt = :updatedAt,
          approvedAt = :approvedAt,
          gsi1sk = :gsi1sk
          ${displayOrder !== undefined ? ', displayOrder = :displayOrder' : ''}
          ${featured !== undefined ? ', featured = :featured' : ''}
    `;

    const expressionAttributeValues: Record<string, unknown> = {
      ':status': 'approved',
      ':updatedAt': now,
      ':approvedAt': now,
      ':gsi1sk': `STATUS#approved#${now}`,
    };

    if (displayOrder !== undefined) {
      expressionAttributeValues[':displayOrder'] = displayOrder;
    }
    if (featured !== undefined) {
      expressionAttributeValues[':featured'] = featured;
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
        UpdateExpression: updateExpression,
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Testimonial approved', { testimonialId, tenantId });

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

// Reject testimonial
router.post(
  '/:testimonialId/reject',
  asyncHandler(async (req: Request, res: Response) => {
    const { testimonialId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const { reason } = req.body;
    const now = new Date().toISOString();

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new UpdateCommand({
        TableName: TESTIMONIALS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `TESTIMONIAL#${testimonialId}`,
        },
        UpdateExpression: `
          SET #status = :status,
              #updatedAt = :updatedAt,
              rejectedAt = :rejectedAt,
              rejectionReason = :reason,
              gsi1sk = :gsi1sk
        `,
        ExpressionAttributeNames: {
          '#status': 'status',
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':status': 'rejected',
          ':updatedAt': now,
          ':rejectedAt': now,
          ':reason': reason || '',
          ':gsi1sk': `STATUS#rejected#${now}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Testimonial rejected', { testimonialId, tenantId, reason });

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

// Reorder testimonials
router.post(
  '/reorder',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const { testimonialIds } = req.body; // Array of testimonial IDs in desired order

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    if (!Array.isArray(testimonialIds)) {
      throw new ValidationError('testimonialIds must be an array');
    }

    const updates = testimonialIds.map((id, index) =>
      docClient.send(
        new UpdateCommand({
          TableName: TESTIMONIALS_TABLE,
          Key: {
            pk: `TENANT#${tenantId}`,
            sk: `TESTIMONIAL#${id}`,
          },
          UpdateExpression: 'SET displayOrder = :order, #updatedAt = :updatedAt',
          ExpressionAttributeNames: { '#updatedAt': 'updatedAt' },
          ExpressionAttributeValues: {
            ':order': index,
            ':updatedAt': new Date().toISOString(),
          },
        })
      )
    );

    await Promise.all(updates);

    logger.info('Testimonials reordered', { tenantId, count: testimonialIds.length });

    res.json({
      success: true,
      data: { reordered: true, count: testimonialIds.length },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const testimonialRoutes = router;
