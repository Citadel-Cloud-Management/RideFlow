import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SubscriptionStatus, InvoiceStatus } from '@prisma/client';

// --- Mock Stripe SDK ---

const mockStripeCustomersCreate = vi.fn();
const mockStripeCustomersUpdate = vi.fn();
const mockStripePaymentMethodsAttach = vi.fn();
const mockStripeSubscriptionsCreate = vi.fn();
const mockStripeSubscriptionsRetrieve = vi.fn();
const mockStripeSubscriptionsUpdate = vi.fn();
const mockStripeSubscriptionsCancel = vi.fn();
const mockStripeBillingPortalSessionsCreate = vi.fn();

vi.mock('stripe', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      customers: {
        create: mockStripeCustomersCreate,
        update: mockStripeCustomersUpdate,
      },
      paymentMethods: {
        attach: mockStripePaymentMethodsAttach,
      },
      subscriptions: {
        create: mockStripeSubscriptionsCreate,
        retrieve: mockStripeSubscriptionsRetrieve,
        update: mockStripeSubscriptionsUpdate,
        cancel: mockStripeSubscriptionsCancel,
      },
      billingPortal: {
        sessions: {
          create: mockStripeBillingPortalSessionsCreate,
        },
      },
    })),
  };
});

// --- Mock Config ---

vi.mock('../../config', () => ({
  config: {
    stripe: {
      secretKey: 'sk_test_fake',
      webhookSecret: 'whsec_fake',
      trialDays: 14,
      prices: {
        starter: { monthly: 'price_starter_m', annual: 'price_starter_a' },
        growth: { monthly: 'price_growth_m', annual: 'price_growth_a' },
        enterprise: { monthly: 'price_enterprise_m', annual: 'price_enterprise_a' },
      },
    },
  },
}));

// --- Mock Pino Logger ---

vi.mock('pino', () => ({
  default: vi.fn().mockReturnValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn().mockReturnThis(),
  }),
}));

// --- Mock Prisma ---

function createMockPrisma() {
  return {
    subscription: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    invoice: {
      findMany: vi.fn(),
      count: vi.fn(),
      upsert: vi.fn(),
    },
    usageMeter: {
      create: vi.fn(),
    },
    webhookEvent: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
  } as unknown as import('@prisma/client').PrismaClient;
}

// --- Import after mocks ---

import { StripeService } from '../../services/stripe-service';

// --- Fixtures ---

const TENANT_ID = '550e8400-e29b-41d4-a716-446655440000';
const CUSTOMER_ID = 'cus_test123';
const SUBSCRIPTION_ID = 'sub_test456';
const PRICE_ID = 'price_starter_m';

