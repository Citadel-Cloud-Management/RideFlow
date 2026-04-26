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
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const OFFERS_TABLE = process.env.OFFERS_TABLE || 'commerce-offers';
const OFFER_IMPRESSIONS_TABLE = process.env.OFFER_IMPRESSIONS_TABLE || 'commerce-offer-impressions';

// Schemas
const createOfferSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1).max(255),
  type: z.enum(['upsell', 'cross_sell', 'bundle', 'addon', 'upgrade']),
  description: z.string().optional(),
  sourceProducts: z.array(z.string()).optional(), // Products that trigger this offer
  targetProducts: z.array(z.string()), // Products being offered
  discount: z.object({
    type: z.enum(['percentage', 'fixed', 'free_trial', 'none']),
    value: z.number().min(0).optional(),
    duration: z.number().int().min(1).optional(), // For trial extensions
  }).optional(),
  conditions: z.object({
    minCartValue: z.number().min(0).optional(),
    maxCartValue: z.number().min(0).optional(),
    userSegments: z.array(z.string()).optional(),
    excludeSegments: z.array(z.string()).optional(),
    requiredProducts: z.array(z.string()).optional(),
    excludeProducts: z.array(z.string()).optional(),
    newCustomersOnly: z.boolean().optional(),
    existingCustomersOnly: z.boolean().optional(),
    subscriptionTier: z.array(z.string()).optional(),
  }).optional(),
  placement: z.array(z.enum([
    'cart',
    'checkout',
    'product_page',
    'confirmation',
    'dashboard',
    'email',
    'in_app',
  ])).default(['cart']),
  priority: z.number().int().min(0).max(100).default(50),
  limit: z.object({
    perUser: z.number().int().min(1).optional(),
    perDay: z.number().int().min(1).optional(),
    total: z.number().int().min(1).optional(),
  }).optional(),
  schedule: z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  }).optional(),
  creative: z.object({
    headline: z.string(),
    body: z.string().optional(),
    ctaText: z.string().default('Add to cart'),
    imageUrl: z.string().url().optional(),
    badge: z.string().optional(),
  }).optional(),
  isActive: z.boolean().default(true),
  metadata: z.record(z.unknown()).optional(),
});

const getOffersSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  placement: z.enum([
    'cart',
    'checkout',
    'product_page',
    'confirmation',
    'dashboard',
    'email',
    'in_app',
  ]),
  context: z.object({
    cartItems: z.array(z.object({
      productId: z.string(),
      quantity: z.number().int().min(1),
      price: z.number().min(0),
    })).optional(),
    cartValue: z.number().min(0).optional(),
    currentProduct: z.string().optional(),
    userSegments: z.array(z.string()).optional(),
    subscriptionTier: z.string().optional(),
    isNewCustomer: z.boolean().optional(),
  }).optional(),
  limit: z.number().int().min(1).max(10).default(3),
});

// Get upsell offers
router.get(
  '/upsell',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const userId = req.query.userId as string;
    const placement = (req.query.placement as string) || 'cart';
    const productId = req.query.productId as string;
    const limit = parseInt(req.query.limit as string) || 3;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const offers = await getEligibleOffers({
      tenantId,
      userId,
      offerType: 'upsell',
      placement,
      productId,
      limit,
    });

    res.json({
      success: true,
      data: offers,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
        placement,
      },
    });
  })
);

// Get cross-sell offers
router.get(
  '/cross-sell',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const userId = req.query.userId as string;
    const placement = (req.query.placement as string) || 'cart';
    const productIds = (req.query.productIds as string)?.split(',') || [];
    const limit = parseInt(req.query.limit as string) || 3;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const offers = await getEligibleOffers({
      tenantId,
      userId,
      offerType: 'cross_sell',
      placement,
      productIds,
      limit,
    });

    res.json({
      success: true,
      data: offers,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
        placement,
      },
    });
  })
);

