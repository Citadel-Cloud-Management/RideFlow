import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { createHash, randomBytes } from 'crypto';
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
import { asyncHandler, NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';

const router = Router();

const dynamoClient = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-1',
});
const docClient = DynamoDBDocumentClient.from(dynamoClient);

const COUPONS_TABLE = process.env.COUPONS_TABLE || 'commerce-coupons';
const REDEMPTIONS_TABLE = process.env.REDEMPTIONS_TABLE || 'commerce-redemptions';

// Schemas
const createCouponSchema = z.object({
  tenantId: z.string().min(1),
  code: z.string().min(3).max(50).optional(), // If not provided, will be auto-generated
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  type: z.enum(['percentage', 'fixed', 'free_shipping', 'buy_x_get_y', 'free_trial']),
  value: z.number().min(0).optional(),
  maxDiscount: z.number().min(0).optional(), // Max discount for percentage coupons
  minPurchase: z.number().min(0).optional(),
  buyQuantity: z.number().int().min(1).optional(), // For buy_x_get_y
  getQuantity: z.number().int().min(1).optional(), // For buy_x_get_y
  trialDays: z.number().int().min(1).optional(), // For free_trial
  applicableProducts: z.array(z.string()).optional(),
  excludedProducts: z.array(z.string()).optional(),
  applicableCategories: z.array(z.string()).optional(),
  applicablePlans: z.array(z.string()).optional(),
  conditions: z.object({
    newCustomersOnly: z.boolean().optional(),
    existingCustomersOnly: z.boolean().optional(),
    firstPurchaseOnly: z.boolean().optional(),
    userSegments: z.array(z.string()).optional(),
    excludeSegments: z.array(z.string()).optional(),
    minCartItems: z.number().int().min(1).optional(),
  }).optional(),
  usageLimit: z.object({
    total: z.number().int().min(1).optional(),
    perUser: z.number().int().min(1).default(1),
    perDay: z.number().int().min(1).optional(),
  }).optional(),
  validFrom: z.string(),
  validTo: z.string(),
  isActive: z.boolean().default(true),
  stackable: z.boolean().default(false),
  autoApply: z.boolean().default(false),
  campaign: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const validateCouponSchema = z.object({
  tenantId: z.string().min(1),
  userId: z.string().min(1),
  code: z.string().min(1),
  context: z.object({
    cartValue: z.number().min(0),
    cartItems: z.array(z.object({
      productId: z.string(),
      categoryId: z.string().optional(),
      quantity: z.number().int().min(1),
      price: z.number().min(0),
    })).optional(),
    isNewCustomer: z.boolean().optional(),
    isFirstPurchase: z.boolean().optional(),
    userSegments: z.array(z.string()).optional(),
    subscriptionPlan: z.string().optional(),
  }),
});

const redeemCouponSchema = validateCouponSchema.extend({
  orderId: z.string().min(1),
  discountApplied: z.number().min(0),
});

// Generate coupon code
function generateCouponCode(prefix?: string): string {
  const random = randomBytes(4).toString('hex').toUpperCase();
  return prefix ? `${prefix}-${random}` : random;
}

// Create coupon
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = createCouponSchema.parse(req.body);
    const couponId = uuidv4();
    const code = data.code || generateCouponCode();
    const now = new Date().toISOString();

    // Check if code already exists
    const existingResult = await docClient.send(
      new QueryCommand({
        TableName: COUPONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk = :gsi1sk',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${data.tenantId}`,
          ':gsi1sk': `CODE#${code.toUpperCase()}`,
        },
      })
    );

    if (existingResult.Items && existingResult.Items.length > 0) {
      throw new ConflictError(`Coupon code "${code}" already exists`);
    }

    const coupon = {
      couponId,
      pk: `TENANT#${data.tenantId}`,
      sk: `COUPON#${couponId}`,
      gsi1pk: `TENANT#${data.tenantId}`,
      gsi1sk: `CODE#${code.toUpperCase()}`,
      ...data,
      code: code.toUpperCase(),
      usageCount: 0,
      totalRevenue: 0,
      totalDiscount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await docClient.send(
      new PutCommand({
        TableName: COUPONS_TABLE,
        Item: coupon,
      })
    );

    logger.info('Coupon created', {
      couponId,
      code,
      tenantId: data.tenantId,
      type: data.type,
    });

    res.status(201).json({
      success: true,
      data: coupon,
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// List coupons
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    const activeOnly = req.query.activeOnly !== 'false';
    const campaign = req.query.campaign as string;
    const limit = parseInt(req.query.limit as string) || 50;
    const cursor = req.query.cursor as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const params: Record<string, unknown> = {
      TableName: COUPONS_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :skPrefix)',
      ExpressionAttributeValues: {
        ':pk': `TENANT#${tenantId}`,
        ':skPrefix': 'COUPON#',
      },
      Limit: limit,
    };

    const filterExpressions: string[] = [];

    if (activeOnly) {
      filterExpressions.push('isActive = :isActive');
      (params.ExpressionAttributeValues as Record<string, unknown>)[':isActive'] = true;
    }

    if (campaign) {
      filterExpressions.push('campaign = :campaign');
      (params.ExpressionAttributeValues as Record<string, unknown>)[':campaign'] = campaign;
    }

    if (filterExpressions.length > 0) {
      params.FilterExpression = filterExpressions.join(' AND ');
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

// Get coupon by code
router.get(
  '/:code',
  asyncHandler(async (req: Request, res: Response) => {
    const code = req.params.code!;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    const result = await docClient.send(
      new QueryCommand({
        TableName: COUPONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk = :gsi1sk',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${tenantId}`,
          ':gsi1sk': `CODE#${code.toUpperCase()}`,
        },
      })
    );

    if (!result.Items || result.Items.length === 0) {
      throw new NotFoundError('Coupon');
    }

    res.json({
      success: true,
      data: result.Items[0],
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Validate coupon
router.post(
  '/:code/validate',
  asyncHandler(async (req: Request, res: Response) => {
    const code = req.params.code!;
    const data = validateCouponSchema.parse({ ...req.body, code });
    const now = new Date().toISOString();

    // Get coupon
    const couponResult = await docClient.send(
      new QueryCommand({
        TableName: COUPONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk = :gsi1sk',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${data.tenantId}`,
          ':gsi1sk': `CODE#${code.toUpperCase()}`,
        },
      })
    );

    if (!couponResult.Items || couponResult.Items.length === 0) {
      res.json({
        success: true,
        data: {
          valid: false,
          code: code.toUpperCase(),
          reason: 'COUPON_NOT_FOUND',
          message: 'Coupon code not found',
        },
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: now,
        },
      });
      return;
    }

    const coupon = couponResult.Items[0]!;
    const validationResult = await validateCouponEligibility(coupon, data, now);

    if (!validationResult.valid) {
      res.json({
        success: true,
        data: validationResult,
        meta: {
          requestId: req.headers['x-request-id'],
          timestamp: now,
        },
      });
      return;
    }

    // Calculate discount
    const discount = calculateDiscount(coupon, data.context);

    res.json({
      success: true,
      data: {
        valid: true,
        code: code.toUpperCase(),
        couponId: coupon.couponId,
        name: coupon.name,
        type: coupon.type,
        discount: {
          amount: discount,
          type: coupon.type,
          value: coupon.value,
        },
        originalCartValue: data.context.cartValue,
        discountedCartValue: Math.max(0, data.context.cartValue - discount),
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Redeem coupon
router.post(
  '/:code/redeem',
  asyncHandler(async (req: Request, res: Response) => {
    const code = req.params.code!;
    const data = redeemCouponSchema.parse({ ...req.body, code });
    const now = new Date().toISOString();

    // Get coupon
    const couponResult = await docClient.send(
      new QueryCommand({
        TableName: COUPONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND gsi1sk = :gsi1sk',
        ExpressionAttributeValues: {
          ':gsi1pk': `TENANT#${data.tenantId}`,
          ':gsi1sk': `CODE#${code.toUpperCase()}`,
        },
      })
    );

    if (!couponResult.Items || couponResult.Items.length === 0) {
      throw new NotFoundError('Coupon');
    }

    const coupon = couponResult.Items[0]!;

    // Validate one more time
    const validationResult = await validateCouponEligibility(coupon, data, now);
    if (!validationResult.valid) {
      throw new ValidationError(validationResult.message || 'Coupon is not valid');
    }

    // Create redemption record
    const redemptionId = uuidv4();
    await docClient.send(
      new PutCommand({
        TableName: REDEMPTIONS_TABLE,
        Item: {
          pk: `COUPON#${coupon.couponId}`,
          sk: `REDEMPTION#${redemptionId}`,
          gsi1pk: `USER#${data.userId}`,
          gsi1sk: `COUPON#${coupon.couponId}#${now}`,
          redemptionId,
          couponId: coupon.couponId,
          couponCode: code.toUpperCase(),
          tenantId: data.tenantId,
          userId: data.userId,
          orderId: data.orderId,
          discountApplied: data.discountApplied,
          cartValue: data.context.cartValue,
          redeemedAt: now,
        },
      })
    );

    // Update coupon usage stats
    await docClient.send(
      new UpdateCommand({
        TableName: COUPONS_TABLE,
        Key: {
          pk: `TENANT#${data.tenantId}`,
          sk: `COUPON#${coupon.couponId}`,
        },
        UpdateExpression: `
          SET usageCount = usageCount + :one,
              totalRevenue = totalRevenue + :cartValue,
              totalDiscount = totalDiscount + :discount,
              #updatedAt = :updatedAt
        `,
        ExpressionAttributeNames: {
          '#updatedAt': 'updatedAt',
        },
        ExpressionAttributeValues: {
          ':one': 1,
          ':cartValue': data.context.cartValue,
          ':discount': data.discountApplied,
          ':updatedAt': now,
        },
      })
    );

    logger.info('Coupon redeemed', {
      couponId: coupon.couponId,
      code: code.toUpperCase(),
      userId: data.userId,
      orderId: data.orderId,
      discount: data.discountApplied,
    });

    res.json({
      success: true,
      data: {
        redemptionId,
        couponId: coupon.couponId,
        code: code.toUpperCase(),
        discountApplied: data.discountApplied,
        orderId: data.orderId,
        redeemedAt: now,
      },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: now,
      },
    });
  })
);

// Update coupon
router.put(
  '/:couponId',
  asyncHandler(async (req: Request, res: Response) => {
    const couponId = req.params.couponId!;
    const tenantId = req.query.tenantId as string;
    const data = createCouponSchema.partial().omit({ tenantId: true, code: true }).parse(req.body);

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
        TableName: COUPONS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `COUPON#${couponId}`,
        },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(pk)',
        ReturnValues: 'ALL_NEW',
      })
    );

    logger.info('Coupon updated', { couponId, tenantId });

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

// Delete coupon
router.delete(
  '/:couponId',
  asyncHandler(async (req: Request, res: Response) => {
    const couponId = req.params.couponId!;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    await docClient.send(
      new DeleteCommand({
        TableName: COUPONS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `COUPON#${couponId}`,
        },
        ConditionExpression: 'attribute_exists(pk)',
      })
    );

    logger.info('Coupon deleted', { couponId, tenantId });

    res.json({
      success: true,
      data: { deleted: true, couponId },
      meta: {
        requestId: req.headers['x-request-id'],
        timestamp: new Date().toISOString(),
      },
    });
  })
);

// Get coupon analytics
router.get(
  '/:couponId/analytics',
  asyncHandler(async (req: Request, res: Response) => {
    const couponId = req.params.couponId!;
    const tenantId = req.query.tenantId as string;

    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }

    // Get coupon
    const couponResult = await docClient.send(
      new GetCommand({
        TableName: COUPONS_TABLE,
        Key: {
          pk: `TENANT#${tenantId}`,
          sk: `COUPON#${couponId}`,
        },
      })
    );

    if (!couponResult.Item) {
      throw new NotFoundError('Coupon');
    }

    const coupon = couponResult.Item;

    // Get redemptions
    const redemptionsResult = await docClient.send(
      new QueryCommand({
        TableName: REDEMPTIONS_TABLE,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: {
          ':pk': `COUPON#${couponId}`,
        },
      })
    );

    const redemptions = redemptionsResult.Items || [];

    res.json({
      success: true,
      data: {
        couponId,
        code: coupon.code,
        name: coupon.name,
        stats: {
          totalRedemptions: coupon.usageCount || 0,
          totalRevenue: coupon.totalRevenue || 0,
          totalDiscount: coupon.totalDiscount || 0,
          averageOrderValue: redemptions.length > 0
            ? (coupon.totalRevenue || 0) / redemptions.length
            : 0,
          averageDiscount: redemptions.length > 0
            ? (coupon.totalDiscount || 0) / redemptions.length
            : 0,
        },
        usageLimit: coupon.usageLimit,
        remaining: coupon.usageLimit?.total
          ? Math.max(0, coupon.usageLimit.total - (coupon.usageCount || 0))
          : null,
        validity: {
          validFrom: coupon.validFrom,
          validTo: coupon.validTo,
          isActive: coupon.isActive,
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
async function validateCouponEligibility(
  coupon: Record<string, unknown>,
  data: z.infer<typeof validateCouponSchema>,
  now: string
): Promise<{ valid: boolean; reason?: string; message?: string }> {
  // Check if active
  if (!coupon.isActive) {
    return { valid: false, reason: 'COUPON_INACTIVE', message: 'Coupon is not active' };
  }

  // Check validity period
  if (coupon.validFrom && coupon.validFrom > now) {
    return { valid: false, reason: 'COUPON_NOT_YET_VALID', message: 'Coupon is not yet valid' };
  }
  if (coupon.validTo && coupon.validTo < now) {
    return { valid: false, reason: 'COUPON_EXPIRED', message: 'Coupon has expired' };
  }

  // Check usage limits
  const usageLimit = coupon.usageLimit as Record<string, number> | undefined;
  if (usageLimit?.total && (coupon.usageCount as number) >= usageLimit.total) {
    return { valid: false, reason: 'USAGE_LIMIT_REACHED', message: 'Coupon usage limit reached' };
  }

  // Check per-user limit
  if (usageLimit?.perUser) {
    const userRedemptions = await docClient.send(
      new QueryCommand({
        TableName: REDEMPTIONS_TABLE,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :gsi1pk AND begins_with(gsi1sk, :couponPrefix)',
        ExpressionAttributeValues: {
          ':gsi1pk': `USER#${data.userId}`,
          ':couponPrefix': `COUPON#${coupon.couponId}#`,
        },
      })
    );

    if ((userRedemptions.Items?.length || 0) >= usageLimit.perUser) {
      return { valid: false, reason: 'USER_LIMIT_REACHED', message: 'You have already used this coupon' };
    }
  }

  // Check minimum purchase
  if (coupon.minPurchase && data.context.cartValue < (coupon.minPurchase as number)) {
    return {
      valid: false,
      reason: 'MIN_PURCHASE_NOT_MET',
      message: `Minimum purchase of ${coupon.minPurchase} required`,
    };
  }

  // Check conditions
  const conditions = coupon.conditions as Record<string, unknown> | undefined;
  if (conditions) {
    // New customers only
    if (conditions.newCustomersOnly && !data.context.isNewCustomer) {
      return { valid: false, reason: 'NEW_CUSTOMERS_ONLY', message: 'Coupon is for new customers only' };
    }

    // Existing customers only
    if (conditions.existingCustomersOnly && data.context.isNewCustomer) {
      return { valid: false, reason: 'EXISTING_CUSTOMERS_ONLY', message: 'Coupon is for existing customers only' };
    }

    // First purchase only
    if (conditions.firstPurchaseOnly && !data.context.isFirstPurchase) {
      return { valid: false, reason: 'FIRST_PURCHASE_ONLY', message: 'Coupon is for first purchase only' };
    }

    // Segment check
    if (conditions.userSegments && (conditions.userSegments as string[]).length > 0) {
      const userSegments = data.context.userSegments || [];
      if (!(conditions.userSegments as string[]).some(s => userSegments.includes(s))) {
        return { valid: false, reason: 'SEGMENT_NOT_ELIGIBLE', message: 'You are not eligible for this coupon' };
      }
    }

    // Min cart items
    if (conditions.minCartItems && (data.context.cartItems?.length || 0) < (conditions.minCartItems as number)) {
      return {
        valid: false,
        reason: 'MIN_ITEMS_NOT_MET',
        message: `Minimum ${conditions.minCartItems} items required`,
      };
    }
  }

  // Check applicable products
  if (coupon.applicableProducts && (coupon.applicableProducts as string[]).length > 0) {
    const cartProductIds = data.context.cartItems?.map(i => i.productId) || [];
    if (!cartProductIds.some(p => (coupon.applicableProducts as string[]).includes(p))) {
      return { valid: false, reason: 'NO_APPLICABLE_PRODUCTS', message: 'Coupon not applicable to cart items' };
    }
  }

  // Check applicable plans
  if (coupon.applicablePlans && (coupon.applicablePlans as string[]).length > 0) {
    if (!data.context.subscriptionPlan || !(coupon.applicablePlans as string[]).includes(data.context.subscriptionPlan)) {
      return { valid: false, reason: 'PLAN_NOT_ELIGIBLE', message: 'Coupon not applicable to your subscription plan' };
    }
  }

  return { valid: true };
}

function calculateDiscount(coupon: Record<string, unknown>, context: z.infer<typeof validateCouponSchema>['context']): number {
  const type = coupon.type as string;
  const value = coupon.value as number;

  switch (type) {
    case 'percentage':
      let discount = context.cartValue * (value / 100);
      if (coupon.maxDiscount) {
        discount = Math.min(discount, coupon.maxDiscount as number);
      }
      return Math.round(discount * 100) / 100;

    case 'fixed':
      return Math.min(value, context.cartValue);

    case 'free_shipping':
      // Return 0 as shipping discount is handled separately
      return 0;

    case 'buy_x_get_y':
      // Would need product prices to calculate
      return 0;

    case 'free_trial':
      // No monetary discount
      return 0;

    default:
      return 0;
  }
}

export const couponRoutes = router;
