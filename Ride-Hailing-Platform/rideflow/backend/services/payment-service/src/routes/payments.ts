import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { unifiedPaymentService } from '../services/unifiedPaymentService';
import { providerManager } from '../providers';
import { PaymentProvider, Currency, PaymentMethodType, PaymentError } from '../types';
import { logger } from '../config/logger';
import {
  authMiddleware,
  verifyOwnership,
  internalApiMiddleware,
  requireAdmin,
} from '../middleware/auth';
import {
  paymentRateLimiter,
  strictPaymentRateLimiter,
  transactionRateLimiter,
  walletTopUpRateLimiter,
} from '../middleware/rateLimit';
import { paymentIdempotency } from '../middleware/idempotency';

const router = Router();

// ===========================================
// VALIDATION SCHEMAS
// ===========================================

const addPaymentMethodSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
  type: z.nativeEnum(PaymentMethodType),
  token: z.string(),
  billingDetails: z
    .object({
      name: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      address: z.any().optional(),
    })
    .optional(),
  setAsDefault: z.boolean().optional(),
});

const createCheckoutSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
  amount: z.number().positive(),
  currency: z.nativeEnum(Currency),
  description: z.string().optional(),
  successUrl: z.string().url(),
  cancelUrl: z.string().url(),
  metadata: z.record(z.string()).optional(),
});

const subscriptionCheckoutSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
  planId: z.string().uuid(),
  successUrl: z.string().url(),
  cancelUrl: z.string().url(),
  trialDays: z.number().int().min(0).optional(),
  promoCode: z.string().optional(),
});

const createPaymentIntentSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
  amount: z.number().positive(),
  currency: z.nativeEnum(Currency),
  paymentMethodId: z.string().uuid().optional(),
  description: z.string().optional(),
  captureMethod: z.enum(['automatic', 'manual']).optional(),
  metadata: z.record(z.string()).optional(),
  idempotencyKey: z.string().optional(),
});

const walletTopUpSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
  amount: z.number().positive(),
  currency: z.nativeEnum(Currency),
  paymentMethodId: z.string().uuid().optional(),
  returnUrl: z.string().url().optional(),
});

const iapValidateSchema = z.object({
  receipt: z.string(),
  productId: z.string(),
  platform: z.enum(['ios', 'android']),
  isSubscription: z.boolean(),
});

const refundSchema = z.object({
  amount: z.number().positive().optional(),
  reason: z.string().optional(),
});

// ===========================================
// MIDDLEWARE
// ===========================================

// Validation middleware
const validate =
  (schema: z.ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.errors,
        });
      }
      next(error);
    }
  };

// Error handler
const handleError = (error: any, req: Request, res: Response, next: NextFunction) => {
  logger.error({ error: error.message, path: req.path }, 'Payment API error');

  if (error instanceof PaymentError) {
    return res.status(400).json({
      success: false,
      error: error.message,
      code: error.code,
      provider: error.provider,
    });
  }

  res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
};

// ===========================================
// PROVIDER INFO
// ===========================================

router.get('/providers', (req: Request, res: Response) => {
  const providers = unifiedPaymentService.getEnabledProviders();
  res.json({ success: true, data: providers });
});

// ===========================================
// PAYMENT METHODS (Authenticated + Ownership Verified)
// ===========================================

router.get(
  '/users/:userId/payment-methods',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const methods = await unifiedPaymentService.getPaymentMethods(req.params.userId);
      res.json({ success: true, data: methods });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/users/:userId/payment-methods',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  validate(addPaymentMethodSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const method = await unifiedPaymentService.addPaymentMethod({
        userId: req.params.userId,
        ...req.body,
      });
      res.status(201).json({ success: true, data: method });
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  '/users/:userId/payment-methods/:methodId',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await unifiedPaymentService.deletePaymentMethod(req.params.userId, req.params.methodId);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  '/users/:userId/payment-methods/:methodId/default',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await unifiedPaymentService.setDefaultPaymentMethod(req.params.userId, req.params.methodId);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// CHECKOUT SESSIONS (Authenticated)
// ===========================================

