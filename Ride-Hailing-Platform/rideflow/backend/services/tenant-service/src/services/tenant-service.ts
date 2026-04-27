import { PrismaClient, Tenant, TenantStatus, TenantPlan } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { config } from '../config';
import { CreateTenantDto, UpdateTenantDto, CreateApiKeyDto, ApiKeyResult, UsageMetrics } from '../types';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super(`${resource.toUpperCase()}_NOT_FOUND`, `${resource} with id ${id} not found`, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super('CONFLICT', message, 409);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super('FORBIDDEN', message, 403);
  }
}

export class TenantService {
  constructor(private readonly prisma: PrismaClient) {}

  async createTenant(dto: CreateTenantDto): Promise<Tenant> {
    const existing = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ slug: dto.slug }],
        deletedAt: null,
      },
    });

    if (existing) {
      throw new ConflictError(`Tenant with slug "${dto.slug}" already exists`);
    }

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + config.tenant.trialDurationDays);

    const plan = (dto.plan ?? config.tenant.defaultPlan) as TenantPlan;
    const limits = this.getPlanLimits(plan);

    const tenant = await this.prisma.$transaction(async (tx) => {
      const newTenant = await tx.tenant.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          status: TenantStatus.TRIAL,
          plan,
          maxDrivers: limits.maxDrivers,
          maxRidesPerMonth: limits.maxRidesPerMonth,
          settings: dto.settings ?? {},
          featureFlags: this.getDefaultFeatureFlags(plan),
          trialEndsAt,
        },
      });

      await tx.tenantMember.create({
        data: {
          tenantId: newTenant.id,
          userId: dto.ownerId,
          role: 'ADMIN',
        },
      });

      return newTenant;
    });

    return tenant;
  }

  async getTenantById(tenantId: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
    });

    if (!tenant) {
      throw new NotFoundError('Tenant', tenantId);
    }

    return tenant;
  }

  async getTenantBySlug(slug: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug, deletedAt: null },
    });

    if (!tenant) {
      throw new NotFoundError('Tenant', slug);
    }

    return tenant;
  }

  async updateTenant(tenantId: string, dto: UpdateTenantDto): Promise<Tenant> {
    await this.getTenantById(tenantId);

    const updateData: Record<string, unknown> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.maxDrivers !== undefined) updateData.maxDrivers = dto.maxDrivers;
    if (dto.maxRidesPerMonth !== undefined) updateData.maxRidesPerMonth = dto.maxRidesPerMonth;

    if (dto.settings) {
      const current = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { settings: true },
      });
      updateData.settings = { ...((current?.settings as object) ?? {}), ...dto.settings };
    }

    if (dto.featureFlags) {
      const current = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { featureFlags: true },
      });
      updateData.featureFlags = { ...((current?.featureFlags as object) ?? {}), ...dto.featureFlags };
    }

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: updateData,
    });
  }

  async activateTenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.getTenantById(tenantId);

    if (tenant.status !== TenantStatus.TRIAL && tenant.status !== TenantStatus.SUSPENDED) {
      throw new ConflictError(`Cannot activate tenant with status ${tenant.status}`);
    }

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        status: TenantStatus.ACTIVE,
        activatedAt: new Date(),
        suspendedAt: null,
      },
    });
  }

  async suspendTenant(tenantId: string, reason?: string): Promise<Tenant> {
    const tenant = await this.getTenantById(tenantId);

    if (tenant.status === TenantStatus.CANCELLED) {
      throw new ConflictError('Cannot suspend a cancelled tenant');
    }

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        status: TenantStatus.SUSPENDED,
        suspendedAt: new Date(),
        metadata: { ...((tenant.metadata as object) ?? {}), suspensionReason: reason },
      },
    });
  }

  async cancelTenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.getTenantById(tenantId);

    if (tenant.status === TenantStatus.CANCELLED) {
      throw new ConflictError('Tenant is already cancelled');
    }

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        status: TenantStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    });
  }

  async listTenants(options: {
    page?: number;
    limit?: number;
    status?: TenantStatus;
    plan?: TenantPlan;
  }): Promise<{ tenants: Tenant[]; total: number }> {
    const page = options.page || 1;
    const limit = Math.min(options.limit || 20, 100);
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { deletedAt: null };
    if (options.status) where.status = options.status;
    if (options.plan) where.plan = options.plan;

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.tenant.count({ where }),
    ]);

    return { tenants, total };
  }

  // --- API Key Management ---

  async createApiKey(tenantId: string, dto: CreateApiKeyDto): Promise<ApiKeyResult> {
    await this.getTenantById(tenantId);

    const rawKey = `${config.apiKey.prefix}${randomBytes(32).toString('hex')}`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = rawKey.substring(0, 12);

    const apiKey = await this.prisma.apiKey.create({
      data: {
        tenantId,
        name: dto.name,
        keyHash,
        keyPrefix,
        scopes: dto.scopes ? [...dto.scopes] : ['read'],
        rateLimit: config.apiKey.defaultRateLimit,
        expiresAt: dto.expiresAt || null,
      },
    });

    return {
      id: apiKey.id,
      name: apiKey.name,
      key: rawKey,
      keyPrefix,
      scopes: apiKey.scopes,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
    };
  }

  async validateApiKey(rawKey: string): Promise<{ tenantId: string; scopes: string[]; rateLimit: number } | null> {
    const keyHash = createHash('sha256').update(rawKey).digest('hex');

    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      select: { id: true, tenantId: true, scopes: true, rateLimit: true, expiresAt: true, revokedAt: true },
    });

    if (!apiKey || apiKey.revokedAt) return null;
    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) return null;

    await this.prisma.apiKey.update({
      where: { id: apiKey.id },
      data: { lastUsedAt: new Date() },
    });

    return { tenantId: apiKey.tenantId, scopes: apiKey.scopes, rateLimit: apiKey.rateLimit };
  }

  async revokeApiKey(tenantId: string, apiKeyId: string): Promise<void> {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id: apiKeyId, tenantId },
    });

    if (!apiKey) {
      throw new NotFoundError('ApiKey', apiKeyId);
    }

    await this.prisma.apiKey.update({
      where: { id: apiKeyId },
      data: { revokedAt: new Date() },
    });
  }

  async listApiKeys(tenantId: string): Promise<Array<Omit<ApiKeyResult, 'key'>>> {
    const keys = await this.prisma.apiKey.findMany({
      where: { tenantId, revokedAt: null },
      select: {
        id: true, name: true, keyPrefix: true, scopes: true,
        rateLimit: true, lastUsedAt: true, expiresAt: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return keys.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      scopes: k.scopes,
      expiresAt: k.expiresAt,
      createdAt: k.createdAt,
    }));
  }

  // --- Usage Tracking ---

  async recordUsage(tenantId: string, metric: string, quantity: number): Promise<void> {
    const period = new Date().toISOString().substring(0, 7); // YYYY-MM

    await this.prisma.usageRecord.create({
      data: { tenantId, metric, quantity, period },
    });
  }

  async getUsageMetrics(tenantId: string): Promise<UsageMetrics> {
    const tenant = await this.getTenantById(tenantId);
    const period = new Date().toISOString().substring(0, 7);

    const usageAgg = await this.prisma.usageRecord.groupBy({
      by: ['metric'],
      where: { tenantId, period },
      _sum: { quantity: true },
    });

    const usageMap = new Map(usageAgg.map((u) => [u.metric, u._sum.quantity ?? 0]));

    const driversCount = await this.prisma.tenantMember.count({
      where: { tenantId, role: 'USER' },
    });

    return {
      ridesThisMonth: usageMap.get('rides') ?? 0,
      ridesLimit: tenant.maxRidesPerMonth,
      driversCount,
      driversLimit: tenant.maxDrivers,
      apiCallsThisMonth: usageMap.get('api_calls') ?? 0,
      storageUsedMb: usageMap.get('storage_mb') ?? 0,
    };
  }

  // --- Helpers ---

  private getPlanLimits(plan: TenantPlan): { maxDrivers: number; maxRidesPerMonth: number } {
    switch (plan) {
      case 'STARTER': return { maxDrivers: 25, maxRidesPerMonth: 1000 };
      case 'GROWTH': return { maxDrivers: 250, maxRidesPerMonth: 10000 };
      case 'ENTERPRISE': return { maxDrivers: 100000, maxRidesPerMonth: 10000000 };
      default: {
        const _exhaustive: never = plan;
        throw new Error(`Unknown plan: ${_exhaustive}`);
      }
    }
  }

  private getDefaultFeatureFlags(plan: TenantPlan): object {
    const base = {
      ridePooling: false,
      surgePricing: false,
      aiMatching: false,
      advancedAnalytics: false,
      customBranding: false,
      multiPaymentGateway: false,
      apiAccess: false,
      webhooks: false,
    };

    switch (plan) {
      case 'STARTER':
        return { ...base, apiAccess: true };
      case 'GROWTH':
        return { ...base, surgePricing: true, customBranding: true, multiPaymentGateway: true, apiAccess: true, advancedAnalytics: true };
      case 'ENTERPRISE':
        return Object.fromEntries(Object.keys(base).map((k) => [k, true]));
      default:
        return base;
    }
  }
}
