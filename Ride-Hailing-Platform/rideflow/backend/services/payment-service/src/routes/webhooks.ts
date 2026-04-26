import { Router, Request, Response } from 'express';
import { prisma } from '../database';
import { logger } from '../config/logger';
import {
  stripeProvider,
  paypalProvider,
  flutterwaveProvider,
  paystackProvider,
  appleIAPProvider,
  googlePlayProvider,
} from '../providers';
import {
  PaymentProvider,
  TransactionStatus,
  SubscriptionStatus,
} from '../types';

const router = Router();

/**
 * Result of attempting to acquire a webhook event lock
 */
type AcquireLockResult =
  | { acquired: true }
  | { acquired: false; reason: 'already_processed' | 'already_processing' };

/**
 * Atomically attempt to acquire a lock on a webhook event for processing.
 * Uses database unique constraint to prevent race conditions.
 *
 * This replaces the non-atomic isEventProcessed check. By trying to insert first,
 * we ensure only one concurrent request can successfully "claim" an event.
 */
async function tryAcquireEventLock(
  eventId: string,
  provider: PaymentProvider,
  eventType: string,
  payload: any
): Promise<AcquireLockResult> {
  try {
    // Attempt to create the record atomically.
    // If it already exists, the unique constraint will cause this to fail.
    await prisma.webhookEvent.create({
      data: {
        event_id: eventId,
        provider,
        event_type: eventType,
        payload,
        status: 'processing',
        processed_at: null,
        error_message: null,
      },
    });

    // Successfully created - we have the lock
    return { acquired: true };
  } catch (error: any) {
    // Check if this is a unique constraint violation (P2002 in Prisma)
    if (error.code === 'P2002') {
      // Record already exists - check its current status
      const existing = await prisma.webhookEvent.findUnique({
        where: {
          provider_event_id: {
            provider,
            event_id: eventId,
          },
        },
      });

      if (existing?.status === 'processed') {
        return { acquired: false, reason: 'already_processed' };
      }

      // Still processing or failed - another instance is handling it
      return { acquired: false, reason: 'already_processing' };
    }

    // Re-throw unexpected errors
    throw error;
  }
}

/**
 * Mark a webhook event as successfully processed
 */
async function markEventProcessed(
  eventId: string,
  provider: PaymentProvider
): Promise<void> {
  await prisma.webhookEvent.update({
    where: {
      provider_event_id: {
        provider,
        event_id: eventId,
      },
    },
    data: {
      status: 'processed',
      processed_at: new Date(),
    },
  });
}

/**
 * Mark a webhook event as failed
 */
async function markEventFailed(
  eventId: string,
  provider: PaymentProvider,
  error: string
): Promise<void> {
  await prisma.webhookEvent.update({
    where: {
      provider_event_id: {
        provider,
        event_id: eventId,
      },
    },
    data: {
      status: 'failed',
      processed_at: new Date(),
      error_message: error,
    },
  });
}

/**
 * Record a failed webhook event that couldn't acquire a lock
 * (used when we couldn't even parse or validate the webhook properly)
 */
async function recordFailedWebhook(
  eventId: string,
  provider: PaymentProvider,
  eventType: string,
  payload: any,
  error: string
): Promise<void> {
  await prisma.webhookEvent.upsert({
    where: {
      provider_event_id: {
        provider,
        event_id: eventId,
      },
    },
    update: {
      status: 'failed',
      processed_at: new Date(),
      error_message: error,
    },
    create: {
      event_id: eventId,
      provider,
      event_type: eventType,
      payload,
      status: 'failed',
      processed_at: new Date(),
      error_message: error,
    },
  });
}

/**
 * Stripe Webhook Handler
 * POST /api/webhooks/stripe
 */