function createSubscriptionRecord(overrides?: Record<string, unknown>) {
  return {
    id: 'uuid-sub-001',
    tenantId: TENANT_ID,
    stripeCustomerId: CUSTOMER_ID,
    stripeSubscriptionId: SUBSCRIPTION_ID,
    stripePriceId: PRICE_ID,
    plan: 'STARTER',
    status: SubscriptionStatus.ACTIVE,
    currentPeriodStart: new Date('2026-04-01'),
    currentPeriodEnd: new Date('2026-05-01'),
    cancelAtPeriodEnd: false,
    trialEnd: null,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function createStripeSubscription(overrides?: Record<string, unknown>) {
  return {
    id: SUBSCRIPTION_ID,
    customer: CUSTOMER_ID,
    status: 'active',
    current_period_start: 1711929600,
    current_period_end: 1714521600,
    cancel_at_period_end: false,
    trial_end: null,
    items: {
      data: [{ id: 'si_item001', price: { id: PRICE_ID } }],
    },
    metadata: { tenantId: TENANT_ID, plan: 'STARTER' },
    latest_invoice: {
      payment_intent: { client_secret: 'pi_secret_test' },
    },
    ...overrides,
  };
}

function createStripeEvent(
  type: string,
  dataObject: Record<string, unknown>,
  id = 'evt_test001',
): { id: string; type: string; data: { object: Record<string, unknown> } } {
  return { id, type, data: { object: dataObject } };
}

function createStripeInvoice(overrides?: Record<string, unknown>) {
  return {
    id: 'in_test789',
    amount_due: 4900,
    amount_paid: 4900,
    currency: 'usd',
    hosted_invoice_url: 'https://invoice.stripe.com/i/test',
    invoice_pdf: 'https://invoice.stripe.com/pdf/test',
    period_start: 1711929600,
    period_end: 1714521600,
    metadata: { tenantId: TENANT_ID },
    subscription_details: { metadata: { tenantId: TENANT_ID } },
    ...overrides,
  };
}

// =============================================
// Tests
// =============================================

describe('StripeService', () => {
  let service: StripeService;
  let prisma: ReturnType<typeof createMockPrisma>;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma = createMockPrisma();
    service = new StripeService(prisma);
  });

  // ----- createCustomerAndSubscription -----

  describe('createCustomerAndSubscription', () => {
    const dto = {
      tenantId: TENANT_ID,
      email: 'test@example.com',
      name: 'Test Corp',
      plan: 'STARTER' as const,
      interval: 'monthly' as const,
    };

    it('creates a Stripe customer and subscription with trial, stores in DB, and returns clientSecret', async () => {
      // Arrange
      mockStripeCustomersCreate.mockResolvedValue({ id: CUSTOMER_ID });
      mockStripeSubscriptionsCreate.mockResolvedValue(createStripeSubscription());
      (prisma.subscription.create as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());

      // Act
      const result = await service.createCustomerAndSubscription(dto);

      // Assert
      expect(mockStripeCustomersCreate).toHaveBeenCalledWith({
        email: dto.email,
        name: dto.name,
        metadata: { tenantId: dto.tenantId, plan: dto.plan },
      });

      expect(mockStripeSubscriptionsCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          customer: CUSTOMER_ID,
          items: [{ price: 'price_starter_m' }],
          trial_period_days: 14,
          payment_behavior: 'default_incomplete',
          expand: ['latest_invoice.payment_intent'],
          metadata: { tenantId: TENANT_ID, plan: 'STARTER' },
        }),
      );

      expect(prisma.subscription.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: TENANT_ID,
          stripeCustomerId: CUSTOMER_ID,
          stripeSubscriptionId: SUBSCRIPTION_ID,
          plan: 'STARTER',
          status: SubscriptionStatus.TRIALING,
        }),
      });

      expect(result).toEqual({
        customerId: CUSTOMER_ID,
        subscriptionId: SUBSCRIPTION_ID,
        clientSecret: 'pi_secret_test',
      });
    });

    it('attaches payment method when paymentMethodId is provided', async () => {
      // Arrange
      const dtoWithPm = { ...dto, paymentMethodId: 'pm_test123' };
      mockStripeCustomersCreate.mockResolvedValue({ id: CUSTOMER_ID });
      mockStripeSubscriptionsCreate.mockResolvedValue(createStripeSubscription());
      (prisma.subscription.create as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());

      // Act
      await service.createCustomerAndSubscription(dtoWithPm);

      // Assert
      expect(mockStripePaymentMethodsAttach).toHaveBeenCalledWith('pm_test123', { customer: CUSTOMER_ID });
      expect(mockStripeCustomersUpdate).toHaveBeenCalledWith(CUSTOMER_ID, {
        invoice_settings: { default_payment_method: 'pm_test123' },
      });
    });

    it('returns null clientSecret when no payment intent exists', async () => {
      // Arrange
      mockStripeCustomersCreate.mockResolvedValue({ id: CUSTOMER_ID });
      mockStripeSubscriptionsCreate.mockResolvedValue(
        createStripeSubscription({
          latest_invoice: { payment_intent: null },
        }),
      );
      (prisma.subscription.create as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());

      // Act
      const result = await service.createCustomerAndSubscription(dto);

      // Assert
      expect(result.clientSecret).toBeNull();
    });

    it('maps plan and interval to correct Stripe price ID', async () => {
      // Arrange
      const dtoEnterprise = { ...dto, plan: 'ENTERPRISE' as const, interval: 'annual' as const };
      mockStripeCustomersCreate.mockResolvedValue({ id: CUSTOMER_ID });
      mockStripeSubscriptionsCreate.mockResolvedValue(createStripeSubscription());
      (prisma.subscription.create as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());

      // Act
      await service.createCustomerAndSubscription(dtoEnterprise);

      // Assert
      expect(mockStripeSubscriptionsCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [{ price: 'price_enterprise_a' }],
        }),
      );
    });
  });

  // ----- upgradeSubscription -----

  describe('upgradeSubscription', () => {
    it('retrieves current subscription, updates Stripe with new price and proration, and updates DB', async () => {
      // Arrange
      const dbSub = createSubscriptionRecord();
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(dbSub);
      mockStripeSubscriptionsRetrieve.mockResolvedValue(createStripeSubscription());
      mockStripeSubscriptionsUpdate.mockResolvedValue(createStripeSubscription());
      (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      // Act
      await service.upgradeSubscription({
        tenantId: TENANT_ID,
        newPlan: 'GROWTH',
        interval: 'monthly',
      });

      // Assert
      expect(mockStripeSubscriptionsRetrieve).toHaveBeenCalledWith(SUBSCRIPTION_ID);
      expect(mockStripeSubscriptionsUpdate).toHaveBeenCalledWith(
        SUBSCRIPTION_ID,
        expect.objectContaining({
          items: [{ id: 'si_item001', price: 'price_growth_m' }],
          proration_behavior: 'create_prorations',
          metadata: { tenantId: TENANT_ID, plan: 'GROWTH' },
        }),
      );
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        data: { plan: 'GROWTH', stripePriceId: 'price_growth_m' },
      });
    });

    it('throws when no subscription found for tenant', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.upgradeSubscription({
          tenantId: TENANT_ID,
          newPlan: 'GROWTH',
          interval: 'monthly',
        }),
      ).rejects.toThrow(`No subscription found for tenant ${TENANT_ID}`);
    });
  });

  // ----- cancelSubscription -----

  describe('cancelSubscription', () => {
    it('sets cancel_at_period_end when immediate=false (default)', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());
      mockStripeSubscriptionsUpdate.mockResolvedValue({});
      (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      // Act
      await service.cancelSubscription(TENANT_ID, false);

      // Assert
      expect(mockStripeSubscriptionsUpdate).toHaveBeenCalledWith(SUBSCRIPTION_ID, {
        cancel_at_period_end: true,
      });
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        data: { cancelAtPeriodEnd: true },
      });
      expect(mockStripeSubscriptionsCancel).not.toHaveBeenCalled();
    });

    it('cancels immediately and sets CANCELLED status when immediate=true', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());
      mockStripeSubscriptionsCancel.mockResolvedValue({});
      (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      // Act
      await service.cancelSubscription(TENANT_ID, true);

      // Assert
      expect(mockStripeSubscriptionsCancel).toHaveBeenCalledWith(SUBSCRIPTION_ID);
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        data: {
          status: SubscriptionStatus.CANCELLED,
          cancelledAt: expect.any(Date),
        },
      });
      expect(mockStripeSubscriptionsUpdate).not.toHaveBeenCalled();
    });

    it('throws when no subscription found', async () => {
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(service.cancelSubscription(TENANT_ID)).rejects.toThrow(
        `No subscription found for tenant ${TENANT_ID}`,
      );
    });
  });

  // ----- resumeSubscription -----

  describe('resumeSubscription', () => {
    it('removes cancel_at_period_end and updates DB', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(
        createSubscriptionRecord({ cancelAtPeriodEnd: true }),
      );
      mockStripeSubscriptionsUpdate.mockResolvedValue({});
      (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      // Act
      await service.resumeSubscription(TENANT_ID);

      // Assert
      expect(mockStripeSubscriptionsUpdate).toHaveBeenCalledWith(SUBSCRIPTION_ID, {
        cancel_at_period_end: false,
      });
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        data: { cancelAtPeriodEnd: false },
      });
    });

    it('throws when no pending cancellation exists', async () => {
      // Arrange — subscription exists but cancelAtPeriodEnd is false
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(
        createSubscriptionRecord({ cancelAtPeriodEnd: false }),
      );

      // Act & Assert
      await expect(service.resumeSubscription(TENANT_ID)).rejects.toThrow(
        'No pending cancellation found',
      );
    });

    it('throws when no subscription found', async () => {
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(service.resumeSubscription(TENANT_ID)).rejects.toThrow(
        'No pending cancellation found',
      );
    });
  });

  // ----- getSubscription -----

  describe('getSubscription', () => {
    it('returns subscription with recent invoices', async () => {
      // Arrange
      const subWithInvoices = {
        ...createSubscriptionRecord(),
        invoices: [{ id: 'inv-1' }, { id: 'inv-2' }],
      };
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(subWithInvoices);

      // Act
      const result = await service.getSubscription(TENANT_ID);

      // Assert
      expect(prisma.subscription.findUnique).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        include: { invoices: { orderBy: { createdAt: 'desc' }, take: 10 } },
      });
      expect(result).toEqual(subWithInvoices);
    });

    it('returns null when no subscription exists', async () => {
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await service.getSubscription(TENANT_ID);

      expect(result).toBeNull();
    });
  });

  // ----- getInvoices -----

  describe('getInvoices', () => {
    it('paginates correctly with default values', async () => {
      // Arrange
      const invoices = [{ id: 'inv-1' }];
      (prisma.invoice.findMany as ReturnType<typeof vi.fn>).mockResolvedValue(invoices);
      (prisma.invoice.count as ReturnType<typeof vi.fn>).mockResolvedValue(1);

      // Act
      const result = await service.getInvoices(TENANT_ID);

      // Assert
      expect(prisma.invoice.findMany).toHaveBeenCalledWith({
        where: { tenantId: TENANT_ID },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
      expect(result).toEqual({ invoices, total: 1 });
    });

    it('respects page and limit options', async () => {
      (prisma.invoice.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      (prisma.invoice.count as ReturnType<typeof vi.fn>).mockResolvedValue(50);

      await service.getInvoices(TENANT_ID, { page: 3, limit: 10 });

      expect(prisma.invoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 10 }),
      );
    });

    it('caps limit at 100', async () => {
      (prisma.invoice.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      (prisma.invoice.count as ReturnType<typeof vi.fn>).mockResolvedValue(0);

      await service.getInvoices(TENANT_ID, { limit: 500 });

      expect(prisma.invoice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 100 }),
      );
    });
  });

  // ----- createBillingPortalSession -----

  describe('createBillingPortalSession', () => {
    it('returns portal URL', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());
      mockStripeBillingPortalSessionsCreate.mockResolvedValue({
        url: 'https://billing.stripe.com/session/test',
      });

      // Act
      const url = await service.createBillingPortalSession(TENANT_ID, 'https://app.test/dashboard');

      // Assert
      expect(mockStripeBillingPortalSessionsCreate).toHaveBeenCalledWith({
        customer: CUSTOMER_ID,
        return_url: 'https://app.test/dashboard',
      });
      expect(url).toBe('https://billing.stripe.com/session/test');
    });

    it('throws when no subscription found', async () => {
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        service.createBillingPortalSession(TENANT_ID, 'https://app.test/dashboard'),
      ).rejects.toThrow(`No subscription found for tenant ${TENANT_ID}`);
    });
  });

  // ----- reportUsage -----

  describe('reportUsage', () => {
    it('creates a usage meter record', async () => {
      // Arrange
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(createSubscriptionRecord());
      (prisma.usageMeter.create as ReturnType<typeof vi.fn>).mockResolvedValue({});

      // Act
      await service.reportUsage(TENANT_ID, 'api_calls', 150);

      // Assert
      expect(prisma.usageMeter.create).toHaveBeenCalledWith({
        data: {
          tenantId: TENANT_ID,
          metric: 'api_calls',
          quantity: 150,
          period: expect.stringMatching(/^\d{4}-\d{2}$/),
        },
      });
    });

    it('does nothing when no subscription exists', async () => {
      (prisma.subscription.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await service.reportUsage(TENANT_ID, 'api_calls', 100);

      expect(prisma.usageMeter.create).not.toHaveBeenCalled();
    });
  });

  // ----- handleWebhookEvent -----

  describe('handleWebhookEvent', () => {
    it('skips already-processed events (idempotent)', async () => {
      // Arrange
      const event = createStripeEvent('customer.subscription.updated', {});
      (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        stripeEventId: event.id,
        processed: true,
      });

      // Act
      await service.handleWebhookEvent(event as any);

      // Assert
      expect(prisma.webhookEvent.upsert).not.toHaveBeenCalled();
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });

    describe('customer.subscription.updated', () => {
      it('maps Stripe status to DB status and updates period dates', async () => {
        // Arrange
        const stripeSub = {
          id: SUBSCRIPTION_ID,
          status: 'active',
          current_period_start: 1711929600,
          current_period_end: 1714521600,
          cancel_at_period_end: false,
          metadata: { tenantId: TENANT_ID },
        };
        const event = createStripeEvent('customer.subscription.updated', stripeSub);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        // Act
        await service.handleWebhookEvent(event as any);

        // Assert
        expect(prisma.subscription.update).toHaveBeenCalledWith({
          where: { stripeSubscriptionId: SUBSCRIPTION_ID },
          data: {
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: new Date(1711929600 * 1000),
            currentPeriodEnd: new Date(1714521600 * 1000),
            cancelAtPeriodEnd: false,
          },
        });
        expect(prisma.webhookEvent.update).toHaveBeenCalledWith({
          where: { stripeEventId: event.id },
          data: { processed: true, processedAt: expect.any(Date) },
        });
      });

      it('maps past_due Stripe status to PAST_DUE', async () => {
        const stripeSub = {
          id: SUBSCRIPTION_ID,
          status: 'past_due',
          current_period_start: 1711929600,
          current_period_end: 1714521600,
          cancel_at_period_end: false,
          metadata: { tenantId: TENANT_ID },
        };
        const event = createStripeEvent('customer.subscription.updated', stripeSub);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.subscription.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: SubscriptionStatus.PAST_DUE }),
          }),
        );
      });

      it('skips update when tenantId is missing from metadata', async () => {
        const stripeSub = {
          id: SUBSCRIPTION_ID,
          status: 'active',
          current_period_start: 1711929600,
          current_period_end: 1714521600,
          cancel_at_period_end: false,
          metadata: {},
        };
        const event = createStripeEvent('customer.subscription.updated', stripeSub);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.subscription.update).not.toHaveBeenCalled();
      });
    });

    describe('customer.subscription.deleted', () => {
      it('sets CANCELLED status and cancelledAt date', async () => {
        const stripeSub = { id: SUBSCRIPTION_ID, metadata: { tenantId: TENANT_ID } };
        const event = createStripeEvent('customer.subscription.deleted', stripeSub);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.subscription.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.subscription.update).toHaveBeenCalledWith({
          where: { stripeSubscriptionId: SUBSCRIPTION_ID },
          data: {
            status: SubscriptionStatus.CANCELLED,
            cancelledAt: expect.any(Date),
          },
        });
      });
    });

    describe('invoice.paid', () => {
      it('upserts invoice with PAID status and paidAt date', async () => {
        const invoice = createStripeInvoice();
        const event = createStripeEvent('invoice.paid', invoice);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.invoice.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.invoice.upsert).toHaveBeenCalledWith({
          where: { stripeInvoiceId: 'in_test789' },
          create: expect.objectContaining({
            tenantId: TENANT_ID,
            stripeInvoiceId: 'in_test789',
            amountDue: 4900,
            amountPaid: 4900,
            currency: 'usd',
            status: InvoiceStatus.PAID,
            paidAt: expect.any(Date),
          }),
          update: expect.objectContaining({
            status: InvoiceStatus.PAID,
            amountPaid: 4900,
            paidAt: expect.any(Date),
          }),
        });
      });
    });

    describe('invoice.payment_failed', () => {
      it('upserts invoice with OPEN status', async () => {
        const invoice = createStripeInvoice({ amount_paid: 0 });
        const event = createStripeEvent('invoice.payment_failed', invoice);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.invoice.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.invoice.upsert).toHaveBeenCalledWith({
          where: { stripeInvoiceId: 'in_test789' },
          create: expect.objectContaining({
            status: InvoiceStatus.OPEN,
            amountPaid: 0,
          }),
          update: { status: InvoiceStatus.OPEN },
        });
      });
    });

    describe('invoice.created', () => {
      it('upserts invoice as DRAFT', async () => {
        const invoice = createStripeInvoice({ amount_paid: 0 });
        const event = createStripeEvent('invoice.created', invoice);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.invoice.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        await service.handleWebhookEvent(event as any);

        expect(prisma.invoice.upsert).toHaveBeenCalledWith({
          where: { stripeInvoiceId: 'in_test789' },
          create: expect.objectContaining({
            status: InvoiceStatus.DRAFT,
            amountPaid: 0,
          }),
          update: {},
        });
      });
    });

    describe('error handling', () => {
      it('stores error in webhook_events when processing fails', async () => {
        // Arrange — subscription.update throws
        const stripeSub = {
          id: SUBSCRIPTION_ID,
          status: 'active',
          current_period_start: 1711929600,
          current_period_end: 1714521600,
          cancel_at_period_end: false,
          metadata: { tenantId: TENANT_ID },
        };
        const event = createStripeEvent('customer.subscription.updated', stripeSub);

        (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
        (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
        (prisma.subscription.update as ReturnType<typeof vi.fn>).mockRejectedValue(
          new Error('DB connection lost'),
        );
        (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

        // Act & Assert
        await expect(service.handleWebhookEvent(event as any)).rejects.toThrow('DB connection lost');

        expect(prisma.webhookEvent.update).toHaveBeenCalledWith({
          where: { stripeEventId: event.id },
          data: { error: 'DB connection lost' },
        });
      });
    });

    it('handles unrecognized event types without error', async () => {
      const event = createStripeEvent('unknown.event.type', {});

      (prisma.webhookEvent.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (prisma.webhookEvent.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
      (prisma.webhookEvent.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      await expect(service.handleWebhookEvent(event as any)).resolves.toBeUndefined();

      expect(prisma.webhookEvent.update).toHaveBeenCalledWith({
        where: { stripeEventId: event.id },
        data: { processed: true, processedAt: expect.any(Date) },
      });
    });
  });
});