router.post(
  '/checkout-session',
  authMiddleware,
  transactionRateLimiter,
  paymentIdempotency,
  validate(createCheckoutSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Use authenticated user ID
      const userId = req.user!.id;

      const session = await unifiedPaymentService.createCheckoutSession({
        userId,
        ...req.body,
      });
      res.json({ success: true, data: session });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/subscriptions/checkout',
  authMiddleware,
  transactionRateLimiter,
  paymentIdempotency,
  validate(subscriptionCheckoutSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Use authenticated user ID
      const userId = req.user!.id;

      const session = await unifiedPaymentService.createSubscriptionCheckout({
        userId,
        ...req.body,
      });
      res.json({ success: true, data: session });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// PAYMENT INTENTS (Authenticated)
// ===========================================

router.post(
  '/payment-intents',
  authMiddleware,
  transactionRateLimiter,
  paymentIdempotency,
  validate(createPaymentIntentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Use authenticated user ID
      const userId = req.user!.id;

      const intent = await unifiedPaymentService.createPaymentIntent({
        userId,
        ...req.body,
      });
      res.json({ success: true, data: intent });
    } catch (error) {
      next(error);
    }
  }
);

// Capture and Refund require internal API key (service-to-service) or admin access
router.post(
  '/transactions/:transactionId/capture',
  internalApiMiddleware,
  strictPaymentRateLimiter,
  paymentIdempotency,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await unifiedPaymentService.capturePayment(
        req.params.transactionId,
        req.body.amount
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/transactions/:transactionId/refund',
  internalApiMiddleware,
  strictPaymentRateLimiter,
  paymentIdempotency,
  validate(refundSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await unifiedPaymentService.refundPayment({
        transactionId: req.params.transactionId,
        ...req.body,
      });
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// WALLET (Authenticated + Ownership Verified)
// ===========================================

router.get(
  '/wallet/:userId',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const balance = await unifiedPaymentService.getWalletBalance(req.params.userId);
      res.json({ success: true, data: balance });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/wallet/topup',
  authMiddleware,
  walletTopUpRateLimiter,
  paymentIdempotency,
  validate(walletTopUpSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Use authenticated user ID
      const userId = req.user!.id;

      const result = await unifiedPaymentService.topUpWallet({
        userId,
        ...req.body,
      });
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// COINS
// ===========================================

router.get('/coins/packages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const packages = await unifiedPaymentService.getCoinPackages();
    res.json({ success: true, data: packages });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// SUBSCRIPTIONS / PLANS
// ===========================================

router.get('/plans', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userType = req.query.userType as string | undefined;
    const plans = await unifiedPaymentService.getPlans(userType);
    res.json({ success: true, data: plans });
  } catch (error) {
    next(error);
  }
});

router.get(
  '/subscriptions/:userId',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subscription = await unifiedPaymentService.getActiveSubscription(req.params.userId);
      res.json({ success: true, data: subscription });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/subscriptions/:userId/cancel',
  authMiddleware,
  verifyOwnership('userId'),
  strictPaymentRateLimiter,
  paymentIdempotency,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const cancelImmediately = req.body.immediately === true;
      const result = await unifiedPaymentService.cancelSubscription(req.params.userId, cancelImmediately);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// IAP VALIDATION (Authenticated)
// ===========================================

router.post(
  '/iap/validate',
  authMiddleware,
  transactionRateLimiter,
  validate(iapValidateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Use authenticated user ID
      const userId = req.user!.id;

      const result = await unifiedPaymentService.validateIAPPurchase({
        userId,
        ...req.body,
      });
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// TRANSACTION HISTORY (Authenticated + Ownership Verified)
// ===========================================

router.get(
  '/users/:userId/transactions',
  authMiddleware,
  verifyOwnership('userId'),
  paymentRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { type, status, limit, offset, startDate, endDate } = req.query;

      const result = await unifiedPaymentService.getTransactionHistory(req.params.userId, {
        type: type as any,
        status: status as any,
        limit: limit ? parseInt(limit as string) : undefined,
        offset: offset ? parseInt(offset as string) : undefined,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
      });

      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// STRIPE-SPECIFIC ENDPOINTS
// ===========================================

router.post('/stripe/setup-intent', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { customerId } = req.body;
    if (!customerId) {
      return res.status(400).json({ success: false, error: 'Customer ID required' });
    }

    const stripe = providerManager.stripe;
    const result = await stripe.createSetupIntent(customerId);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/stripe/billing-portal', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { customerId, returnUrl } = req.body;
    if (!customerId || !returnUrl) {
      return res.status(400).json({ success: false, error: 'Customer ID and return URL required' });
    }

    const stripe = providerManager.stripe;
    const url = await stripe.createBillingPortalSession(customerId, returnUrl);
    res.json({ success: true, data: { url } });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// PAYPAL-SPECIFIC ENDPOINTS
// ===========================================

router.post('/paypal/create-order', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.headers['x-user-id'] as string || req.body.userId;
    const { amount, currency, description, returnUrl, cancelUrl } = req.body;

    const paypal = providerManager.paypal;
    const result = await paypal.createPaymentIntent({
      userId,
      amount,
      currency,
      description,
      returnUrl,
      cancelUrl,
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/paypal/capture/:orderId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const paypal = providerManager.paypal;
    const result = await paypal.capturePayment(req.params.orderId);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/paypal/client-token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const paypal = providerManager.paypal;
    const token = await paypal.generateClientToken();
    res.json({ success: true, data: { clientToken: token } });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// FLUTTERWAVE-SPECIFIC ENDPOINTS
// ===========================================

router.post('/flutterwave/init', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.headers['x-user-id'] as string || req.body.userId;
    const { amount, currency, email, name, phone, returnUrl } = req.body;

    const flutterwave = providerManager.flutterwave;
    const result = await flutterwave.createPaymentIntent({
      userId,
      amount,
      currency,
      returnUrl,
      metadata: { email, name, phone },
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/flutterwave/verify/:reference', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const flutterwave = providerManager.flutterwave;
    const result = await flutterwave.verifyByReference(req.params.reference);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/flutterwave/banks/:country', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const flutterwave = providerManager.flutterwave;
    const banks = await flutterwave.getBanks(req.params.country);
    res.json({ success: true, data: banks });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// PAYSTACK-SPECIFIC ENDPOINTS
// ===========================================

router.post('/paystack/init', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.headers['x-user-id'] as string || req.body.userId;
    const { amount, currency, email, returnUrl } = req.body;

    const paystack = providerManager.paystack;
    const result = await paystack.createPaymentIntent({
      userId,
      amount,
      currency: currency || Currency.NGN,
      returnUrl,
      metadata: { email },
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/paystack/verify/:reference', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const paystack = providerManager.paystack;
    const result = await paystack.capturePayment(req.params.reference);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/paystack/banks', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const currency = (req.query.currency as Currency) || Currency.NGN;
    const paystack = providerManager.paystack;
    const banks = await paystack.getBanks(currency);
    res.json({ success: true, data: banks });
  } catch (error) {
    next(error);
  }
});

router.post('/paystack/resolve-account', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { accountNumber, bankCode } = req.body;
    const paystack = providerManager.paystack;
    const result = await paystack.resolveAccountNumber(accountNumber, bankCode);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

// Apply error handler
router.use(handleError);

export { router as paymentRoutes };