router.post('/stripe', async (req: Request, res: Response) => {
  const signature = req.headers['stripe-signature'] as string;

  if (!signature) {
    return res.status(400).json({ error: 'Missing stripe-signature header' });
  }

  try {
    // Verify webhook signature
    const event = await stripeProvider.verifyWebhook(req.body, signature);

    // Atomically try to acquire lock on this event
    const lockResult = await tryAcquireEventLock(
      event.id,
      PaymentProvider.stripe,
      event.type,
      event.data
    );

    if (!lockResult.acquired) {
      logger.info({ eventId: event.id, reason: lockResult.reason }, 'Stripe webhook already processed or processing');
      return res.json({ received: true, status: lockResult.reason });
    }

    logger.info({ eventType: event.type, eventId: event.id }, 'Processing Stripe webhook');

    try {
      // Handle the event
      await handleStripeEvent(event);

      // Mark as processed
      await markEventProcessed(event.id, PaymentProvider.stripe);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(event.id, PaymentProvider.stripe, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'Stripe webhook error');

    // Record failed webhook if we can extract the event ID and haven't already recorded it
    if (req.body?.id) {
      await recordFailedWebhook(
        req.body.id,
        PaymentProvider.stripe,
        req.body.type || 'unknown',
        req.body,
        error.message
      );
    }

    res.status(400).json({ error: error.message });
  }
});

async function handleStripeEvent(event: any): Promise<void> {
  const data = event.data;

  switch (event.type) {
    case 'payment_intent.succeeded':
      await handlePaymentIntentSucceeded(data, PaymentProvider.stripe);
      break;

    case 'payment_intent.payment_failed':
      await handlePaymentIntentFailed(data, PaymentProvider.stripe);
      break;

    case 'charge.refunded':
      await handleChargeRefunded(data, PaymentProvider.stripe);
      break;

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await handleSubscriptionUpdated(data, PaymentProvider.stripe);
      break;

    case 'customer.subscription.deleted':
      await handleSubscriptionCanceled(data, PaymentProvider.stripe);
      break;

    case 'invoice.payment_succeeded':
      await handleInvoicePaymentSucceeded(data);
      break;

    case 'invoice.payment_failed':
      await handleInvoicePaymentFailed(data);
      break;

    case 'checkout.session.completed':
      await handleCheckoutSessionCompleted(data);
      break;

    default:
      logger.debug({ eventType: event.type }, 'Unhandled Stripe event type');
  }
}

/**
 * PayPal Webhook Handler
 * POST /api/webhooks/paypal
 *
 * Security: Validates PayPal webhook signature before processing
 */
router.post('/paypal', async (req: Request, res: Response) => {
  // Validate required PayPal signature headers are present
  const requiredHeaders = [
    'paypal-transmission-id',
    'paypal-transmission-time',
    'paypal-transmission-sig',
    'paypal-cert-url',
    'paypal-auth-algo',
  ];

  const missingHeaders = requiredHeaders.filter(h => !req.headers[h]);
  if (missingHeaders.length > 0) {
    logger.warn({ missingHeaders }, 'PayPal webhook missing required signature headers');
    return res.status(401).json({
      error: 'Missing required PayPal signature headers',
      code: 'INVALID_SIGNATURE',
    });
  }

  const headers = {
    'paypal-transmission-id': req.headers['paypal-transmission-id'] as string,
    'paypal-transmission-time': req.headers['paypal-transmission-time'] as string,
    'paypal-transmission-sig': req.headers['paypal-transmission-sig'] as string,
    'paypal-cert-url': req.headers['paypal-cert-url'] as string,
    'paypal-auth-algo': req.headers['paypal-auth-algo'] as string,
  };

  try {
    // Verify webhook signature using PayPal SDK
    // This validates the webhook came from PayPal and hasn't been tampered with
    const webhookEvent = await paypalProvider.verifyWebhook(req.body, JSON.stringify(headers));

    const event = req.body;

    // Atomically try to acquire lock on this event
    const lockResult = await tryAcquireEventLock(
      event.id,
      PaymentProvider.paypal,
      event.event_type,
      event.resource
    );

    if (!lockResult.acquired) {
      logger.info({ eventId: event.id, reason: lockResult.reason }, 'PayPal webhook already processed or processing');
      return res.json({ received: true, status: lockResult.reason });
    }

    logger.info({ eventType: event.event_type, eventId: event.id }, 'Processing PayPal webhook');

    try {
      // Handle the event
      await handlePayPalEvent(event);

      // Mark as processed
      await markEventProcessed(event.id, PaymentProvider.paypal);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(event.id, PaymentProvider.paypal, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'PayPal webhook error');

    // Check if this is a signature verification failure
    const isSignatureError =
      error.message?.includes('verification failed') ||
      error.message?.includes('WEBHOOK_VERIFICATION_FAILED') ||
      error.code === 'WEBHOOK_VERIFICATION_FAILED';

    if (isSignatureError) {
      // Return 401 for invalid signatures - this is a security violation
      logger.warn({ ip: req.ip }, 'PayPal webhook signature verification failed');
      return res.status(401).json({
        error: 'Invalid webhook signature',
        code: 'INVALID_SIGNATURE',
      });
    }

    // For other errors, record the failed webhook and return 400
    if (req.body?.id) {
      await recordFailedWebhook(
        req.body.id,
        PaymentProvider.paypal,
        req.body.event_type || 'unknown',
        req.body,
        error.message
      );
    }

    res.status(400).json({ error: error.message });
  }
});

async function handlePayPalEvent(event: any): Promise<void> {
  const resource = event.resource;

  switch (event.event_type) {
    case 'PAYMENT.CAPTURE.COMPLETED':
      await handlePaymentCaptureCompleted(resource, PaymentProvider.paypal);
      break;

    case 'PAYMENT.CAPTURE.DENIED':
    case 'PAYMENT.CAPTURE.DECLINED':
      await handlePaymentCaptureFailed(resource, PaymentProvider.paypal);
      break;

    case 'PAYMENT.CAPTURE.REFUNDED':
      await handlePaymentRefunded(resource, PaymentProvider.paypal);
      break;

    case 'BILLING.SUBSCRIPTION.ACTIVATED':
    case 'BILLING.SUBSCRIPTION.UPDATED':
      await handlePayPalSubscriptionUpdated(resource);
      break;

    case 'BILLING.SUBSCRIPTION.CANCELLED':
    case 'BILLING.SUBSCRIPTION.EXPIRED':
      await handlePayPalSubscriptionCanceled(resource);
      break;

    case 'BILLING.SUBSCRIPTION.PAYMENT.FAILED':
      await handlePayPalSubscriptionPaymentFailed(resource);
      break;

    default:
      logger.debug({ eventType: event.event_type }, 'Unhandled PayPal event type');
  }
}

/**
 * Flutterwave Webhook Handler
 * POST /api/webhooks/flutterwave
 *
 * Security: Validates Flutterwave webhook signature (verif-hash) before processing
 */
router.post('/flutterwave', async (req: Request, res: Response) => {
  const signature = req.headers['verif-hash'] as string;

  // Validate signature header is present
  if (!signature) {
    logger.warn({ ip: req.ip }, 'Flutterwave webhook missing verif-hash header');
    return res.status(401).json({
      error: 'Missing Flutterwave signature header (verif-hash)',
      code: 'INVALID_SIGNATURE',
    });
  }

  try {
    // Verify webhook signature using HMAC-SHA256
    // This validates the webhook came from Flutterwave and hasn't been tampered with
    const webhookEvent = await flutterwaveProvider.verifyWebhook(req.body, signature);

    const event = req.body;
    const eventId = event.data?.id?.toString() || `flw_${Date.now()}`;

    // Atomically try to acquire lock on this event
    const lockResult = await tryAcquireEventLock(
      eventId,
      PaymentProvider.flutterwave,
      event.event,
      event.data
    );

    if (!lockResult.acquired) {
      logger.info({ eventId, reason: lockResult.reason }, 'Flutterwave webhook already processed or processing');
      return res.json({ received: true, status: lockResult.reason });
    }

    logger.info({ eventType: event.event, eventId }, 'Processing Flutterwave webhook');

    try {
      // Handle the event
      await handleFlutterwaveEvent(event);

      // Mark as processed
      await markEventProcessed(eventId, PaymentProvider.flutterwave);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(eventId, PaymentProvider.flutterwave, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'Flutterwave webhook error');

    // Check if this is a signature verification failure
    const isSignatureError =
      error.message?.includes('Invalid webhook signature') ||
      error.message?.includes('WEBHOOK_VERIFICATION_FAILED') ||
      error.code === 'WEBHOOK_VERIFICATION_FAILED';

    if (isSignatureError) {
      // Return 401 for invalid signatures - this is a security violation
      logger.warn({ ip: req.ip }, 'Flutterwave webhook signature verification failed');
      return res.status(401).json({
        error: 'Invalid webhook signature',
        code: 'INVALID_SIGNATURE',
      });
    }

    // For other errors, record the failed webhook and return 400
    const eventId = req.body?.data?.id?.toString() || `flw_err_${Date.now()}`;
    await recordFailedWebhook(
      eventId,
      PaymentProvider.flutterwave,
      req.body?.event || 'unknown',
      req.body,
      error.message
    );

    res.status(400).json({ error: error.message });
  }
});

async function handleFlutterwaveEvent(event: any): Promise<void> {
  const data = event.data;

  switch (event.event) {
    case 'charge.completed':
      if (data.status === 'successful') {
        await handlePaymentIntentSucceeded(data, PaymentProvider.flutterwave);
      } else {
        await handlePaymentIntentFailed(data, PaymentProvider.flutterwave);
      }
      break;

    case 'transfer.completed':
      await handleTransferCompleted(data, PaymentProvider.flutterwave);
      break;

    case 'subscription.cancelled':
      await handleFlutterwaveSubscriptionCanceled(data);
      break;

    default:
      logger.debug({ eventType: event.event }, 'Unhandled Flutterwave event type');
  }
}

/**
 * Paystack Webhook Handler
 * POST /api/webhooks/paystack
 */
router.post('/paystack', async (req: Request, res: Response) => {
  const signature = req.headers['x-paystack-signature'] as string;

  try {
    // Verify webhook signature
    const webhookEvent = await paystackProvider.verifyWebhook(req.body, signature);

    const event = req.body;
    const eventId = event.data?.reference || `ps_${Date.now()}`;

    // Atomically try to acquire lock on this event
    const lockResult = await tryAcquireEventLock(
      eventId,
      PaymentProvider.paystack,
      event.event,
      event.data
    );

    if (!lockResult.acquired) {
      logger.info({ eventId, reason: lockResult.reason }, 'Paystack webhook already processed or processing');
      return res.json({ received: true, status: lockResult.reason });
    }

    logger.info({ eventType: event.event, eventId }, 'Processing Paystack webhook');

    try {
      // Handle the event
      await handlePaystackEvent(event);

      // Mark as processed
      await markEventProcessed(eventId, PaymentProvider.paystack);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(eventId, PaymentProvider.paystack, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'Paystack webhook error');

    const eventId = req.body?.data?.reference || `ps_err_${Date.now()}`;
    await recordFailedWebhook(
      eventId,
      PaymentProvider.paystack,
      req.body?.event || 'unknown',
      req.body,
      error.message
    );

    res.status(400).json({ error: error.message });
  }
});

async function handlePaystackEvent(event: any): Promise<void> {
  const data = event.data;

  switch (event.event) {
    case 'charge.success':
      await handlePaymentIntentSucceeded(data, PaymentProvider.paystack);
      break;

    case 'charge.failed':
      await handlePaymentIntentFailed(data, PaymentProvider.paystack);
      break;

    case 'refund.processed':
      await handlePaystackRefund(data);
      break;

    case 'subscription.create':
    case 'subscription.enable':
      await handlePaystackSubscriptionActivated(data);
      break;

    case 'subscription.disable':
    case 'subscription.expiring_cards':
      await handlePaystackSubscriptionDisabled(data);
      break;

    case 'transfer.success':
      await handleTransferCompleted(data, PaymentProvider.paystack);
      break;

    case 'transfer.failed':
      await handleTransferFailed(data, PaymentProvider.paystack);
      break;

    default:
      logger.debug({ eventType: event.event }, 'Unhandled Paystack event type');
  }
}

/**
 * Apple App Store Server Notifications V2
 * POST /api/webhooks/apple
 */
router.post('/apple', async (req: Request, res: Response) => {
  try {
    const { signedPayload } = req.body;

    if (!signedPayload) {
      return res.status(400).json({ error: 'Missing signedPayload' });
    }

    // Decode the notification (basic JWT decode - verification would require Apple's public key)
    const parts = signedPayload.split('.');
    if (parts.length !== 3) {
      return res.status(400).json({ error: 'Invalid JWT format' });
    }

    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    const notification = {
      notificationType: payload.notificationType,
      subtype: payload.subtype,
      notificationUUID: payload.notificationUUID,
      data: payload.data,
    };

    // Check idempotency using notification UUID
    const eventId = notification.notificationUUID || `apple_${Date.now()}`;
    const lockResult = await tryAcquireEventLock(eventId, PaymentProvider.apple_iap, notification.notificationType, notification);

    if (!lockResult.acquired) {
      logger.info({ eventId, reason: lockResult.reason }, 'Apple notification already processed or processing');
      return res.json({ received: true, status: 'already_processed' });
    }

    logger.info(
      { notificationType: notification.notificationType, eventId },
      'Processing Apple notification'
    );

    try {
      // Handle the notification
      await handleAppleNotification(notification);

      // Mark as processed
      await markEventProcessed(eventId, PaymentProvider.apple_iap);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(eventId, PaymentProvider.apple_iap, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'Apple webhook error');

    // Record failed webhook if possible
    const failedEventId = `apple_err_${Date.now()}`;
    await recordFailedWebhook(
      failedEventId,
      PaymentProvider.apple_iap,
      'unknown',
      req.body,
      error.message
    );

    res.status(400).json({ error: error.message });
  }
});

async function handleAppleNotification(notification: any): Promise<void> {
  const { notificationType, subtype, data } = notification;

  switch (notificationType) {
    case 'SUBSCRIBED':
      await handleAppleSubscribed(data, subtype);
      break;

    case 'DID_RENEW':
      await handleAppleDidRenew(data);
      break;

    case 'DID_FAIL_TO_RENEW':
      await handleAppleFailedToRenew(data);
      break;

    case 'DID_CHANGE_RENEWAL_STATUS':
      await handleAppleRenewalStatusChange(data, subtype);
      break;

    case 'EXPIRED':
      await handleAppleExpired(data, subtype);
      break;

    case 'GRACE_PERIOD_EXPIRED':
      await handleAppleGracePeriodExpired(data);
      break;

    case 'REFUND':
      await handleAppleRefund(data);
      break;

    case 'REVOKE':
      await handleAppleRevoke(data);
      break;

    case 'CONSUMPTION_REQUEST':
      // App Store requesting consumption info for refund decision
      logger.info({ data }, 'Apple consumption request');
      break;

    default:
      logger.debug({ notificationType }, 'Unhandled Apple notification type');
  }
}

/**
 * Google Play Real-time Developer Notifications (RTDN)
 * POST /api/webhooks/google
 */
router.post('/google', async (req: Request, res: Response) => {
  try {
    // Google sends Pub/Sub message
    const message = req.body.message;

    if (!message?.data) {
      return res.status(400).json({ error: 'Invalid Pub/Sub message' });
    }

    // Decode base64 message data
    const notificationData = JSON.parse(Buffer.from(message.data, 'base64').toString());

    // Check idempotency
    const eventId = message.messageId || `google_${Date.now()}`;
    const lockResult = await tryAcquireEventLock(eventId, PaymentProvider.google_play, 'rtdn', notificationData);

    if (!lockResult.acquired) {
      logger.info({ eventId, reason: lockResult.reason }, 'Google notification already processed or processing');
      return res.json({ received: true, status: 'already_processed' });
    }

    logger.info({ eventId }, 'Processing Google RTDN');

    try {
      // Handle the notification
      await handleGoogleNotification(notificationData);

      // Mark as processed
      await markEventProcessed(eventId, PaymentProvider.google_play);
    } catch (processingError: any) {
      // Mark as failed if processing fails
      await markEventFailed(eventId, PaymentProvider.google_play, processingError.message);
      throw processingError;
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error({ error }, 'Google webhook error');

    // Record failed webhook if possible
    const failedEventId = `google_err_${Date.now()}`;
    await recordFailedWebhook(
      failedEventId,
      PaymentProvider.google_play,
      'rtdn',
      req.body,
      error.message
    );

    res.status(400).json({ error: error.message });
  }
});

async function handleGoogleNotification(notification: any): Promise<void> {
  if (notification.subscriptionNotification) {
    await handleGoogleSubscriptionNotification(notification.subscriptionNotification);
  } else if (notification.oneTimeProductNotification) {
    await handleGoogleOneTimeProductNotification(notification.oneTimeProductNotification);
  } else if (notification.voidedPurchaseNotification) {
    await handleGoogleVoidedPurchase(notification.voidedPurchaseNotification);
  }
}

// =============================================================================
// Common Event Handlers
// =============================================================================

async function handlePaymentIntentSucceeded(data: any, provider: PaymentProvider): Promise<void> {
  // Find transaction by provider reference
  const providerRef = getProviderReference(data, provider);

  const transaction = await prisma.transaction.findFirst({
    where: {
      provider,
      provider_transaction_id: providerRef,
    },
  });

  if (transaction) {
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.captured,
        captured_at: new Date(),
        provider_response: data,
      },
    });

    // Update wallet if this was a top-up
    if (transaction.type === 'wallet_topup') {
      // Security: Use a Prisma transaction with atomic increment to prevent
      // race conditions where concurrent webhook deliveries could credit the
      // wallet multiple times. The `increment` operation maps to SQL
      // `SET balance = balance + $amount` which is atomic.
      await prisma.$transaction(async (tx) => {
        const wallet = await tx.wallet.findFirst({
          where: { user_id: transaction.user_id },
        });

        if (wallet) {
          const updatedWallet = await tx.wallet.update({
            where: { id: wallet.id },
            data: {
              balance: { increment: Number(transaction.amount) },
            },
          });

          await tx.walletLedger.create({
            data: {
              wallet_id: wallet.id,
              type: 'credit',
              amount: transaction.amount,
              balance_after: updatedWallet.balance,
              description: 'Wallet top-up',
              reference_type: 'transaction',
              reference_id: transaction.id,
            },
          });
        }
      });
    }

    logger.info({ transactionId: transaction.id, provider }, 'Payment succeeded');
  } else {
    logger.warn({ providerRef, provider }, 'Transaction not found for payment success');
  }
}

async function handlePaymentIntentFailed(data: any, provider: PaymentProvider): Promise<void> {
  const providerRef = getProviderReference(data, provider);

  const transaction = await prisma.transaction.findFirst({
    where: {
      provider,
      provider_transaction_id: providerRef,
    },
  });

  if (transaction) {
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.failed,
        error_message: getFailureReason(data, provider),
        failed_at: new Date(),
        provider_response: data,
      },
    });

    logger.info({ transactionId: transaction.id, provider }, 'Payment failed');
  }
}

