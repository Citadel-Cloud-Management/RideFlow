import { Router, Request, Response, NextFunction } from 'express';
import Stripe from 'stripe';
import { PrismaClient } from '@prisma/client';
import { StripeService } from '../services/stripe-service';
import { config } from '../config';
import { z } from 'zod';

const prisma = new PrismaClient();
const stripeService = new StripeService(prisma);
const stripe = new Stripe(config.stripe.secretKey, { apiVersion: '2024-04-10' });

const router = Router();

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
      const returnUrl = req.body.returnUrl || `${req.protocol}://${req.get('host')}/dashboard`;
      const url = await stripeService.createBillingPortalSession(req.params.tenantId, returnUrl);
      res.json({ success: true, data: { url }, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- Usage Reporting ---

router.post(
  '/usage/:tenantId',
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
      const sig = req.headers['stripe-signature'] as string;
      const event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        config.stripe.webhookSecret
      );

      await stripeService.handleWebhookEvent(event);
      res.json({ received: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Webhook error';
      res.status(400).json({ error: message });
    }
  }
);

export const billingRoutes = router;
