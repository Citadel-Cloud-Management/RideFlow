/**
 * Integration Test Setup Helpers
 *
 * Provides factory functions for creating test tenants, users, API keys,
 * and mock Stripe webhooks. All test data is tracked for cleanup.
 */

import { PrismaClient } from '@prisma/client';
import { createHmac, randomUUID, createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';

// ---------------------------------------------------------------------------
// Database connection
// ---------------------------------------------------------------------------

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://rideflow:rideflow@localhost:5432/rideflow_test';

const JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars!!';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret';

let prisma: PrismaClient;

export function getPrisma(): PrismaClient {
  if (!prisma) {
    prisma = new PrismaClient({
      datasources: { db: { url: DATABASE_URL } },
      log: process.env.PRISMA_LOG === 'true' ? ['query', 'warn', 'error'] : ['error'],
    });
  }
  return prisma;
}

export async function disconnectPrisma(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect();
  }
}

// ---------------------------------------------------------------------------
// Tracking created entities for cleanup
// ---------------------------------------------------------------------------

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];

// ---------------------------------------------------------------------------
// Token helpers
// ---------------------------------------------------------------------------

export function generateToken(payload: {
  userId: string;
  tenantId: string;
  role: string;
}): string {
  return jwt.sign(
    {
      sub: payload.userId,
      userId: payload.userId,
      tenantId: payload.tenantId,
      role: payload.role,
      iat: Math.floor(Date.now() / 1000),
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

export function generateSuperAdminToken(): string {
  const userId = randomUUID();
  return jwt.sign(
    {
      sub: userId,
      userId,
      role: 'SUPER_ADMIN',
      iat: Math.floor(Date.now() / 1000),
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

// ---------------------------------------------------------------------------
// createTestTenant
// ---------------------------------------------------------------------------

export interface TestTenantResult {
  readonly tenant: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly status: string;
    readonly plan: string;
  };
  readonly adminUser: {
    readonly id: string;
    readonly email: string;
  };
  readonly adminToken: string;
  readonly apiKey: {
    readonly id: string;
    readonly rawKey: string;
    readonly scopes: readonly string[];
  };
}

export async function createTestTenant(
  name: string,
  options?: { plan?: 'STARTER' | 'GROWTH' | 'ENTERPRISE'; scopes?: string[] }
): Promise<TestTenantResult> {
  const db = getPrisma();
  const plan = options?.plan ?? 'STARTER';
  const slug = `${name.toLowerCase().replace(/\s+/g, '-')}-${randomUUID().slice(0, 8)}`;

  // Create tenant
  const tenant = await db.tenant.create({
    data: {
      name,
      slug,
      status: 'ACTIVE',
      plan,
      maxDrivers: plan === 'ENTERPRISE' ? 100000 : plan === 'GROWTH' ? 250 : 25,
      maxRidesPerMonth: plan === 'ENTERPRISE' ? 10000000 : plan === 'GROWTH' ? 10000 : 1000,
      settings: {},
      featureFlags: { apiAccess: true },
      activatedAt: new Date(),
    },
  });
  createdTenantIds.push(tenant.id);

  // Create admin user
  const adminUserId = randomUUID();
  const adminEmail = `admin-${slug}@rideflow.test`;

  await db.tenantMember.create({
    data: {
      tenantId: tenant.id,
      userId: adminUserId,
      role: 'ADMIN',
    },
  });
  createdUserIds.push(adminUserId);

  const adminToken = generateToken({
    userId: adminUserId,
    tenantId: tenant.id,
    role: 'ADMIN',
  });

  // Create API key
  const rawKey = `rf_${randomBytes(32).toString('hex')}`;
  const keyHash = createHash('sha256').update(rawKey).digest('hex');
  const keyPrefix = rawKey.substring(0, 12);
  const scopes = options?.scopes ?? ['read', 'write'];

  const apiKeyRecord = await db.apiKey.create({
    data: {
      tenantId: tenant.id,
      name: `${name} test key`,
      keyHash,
      keyPrefix,
      scopes,
      rateLimit: 100,
    },
  });

  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      plan: tenant.plan,
    },
    adminUser: {
      id: adminUserId,
      email: adminEmail,
    },
    adminToken,
    apiKey: {
      id: apiKeyRecord.id,
      rawKey,
      scopes,
    },
  };
}

// ---------------------------------------------------------------------------
// createTestUser
// ---------------------------------------------------------------------------

export interface TestUserResult {
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly role: string;
    readonly tenantId: string;
  };
  readonly token: string;
}

export async function createTestUser(
  tenantId: string,
  role: 'ADMIN' | 'USER' | 'GUEST' = 'USER'
): Promise<TestUserResult> {
  const db = getPrisma();
  const userId = randomUUID();
  const email = `user-${role.toLowerCase()}-${randomUUID().slice(0, 8)}@rideflow.test`;

  await db.tenantMember.create({
    data: {
      tenantId,
      userId,
      role,
    },
  });
  createdUserIds.push(userId);

  const token = generateToken({ userId, tenantId, role });

  return {
    user: { id: userId, email, role, tenantId },
    token,
  };
}

// ---------------------------------------------------------------------------
// createExpiredApiKey / createRevokedApiKey
// ---------------------------------------------------------------------------

export async function createExpiredApiKey(tenantId: string): Promise<{ rawKey: string; id: string }> {
  const db = getPrisma();
  const rawKey = `rf_${randomBytes(32).toString('hex')}`;
  const keyHash = createHash('sha256').update(rawKey).digest('hex');

  const record = await db.apiKey.create({
    data: {
      tenantId,
      name: 'expired-key',
      keyHash,
      keyPrefix: rawKey.substring(0, 12),
      scopes: ['read'],
      rateLimit: 100,
      expiresAt: new Date(Date.now() - 86400000), // expired yesterday
    },
  });

  return { rawKey, id: record.id };
}

export async function createRevokedApiKey(tenantId: string): Promise<{ rawKey: string; id: string }> {
  const db = getPrisma();
  const rawKey = `rf_${randomBytes(32).toString('hex')}`;
  const keyHash = createHash('sha256').update(rawKey).digest('hex');

  const record = await db.apiKey.create({
    data: {
      tenantId,
      name: 'revoked-key',
      keyHash,
      keyPrefix: rawKey.substring(0, 12),
      scopes: ['read', 'write'],
      rateLimit: 100,
      revokedAt: new Date(),
    },
  });

  return { rawKey, id: record.id };
}

// ---------------------------------------------------------------------------
// generateMockStripeWebhook
// ---------------------------------------------------------------------------

export interface MockStripeWebhook {
  readonly body: string;
  readonly signature: string;
}

export function generateMockStripeWebhook(
  eventType: string,
  data: Record<string, unknown>,
  options?: { secret?: string; eventId?: string }
): MockStripeWebhook {
  const secret = options?.secret ?? STRIPE_WEBHOOK_SECRET;
  const eventId = options?.eventId ?? `evt_test_${randomUUID().replace(/-/g, '')}`;

  const event = {
    id: eventId,
    object: 'event',
    api_version: '2024-04-10',
    created: Math.floor(Date.now() / 1000),
    type: eventType,
    data: { object: data },
    livemode: false,
    pending_webhooks: 1,
    request: { id: `req_${randomUUID().replace(/-/g, '')}`, idempotency_key: null },
  };

  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${body}`;
  const hmac = createHmac('sha256', secret).update(signedPayload).digest('hex');
  const signature = `t=${timestamp},v1=${hmac}`;

  return { body, signature };
}

export function generateInvalidSignatureWebhook(
  eventType: string,
  data: Record<string, unknown>
): MockStripeWebhook {
  const webhook = generateMockStripeWebhook(eventType, data, { secret: 'wrong-secret' });
  return webhook;
}

// ---------------------------------------------------------------------------
// cleanupTestData
// ---------------------------------------------------------------------------

export async function cleanupTestData(): Promise<void> {
  const db = getPrisma();

  try {
    // Delete in dependency order to avoid FK violations
    if (createdTenantIds.length > 0) {
      await db.webhookEvent.deleteMany({
        where: { stripeEventId: { startsWith: 'evt_test_' } },
      }).catch(() => {});

      await db.invoice.deleteMany({
        where: { tenantId: { in: createdTenantIds } },
      }).catch(() => {});

      await db.subscription.deleteMany({
        where: { tenantId: { in: createdTenantIds } },
      }).catch(() => {});

      await db.usageRecord.deleteMany({
        where: { tenantId: { in: createdTenantIds } },
      }).catch(() => {});

      await db.apiKey.deleteMany({
        where: { tenantId: { in: createdTenantIds } },
      }).catch(() => {});

      await db.tenantMember.deleteMany({
        where: { tenantId: { in: createdTenantIds } },
      }).catch(() => {});

      await db.tenant.deleteMany({
        where: { id: { in: createdTenantIds } },
      }).catch(() => {});
    }

    // Clear tracking arrays
    createdTenantIds.length = 0;
    createdUserIds.length = 0;
  } catch (error) {
    // Log but do not throw during cleanup — test suite should still report results
    const message = error instanceof Error ? error.message : 'Unknown cleanup error';
    console.warn(`Warning: cleanup encountered an error: ${message}`);
  }
}

// ---------------------------------------------------------------------------
// Service base URLs
// ---------------------------------------------------------------------------

export const SERVICE_URLS = {
  apiGateway: process.env.API_GATEWAY_URL || 'http://localhost:3000',
  tenantService: process.env.TENANT_SERVICE_URL || 'http://localhost:3020',
  billingService: process.env.BILLING_SERVICE_URL || 'http://localhost:3021',
  authService: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
  userService: process.env.USER_SERVICE_URL || 'http://localhost:3002',
} as const;

export const TEST_CONFIG = {
  jwtSecret: JWT_SECRET,
  stripeWebhookSecret: STRIPE_WEBHOOK_SECRET,
  requestTimeoutMs: 10000,
} as const;