async function handleChargeRefunded(data: any, provider: PaymentProvider): Promise<void> {
  const chargeId = data.id || data.charge;

  const transaction = await prisma.transaction.findFirst({
    where: {
      provider,
      provider_transaction_id: chargeId,
    },
  });

  if (transaction) {
    const refundAmount = data.amount_refunded ? data.amount_refunded / 100 : Number(transaction.amount);

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.refunded,
        refunded_at: new Date(),
        provider_response: data,
      },
    });

    logger.info({ transactionId: transaction.id, refundAmount, provider }, 'Payment refunded');
  }
}

async function handleSubscriptionUpdated(data: any, provider: PaymentProvider): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider,
      provider_subscription_id: data.id,
    },
  });

  if (subscription) {
    const status = mapSubscriptionStatus(data.status, provider);

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status,
        current_period_start: data.current_period_start
          ? new Date(data.current_period_start * 1000)
          : undefined,
        current_period_end: data.current_period_end
          ? new Date(data.current_period_end * 1000)
          : undefined,
        cancel_at_period_end: data.cancel_at_period_end || false,
        metadata: data,
      },
    });

    logger.info({ subscriptionId: subscription.id, status, provider }, 'Subscription updated');
  }
}

async function handleSubscriptionCanceled(data: any, provider: PaymentProvider): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider,
      provider_subscription_id: data.id,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.cancelled,
        cancelled_at: new Date(),
        metadata: data,
      },
    });

    logger.info({ subscriptionId: subscription.id, provider }, 'Subscription canceled');
  }
}

