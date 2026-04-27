import Stripe from 'stripe';
import { PrismaClient, SubscriptionStatus, InvoiceStatus } from '@prisma/client';
import { config } from '../config';
import pino from 'pino';

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

const stripe = new Stripe(config.stripe.secretKey, {
  apiVersion: '2023-10-16',
  typescript: true,
});

interface CreateSubscriptionDto {
  readonly tenantId: string;
  readonly email: string;
  readonly name: string;
  readonly plan: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  readonly interval: 'monthly' | 'annual';
  readonly paymentMethodId?: string;
}

interface UpgradeSubscriptionDto {
  readonly tenantId: string;
  readonly newPlan: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  readonly interval: 'monthly' | 'annual';
}

export class StripeService {
  constructor(private readonly prisma: PrismaClient) {}

  async createCustomerAndSubscription(dto: CreateSubscriptionDto): Promise<{
    customerId: string;
    subscriptionId: string;
    clientSecret: string | null;
  }> {
    const customer = await stripe.customers.create({
      email: dto.email,
      name: dto.name,
      metadata: { tenantId: dto.tenantId, plan: dto.plan },
    });

    if (dto.paymentMethodId) {
      await stripe.paymentMethods.attach(dto.paymentMethodId, { customer: customer.id });
      await stripe.customers.update(customer.id, {
        invoice_settings: { default_payment_method: dto.paymentMethodId },
      });
    }

    const priceId = this.getPriceId(dto.plan, dto.interval);

    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: priceId }],
      trial_period_days: config.stripe.trialDays,
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: { tenantId: dto.tenantId, plan: dto.plan },
    });

    await this.prisma.subscription.create({
      data: {
        tenantId: dto.tenantId,
        stripeCustomerId: customer.id,
        stripeSubscriptionId: subscription.id,
        stripePriceId: priceId,
        plan: dto.plan,
        status: SubscriptionStatus.TRIALING,
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
      },
    });

    const invoice = subscription.latest_invoice as Stripe.Invoice | null;
    const paymentIntent = invoice?.payment_intent as Stripe.PaymentIntent | null | undefined;

    logger.info({ tenantId: dto.tenantId, plan: dto.plan }, 'Subscription created');

    return {
      customerId: customer.id,
      subscriptionId: subscription.id,
      clientSecret: paymentIntent?.client_secret ?? null,
    };
  }

  async upgradeSubscription(dto: UpgradeSubscriptionDto): Promise<void> {
    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId: dto.tenantId },
    });

    if (!sub) {
      throw new Error(`No subscription found for tenant ${dto.tenantId}`);
    }

    const newPriceId = this.getPriceId(dto.newPlan, dto.interval);

    const stripeSub = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);

    const currentItem = stripeSub.items.data[0];
    if (!currentItem) {
      throw new Error(`Subscription ${sub.stripeSubscriptionId} has no items`);
    }

    await stripe.subscriptions.update(sub.stripeSubscriptionId, {
      items: [{
        id: currentItem.id,
        price: newPriceId,
      }],
      proration_behavior: 'create_prorations',
      metadata: { tenantId: dto.tenantId, plan: dto.newPlan },
    });

    await this.prisma.subscription.update({
      where: { tenantId: dto.tenantId },
      data: { plan: dto.newPlan, stripePriceId: newPriceId },
    });

    logger.info({ tenantId: dto.tenantId, from: sub.plan, to: dto.newPlan }, 'Subscription upgraded');
  }

  async cancelSubscription(tenantId: string, immediate = false): Promise<void> {
    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });

    if (!sub) {
      throw new Error(`No subscription found for tenant ${tenantId}`);
    }

    if (immediate) {
      await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
      await this.prisma.subscription.update({
        where: { tenantId },
        data: { status: SubscriptionStatus.CANCELLED, cancelledAt: new Date() },
      });
    } else {
      await stripe.subscriptions.update(sub.stripeSubscriptionId, {
        cancel_at_period_end: true,
      });
      await this.prisma.subscription.update({
        where: { tenantId },
        data: { cancelAtPeriodEnd: true },
      });
    }

    logger.info({ tenantId, immediate }, 'Subscription cancelled');
  }

  async resumeSubscription(tenantId: string): Promise<void> {
    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });

    if (!sub || !sub.cancelAtPeriodEnd) {
      throw new Error('No pending cancellation found');
    }

    await stripe.subscriptions.update(sub.stripeSubscriptionId, {
      cancel_at_period_end: false,
    });

    await this.prisma.subscription.update({
      where: { tenantId },
      data: { cancelAtPeriodEnd: false },
    });

    logger.info({ tenantId }, 'Subscription resumed');
  }

  async getSubscription(tenantId: string) {
    return this.prisma.subscription.findUnique({
      where: { tenantId },
      include: { invoices: { orderBy: { createdAt: 'desc' }, take: 10 } },
    });
  }

  async getInvoices(tenantId: string, options?: { page?: number; limit?: number }) {
    const page = options?.page || 1;
    const limit = Math.min(options?.limit || 20, 100);
    const skip = (page - 1) * limit;

    const [invoices, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.invoice.count({ where: { tenantId } }),
    ]);

    return { invoices, total };
  }

  async createBillingPortalSession(tenantId: string, returnUrl: string): Promise<string> {
    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });

    if (!sub) {
      throw new Error(`No subscription found for tenant ${tenantId}`);
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: returnUrl,
    });

    return session.url;
  }

  async reportUsage(tenantId: string, metric: string, quantity: number): Promise<void> {
    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });

    if (!sub) return;

    const period = new Date().toISOString().substring(0, 7);

    await this.prisma.usageMeter.create({
      data: { tenantId, metric, quantity, period },
    });
  }

  // --- Webhook Handlers ---

  async handleWebhookEvent(event: Stripe.Event): Promise<void> {
    const existing = await this.prisma.webhookEvent.findUnique({
      where: { stripeEventId: event.id },
    });

    if (existing?.processed) {
      logger.info({ eventId: event.id }, 'Webhook already processed, skipping');
      return;
    }

    await this.prisma.webhookEvent.upsert({
      where: { stripeEventId: event.id },
      create: {
        stripeEventId: event.id,
        eventType: event.type,
        payload: event as unknown as object,
      },
      update: {},
    });

    try {
      switch (event.type) {
        case 'customer.subscription.updated':
          await this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
          break;
        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
          break;
        case 'invoice.paid':
          await this.handleInvoicePaid(event.data.object as Stripe.Invoice);
          break;
        case 'invoice.payment_failed':
          await this.handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
          break;
        case 'invoice.created':
          await this.handleInvoiceCreated(event.data.object as Stripe.Invoice);
          break;
        default:
          logger.info({ type: event.type }, 'Unhandled webhook event');
      }

      await this.prisma.webhookEvent.update({
        where: { stripeEventId: event.id },
        data: { processed: true, processedAt: new Date() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await this.prisma.webhookEvent.update({
        where: { stripeEventId: event.id },
        data: { error: message },
      });
      throw error;
    }
  }

  private async handleSubscriptionUpdated(sub: Stripe.Subscription): Promise<void> {
    const tenantId = sub.metadata.tenantId;
    if (!tenantId) return;

    const statusMap: Record<string, SubscriptionStatus> = {
      trialing: SubscriptionStatus.TRIALING,
      active: SubscriptionStatus.ACTIVE,
      past_due: SubscriptionStatus.PAST_DUE,
      canceled: SubscriptionStatus.CANCELLED,
      unpaid: SubscriptionStatus.UNPAID,
      paused: SubscriptionStatus.PAUSED,
    };

    await this.prisma.subscription.update({
      where: { stripeSubscriptionId: sub.id },
      data: {
        status: statusMap[sub.status] || SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date(sub.current_period_start * 1000),
        currentPeriodEnd: new Date(sub.current_period_end * 1000),
        cancelAtPeriodEnd: sub.cancel_at_period_end,
      },
    });

    logger.info({ tenantId, status: sub.status }, 'Subscription updated via webhook');
  }

  private async handleSubscriptionDeleted(sub: Stripe.Subscription): Promise<void> {
    await this.prisma.subscription.update({
      where: { stripeSubscriptionId: sub.id },
      data: {
        status: SubscriptionStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    });

    logger.info({ subscriptionId: sub.id }, 'Subscription deleted via webhook');
  }

  private resolveTenantIdFromInvoice(invoice: Stripe.Invoice): string {
    const tenantId =
      invoice.metadata?.tenantId ||
      invoice.subscription_details?.metadata?.tenantId ||
      '';
    if (!tenantId) {
      logger.warn({ invoiceId: invoice.id }, 'Could not resolve tenantId from invoice');
    }
    return tenantId;
  }

  private async handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
    const tenantId = this.resolveTenantIdFromInvoice(invoice);
    if (!tenantId) return;

    await this.prisma.invoice.upsert({
      where: { stripeInvoiceId: invoice.id },
      create: {
        tenantId,
        stripeInvoiceId: invoice.id,
        amountDue: invoice.amount_due,
        amountPaid: invoice.amount_paid,
        currency: invoice.currency,
        status: InvoiceStatus.PAID,
        invoiceUrl: invoice.hosted_invoice_url || null,
        invoicePdf: invoice.invoice_pdf || null,
        periodStart: new Date(invoice.period_start * 1000),
        periodEnd: new Date(invoice.period_end * 1000),
        paidAt: new Date(),
      },
      update: {
        status: InvoiceStatus.PAID,
        amountPaid: invoice.amount_paid,
        paidAt: new Date(),
      },
    });

    logger.info({ invoiceId: invoice.id }, 'Invoice paid');
  }

  private async handleInvoicePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
    const tenantId = this.resolveTenantIdFromInvoice(invoice);
    if (!tenantId) return;

    await this.prisma.invoice.upsert({
      where: { stripeInvoiceId: invoice.id },
      create: {
        tenantId,
        stripeInvoiceId: invoice.id,
        amountDue: invoice.amount_due,
        amountPaid: 0,
        currency: invoice.currency,
        status: InvoiceStatus.OPEN,
        periodStart: new Date(invoice.period_start * 1000),
        periodEnd: new Date(invoice.period_end * 1000),
      },
      update: { status: InvoiceStatus.OPEN },
    });

    logger.warn({ tenantId, invoiceId: invoice.id }, 'Invoice payment failed — dunning flow triggered');
  }

  private async handleInvoiceCreated(invoice: Stripe.Invoice): Promise<void> {
    const tenantId = this.resolveTenantIdFromInvoice(invoice);
    if (!tenantId) return;

    await this.prisma.invoice.upsert({
      where: { stripeInvoiceId: invoice.id },
      create: {
        tenantId,
        stripeInvoiceId: invoice.id,
        amountDue: invoice.amount_due,
        amountPaid: 0,
        currency: invoice.currency,
        status: InvoiceStatus.DRAFT,
        invoiceUrl: invoice.hosted_invoice_url || null,
        periodStart: new Date(invoice.period_start * 1000),
        periodEnd: new Date(invoice.period_end * 1000),
      },
      update: {},
    });
  }

  // --- Helpers ---

  private getPriceId(plan: string, interval: string): string {
    const prices = config.stripe.prices;
    const planKey = plan.toLowerCase() as keyof typeof prices;
    const intervalKey = interval as 'monthly' | 'annual';

    const priceId = prices[planKey]?.[intervalKey];
    if (!priceId) {
      throw new Error(`No Stripe price configured for ${plan} ${interval}`);
    }
    return priceId;
  }
}
