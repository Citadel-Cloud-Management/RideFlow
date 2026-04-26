import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { type Express } from 'express';

// --- Mock StripeService ---

const mockCreateCustomerAndSubscription = vi.fn();
const mockGetSubscription = vi.fn();
const mockUpgradeSubscription = vi.fn();
const mockCancelSubscription = vi.fn();
const mockResumeSubscription = vi.fn();
const mockGetInvoices = vi.fn();
const mockCreateBillingPortalSession = vi.fn();
const mockReportUsage = vi.fn();
const mockHandleWebhookEvent = vi.fn();

vi.mock('../../services/stripe-service', () => ({
  StripeService: vi.fn().mockImplementation(() => ({
    createCustomerAndSubscription: mockCreateCustomerAndSubscription,
    getSubscription: mockGetSubscription,
    upgradeSubscription: mockUpgradeSubscription,
    cancelSubscription: mockCancelSubscription,
    resumeSubscription: mockResumeSubscription,
    getInvoices: mockGetInvoices,
    createBillingPortalSession: mockCreateBillingPortalSession,
    reportUsage: mockReportUsage,
    handleWebhookEvent: mockHandleWebhookEvent,
  })),
}));

// --- Mock Stripe (for webhook signature verification) ---

const mockConstructEvent = vi.fn();

vi.mock('stripe', () => ({
  default: vi.fn().mockImplementation(() => ({
    webhooks: {
      constructEvent: mockConstructEvent,
    },
  })),
}));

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

// --- Mock Prisma ---

vi.mock('@prisma/client', () => ({
  PrismaClient: vi.fn().mockImplementation(() => ({})),
  SubscriptionStatus: {
    TRIALING: 'TRIALING',
    ACTIVE: 'ACTIVE',
    PAST_DUE: 'PAST_DUE',
    CANCELLED: 'CANCELLED',
    UNPAID: 'UNPAID',
    PAUSED: 'PAUSED',
  },
  InvoiceStatus: {
    DRAFT: 'DRAFT',
    OPEN: 'OPEN',
    PAID: 'PAID',
    VOID: 'VOID',
    UNCOLLECTIBLE: 'UNCOLLECTIBLE',
  },
}));

// --- Mock Pino ---

vi.mock('pino', () => ({
  default: vi.fn().mockReturnValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn().mockReturnThis(),
  }),
}));

// --- Supertest-like helper using native fetch (avoiding extra dep) ---
// We use a lightweight approach: mount the router on an express app and call it.

import { billingRoutes } from '../../api/routes';

const TENANT_ID = '550e8400-e29b-41d4-a716-446655440000';

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use('/', billingRoutes);

  // Error handler to match production behavior
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({
      success: false,
      data: null,
      error: { code: 'INTERNAL_ERROR', message: err.message },
    });
  });

  return app;
}

/**
 * Lightweight HTTP test helper using Node's built-in http module.
 * Avoids the need for supertest as a devDependency.
 */
async function request(
  app: Express,
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const server = http.createServer(app);

    server.listen(0, () => {
      const port = server.address().port;
      const url = `http://127.0.0.1:${port}${path}`;
      const payload = body ? JSON.stringify(body) : undefined;

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...headers,
      };

      fetch(url, {
        method,
        headers: reqHeaders,
        body: payload,
      })
        .then(async (res) => {
          const text = await res.text();
          let json: any;
          try {
            json = JSON.parse(text);
          } catch {
            json = text;
          }
          server.close();
          resolve({ status: res.status, body: json });
        })
        .catch((err) => {
          server.close();
          reject(err);
        });
    });
  });
}

// =============================================
// Tests
// =============================================