async function handleInvoicePaymentSucceeded(data: any): Promise<void> {
  // Record successful subscription payment
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.stripe,
      provider_subscription_id: data.subscription,
    },
  });

  if (subscription) {
    await prisma.transaction.create({
      data: {
        user_id: subscription.user_id,
        subscription_id: subscription.id,
        type: 'subscription',
        amount: data.amount_paid / 100,
        currency: data.currency.toUpperCase(),
        status: TransactionStatus.captured,
        provider: PaymentProvider.stripe,
        provider_transaction_id: data.id,
        captured_at: new Date(),
        provider_response: data,
      },
    });

    logger.info({ subscriptionId: subscription.id }, 'Subscription payment succeeded');
  }
}

async function handleInvoicePaymentFailed(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.stripe,
      provider_subscription_id: data.subscription,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.past_due,
      },
    });

    logger.info({ subscriptionId: subscription.id }, 'Subscription payment failed');
  }
}

async function handleCheckoutSessionCompleted(data: any): Promise<void> {
  // Handle completed checkout session
  const metadata = data.metadata || {};

  if (metadata.type === 'subscription') {
    // Subscription was created through checkout
    logger.info({ sessionId: data.id }, 'Checkout session completed for subscription');
  } else if (metadata.type === 'one_time') {
    // One-time payment completed
    logger.info({ sessionId: data.id }, 'Checkout session completed for one-time payment');
  }
}

