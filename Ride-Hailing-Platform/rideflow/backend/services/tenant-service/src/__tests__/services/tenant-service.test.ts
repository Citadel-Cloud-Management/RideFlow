import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TenantService } from '../../services/tenant-service';
import { CreateTenantDto, UpdateTenantDto, CreateApiKeyDto } from '../../types';

// Mock config before importing service
vi.mock('../../config', () => ({
  config: {
    tenant: {
      trialDurationDays: 14,
      defaultPlan: 'STARTER',
      maxTenantsPerUser: 3,
    },
    apiKey: {
      prefix: 'rf_',
      defaultRateLimit: 100,
    },
  },
}));

// --- Helpers ---

function createMockPrisma() {
  return {
    tenant: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    tenantMember: {
      create: vi.fn(),
      count: vi.fn(),
    },
    apiKey: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    usageRecord: {
      create: vi.fn(),
      groupBy: vi.fn(),
    },
    $transaction: vi.fn(),
  } as any;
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
    featureFlags: { apiAccess: true },
    metadata: {},
    trialEndsAt: new Date('2026-05-10'),
    activatedAt: null,
    suspendedAt: null,
    cancelledAt: null,
    createdAt: new Date('2026-04-26'),
    updatedAt: new Date('2026-04-26'),
    deletedAt: null,
    ...overrides,
  };
}

// --- Tests ---

