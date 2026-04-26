import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import express, { Request, Response, NextFunction } from 'express';
import type SuperTest from 'supertest';

// Mock the TenantService and PrismaClient before importing routes
const mockTenantService = {
  createTenant: vi.fn(),
  getTenantById: vi.fn(),
  getTenantBySlug: vi.fn(),
  updateTenant: vi.fn(),
  activateTenant: vi.fn(),
  suspendTenant: vi.fn(),
  cancelTenant: vi.fn(),
  listTenants: vi.fn(),
  createApiKey: vi.fn(),
  validateApiKey: vi.fn(),
  revokeApiKey: vi.fn(),
  listApiKeys: vi.fn(),
  recordUsage: vi.fn(),
  getUsageMetrics: vi.fn(),
};

vi.mock('@prisma/client', () => ({
  PrismaClient: vi.fn().mockImplementation(() => ({})),
}));

vi.mock('../../services/tenant-service', () => ({
  TenantService: vi.fn().mockImplementation(() => mockTenantService),
}));

// --- Helpers ---

class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function makeTenantFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tenant-001',
    name: 'Acme Rides',
    slug: 'acme-rides',
    status: 'TRIAL',
    plan: 'STARTER',
    maxDrivers: 25,
    maxRidesPerMonth: 1000,
    settings: {},
    featureFlags: {},
    createdAt: '2026-04-26T00:00:00.000Z',
    updatedAt: '2026-04-26T00:00:00.000Z',
    ...overrides,
  };
}

// --- Tests ---