// PayPal-specific handlers
async function handlePaymentCaptureCompleted(data: any, provider: PaymentProvider): Promise<void> {
  await handlePaymentIntentSucceeded(data, provider);
}

async function handlePaymentCaptureFailed(data: any, provider: PaymentProvider): Promise<void> {
  await handlePaymentIntentFailed(data, provider);
}

async function handlePaymentRefunded(data: any, provider: PaymentProvider): Promise<void> {
  await handleChargeRefunded(data, provider);
}

async function handlePayPalSubscriptionUpdated(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.paypal,
      provider_subscription_id: data.id,
    },
  });

  if (subscription) {
    const status = data.status === 'ACTIVE' ? SubscriptionStatus.active : SubscriptionStatus.paused;

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status,
        metadata: data,
      },
    });
  }
}

async function handlePayPalSubscriptionCanceled(data: any): Promise<void> {
  await handleSubscriptionCanceled(data, PaymentProvider.paypal);
}

async function handlePayPalSubscriptionPaymentFailed(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.paypal,
      provider_subscription_id: data.id,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.past_due,
      },
    });
  }
}

// Flutterwave-specific handlers
async function handleTransferCompleted(data: any, provider: PaymentProvider): Promise<void> {
  const payout = await prisma.payout.findFirst({
    where: {
      provider,
      provider_payout_id: data.id?.toString(),
    },
  });

  if (payout) {
    await prisma.payout.update({
      where: { id: payout.id },
      data: {
        status: 'completed',
        processed_at: new Date(),
      },
    });

    logger.info({ payoutId: payout.id, provider }, 'Transfer completed');
  }
}

