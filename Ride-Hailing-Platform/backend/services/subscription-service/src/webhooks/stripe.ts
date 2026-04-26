import { Router, Request, Response } from 'express';
import { stripeService } from '../services/stripeService';
import { subscriptionService } from '../services/subscriptionService';
import { logger } from '../config/logger';

const router = Router();

/**
 * Stripe webhook handler
 * POST /webhooks/stripe
 */
router.post(
  '/stripe',
  // Raw body parser for webhook signature verification
  (req, res, next) => {
    if (req.headers['content-type'] === 'application/json') {
      next();
    } else {
      next();
    }
  },
  async (req: Request, res: Response) => {
    const signature = req.headers['stripe-signature'] as string;

    if (!signature) {
      logger.warn('Missing Stripe signature');
      return res.status(400).json({ error: 'Missing signature' });
    }

    try {
      // Construct and verify the event
      const event = stripeService.constructWebhookEvent(
        req.body,
        signature
      );

      logger.info({ eventType: event.type, eventId: event.id }, 'Received Stripe webhook');

      // Handle the event
      await subscriptionService.handleStripeEvent(event);

      res.json({ received: true });
    } catch (error: any) {
      logger.error({ error: error.message }, 'Webhook error');
      return res.status(400).json({ error: error.message });
    }
  }
);

export default router;