describe('Billing Routes', () => {
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createApp();
  });

  // ----- POST /subscriptions -----

  describe('POST /subscriptions', () => {
    const validBody = {
      tenantId: TENANT_ID,
      email: 'test@example.com',
      name: 'Test Corp',
      plan: 'STARTER',
      interval: 'monthly',
    };

    it('returns 201 on successful subscription creation', async () => {
      // Arrange
      mockCreateCustomerAndSubscription.mockResolvedValue({
        customerId: 'cus_123',
        subscriptionId: 'sub_456',
        clientSecret: 'pi_secret',
      });

      // Act
      const res = await request(app, 'POST', '/subscriptions', validBody);

      // Assert
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual({
        customerId: 'cus_123',
        subscriptionId: 'sub_456',
        clientSecret: 'pi_secret',
      });
    });

    it('returns 400 on invalid input (missing email)', async () => {
      const res = await request(app, 'POST', '/subscriptions', {
        tenantId: TENANT_ID,
        name: 'Test',
        plan: 'STARTER',
        interval: 'monthly',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('returns 400 on invalid plan value', async () => {
      const res = await request(app, 'POST', '/subscriptions', {
        ...validBody,
        plan: 'INVALID_PLAN',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('returns 400 when tenantId is not a UUID', async () => {
      const res = await request(app, 'POST', '/subscriptions', {
        ...validBody,
        tenantId: 'not-a-uuid',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  // ----- GET /subscriptions/:tenantId -----

  describe('GET /subscriptions/:tenantId', () => {
    it('returns 200 with subscription data', async () => {
      const subData = { id: 'sub-1', tenantId: TENANT_ID, plan: 'STARTER' };
      mockGetSubscription.mockResolvedValue(subData);

      const res = await request(app, 'GET', `/subscriptions/${TENANT_ID}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(subData);
    });

    it('returns 404 when subscription not found', async () => {
      mockGetSubscription.mockResolvedValue(null);

      const res = await request(app, 'GET', `/subscriptions/${TENANT_ID}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SUBSCRIPTION_NOT_FOUND');
    });
  });

  // ----- POST /subscriptions/:tenantId/upgrade -----

  describe('POST /subscriptions/:tenantId/upgrade', () => {
    it('returns 200 on successful upgrade', async () => {
      mockUpgradeSubscription.mockResolvedValue(undefined);

      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/upgrade`, {
        newPlan: 'GROWTH',
        interval: 'annual',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockUpgradeSubscription).toHaveBeenCalledWith({
        tenantId: TENANT_ID,
        newPlan: 'GROWTH',
        interval: 'annual',
      });
    });

    it('returns 400 on invalid upgrade body', async () => {
      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/upgrade`, {
        newPlan: 'INVALID',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  // ----- POST /subscriptions/:tenantId/cancel -----

  describe('POST /subscriptions/:tenantId/cancel', () => {
    it('returns 200 with immediate=false (end of period)', async () => {
      mockCancelSubscription.mockResolvedValue(undefined);

      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/cancel`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockCancelSubscription).toHaveBeenCalledWith(TENANT_ID, false);
    });

    it('returns 200 with immediate=true query param', async () => {
      mockCancelSubscription.mockResolvedValue(undefined);

      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/cancel?immediate=true`);

      expect(res.status).toBe(200);
      expect(mockCancelSubscription).toHaveBeenCalledWith(TENANT_ID, true);
    });
  });

  // ----- POST /subscriptions/:tenantId/resume -----

  describe('POST /subscriptions/:tenantId/resume', () => {
    it('returns 200 on successful resume', async () => {
      mockResumeSubscription.mockResolvedValue(undefined);

      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/resume`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockResumeSubscription).toHaveBeenCalledWith(TENANT_ID);
    });

    it('returns 500 when resume fails (no pending cancellation)', async () => {
      mockResumeSubscription.mockRejectedValue(new Error('No pending cancellation found'));

      const res = await request(app, 'POST', `/subscriptions/${TENANT_ID}/resume`);

      expect(res.status).toBe(500);
      expect(res.body.error.message).toBe('No pending cancellation found');
    });
  });

  // ----- GET /invoices/:tenantId -----

  describe('GET /invoices/:tenantId', () => {
    it('returns 200 with paginated invoices', async () => {
      mockGetInvoices.mockResolvedValue({
        invoices: [{ id: 'inv-1' }, { id: 'inv-2' }],
        total: 25,
      });

      const res = await request(app, 'GET', `/invoices/${TENANT_ID}?page=2&limit=10`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta).toEqual({ total: 25, page: 2, limit: 10 });
    });

    it('uses default pagination when no query params', async () => {
      mockGetInvoices.mockResolvedValue({ invoices: [], total: 0 });

      const res = await request(app, 'GET', `/invoices/${TENANT_ID}`);

      expect(res.status).toBe(200);
      expect(mockGetInvoices).toHaveBeenCalledWith(TENANT_ID, {
        page: undefined,
        limit: undefined,
      });
      expect(res.body.meta).toEqual({ total: 0, page: 1, limit: 20 });
    });
  });

  // ----- POST /billing-portal/:tenantId -----

  describe('POST /billing-portal/:tenantId', () => {
    it('returns 200 with portal URL', async () => {
      mockCreateBillingPortalSession.mockResolvedValue('https://billing.stripe.com/session/abc');

      const res = await request(app, 'POST', `/billing-portal/${TENANT_ID}`, {
        returnUrl: 'https://app.test/dashboard',
      });

      expect(res.status).toBe(200);
      expect(res.body.data.url).toBe('https://billing.stripe.com/session/abc');
    });

    it('returns 500 when no subscription exists', async () => {
      mockCreateBillingPortalSession.mockRejectedValue(new Error('No subscription found'));

      const res = await request(app, 'POST', `/billing-portal/${TENANT_ID}`, {});

      expect(res.status).toBe(500);
    });
  });

  // ----- POST /webhooks/stripe -----

  describe('POST /webhooks/stripe', () => {
    it('returns 200 on valid webhook signature', async () => {
      const fakeEvent = { id: 'evt_test', type: 'invoice.paid', data: { object: {} } };
      mockConstructEvent.mockReturnValue(fakeEvent);
      mockHandleWebhookEvent.mockResolvedValue(undefined);

      const res = await request(
        app,
        'POST',
        '/webhooks/stripe',
        { some: 'payload' },
        { 'stripe-signature': 'sig_valid' },
      );

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: true });
      expect(mockHandleWebhookEvent).toHaveBeenCalledWith(fakeEvent);
    });

    it('returns 400 on invalid webhook signature', async () => {
      mockConstructEvent.mockImplementation(() => {
        throw new Error('Webhook signature verification failed');
      });

      const res = await request(
        app,
        'POST',
        '/webhooks/stripe',
        { some: 'payload' },
        { 'stripe-signature': 'sig_invalid' },
      );

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Webhook signature verification failed');
    });

    it('returns 400 when handleWebhookEvent throws', async () => {
      const fakeEvent = { id: 'evt_test', type: 'invoice.paid', data: { object: {} } };
      mockConstructEvent.mockReturnValue(fakeEvent);
      mockHandleWebhookEvent.mockRejectedValue(new Error('Processing failed'));

      const res = await request(
        app,
        'POST',
        '/webhooks/stripe',
        { some: 'payload' },
        { 'stripe-signature': 'sig_valid' },
      );

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Processing failed');
    });
  });

  // ----- POST /usage/:tenantId -----

  describe('POST /usage/:tenantId', () => {
    it('returns 200 when usage is recorded', async () => {
      mockReportUsage.mockResolvedValue(undefined);

      const res = await request(app, 'POST', `/usage/${TENANT_ID}`, {
        metric: 'api_calls',
        quantity: 100,
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockReportUsage).toHaveBeenCalledWith(TENANT_ID, 'api_calls', 100);
    });
  });
});