async function handleTransferFailed(data: any, provider: PaymentProvider): Promise<void> {
  const payout = await prisma.payout.findFirst({
    where: {
      provider,
      provider_payout_id: data.id?.toString(),
    },
  });

  if (payout) {
    await prisma.payout.update({
      where: { id: payout.id },
      data: {
        status: 'failed',
        failure_reason: data.reason || data.message,
        failed_at: new Date(),
      },
    });

    logger.info({ payoutId: payout.id, provider }, 'Transfer failed');
  }
}

async function handleFlutterwaveSubscriptionCanceled(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.flutterwave,
      provider_subscription_id: data.id?.toString(),
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.cancelled,
        cancelled_at: new Date(),
      },
    });
  }
}

// Paystack-specific handlers
async function handlePaystackRefund(data: any): Promise<void> {
  const transaction = await prisma.transaction.findFirst({
    where: {
      provider: PaymentProvider.paystack,
      provider_transaction_id: data.transaction_reference,
    },
  });

  if (transaction) {
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.refunded,
        refunded_at: new Date(),
      },
    });
  }
}

async function handlePaystackSubscriptionActivated(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.paystack,
      provider_subscription_id: data.subscription_code,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.active,
        current_period_start: data.createdAt ? new Date(data.createdAt) : undefined,
        current_period_end: data.next_payment_date ? new Date(data.next_payment_date) : undefined,
      },
    });
  }
}

