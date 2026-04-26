# Testing Patterns

> TDD patterns for TypeScript services in the RideFlow platform.

## Vitest Configuration

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    exclude: ['src/**/*.integration.test.ts', 'src/**/*.e2e.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.d.ts',
        '**/*.test.ts',
        '**/*.spec.ts',
        '**/index.ts',
        '**/types.ts',
      ],
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80,
      },
    },
    setupFiles: ['./src/__tests__/setup.ts'],
    testTimeout: 10000,
    pool: 'forks',
    reporters: ['verbose'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
```

### Test Setup File

```typescript
// src/__tests__/setup.ts
import { vi, beforeAll, afterAll, afterEach } from 'vitest';

// Mock environment variables
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-do-not-use-in-production';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/rideflow_test';

// Global cleanup
afterEach(() => {
  vi.restoreAllMocks();
});
```

## Mocking Strategies

### Mocking Prisma

```typescript
// src/__tests__/mocks/prisma.ts
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { DeepMockProxy, mockDeep } from 'vitest-mock-extended';

export type MockPrismaClient = DeepMockProxy<PrismaClient>;

export const createMockPrisma = (): MockPrismaClient => {
  return mockDeep<PrismaClient>();
};

// Usage in tests
const prisma = createMockPrisma();

prisma.ride.findUnique.mockResolvedValue({
  id: 'ride-001',
  status: 'REQUESTED',
  // ...
});

prisma.$transaction.mockImplementation(async (fn) => {
  if (typeof fn === 'function') {
    return fn(prisma);
  }
  return Promise.all(fn);
});
```

### Mocking Redis

```typescript
// src/__tests__/mocks/redis.ts
import { vi } from 'vitest';

export function createMockRedis() {
  const store = new Map<string, string>();

  return {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => { store.set(key, value); return 'OK'; }),
    setex: vi.fn(async (key: string, _ttl: number, value: string) => { store.set(key, value); return 'OK'; }),
    del: vi.fn(async (...keys: string[]) => { keys.forEach((k) => store.delete(k)); return keys.length; }),
    exists: vi.fn(async (key: string) => store.has(key) ? 1 : 0),
    expire: vi.fn(async () => 1),
    incr: vi.fn(async (key: string) => {
      const val = Number(store.get(key) ?? 0) + 1;
      store.set(key, String(val));
      return val;
    }),
    scan: vi.fn(async () => ['0', []]),
    pipeline: vi.fn(() => ({
      setex: vi.fn().mockReturnThis(),
      sadd: vi.fn().mockReturnThis(),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn(async () => []),
    })),
    _store: store, // For test inspection
  };
}
```

### Mocking External Services

```typescript
// src/__tests__/mocks/services.ts
import { vi } from 'vitest';

export function createMockPaymentGateway() {
  return {
    charge: vi.fn(async (amount: number, currency: string) => ({
      id: `ch_${Date.now()}`,
      amount,
      currency,
      status: 'succeeded',
    })),
    refund: vi.fn(async (chargeId: string) => ({
      id: `re_${Date.now()}`,
      chargeId,
      status: 'succeeded',
    })),
    getBalance: vi.fn(async () => ({ available: 10000, pending: 500 })),
  };
}

export function createMockNotificationService() {
  return {
    sendPush: vi.fn(async () => ({ delivered: true })),
    sendSMS: vi.fn(async () => ({ delivered: true })),
    sendEmail: vi.fn(async () => ({ delivered: true })),
  };
}
```

### Mocking HTTP Requests

```typescript
// Using MSW (Mock Service Worker) for integration tests
// src/__tests__/mocks/handlers.ts
import { http, HttpResponse } from 'msw';

export const handlers = [
  http.get('/api/v1/rides/:id', ({ params }) => {
    return HttpResponse.json({
      success: true,
      data: {
        id: params.id,
        status: 'REQUESTED',
        pickupLat: 40.7128,
        pickupLng: -74.006,
      },
      error: null,
    });
  }),

  http.post('/api/v1/rides', async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      success: true,
      data: { id: 'new-ride-001', ...body, status: 'REQUESTED' },
      error: null,
    }, { status: 201 });
  }),

  http.put('/api/v1/rides/:id/status', () => {
    return HttpResponse.json({ success: true, data: { updated: true }, error: null });
  }),
];
```

## Integration Test Fixtures

### Database Fixtures

```typescript
// src/__tests__/fixtures/database.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.TEST_DATABASE_URL } },
});

