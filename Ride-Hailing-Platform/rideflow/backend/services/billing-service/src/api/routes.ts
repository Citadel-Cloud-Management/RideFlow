import { Router, Request, Response, NextFunction } from 'express';
import Stripe from 'stripe';
import { StripeService } from '../services/stripe-service';
import { prisma } from '../database/prisma';
import { config } from '../config';
import { z } from 'zod';
import pino from 'pino';

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

const stripeService = new StripeService(prisma);
const stripe = new Stripe(config.stripe.secretKey, { apiVersion: '2023-10-16' });

const router = Router();

// --- Auth Middleware (CRITICAL: Council finding C-02) ---
import jsonwebtoken from 'jsonwebtoken';

function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({
      success: false, data: null,
      error: { code: 'UNAUTHORIZED', message: 'Bearer token required' },
    });
    return;
  }
  try {
    const token = authHeader.substring(7);
    const decoded = jsonwebtoken.verify(token, config.jwt.secret) as {
      userId: string; role: string; tenantId?: string;
    };
    (req as any).userId = decoded.userId;
    (req as any).userRole = decoded.role;
    (req as any).tenantId = decoded.tenantId;
    next();
  } catch {
    res.status(401).json({
      success: false, data: null,
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
    });
  }
}

// Apply auth to all routes EXCEPT Stripe webhook (uses signature verification)
router.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/webhooks/stripe') return next();
  authenticate(req, res, next);
});

function validate(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      res.status(400).json({
        success: false, data: null,
        error: { code: 'VALIDATION_FAILED', message: 'Invalid input', details },
      });
      return;
    }
    req.body = result.data;
    next();
  };
}

// --- Schemas ---

const createSubscriptionSchema = z.object({
  tenantId: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  plan: z.enum(['STARTER', 'GROWTH', 'ENTERPRISE']),
  interval: z.enum(['monthly', 'annual']),
  paymentMethodId: z.string().optional(),
});

const upgradeSubscriptionSchema = z.object({
  newPlan: z.enum(['STARTER', 'GROWTH', 'ENTERPRISE']),
  interval: z.enum(['monthly', 'annual']),
});

// --- Subscription Routes ---

router.post(
  '/subscriptions',
  validate(createSubscriptionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await stripeService.createCustomerAndSubscription(req.body);
      res.status(201).json({ success: true, data: result, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/subscriptions/:tenantId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subscription = await stripeService.getSubscription(req.params.tenantId);
      if (!subscription) {
        res.status(404).json({
          success: false, data: null,
          error: { code: 'SUBSCRIPTION_NOT_FOUND', message: 'No subscription found' },
        });
        return;
      }
      res.json({ success: true, data: subscription, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/subscriptions/:tenantId/upgrade',
  validate(upgradeSubscriptionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await stripeService.upgradeSubscription({
        tenantId: req.params.tenantId,
        ...req.body,
      });
      res.json({ success: true, data: { message: 'Subscription upgraded' }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/subscriptions/:tenantId/cancel',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const immediate = req.query.immediate === 'true';
      await stripeService.cancelSubscription(req.params.tenantId, immediate);
      res.json({ success: true, data: { message: 'Subscription cancelled' }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/subscriptions/:tenantId/resume',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await stripeService.resumeSubscription(req.params.tenantId);
      res.json({ success: true, data: { message: 'Subscription resumed' }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- Invoice Routes ---

router.get(
  '/invoices/:tenantId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit } = req.query;
      const result = await stripeService.getInvoices(req.params.tenantId, {
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });
      res.json({
        success: true, data: result.invoices, error: null,
        meta: { total: result.total, page: page ? parseInt(page as string, 10) : 1, limit: limit ? parseInt(limit as string, 10) : 20 },
      });
    } catch (error) {
      next(error);
    }
  }
);

// --- Billing Portal ---

router.post(
  '/billing-portal/:tenantId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawReturnUrl = req.body.returnUrl || `${req.protocol}://${req.get('host')}/dashboard`;
      // Validate returnUrl against allowed origins to prevent open redirect
      const allowedOrigins = config.corsOrigins || [];
      let returnUrl: string;
      try {
        const parsed = new URL(rawReturnUrl);
        if (!allowedOrigins.some((origin: string) => parsed.origin === origin)) {
          res.status(400).json({
            success: false, data: null,
            error: { code: 'INVALID_RETURN_URL', message: 'returnUrl must match an allowed origin' },
          });
          return;
        }
        returnUrl = rawReturnUrl;
      } catch {
        res.status(400).json({
          success: false, data: null,
          error: { code: 'INVALID_RETURN_URL', message: 'returnUrl must be a valid URL' },
        });
        return;
      }
      const url = await stripeService.createBillingPortalSession(req.params.tenantId, returnUrl);
      res.json({ success: true, data: { url }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- Usage Reporting ---

const usageReportSchema = z.object({
  metric: z.string().min(1).max(100).regex(/^[a-z_]+$/, 'Metric must be lowercase with underscores'),
  quantity: z.number().int().min(0).max(1_000_000),
});

router.post(
  '/usage/:tenantId',
  validate(usageReportSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { metric, quantity } = req.body;
      await stripeService.reportUsage(req.params.tenantId, metric, quantity);
      res.json({ success: true, data: { message: 'Usage recorded' }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- Stripe Webhook (raw body required) ---

router.post(
  '/webhooks/stripe',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sig = req.headers['stripe-signature'];
      if (!sig || typeof sig !== 'string') {
        res.status(400).json({
          success: false, data: null,
          error: { code: 'WEBHOOK_ERROR', message: 'Missing stripe-signature header' },
        });
        return;
      }
      const event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        config.stripe.webhookSecret
      );

      await stripeService.handleWebhookEvent(event);
      res.json({ received: true });
    } catch (error) {
      // Never leak internal error details in webhook responses
      logger.error({ error }, 'Stripe webhook processing failed');
      res.status(400).json({
        success: false,
        data: null,
        error: { code: 'WEBHOOK_ERROR', message: 'Webhook signature verification failed' },
      });
    }
  }
);

export const billingRoutes = router;
