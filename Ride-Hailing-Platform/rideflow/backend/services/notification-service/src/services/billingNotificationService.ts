import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { emailService } from './providers/emailService';
import {
  trialWelcome,
  trialEnding,
  paymentReceipt,
  paymentFailed,
  planUpgraded,
  planDowngraded,
  subscriptionCancelled,
  invoiceReady,
} from '../templates/billingEmails';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BillingEventBase {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly adminEmail: string;
  readonly adminName: string;
}

export interface TrialStartingEvent extends BillingEventBase {
  readonly trialEndDate: string;
}

export interface TrialEndingEvent extends BillingEventBase {
  readonly daysLeft: number;
  readonly upgradeUrl: string;
}

export interface PaymentSucceededEvent extends BillingEventBase {
  readonly amount: string;
  readonly currency: string;
  readonly invoiceUrl: string;
  readonly planName: string;
}

export interface PaymentFailedEvent extends BillingEventBase {
  readonly amount: string;
  readonly retryUrl: string;
  readonly nextRetryDate: string;
}

export interface SubscriptionUpgradedEvent extends BillingEventBase {
  readonly oldPlan: string;
  readonly newPlan: string;
  readonly effectiveDate: string;
}

export interface SubscriptionDowngradedEvent extends BillingEventBase {
  readonly oldPlan: string;
  readonly newPlan: string;
  readonly effectiveDate: string;
  readonly removedFeatures: ReadonlyArray<string>;
}

export interface SubscriptionCancelledEvent extends BillingEventBase {
  readonly endDate: string;
  readonly reactivateUrl: string;
}

export interface InvoiceCreatedEvent extends BillingEventBase {
  readonly amount: string;
  readonly invoiceUrl: string;
  readonly dueDate: string;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

const redis = new Redis(config.redis.url);

/** Redis key for per-tenant monthly notification count. */
function monthlyCountKey(tenantId: string): string {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `billing:notifications:${tenantId}:${month}`;
}

/** Redis key for tenant-level billing email preference. */
function tenantPrefKey(tenantId: string): string {
  return `tenant:${tenantId}:billing_email_prefs`;
}

/**
 * Check whether the tenant has opted out of billing emails.
 * Default is opted-in (emails enabled) when no preference is stored.
 */
async function isBillingEmailEnabled(tenantId: string): Promise<boolean> {
  const pref = await redis.get(tenantPrefKey(tenantId));
  // Only disable when explicitly set to "false"
  return pref !== 'false';
}

/** Increment the monthly notification counter for a tenant. TTL = 35 days. */
async function incrementNotificationCount(tenantId: string): Promise<void> {
  const key = monthlyCountKey(tenantId);
  await redis.incr(key);
  // Expire after ~35 days so stale keys are cleaned up automatically
  await redis.expire(key, 35 * 24 * 60 * 60);
}

/**
 * Core helper: validates preferences, sends the email, increments counters, and
 * logs a structured audit entry for billing reconciliation.
 */
async function sendBillingEmail(params: {
  readonly tenantId: string;
  readonly adminEmail: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly eventType: string;
}): Promise<boolean> {
  const { tenantId, adminEmail, subject, html, text, eventType } = params;

  const enabled = await isBillingEmailEnabled(tenantId);
  if (!enabled) {
    logger.info(
      { tenantId, eventType },
      'Billing email skipped — tenant preference disabled',
    );
    return false;
  }

  try {
    await emailService.sendRaw({
      to: adminEmail,
      subject,
      html,
      text,
    });

    await incrementNotificationCount(tenantId);

    logger.info(
      { tenantId, adminEmail, eventType },
      'Billing email sent',
    );
    return true;
  } catch (error) {
    logger.error(
      { error, tenantId, adminEmail, eventType },
      'Failed to send billing email',
    );
    return false;
  }
}

// ---------------------------------------------------------------------------
// Public API — one method per billing event type
// ---------------------------------------------------------------------------

class BillingNotificationService {
  async handleTrialStarting(event: TrialStartingEvent): Promise<boolean> {
    const template = trialWelcome(event.adminName, event.tenantName, event.trialEndDate);
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.trial_starting',
    });
  }

  async handleTrialEnding(event: TrialEndingEvent): Promise<boolean> {
    const template = trialEnding(event.adminName, event.daysLeft, event.upgradeUrl);
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.trial_ending',
    });
  }

  async handlePaymentSucceeded(event: PaymentSucceededEvent): Promise<boolean> {
    const template = paymentReceipt(
      event.adminName,
      event.amount,
      event.currency,
      event.invoiceUrl,
      event.planName,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.payment_succeeded',
    });
  }

  async handlePaymentFailed(event: PaymentFailedEvent): Promise<boolean> {
    const template = paymentFailed(
      event.adminName,
      event.amount,
      event.retryUrl,
      event.nextRetryDate,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.payment_failed',
    });
  }

  async handleSubscriptionUpgraded(event: SubscriptionUpgradedEvent): Promise<boolean> {
    const template = planUpgraded(
      event.adminName,
      event.oldPlan,
      event.newPlan,
      event.effectiveDate,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.subscription_upgraded',
    });
  }

  async handleSubscriptionDowngraded(event: SubscriptionDowngradedEvent): Promise<boolean> {
    const template = planDowngraded(
      event.adminName,
      event.oldPlan,
      event.newPlan,
      event.effectiveDate,
      event.removedFeatures,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.subscription_downgraded',
    });
  }

  async handleSubscriptionCancelled(event: SubscriptionCancelledEvent): Promise<boolean> {
    const template = subscriptionCancelled(
      event.adminName,
      event.endDate,
      event.reactivateUrl,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.subscription_cancelled',
    });
  }

  async handleInvoiceCreated(event: InvoiceCreatedEvent): Promise<boolean> {
    const template = invoiceReady(
      event.adminName,
      event.amount,
      event.invoiceUrl,
      event.dueDate,
    );
    return sendBillingEmail({
      tenantId: event.tenantId,
      adminEmail: event.adminEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'billing.invoice_created',
    });
  }
}

export const billingNotificationService = new BillingNotificationService();