export async function seedTestDatabase() {
  // Create test users
  const rider = await prisma.user.create({
    data: {
      id: 'rider-001',
      email: 'rider@test.rideflow.io',
      name: 'Test Rider',
      role: 'RIDER',
      status: 'ACTIVE',
      passwordHash: '$2a$12$test_hash',
    },
  });

  const driver = await prisma.user.create({
    data: {
      id: 'driver-001',
      email: 'driver@test.rideflow.io',
      name: 'Test Driver',
      role: 'DRIVER',
      status: 'ACTIVE',
      passwordHash: '$2a$12$test_hash',
    },
  });

  return { rider, driver };
}

export async function cleanTestDatabase() {
  const tablenames = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  `;

  for (const { tablename } of tablenames) {
    if (tablename !== '_prisma_migrations') {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE "public"."${tablename}" CASCADE;`);
    }
  }
}

export { prisma as testPrisma };
```

### Test Auth Helpers

```typescript
// src/__tests__/helpers/auth.ts
import jwt from 'jsonwebtoken';

export function generateTestToken(user: { id: string; email: string; role: string }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET!,
    { expiresIn: '1h', issuer: 'rideflow' },
  );
}

export const testTokens = {
  admin: generateTestToken({ id: 'admin-001', email: 'admin@test.io', role: 'admin' }),
  rider: generateTestToken({ id: 'rider-001', email: 'rider@test.io', role: 'rider' }),
  driver: generateTestToken({ id: 'driver-001', email: 'driver@test.io', role: 'driver' }),
};
```

## E2E Page Objects

```typescript
// e2e/pages/RideRequestPage.ts
import { Page, Locator, expect } from '@playwright/test';

export class RideRequestPage {
  readonly page: Page;
  readonly pickupInput: Locator;
  readonly dropoffInput: Locator;
  readonly vehicleOptions: Locator;
  readonly requestButton: Locator;
  readonly fareEstimate: Locator;
  readonly rideStatusBadge: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pickupInput = page.getByLabel('Pickup Location');
    this.dropoffInput = page.getByLabel('Dropoff Location');
    this.vehicleOptions = page.getByTestId('vehicle-option');
    this.requestButton = page.getByRole('button', { name: 'Request Ride' });
    this.fareEstimate = page.getByTestId('fare-estimate');
    this.rideStatusBadge = page.getByTestId('ride-status');
    this.cancelButton = page.getByRole('button', { name: 'Cancel Ride' });
  }

  async navigate(): Promise<void> {
    await this.page.goto('/ride/request');
    await this.page.waitForLoadState('networkidle');
  }

  async setPickup(address: string): Promise<void> {
    await this.pickupInput.fill(address);
    await this.page.getByText(address).first().click(); // Select autocomplete
  }

  async setDropoff(address: string): Promise<void> {
    await this.dropoffInput.fill(address);
    await this.page.getByText(address).first().click();
  }

  async selectVehicle(type: 'economy' | 'comfort' | 'premium'): Promise<void> {
    await this.vehicleOptions.filter({ hasText: type }).click();
  }

  async requestRide(): Promise<void> {
    await this.requestButton.click();
    await expect(this.rideStatusBadge).toBeVisible({ timeout: 10000 });
  }

  async getFareEstimate(): Promise<string> {
    return (await this.fareEstimate.textContent()) ?? '';
  }

  async waitForDriverMatch(): Promise<void> {
    await expect(this.rideStatusBadge).toHaveText('Driver Assigned', { timeout: 30000 });
  }

  async cancelRide(): Promise<void> {
    await this.cancelButton.click();
    await this.page.getByRole('button', { name: 'Confirm' }).click();
  }
}
```

## TDD Workflow

```
1. RED:   Write the test describing desired behavior
2. GREEN: Write minimum code to make the test pass
3. REFACTOR: Clean up while keeping tests green

For each feature:
  - Start with the happy path test
  - Add edge case tests
  - Add error handling tests
  - Verify coverage >= 80%
```

### Test File Organization

```
src/
  services/
    rideService.ts
  repositories/
    rideRepository.ts
  __tests__/
    unit/
      rideService.test.ts
      rideRepository.test.ts
    integration/
      ride.integration.test.ts
    mocks/
      prisma.ts
      redis.ts
    fixtures/
      database.ts
    helpers/
      auth.ts
    setup.ts
e2e/
  pages/
    RideRequestPage.ts
    LoginPage.ts
  ride-flow.spec.ts
  auth-flow.spec.ts
```