async function handlePaystackSubscriptionDisabled(data: any): Promise<void> {
  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.paystack,
      provider_subscription_id: data.subscription_code,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.cancelled,
        cancelled_at: new Date(),
      },
    });
  }
}

// Apple-specific handlers
async function handleAppleSubscribed(data: any, subtype: string): Promise<void> {
  // subtype: INITIAL_BUY, RESUBSCRIBE
  const transactionInfo = data?.signedTransactionInfo;

  // Decode transaction info if it's a JWT
  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  // Find or create subscription
  const existingSub = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (existingSub) {
    await prisma.subscription.update({
      where: { id: existingSub.id },
      data: {
        status: SubscriptionStatus.active,
        current_period_end: decodedTransactionInfo?.expiresDate
          ? new Date(decodedTransactionInfo.expiresDate)
          : undefined,
      },
    });
  }

  logger.info({ subtype, transactionInfo: decodedTransactionInfo }, 'Apple subscription created/resumed');
}

async function handleAppleDidRenew(data: any): Promise<void> {
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.active,
        current_period_end: decodedTransactionInfo?.expiresDate
          ? new Date(decodedTransactionInfo.expiresDate)
          : undefined,
      },
    });

    // Record renewal transaction
    await prisma.transaction.create({
      data: {
        user_id: subscription.user_id,
        subscription_id: subscription.id,
        type: 'subscription',
        amount: decodedTransactionInfo?.price ? decodedTransactionInfo.price / 1000 : 0,
        currency: decodedTransactionInfo?.currency || 'USD',
        status: TransactionStatus.captured,
        provider: PaymentProvider.apple_iap,
        provider_transaction_id: decodedTransactionInfo?.transactionId,
        captured_at: new Date(),
      },
    });
  }
}

async function handleAppleFailedToRenew(data: any): Promise<void> {
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.past_due,
      },
    });
  }
}

async function handleAppleRenewalStatusChange(data: any, subtype: string): Promise<void> {
  // subtype: AUTO_RENEW_ENABLED, AUTO_RENEW_DISABLED
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        cancel_at_period_end: subtype === 'AUTO_RENEW_DISABLED',
      },
    });
  }
}

async function handleAppleExpired(data: any, subtype: string): Promise<void> {
  // subtype: VOLUNTARY, BILLING_RETRY, PRICE_INCREASE
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.expired,
        cancelled_at: new Date(),
      },
    });
  }
}

async function handleAppleGracePeriodExpired(data: any): Promise<void> {
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_subscription_id: decodedTransactionInfo?.originalTransactionId,
    },
  });

  if (subscription) {
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.expired,
      },
    });
  }
}

async function handleAppleRefund(data: any): Promise<void> {
  const transactionInfo = data?.signedTransactionInfo;

  let decodedTransactionInfo = transactionInfo;
  if (typeof transactionInfo === 'string' && transactionInfo.includes('.')) {
    const parts = transactionInfo.split('.');
    if (parts.length === 3) {
      decodedTransactionInfo = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    }
  }

  // Find the transaction
  const transaction = await prisma.transaction.findFirst({
    where: {
      provider: PaymentProvider.apple_iap,
      provider_transaction_id: decodedTransactionInfo?.transactionId,
    },
  });

  if (transaction) {
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.refunded,
        refunded_at: new Date(),
      },
    });
  }

  logger.info({ transactionInfo: decodedTransactionInfo }, 'Apple refund processed');
}

async function handleAppleRevoke(data: any): Promise<void> {
  // Family sharing revocation
  const transactionInfo = data?.signedTransactionInfo;

  logger.info({ transactionInfo }, 'Apple access revoked (family sharing)');
}

