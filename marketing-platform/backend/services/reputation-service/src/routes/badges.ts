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

const BADGES_TABLE = process.env['BADGES_TABLE'] || 'reputation-badges';

// Schemas
const createBadgeSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(100),
  type: z.enum([
    'trust_seal',
    'verification',
    'certification',
    'award',
    'rating',
    'security',
    'compliance',
    'partnership',
  ]),
  description: z.string().max(500).optional(),
  iconUrl: z.string().url().optional(),
  imageUrl: z.string().url().optional(),
  issuer: z.string().optional(),
  issuerUrl: z.string().url().optional(),
  verificationUrl: z.string().url().optional(),
  criteria: z.string().optional(),
  expiresAt: z.string().optional(),
  displayOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  showOnHomepage: z.boolean().default(false),
  showOnCheckout: z.boolean().default(false),
  metadata: z.record(z.unknown()).optional(),
});

const updateBadgeSchema = createBadgeSchema.partial().omit({ tenantId: true });

// Create badge
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createBadgeSchema.parse(req.body);
    const badgeId = uuidv4();
    const now = new Date().toISOString();

    const badge = {
      badgeId,
      pk: `TENANT#${data.tenantId}`,
      sk: `BADGE#${badgeId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `TYPE#${data.type}#${badgeId}`,
      ...data,
      clickCount: 0,
      impressionCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: BADGES_TABLE,
        Item: badge,
      })
    );

    logger.info('Badge created', {
      badgeId,
      tenantId: data.tenantId,
      type: data.type,
      name: data.name,
    });

    res.status(201).json({
      success: true,
      data: badge,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List badges
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const type = req.query['type'] as string;
    const activeOnly = req.query['activeOnly'] !== 'false';
    const location = req.query['location'] as string; // 'homepage', 'checkout', 'all'

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let params: Record<string, unknown>;

    if (type) {
      params = {
        TableName: BADGES_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :typePrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':typePrefix': `TYPE#${type}#`,
        },
      };
    } else {
      params = {
        TableName: BADGES_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'BADGE#',
        },
      };
    }

    const filterExpressions: string[] = [];

    if (activeOnly) {
      filterExpressions.push('isActive = :isActive');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':isActive'] = true;
    }

    if (location === 'homepage') {
      filterExpressions.push('showOnHomepage = :showOnHomepage');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':showOnHomepage'] = true;
    } else if (location === 'checkout') {
      filterExpressions.push('showOnCheckout = :showOnCheckout');
      (params['ExpressionAttributeValues'] as Record<string, unknown>)[':showOnCheckout'] = true;
    }

    if (filterExpressions.length > 0) {
      params['FilterExpression'] = filterExpressions.join(' AND ');
    }

    const result = await docClient.send(new QueryCommand(params as never));

    // Sort by display order
    const items = (result.Items || []).sort((a, b) =>
      (a['displayOrder'] as number) - (b['displayOrder'] as number)
    );

    res.json({
      success: true,
      data: items,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get badge by ID
router.get(
  '/:badgeId',
  asyncHandler(async (req: Request, res: Response) => {
    const { badgeId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: BADGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `BADGE#${badgeId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Badge');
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

// Update badge
router.put(
  '/:badgeId',
  asyncHandler(async (req: Request, res: Response) => {
    const { badgeId } = req.params;
    const tenantId = req.query['tenantId'] as string;
    const data = updateBadgeSchema.parse(req.body);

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
        TableName: BADGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `BADGE#${badgeId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Badge updated', { badgeId, tenantId });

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

// Delete badge
router.delete(
  '/:badgeId',
  asyncHandler(async (req: Request, res: Response) => {
    const { badgeId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: BADGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `BADGE#${badgeId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Badge deleted', { badgeId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, badgeId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Track badge click
router.post(
  '/:badgeId/click',
  asyncHandler(async (req: Request, res: Response) => {
    const { badgeId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new UpdateCommand({
        TableName: BADGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `BADGE#${badgeId}`,
        },
        UpdateExpression: 'SET clickCount = clickCount + :one',
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

    res.json({
      success: true,
      data: { tracked: true, badgeId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Track badge impression
router.post(
  '/:badgeId/impression',
  asyncHandler(async (req: Request, res: Response) => {
    const { badgeId } = req.params;
    const tenantId = req.query['tenantId'] as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new UpdateCommand({
        TableName: BADGES_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `BADGE#${badgeId}`,
        },
        UpdateExpression: 'SET impressionCount = impressionCount + :one',
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

    res.json({
      success: true,
      data: { tracked: true, badgeId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Reorder badges
router.post(
  '/reorder',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query['tenantId'] as string;
    const { badgeIds } = req.body;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    if (!Array.isArray(badgeIds)) {
      throw new ValidationError('badgeIds must be an array');
    }

    const updates = badgeIds.map((id, index) =>
      docClient.send(
        new UpdateCommand({
          TableName: BADGES_TABLE,
          Key: {
            pk: `TENANT#${tenantId}`,
            sk: `BADGE#${id}`,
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

    logger.info('Badges reordered', { tenantId, count: badgeIds.length });

    res.json({
      success: true,
      data: { reordered: true, count: badgeIds.length },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get predefined trust badges/seals
router.get(
  '/templates/common',
  asyncHandler(async (req: Request, res: Response) => {
    const templates = [
      {
        type: 'security',
        name: 'SSL Secured',
        description: '256-bit SSL encryption protects all data',
        iconUrl: '/badges/ssl-secured.svg',
      },
      {
        type: 'security',
        name: 'PCI Compliant',
        description: 'Payment Card Industry Data Security Standard',
        iconUrl: '/badges/pci-compliant.svg',
      },
      {
        type: 'compliance',
        name: 'GDPR Compliant',
        description: 'General Data Protection Regulation compliant',
        iconUrl: '/badges/gdpr.svg',
      },
      {
        type: 'compliance',
        name: 'SOC 2 Type II',
        description: 'Service Organization Control 2 certified',
        iconUrl: '/badges/soc2.svg',
      },
      {
        type: 'trust_seal',
        name: 'Money Back Guarantee',
        description: '30-day money back guarantee',
        iconUrl: '/badges/money-back.svg',
      },
      {
        type: 'trust_seal',
        name: 'Satisfaction Guaranteed',
        description: '100% satisfaction guarantee',
        iconUrl: '/badges/satisfaction.svg',
      },
      {
        type: 'verification',
        name: 'Verified Business',
        description: 'Business identity verified',
        iconUrl: '/badges/verified-business.svg',
      },
      {
        type: 'rating',
        name: '5-Star Rating',
        description: 'Top-rated by customers',
        iconUrl: '/badges/5-star.svg',
      },
    ];

    res.json({
      success: true,
      data: templates,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const badgeRoutes = router;
