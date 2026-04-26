import { type Page, type APIRequestContext } from '@playwright/test';

/**
 * Test user credentials and tenant data for SaaS E2E tests.
 * All test data is isolated per test run via unique suffixes.
 */

// ---------------------------------------------------------------------------
// Unique ID generator — prevents collisions across parallel test runs
// ---------------------------------------------------------------------------
function uniqueId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// User fixtures
// ---------------------------------------------------------------------------
export interface TestUser {
  readonly email: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
}

export function createTestUser(overrides?: Partial<TestUser>): TestUser {
  const id = uniqueId();
  return {
    email: `test-user-${id}@rideflow-e2e.test`,
    password: 'T3st!Pass_Secure42',
    firstName: 'Test',
    lastName: `User-${id}`,
    phone: '+15551234567',
    ...overrides,
  };
}

export const SUPER_ADMIN: Readonly<TestUser> = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@rideflow-e2e.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin!Pass_Secure42',
  firstName: 'Super',
  lastName: 'Admin',
  phone: '+15559999999',
};

export const EXISTING_TENANT_ADMIN: Readonly<TestUser> = {
  email: process.env.E2E_TENANT_ADMIN_EMAIL ?? 'tenant-admin@rideflow-e2e.test',
  password: process.env.E2E_TENANT_ADMIN_PASSWORD ?? 'Tenant!Pass_Secure42',
  firstName: 'Tenant',
  lastName: 'Admin',
  phone: '+15558888888',
};

export const NON_ADMIN_USER: Readonly<TestUser> = {
  email: process.env.E2E_NON_ADMIN_EMAIL ?? 'regular-user@rideflow-e2e.test',
  password: process.env.E2E_NON_ADMIN_PASSWORD ?? 'Regular!Pass_Secure42',
  firstName: 'Regular',
  lastName: 'User',
  phone: '+15557777777',
};

// ---------------------------------------------------------------------------
// Tenant fixtures
// ---------------------------------------------------------------------------
export interface TestTenant {
  readonly name: string;
  readonly slug: string;
  readonly plan: 'starter' | 'growth' | 'enterprise';
  readonly industry: string;
}

export function createTestTenant(overrides?: Partial<TestTenant>): TestTenant {
  const id = uniqueId();
  return {
    name: `E2E Rides ${id}`,
    slug: `e2e-rides-${id}`,
    plan: 'starter',
    industry: 'Transportation',
    ...overrides,
  };
}

export const EXISTING_TENANT: Readonly<TestTenant> = {
  name: 'E2E Test Tenant',
  slug: 'e2e-test-tenant',
  plan: 'starter',
  industry: 'Transportation',
};

// ---------------------------------------------------------------------------
// API payloads
// ---------------------------------------------------------------------------
export interface SignupPayload {
  readonly email: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
}

export function createSignupPayload(user: TestUser): SignupPayload {
  return {
    email: user.email,
    password: user.password,
    firstName: user.firstName,
    lastName: user.lastName,
  };
}

export interface CreateTenantPayload {
  readonly name: string;
  readonly slug: string;
  readonly plan: string;
  readonly industry: string;
}

export function createTenantPayload(tenant: TestTenant): CreateTenantPayload {
  return {
    name: tenant.name,
    slug: tenant.slug,
    plan: tenant.plan,
    industry: tenant.industry,
  };
}

export interface ApiKeyPayload {
  readonly name: string;
  readonly scopes: ReadonlyArray<string>;
}

export function createApiKeyPayload(overrides?: Partial<ApiKeyPayload>): ApiKeyPayload {
  const id = uniqueId();
  return {
    name: `e2e-key-${id}`,
    scopes: ['read:rides', 'write:rides'],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Service URLs (backend)
// ---------------------------------------------------------------------------
export const SERVICE_URLS = {
  auth: process.env.AUTH_SERVICE_URL ?? 'http://localhost:3001',
  tenant: process.env.TENANT_SERVICE_URL ?? 'http://localhost:3020',
  billing: process.env.BILLING_SERVICE_URL ?? 'http://localhost:3021',
  onboarding: process.env.ONBOARDING_SERVICE_URL ?? 'http://localhost:3022',
} as const;

// ---------------------------------------------------------------------------
// Helper: log in via the UI and return the authenticated page
// ---------------------------------------------------------------------------
export async function loginViaUi(
  page: Page,
  user: Readonly<TestUser>,
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/password/i).fill(user.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(/\/(dashboard|onboarding|admin)/);
}

// ---------------------------------------------------------------------------
// Helper: log in via API (faster, use for setup)
// ---------------------------------------------------------------------------
export async function loginViaApi(
  request: APIRequestContext,
  user: Readonly<TestUser>,
): Promise<string> {
  const response = await request.post(`${SERVICE_URLS.auth}/api/v1/auth/login`, {
    data: { email: user.email, password: user.password },
  });
  const body = await response.json();
  return body.data?.token ?? body.token ?? '';
}

// ---------------------------------------------------------------------------
// Helper: create a tenant via API
// ---------------------------------------------------------------------------
export async function createTenantViaApi(
  request: APIRequestContext,
  token: string,
  tenant: Readonly<TestTenant>,
): Promise<string> {
  const response = await request.post(`${SERVICE_URLS.tenant}/api/v1/tenants`, {
    headers: { Authorization: `Bearer ${token}` },
    data: createTenantPayload(tenant),
  });
  const body = await response.json();
  return body.data?.id ?? body.id ?? '';
}

// ---------------------------------------------------------------------------
// Helper: seed a full test environment (user + tenant)
// ---------------------------------------------------------------------------
export async function seedTestEnvironment(
  request: APIRequestContext,
): Promise<{ user: TestUser; tenant: TestTenant; token: string; tenantId: string }> {
  const user = createTestUser();
  const tenant = createTestTenant();

  // Register
  await request.post(`${SERVICE_URLS.auth}/api/v1/auth/register`, {
    data: createSignupPayload(user),
  });

  // Login
  const token = await loginViaApi(request, user);

  // Create tenant
  const tenantId = await createTenantViaApi(request, token, tenant);

  return { user, tenant, token, tenantId };
}