// Google-specific handlers
async function handleGoogleSubscriptionNotification(notification: any): Promise<void> {
  const { notificationType, purchaseToken, subscriptionId } = notification;

  // Google notification types:
  // 1 = RECOVERED, 2 = RENEWED, 3 = CANCELED, 4 = PURCHASED
  // 5 = ON_HOLD, 6 = IN_GRACE_PERIOD, 7 = RESTARTED
  // 8 = PRICE_CHANGE_CONFIRMED, 9 = DEFERRED, 10 = PAUSED
  // 11 = PAUSE_SCHEDULE_CHANGED, 12 = REVOKED, 13 = EXPIRED

  const subscription = await prisma.subscription.findFirst({
    where: {
      provider: PaymentProvider.google_play,
      provider_subscription_id: purchaseToken,
    },
  });

  if (!subscription) {
    logger.warn({ purchaseToken, subscriptionId }, 'Subscription not found for Google notification');
    return;
  }

  let status: SubscriptionStatus = subscription.status;

  switch (notificationType) {
    case 1: // RECOVERED
    case 2: // RENEWED
    case 4: // PURCHASED
    case 7: // RESTARTED
      status = SubscriptionStatus.active;
      break;
    case 3: // CANCELED
      status = SubscriptionStatus.cancelled;
      break;
    case 5: // ON_HOLD
    case 6: // IN_GRACE_PERIOD
      status = SubscriptionStatus.past_due;
      break;
    case 10: // PAUSED
      status = SubscriptionStatus.paused;
      break;
    case 12: // REVOKED
    case 13: // EXPIRED
      status = SubscriptionStatus.expired;
      break;
  }

  await prisma.subscription.update({
    where: { id: subscription.id },
    data: {
      status,
      cancelled_at: [3, 12, 13].includes(notificationType) ? new Date() : undefined,
    },
  });

  logger.info({ subscriptionId: subscription.id, notificationType, status }, 'Google subscription updated');
}

async function handleGoogleOneTimeProductNotification(notification: any): Promise<void> {
  const { notificationType, purchaseToken, sku } = notification;

  // 1 = PURCHASED, 2 = CANCELED
  if (notificationType === 1) {
    logger.info({ purchaseToken, sku }, 'Google one-time product purchased');
  } else if (notificationType === 2) {
    logger.info({ purchaseToken, sku }, 'Google one-time product canceled');
  }
}

async function handleGoogleVoidedPurchase(notification: any): Promise<void> {
  const { purchaseToken, orderId, productType } = notification;

  // Find and update the transaction
  const transaction = await prisma.transaction.findFirst({
    where: {
      provider: PaymentProvider.google_play,
      provider_transaction_id: orderId,
    },
  });

  if (transaction) {
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: TransactionStatus.refunded,
        refunded_at: new Date(),
      },
    });

    // If it was a subscription, also update the subscription
    if (productType === 1 && transaction.subscription_id) {
      await prisma.subscription.update({
        where: { id: transaction.subscription_id },
        data: {
          status: SubscriptionStatus.cancelled,
          cancelled_at: new Date(),
        },
      });
    }
  }

  logger.info({ purchaseToken, orderId }, 'Google voided purchase processed');
}

// =============================================================================
// Helper Functions
// =============================================================================

function getProviderReference(data: any, provider: PaymentProvider): string {
  switch (provider) {
    case PaymentProvider.stripe:
      return data.id || data.payment_intent;
    case PaymentProvider.paypal:
      return data.id;
    case PaymentProvider.flutterwave:
      return data.id?.toString() || data.tx_ref;
    case PaymentProvider.paystack:
      return data.reference;
    default:
      return data.id;
  }
}

function getFailureReason(data: any, provider: PaymentProvider): string {
  switch (provider) {
    case PaymentProvider.stripe:
      return data.last_payment_error?.message || data.failure_message || 'Payment failed';
    case PaymentProvider.paypal:
      return data.status_details?.[0]?.description || 'Payment failed';
    case PaymentProvider.flutterwave:
      return data.processor_response || 'Payment failed';
    case PaymentProvider.paystack:
      return data.gateway_response || 'Payment failed';
    default:
      return 'Payment failed';
  }
}

function mapSubscriptionStatus(status: string, provider: PaymentProvider): SubscriptionStatus {
  // Stripe status mapping
  if (provider === PaymentProvider.stripe) {
    switch (status) {
      case 'active':
        return SubscriptionStatus.active;
      case 'past_due':
        return SubscriptionStatus.past_due;
      case 'canceled':
        return SubscriptionStatus.cancelled;
      case 'unpaid':
        return SubscriptionStatus.unpaid;
      case 'trialing':
        return SubscriptionStatus.trialing;
      case 'paused':
        return SubscriptionStatus.paused;
      default:
        return SubscriptionStatus.active;
    }
  }

  return SubscriptionStatus.active;
}

export { router as webhookRoutes };