describe('Tenant Routes', () => {
  let app: express.Express;
  let requestFn: (app: express.Express) => SuperTest.SuperTest<SuperTest.Test>;

  beforeAll(async () => {
    const supertestModule = await import('supertest');
    requestFn = supertestModule.default as any;
  });

  beforeEach(async () => {
    vi.clearAllMocks();

    const { tenantRoutes } = await import('../../api/routes');

    app = express();
    app.use(express.json());

    // Simulate userId on request (as the routes expect req.userId)
    app.use((req: Request, _res: Response, next: NextFunction) => {
      (req as any).userId = 'user-001';
      next();
    });

    app.use('/api/v1', tenantRoutes);

    // Error handler matching the service's AppError shape
    app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
      const statusCode = err.statusCode || 500;
      const code = err.code || 'INTERNAL_ERROR';
      const message = err.message || 'An unexpected error occurred';
      res.status(statusCode).json({
        success: false,
        data: null,
        error: { code, message },
      });
    });
  });

  // ========== POST /tenants ==========

  describe('POST /api/v1/tenants', () => {
    it('returns 201 on successful creation', async () => {
      const tenant = makeTenantFixture();
      mockTenantService.createTenant.mockResolvedValue(tenant);

      const res = await requestFn(app)
        .post('/api/v1/tenants')
        .send({ name: 'Acme Rides', slug: 'acme-rides' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(tenant);
    });

    it('calls service with ownerId from request context', async () => {
      const tenant = makeTenantFixture();
      mockTenantService.createTenant.mockResolvedValue(tenant);

      await requestFn(app)
        .post('/api/v1/tenants')
        .send({ name: 'Acme Rides', slug: 'acme-rides' });

      expect(mockTenantService.createTenant).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: 'user-001' }),
      );
    });

    it('returns 409 on conflict error', async () => {
      mockTenantService.createTenant.mockRejectedValue(
        new AppError('CONFLICT', 'Tenant with slug "acme-rides" already exists', 409),
      );

      const res = await requestFn(app)
        .post('/api/v1/tenants')
        .send({ name: 'Acme Rides', slug: 'acme-rides' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });

  // ========== GET /tenants ==========

  describe('GET /api/v1/tenants', () => {
    it('returns 200 with pagination meta', async () => {
      const tenants = [makeTenantFixture()];
      mockTenantService.listTenants.mockResolvedValue({ tenants, total: 1 });

      const res = await requestFn(app)
        .get('/api/v1/tenants')
        .query({ page: '1', limit: '20' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(tenants);
      expect(res.body.meta).toEqual({
        total: 1,
        page: 1,
        limit: 20,
      });
    });

    it('uses default pagination when no query params', async () => {
      mockTenantService.listTenants.mockResolvedValue({ tenants: [], total: 0 });

      const res = await requestFn(app).get('/api/v1/tenants');

      expect(res.status).toBe(200);
      expect(res.body.meta).toEqual({
        total: 0,
        page: 1,
        limit: 20,
      });
    });

    it('passes status filter to service', async () => {
      mockTenantService.listTenants.mockResolvedValue({ tenants: [], total: 0 });

      await requestFn(app).get('/api/v1/tenants').query({ status: 'ACTIVE' });

      expect(mockTenantService.listTenants).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ACTIVE' }),
      );
    });
  });

  // ========== GET /tenants/:id ==========

  describe('GET /api/v1/tenants/:tenantId', () => {
    it('returns 200 when tenant is found', async () => {
      const tenant = makeTenantFixture();
      mockTenantService.getTenantById.mockResolvedValue(tenant);

      const res = await requestFn(app).get('/api/v1/tenants/tenant-001');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(tenant);
    });

    it('returns 404 when tenant is not found', async () => {
      mockTenantService.getTenantById.mockRejectedValue(
        new AppError('TENANT_NOT_FOUND', 'Tenant with id nonexistent not found', 404),
      );

      const res = await requestFn(app).get('/api/v1/tenants/nonexistent');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('TENANT_NOT_FOUND');
    });
  });

  // ========== PATCH /tenants/:id ==========

  describe('PATCH /api/v1/tenants/:tenantId', () => {
    it('returns 200 on successful update', async () => {
      const updated = makeTenantFixture({ name: 'Updated Name' });
      mockTenantService.updateTenant.mockResolvedValue(updated);

      const res = await requestFn(app)
        .patch('/api/v1/tenants/tenant-001')
        .send({ name: 'Updated Name' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Updated Name');
    });

    it('returns 404 when tenant does not exist for update', async () => {
      mockTenantService.updateTenant.mockRejectedValue(
        new AppError('TENANT_NOT_FOUND', 'Tenant with id nonexistent not found', 404),
      );

      const res = await requestFn(app)
        .patch('/api/v1/tenants/nonexistent')
        .send({ name: 'New Name' });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('TENANT_NOT_FOUND');
    });
  });

  // ========== POST /tenants/:id/activate ==========

  describe('POST /api/v1/tenants/:tenantId/activate', () => {
    it('returns 200 on successful activation', async () => {
      const activated = makeTenantFixture({ status: 'ACTIVE' });
      mockTenantService.activateTenant.mockResolvedValue(activated);

      const res = await requestFn(app).post('/api/v1/tenants/tenant-001/activate');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ACTIVE');
    });

    it('returns 409 when activation is not allowed', async () => {
      mockTenantService.activateTenant.mockRejectedValue(
        new AppError('CONFLICT', 'Cannot activate tenant with status CANCELLED', 409),
      );

      const res = await requestFn(app).post('/api/v1/tenants/tenant-001/activate');

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });

  // ========== POST /tenants/:id/api-keys ==========

  describe('POST /api/v1/tenants/:tenantId/api-keys', () => {
    it('returns 201 with api key data', async () => {
      const apiKeyResult = {
        id: 'key-001',
        name: 'Production Key',
        key: 'rf_abc123def456',
        keyPrefix: 'rf_abc123de',
        scopes: ['read'],
        expiresAt: null,
        createdAt: '2026-04-26T00:00:00.000Z',
      };
      mockTenantService.createApiKey.mockResolvedValue(apiKeyResult);

      const res = await requestFn(app)
        .post('/api/v1/tenants/tenant-001/api-keys')
        .send({ name: 'Production Key' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.key).toBe('rf_abc123def456');
    });

    it('calls createApiKey with parsed body and tenantId', async () => {
      const apiKeyResult = {
        id: 'key-002',
        name: 'Staging Key',
        key: 'rf_staging123',
        keyPrefix: 'rf_staging1',
        scopes: ['read', 'write'],
        expiresAt: null,
        createdAt: '2026-04-26T00:00:00.000Z',
      };
      mockTenantService.createApiKey.mockResolvedValue(apiKeyResult);

      await requestFn(app)
        .post('/api/v1/tenants/tenant-001/api-keys')
        .send({ name: 'Staging Key', scopes: ['read', 'write'] });

      expect(mockTenantService.createApiKey).toHaveBeenCalledWith(
        'tenant-001',
        expect.objectContaining({ name: 'Staging Key' }),
      );
    });
  });

  // ========== GET /tenants/:id/usage ==========

  describe('GET /api/v1/tenants/:tenantId/usage', () => {
    it('returns 200 with usage metrics', async () => {
      const metrics = {
        ridesThisMonth: 150,
        ridesLimit: 1000,
        driversCount: 10,
        driversLimit: 25,
        apiCallsThisMonth: 5000,
        storageUsedMb: 42,
      };
      mockTenantService.getUsageMetrics.mockResolvedValue(metrics);

      const res = await requestFn(app).get('/api/v1/tenants/tenant-001/usage');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(metrics);
    });

    it('returns 404 when tenant does not exist', async () => {
      mockTenantService.getUsageMetrics.mockRejectedValue(
        new AppError('TENANT_NOT_FOUND', 'Tenant with id nonexistent not found', 404),
      );

      const res = await requestFn(app).get('/api/v1/tenants/nonexistent/usage');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('TENANT_NOT_FOUND');
    });
  });

  // ========== DELETE /tenants/:id/api-keys/:keyId ==========

  describe('DELETE /api/v1/tenants/:tenantId/api-keys/:keyId', () => {
    it('returns 204 on successful revocation', async () => {
      mockTenantService.revokeApiKey.mockResolvedValue(undefined);

      const res = await requestFn(app).delete('/api/v1/tenants/tenant-001/api-keys/key-001');

      expect(res.status).toBe(204);
    });

    it('returns 404 when api key not found', async () => {
      mockTenantService.revokeApiKey.mockRejectedValue(
        new AppError('APIKEY_NOT_FOUND', 'ApiKey with id key-999 not found', 404),
      );

      const res = await requestFn(app).delete('/api/v1/tenants/tenant-001/api-keys/key-999');

      expect(res.status).toBe(404);
    });
  });

  // ========== POST /tenants/:id/suspend ==========

  describe('POST /api/v1/tenants/:tenantId/suspend', () => {
    it('returns 200 on successful suspension', async () => {
      const suspended = makeTenantFixture({ status: 'SUSPENDED' });
      mockTenantService.suspendTenant.mockResolvedValue(suspended);

      const res = await requestFn(app)
        .post('/api/v1/tenants/tenant-001/suspend')
        .send({ reason: 'Payment overdue' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('SUSPENDED');
    });
  });

  // ========== POST /tenants/:id/cancel ==========

  describe('POST /api/v1/tenants/:tenantId/cancel', () => {
    it('returns 200 on successful cancellation', async () => {
      const cancelled = makeTenantFixture({ status: 'CANCELLED' });
      mockTenantService.cancelTenant.mockResolvedValue(cancelled);

      const res = await requestFn(app).post('/api/v1/tenants/tenant-001/cancel');

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });
  });
});