// Get personalized offers
router.post(
  '/recommendations',
  asyncHandler(async (req: Request, res: Response) => {
    const data = getOffersSchema.parse(req.body);
    const now = new Date().toISOString();

    // Get all active offers for tenant
    const result = await docClient.send(
      new QueryCommand({
        TableName: OFFERS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        FilterExpression: 'isActive = :isActive',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${data.tenantId}`,
          ':skPrefix': 'OFFER#',
          ':isActive': true,
        },
      })
    );

    const allOffers = result.Items || [];

    // Filter and score offers
    const eligibleOffers = allOffers
      .filter(offer => {
        // Check placement
        if (!offer.placement.includes(data.placement)) return false;

        // Check schedule
        if (offer.schedule?.startDate && offer.schedule.startDate > now) return false;
        if (offer.schedule?.endDate && offer.schedule.endDate < now) return false;

        // Check day of week
        if (offer.schedule?.daysOfWeek) {
          const today = new Date().getDay();
          if (!offer.schedule.daysOfWeek.includes(today)) return false;
        }

        // Check conditions
        const conditions = offer.conditions;
        if (conditions) {
          // Cart value conditions
          if (conditions.minCartValue && (data.context?.cartValue || 0) < conditions.minCartValue) return false;
          if (conditions.maxCartValue && (data.context?.cartValue || 0) > conditions.maxCartValue) return false;

          // Customer type conditions
          if (conditions.newCustomersOnly && !data.context?.isNewCustomer) return false;
          if (conditions.existingCustomersOnly && data.context?.isNewCustomer) return false;

          // Segment conditions
          if (conditions.userSegments && conditions.userSegments.length > 0) {
            const userSegments = data.context?.userSegments || [];
            if (!conditions.userSegments.some((s: string) => userSegments.includes(s))) return false;
          }

          if (conditions.excludeSegments && conditions.excludeSegments.length > 0) {
            const userSegments = data.context?.userSegments || [];
            if (conditions.excludeSegments.some((s: string) => userSegments.includes(s))) return false;
          }

          // Product conditions
          const cartProductIds = data.context?.cartItems?.map(i => i.productId) || [];

          if (conditions.requiredProducts && conditions.requiredProducts.length > 0) {
            if (!conditions.requiredProducts.some((p: string) => cartProductIds.includes(p))) return false;
          }

          if (conditions.excludeProducts && conditions.excludeProducts.length > 0) {
            if (conditions.excludeProducts.some((p: string) => cartProductIds.includes(p))) return false;
          }

          // Subscription tier
          if (conditions.subscriptionTier && conditions.subscriptionTier.length > 0) {
            if (!conditions.subscriptionTier.includes(data.context?.subscriptionTier || '')) return false;
          }
        }

        // Check source products for cross-sell
        if (offer.sourceProducts && offer.sourceProducts.length > 0) {
          const cartProductIds = data.context?.cartItems?.map(i => i.productId) || [];
          const currentProduct = data.context?.currentProduct;
          const allProducts = [...cartProductIds, currentProduct].filter(Boolean) as string[];

          if (!offer.sourceProducts.some((p: string) => allProducts.includes(p))) return false;
        }

        return true;
      })
      .map(offer => ({
        ...offer,
        score: calculateOfferScore(offer, data),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, data.limit);

    // Track impressions
    if (data.userId && eligibleOffers.length > 0) {
      await trackImpressions(data.tenantId, data.userId, eligibleOffers.map(o => (o as Record<string, unknown>).offerId as string));
    }

    logger.info('Offers recommended', {
      tenantId: data.tenantId,
      userId: data.userId,
      placement: data.placement,
      offersReturned: eligibleOffers.length,
    });

    res.json({
      success: true,
      data: eligibleOffers.map(formatOfferResponse),
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
        placement: data.placement,
      },
    });
  })
);

// Create offer
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createOfferSchema.parse(req.body);
    const offerId = uuidv4();
    const now = new Date().toISOString();

    const offer = {
      offerId,
      pk: `TENANT#${data.tenantId}`,
      sk: `OFFER#${offerId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `TYPE#${data.type}#${offerId}`,
      ...data,
      impressions: 0,
      clicks: 0,
      conversions: 0,
      revenue: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: OFFERS_TABLE,
        Item: offer,
      })
    );

    logger.info('Offer created', {
      offerId,
      tenantId: data.tenantId,
      type: data.type,
      name: data.name,
    });

    res.status(201).json({
      success: true,
      data: offer,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List offers
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const type = req.query.type as string;
    const activeOnly = req.query.activeOnly !== 'false';
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    let params: Record<string, unknown>;

    if (type) {
      params = {
        TableName: OFFERS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :typePrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':typePrefix': `TYPE#${type}#`,
        },
        Limit: limit,
      };
    } else {
      params = {
        TableName: OFFERS_TABLE,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': `TENANT#${tenantId}`,
          ':skPrefix': 'OFFER#',
        },
        Limit: limit,
      };
    }

    if (activeOnly) {
      params.FilterExpression = 'isActive = :isActive';
      (params.ExpressionAttributeValues as Record<string, unknown>)[':isActive'] = true;
    }

    if (cursor) {
      params.ExclusiveStartKey = JSON.parse(Buffer.from(cursor, 'base64').toString());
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

// Get offer by ID
router.get(
  '/:offerId',
  asyncHandler(async (req: Request, res: Response) => {
    const { offerId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new GetCommand({
        TableName: OFFERS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `OFFER#${offerId}`,
        },
      })
    );

    if (!result.Item) {
      throw new NotFoundError('Offer');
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

// Update offer
router.put(
  '/:offerId',
  asyncHandler(async (req: Request, res: Response) => {
    const { offerId } = req.params;
    const tenantId = req.query.tenantId as string;
    const data = createOfferSchema.partial().omit({ tenantId: true }).parse(req.body);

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
        if (key === 'type' || key === 'name' || key === 'limit') {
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
        TableName: OFFERS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `OFFER#${offerId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Offer updated', { offerId, tenantId });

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

// Delete offer
router.delete(
  '/:offerId',
  asyncHandler(async (req: Request, res: Response) => {
    const { offerId } = req.params;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: OFFERS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `OFFER#${offerId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Offer deleted', { offerId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, offerId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Track offer click
router.post(
  '/:offerId/click',
  asyncHandler(async (req: Request, res: Response) => {
    const { offerId } = req.params;
    const tenantId = req.query.tenantId as string;
    const { userId } = req.body;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new UpdateCommand({
        TableName: OFFERS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `OFFER#${offerId}`,
        },
        UpdateExpression: 'SET clicks = clicks + :one',
        ExpressionAttributeValues: { ':one': 1 },
      })
    );

    logger.info('Offer click tracked', { offerId, tenantId, userId });

    res.json({
      success: true,
      data: { tracked: true, offerId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Track offer conversion
router.post(
  '/:offerId/convert',
  asyncHandler(async (req: Request, res: Response) => {
    const { offerId } = req.params;
    const tenantId = req.query.tenantId as string;
    const { userId, revenue } = req.body;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new UpdateCommand({
        TableName: OFFERS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `OFFER#${offerId}`,
        },
        UpdateExpression: 'SET conversions = conversions + :one, revenue = revenue + :revenue',
        ExpressionAttributeValues: {
          ':one': 1,
          ':revenue': revenue || 0,
        },
      })
    );

    logger.info('Offer conversion tracked', { offerId, tenantId, userId, revenue });

    res.json({
      success: true,
      data: { tracked: true, offerId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Helper functions
async function getEligibleOffers(params: {
  tenantId: string;
  userId?: string;
  offerType: string;
  placement: string;
  productId?: string;
  productIds?: string[];
  limit: number;
}): Promise<Array<Record<string, unknown>>> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: OFFERS_TABLE,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :typePrefix)',
      FilterExpression: 'isActive = :isActive AND contains(placement, :placement)',
      ExpressionAttributeValues: {
        ':gsi1pk': `TENANT#${params.tenantId}`,
        ':typePrefix': `TYPE#${params.offerType}#`,
        ':isActive': true,
        ':placement': params.placement,
      },
    })
  );

  return (result.Items || [])
    .sort((a, b) => (b.priority as number) - (a.priority as number))
    .slice(0, params.limit)
    .map(formatOfferResponse);
}

function calculateOfferScore(offer: Record<string, unknown>, data: z.infer<typeof getOffersSchema>): number {
  let score = (offer.priority as number) || 50;

  // Boost for matching source products
  if (offer.sourceProducts) {
    const cartProductIds = data.context?.cartItems?.map(i => i.productId) || [];
    const matchCount = (offer.sourceProducts as string[]).filter(p => cartProductIds.includes(p)).length;
    score += matchCount * 10;
  }

  // Boost for higher discount
  if (offer.discount) {
    const discount = offer.discount as Record<string, unknown>;
    if (discount.type === 'percentage') {
      score += (discount.value as number) / 5;
    }
  }

  return score;
}

function formatOfferResponse(offer: Record<string, unknown>): Record<string, unknown> {
  return {
    offerId: offer.offerId,
    name: offer.name,
    type: offer.type,
    description: offer.description,
    targetProducts: offer.targetProducts,
    discount: offer.discount,
    creative: offer.creative,
    priority: offer.priority,
  };
}

async function trackImpressions(tenantId: string, userId: string, offerIds: string[]): Promise<void> {
  const now = new Date().toISOString();

  for (const offerId of offerIds) {
    await Promise.all([
      // Update offer impression count
      docClient.send(
        new UpdateCommand({
          TableName: OFFERS_TABLE,
          Key: {
            pk: `TENANT#${tenantId}`,
            sk: `OFFER#${offerId}`,
          },
          UpdateExpression: 'SET impressions = impressions + :one',
          ExpressionAttributeValues: { ':one': 1 },
        })
      ),
      // Log impression
      docClient.send(
        new PutCommand({
          TableName: OFFER_IMPRESSIONS_TABLE,
          Item: {
            pk: `USER#${userId}`,
            sk: `IMPRESSION#${now}#${offerId}`,
            tenantId,
            userId,
            offerId,
            timestamp: now,
            ttl: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days TTL
          },
        })
      ),
    ]);
  }
}

export const offerRoutes = router;