describe('TenantService', () => {
  let service: TenantService;
  let prisma: ReturnType<typeof createMockPrisma>;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new TenantService(prisma);
    vi.clearAllMocks();
  });

  // ========== createTenant ==========

  describe('createTenant', () => {
    const dto: CreateTenantDto = {
      name: 'Acme Rides',
      slug: 'acme-rides',
      ownerId: 'user-001',
    };

    it('creates a tenant with correct defaults', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      const createdTenant = makeTenantFixture();
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: { create: vi.fn().mockResolvedValue(createdTenant) },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      const result = await service.createTenant(dto);

      expect(result).toEqual(createdTenant);
      // Verify $transaction was called
      expect(prisma.$transaction).toHaveBeenCalledOnce();
    });

    it('sets trial end date 14 days from now', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let capturedData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: {
            create: vi.fn().mockImplementation(({ data }) => {
              capturedData = data;
              return makeTenantFixture();
            }),
          },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.createTenant(dto);

      const expectedDate = new Date();
      expectedDate.setDate(expectedDate.getDate() + 14);

      const diffMs = Math.abs(capturedData.trialEndsAt.getTime() - expectedDate.getTime());
      expect(diffMs).toBeLessThan(5000); // within 5 seconds tolerance
    });

    it('creates owner as ADMIN member', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let memberData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tenant = makeTenantFixture();
        const tx = {
          tenant: { create: vi.fn().mockResolvedValue(tenant) },
          tenantMember: {
            create: vi.fn().mockImplementation(({ data }) => {
              memberData = data;
              return {};
            }),
          },
        };
        return fn(tx);
      });

      await service.createTenant(dto);

      expect(memberData).toEqual({
        tenantId: 'tenant-001',
        userId: 'user-001',
        role: 'ADMIN',
      });
    });

    it('throws ConflictError on duplicate slug', async () => {
      prisma.tenant.findFirst.mockResolvedValue(makeTenantFixture());

      await expect(service.createTenant(dto)).rejects.toThrow('already exists');
      await expect(service.createTenant(dto)).rejects.toMatchObject({
        code: 'CONFLICT',
        statusCode: 409,
      });
    });

    it('assigns STARTER plan limits correctly', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let capturedData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: {
            create: vi.fn().mockImplementation(({ data }) => {
              capturedData = data;
              return makeTenantFixture();
            }),
          },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.createTenant({ ...dto, plan: 'STARTER' });

      expect(capturedData.maxDrivers).toBe(25);
      expect(capturedData.maxRidesPerMonth).toBe(1000);
    });

    it('assigns GROWTH plan limits correctly', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let capturedData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: {
            create: vi.fn().mockImplementation(({ data }) => {
              capturedData = data;
              return makeTenantFixture({ plan: 'GROWTH', maxDrivers: 250, maxRidesPerMonth: 10000 });
            }),
          },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.createTenant({ ...dto, plan: 'GROWTH' });

      expect(capturedData.maxDrivers).toBe(250);
      expect(capturedData.maxRidesPerMonth).toBe(10000);
    });

    it('assigns ENTERPRISE plan limits correctly', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let capturedData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: {
            create: vi.fn().mockImplementation(({ data }) => {
              capturedData = data;
              return makeTenantFixture({ plan: 'ENTERPRISE', maxDrivers: 100000, maxRidesPerMonth: 10000000 });
            }),
          },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.createTenant({ ...dto, plan: 'ENTERPRISE' });

      expect(capturedData.maxDrivers).toBe(100000);
      expect(capturedData.maxRidesPerMonth).toBe(10000000);
    });

    it('sets default STARTER plan when plan is not provided', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      let capturedData: any;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          tenant: {
            create: vi.fn().mockImplementation(({ data }) => {
              capturedData = data;
              return makeTenantFixture();
            }),
          },
          tenantMember: { create: vi.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      await service.createTenant({ name: 'Test', slug: 'test', ownerId: 'user-001' });

      expect(capturedData.plan).toBe('STARTER');
    });
  });

  // ========== getTenantById ==========

  describe('getTenantById', () => {
    it('returns tenant when found', async () => {
      const tenant = makeTenantFixture();
      prisma.tenant.findFirst.mockResolvedValue(tenant);

      const result = await service.getTenantById('tenant-001');

      expect(result).toEqual(tenant);
      expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
        where: { id: 'tenant-001', deletedAt: null },
      });
    });

    it('throws NotFoundError when tenant does not exist', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      await expect(service.getTenantById('nonexistent')).rejects.toThrow('not found');
      await expect(service.getTenantById('nonexistent')).rejects.toMatchObject({
        code: 'TENANT_NOT_FOUND',
        statusCode: 404,
      });
    });

    it('excludes soft-deleted tenants', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      await expect(service.getTenantById('deleted-tenant')).rejects.toThrow('not found');
      expect(prisma.tenant.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deletedAt: null }),
        }),
      );
    });
  });

  // ========== getTenantBySlug ==========

  describe('getTenantBySlug', () => {
    it('returns tenant when found by slug', async () => {
      const tenant = makeTenantFixture();
      prisma.tenant.findFirst.mockResolvedValue(tenant);

      const result = await service.getTenantBySlug('acme-rides');

      expect(result).toEqual(tenant);
      expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
        where: { slug: 'acme-rides', deletedAt: null },
      });
    });

    it('throws NotFoundError when slug does not exist', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      await expect(service.getTenantBySlug('nonexistent')).rejects.toMatchObject({
        code: 'TENANT_NOT_FOUND',
        statusCode: 404,
      });
    });
  });

  // ========== updateTenant ==========

  describe('updateTenant', () => {
    it('updates tenant name', async () => {
      const tenant = makeTenantFixture();
      const updated = makeTenantFixture({ name: 'New Name' });

      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.update.mockResolvedValue(updated);

      const result = await service.updateTenant('tenant-001', { name: 'New Name' });

      expect(result.name).toBe('New Name');
      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({ name: 'New Name' }),
      });
    });

    it('merges settings with existing settings', async () => {
      const tenant = makeTenantFixture({ settings: { brandName: 'OldBrand', timezone: 'UTC' } });
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.findUnique.mockResolvedValue({ settings: { brandName: 'OldBrand', timezone: 'UTC' } });
      prisma.tenant.update.mockResolvedValue(
        makeTenantFixture({ settings: { brandName: 'OldBrand', timezone: 'UTC', currency: 'USD' } }),
      );

      await service.updateTenant('tenant-001', { settings: { currency: 'USD' } });

      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          settings: { brandName: 'OldBrand', timezone: 'UTC', currency: 'USD' },
        }),
      });
    });

    it('merges feature flags with existing flags', async () => {
      const tenant = makeTenantFixture({ featureFlags: { apiAccess: true, surgePricing: false } });
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.findUnique.mockResolvedValue({ featureFlags: { apiAccess: true, surgePricing: false } });
      prisma.tenant.update.mockResolvedValue(
        makeTenantFixture({ featureFlags: { apiAccess: true, surgePricing: true } }),
      );

      await service.updateTenant('tenant-001', { featureFlags: { surgePricing: true } });

      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          featureFlags: { apiAccess: true, surgePricing: true },
        }),
      });
    });

    it('throws NotFoundError when tenant does not exist', async () => {
      prisma.tenant.findFirst.mockResolvedValue(null);

      await expect(
        service.updateTenant('nonexistent', { name: 'New Name' }),
      ).rejects.toMatchObject({
        code: 'TENANT_NOT_FOUND',
        statusCode: 404,
      });
    });
  });

  // ========== activateTenant ==========

  describe('activateTenant', () => {
    it('transitions from TRIAL to ACTIVE', async () => {
      const tenant = makeTenantFixture({ status: 'TRIAL' });
      const activated = makeTenantFixture({ status: 'ACTIVE', activatedAt: new Date() });

      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.update.mockResolvedValue(activated);

      const result = await service.activateTenant('tenant-001');

      expect(result.status).toBe('ACTIVE');
      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          status: 'ACTIVE',
          suspendedAt: null,
        }),
      });
    });

    it('transitions from SUSPENDED to ACTIVE', async () => {
      const tenant = makeTenantFixture({ status: 'SUSPENDED', suspendedAt: new Date() });
      const activated = makeTenantFixture({ status: 'ACTIVE', activatedAt: new Date(), suspendedAt: null });

      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.update.mockResolvedValue(activated);

      const result = await service.activateTenant('tenant-001');

      expect(result.status).toBe('ACTIVE');
    });

    it('throws ConflictError if tenant is already CANCELLED', async () => {
      const tenant = makeTenantFixture({ status: 'CANCELLED' });
      prisma.tenant.findFirst.mockResolvedValue(tenant);

      await expect(service.activateTenant('tenant-001')).rejects.toThrow('Cannot activate');
      await expect(service.activateTenant('tenant-001')).rejects.toMatchObject({
        code: 'CONFLICT',
        statusCode: 409,
      });
    });

    it('throws ConflictError if tenant is already ACTIVE', async () => {
      const tenant = makeTenantFixture({ status: 'ACTIVE' });
      prisma.tenant.findFirst.mockResolvedValue(tenant);

      await expect(service.activateTenant('tenant-001')).rejects.toMatchObject({
        code: 'CONFLICT',
        statusCode: 409,
      });
    });
  });

  // ========== suspendTenant ==========

  describe('suspendTenant', () => {
    it('sets status to SUSPENDED and records suspendedAt', async () => {
      const tenant = makeTenantFixture({ status: 'ACTIVE' });
      const suspended = makeTenantFixture({ status: 'SUSPENDED', suspendedAt: new Date() });

      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.update.mockResolvedValue(suspended);

      const result = await service.suspendTenant('tenant-001');

      expect(result.status).toBe('SUSPENDED');
      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          status: 'SUSPENDED',
        }),
      });
    });

    it('stores suspension reason in metadata', async () => {
      const tenant = makeTenantFixture({ status: 'ACTIVE', metadata: { existingKey: 'value' } });
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.tenant.update.mockResolvedValue(makeTenantFixture({ status: 'SUSPENDED' }));

      await service.suspendTenant('tenant-001', 'Payment overdue');

      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          metadata: { existingKey: 'value', suspensionReason: 'Payment overdue' },
        }),
      });
    });

    it('throws ConflictError if tenant is CANCELLED', async () => {
      const tenant = makeTenantFixture({ status: 'CANCELLED' });
      prisma.tenant.findFirst.mockResolvedValue(tenant);

      await expect(service.suspendTenant('tenant-001')).rejects.toThrow('Cannot suspend a cancelled tenant');
      await expect(service.suspendTenant('tenant-001')).rejects.toMatchObject({
        code: 'CONFLICT',
        statusCode: 409,
      });
    });
  });

  // ========== cancelTenant ==========

  describe('cancelTenant', () => {
    it('sets status to CANCELLED and records cancelledAt', async () => {
      const cancelled = makeTenantFixture({ status: 'CANCELLED', cancelledAt: new Date() });
      prisma.tenant.update.mockResolvedValue(cancelled);

      const result = await service.cancelTenant('tenant-001');

      expect(result.status).toBe('CANCELLED');
      expect(prisma.tenant.update).toHaveBeenCalledWith({
        where: { id: 'tenant-001' },
        data: expect.objectContaining({
          status: 'CANCELLED',
        }),
      });
    });
  });

  // ========== listTenants ==========

  describe('listTenants', () => {
    it('paginates correctly with default values', async () => {
      const tenants = [makeTenantFixture()];
      prisma.tenant.findMany.mockResolvedValue(tenants);
      prisma.tenant.count.mockResolvedValue(1);

      const result = await service.listTenants({});

      expect(result).toEqual({ tenants, total: 1 });
      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
          orderBy: { createdAt: 'desc' },
        }),
      );
    });

    it('paginates correctly with custom page and limit', async () => {
      prisma.tenant.findMany.mockResolvedValue([]);
      prisma.tenant.count.mockResolvedValue(50);

      await service.listTenants({ page: 3, limit: 10 });

      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20, // (3-1) * 10
          take: 10,
        }),
      );
    });

    it('filters by status', async () => {
      prisma.tenant.findMany.mockResolvedValue([]);
      prisma.tenant.count.mockResolvedValue(0);

      await service.listTenants({ status: 'ACTIVE' as any });

      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'ACTIVE' }),
        }),
      );
    });

    it('filters by plan', async () => {
      prisma.tenant.findMany.mockResolvedValue([]);
      prisma.tenant.count.mockResolvedValue(0);

      await service.listTenants({ plan: 'GROWTH' as any });

      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ plan: 'GROWTH' }),
        }),
      );
    });

    it('caps limit at 100', async () => {
      prisma.tenant.findMany.mockResolvedValue([]);
      prisma.tenant.count.mockResolvedValue(0);

      await service.listTenants({ limit: 500 });

      expect(prisma.tenant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 100 }),
      );
    });
  });

  // ========== createApiKey ==========

  describe('createApiKey', () => {
    const apiKeyDto: CreateApiKeyDto = { name: 'Production Key' };

    it('generates key with rf_ prefix', async () => {
      prisma.tenant.findFirst.mockResolvedValue(makeTenantFixture());
      prisma.apiKey.create.mockResolvedValue({
        id: 'key-001',
        name: 'Production Key',
        keyHash: 'hash',
        keyPrefix: 'rf_abcdef1234',
        scopes: ['read'],
        rateLimit: 100,
        expiresAt: null,
        createdAt: new Date(),
      });

      const result = await service.createApiKey('tenant-001', apiKeyDto);

      expect(result.key).toMatch(/^rf_/);
    });

    it('stores hash not raw key in database', async () => {
      prisma.tenant.findFirst.mockResolvedValue(makeTenantFixture());

      let storedData: any;
      prisma.apiKey.create.mockImplementation(({ data }: any) => {
        storedData = data;
        return {
          id: 'key-001',
          name: data.name,
          keyHash: data.keyHash,
          keyPrefix: data.keyPrefix,
          scopes: data.scopes,
          rateLimit: data.rateLimit,
          expiresAt: data.expiresAt,
          createdAt: new Date(),
        };
      });

      const result = await service.createApiKey('tenant-001', apiKeyDto);

      // The stored keyHash should NOT equal the raw key
      expect(storedData.keyHash).not.toBe(result.key);
      // keyHash should be a hex string (SHA-256 = 64 hex chars)
      expect(storedData.keyHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('returns raw key only once in the response', async () => {
      prisma.tenant.findFirst.mockResolvedValue(makeTenantFixture());
      prisma.apiKey.create.mockResolvedValue({
        id: 'key-001',
        name: 'Production Key',
        keyHash: 'somehash',
        keyPrefix: 'rf_abcdef12',
        scopes: ['read'],
        rateLimit: 100,
        expiresAt: null,
        createdAt: new Date(),
      });

      const result = await service.createApiKey('tenant-001', apiKeyDto);

      expect(result.key).toBeDefined();
      expect(result.key.length).toBeGreaterThan(10);
      expect(result.id).toBe('key-001');
      expect(result.name).toBe('Production Key');
    });

    it('uses default scopes when not provided', async () => {
      prisma.tenant.findFirst.mockResolvedValue(makeTenantFixture());

      let storedData: any;
      prisma.apiKey.create.mockImplementation(({ data }: any) => {
        storedData = data;
        return {
          id: 'key-001',
          name: data.name,
          keyHash: data.keyHash,
          keyPrefix: data.keyPrefix,
          scopes: data.scopes,
          rateLimit: data.rateLimit,
          expiresAt: null,
          createdAt: new Date(),
        };
      });

      await service.createApiKey('tenant-001', { name: 'Test Key' });

      expect(storedData.scopes).toEqual(['read']);
    });
  });

  // ========== validateApiKey ==========

  describe('validateApiKey', () => {
    it('returns tenant and scopes for valid key', async () => {
      prisma.apiKey.findUnique.mockResolvedValue({
        id: 'key-001',
        tenantId: 'tenant-001',
        scopes: ['read', 'write'],
        rateLimit: 100,
        expiresAt: null,
        revokedAt: null,
      });
      prisma.apiKey.update.mockResolvedValue({});

      const result = await service.validateApiKey('rf_somevalidkey');

      expect(result).toEqual({
        tenantId: 'tenant-001',
        scopes: ['read', 'write'],
        rateLimit: 100,
      });
    });

    it('returns null for revoked key', async () => {
      prisma.apiKey.findUnique.mockResolvedValue({
        id: 'key-001',
        tenantId: 'tenant-001',
        scopes: ['read'],
        rateLimit: 100,
        expiresAt: null,
        revokedAt: new Date('2026-04-20'),
      });

      const result = await service.validateApiKey('rf_revokedkey');

      expect(result).toBeNull();
    });

    it('returns null for expired key', async () => {
      prisma.apiKey.findUnique.mockResolvedValue({
        id: 'key-001',
        tenantId: 'tenant-001',
        scopes: ['read'],
        rateLimit: 100,
        expiresAt: new Date('2025-01-01'), // expired
        revokedAt: null,
      });

      const result = await service.validateApiKey('rf_expiredkey');

      expect(result).toBeNull();
    });

    it('returns null when key not found', async () => {
      prisma.apiKey.findUnique.mockResolvedValue(null);

      const result = await service.validateApiKey('rf_nonexistent');

      expect(result).toBeNull();
    });

    it('updates lastUsedAt for valid key', async () => {
      prisma.apiKey.findUnique.mockResolvedValue({
        id: 'key-001',
        tenantId: 'tenant-001',
        scopes: ['read'],
        rateLimit: 100,
        expiresAt: null,
        revokedAt: null,
      });
      prisma.apiKey.update.mockResolvedValue({});

      await service.validateApiKey('rf_validkey');

      expect(prisma.apiKey.update).toHaveBeenCalledWith({
        where: { id: 'key-001' },
        data: { lastUsedAt: expect.any(Date) },
      });
    });
  });

  // ========== revokeApiKey ==========

  describe('revokeApiKey', () => {
    it('sets revokedAt on the api key', async () => {
      prisma.apiKey.findFirst.mockResolvedValue({
        id: 'key-001',
        tenantId: 'tenant-001',
      });
      prisma.apiKey.update.mockResolvedValue({});

      await service.revokeApiKey('tenant-001', 'key-001');

      expect(prisma.apiKey.update).toHaveBeenCalledWith({
        where: { id: 'key-001' },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('throws NotFoundError when api key belongs to wrong tenant', async () => {
      prisma.apiKey.findFirst.mockResolvedValue(null);

      await expect(
        service.revokeApiKey('tenant-002', 'key-001'),
      ).rejects.toMatchObject({
        code: 'APIKEY_NOT_FOUND',
        statusCode: 404,
      });
    });

    it('throws NotFoundError when api key does not exist', async () => {
      prisma.apiKey.findFirst.mockResolvedValue(null);

      await expect(
        service.revokeApiKey('tenant-001', 'nonexistent'),
      ).rejects.toThrow('not found');
    });
  });

  // ========== getUsageMetrics ==========

  describe('getUsageMetrics', () => {
    it('aggregates usage records by metric', async () => {
      const tenant = makeTenantFixture({ maxDrivers: 25, maxRidesPerMonth: 1000 });
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.usageRecord.groupBy.mockResolvedValue([
        { metric: 'rides', _sum: { quantity: 150 } },
        { metric: 'api_calls', _sum: { quantity: 5000 } },
        { metric: 'storage_mb', _sum: { quantity: 42 } },
      ]);
      prisma.tenantMember.count.mockResolvedValue(10);

      const result = await service.getUsageMetrics('tenant-001');

      expect(result.ridesThisMonth).toBe(150);
      expect(result.apiCallsThisMonth).toBe(5000);
      expect(result.storageUsedMb).toBe(42);
    });

    it('includes driver count from tenant members', async () => {
      const tenant = makeTenantFixture();
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.usageRecord.groupBy.mockResolvedValue([]);
      prisma.tenantMember.count.mockResolvedValue(8);

      const result = await service.getUsageMetrics('tenant-001');

      expect(result.driversCount).toBe(8);
      expect(prisma.tenantMember.count).toHaveBeenCalledWith({
        where: { tenantId: 'tenant-001', role: 'USER' },
      });
    });

    it('returns plan limits from tenant', async () => {
      const tenant = makeTenantFixture({ maxDrivers: 250, maxRidesPerMonth: 10000 });
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.usageRecord.groupBy.mockResolvedValue([]);
      prisma.tenantMember.count.mockResolvedValue(0);

      const result = await service.getUsageMetrics('tenant-001');

      expect(result.driversLimit).toBe(250);
      expect(result.ridesLimit).toBe(10000);
    });

    it('returns zero for metrics with no usage records', async () => {
      const tenant = makeTenantFixture();
      prisma.tenant.findFirst.mockResolvedValue(tenant);
      prisma.usageRecord.groupBy.mockResolvedValue([]);
      prisma.tenantMember.count.mockResolvedValue(0);

      const result = await service.getUsageMetrics('tenant-001');

      expect(result.ridesThisMonth).toBe(0);
      expect(result.apiCallsThisMonth).toBe(0);
      expect(result.storageUsedMb).toBe(0);
    });
  });
});
