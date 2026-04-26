export interface TenantSettings {
  readonly brandName?: string;
  readonly brandColor?: string;
  readonly logoUrl?: string;
  readonly supportEmail?: string;
  readonly timezone?: string;
  readonly currency?: string;
  readonly locale?: string;
  readonly customDomain?: string;
}

export interface FeatureFlags {
  readonly [key: string]: boolean;
}

export interface CreateTenantDto {
  readonly name: string;
  readonly slug: string;
  readonly plan?: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  readonly ownerId: string;
  readonly settings?: TenantSettings;
}

export interface UpdateTenantDto {
  readonly name?: string;
  readonly settings?: Partial<TenantSettings>;
  readonly featureFlags?: FeatureFlags;
  readonly maxDrivers?: number;
  readonly maxRidesPerMonth?: number;
}

export interface CreateApiKeyDto {
  readonly name: string;
  readonly scopes?: readonly string[];
  readonly expiresAt?: Date;
}

export interface ApiKeyResult {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly keyPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

export interface TenantContext {
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantPlan: string;
  readonly tenantStatus: string;
}

export interface UsageMetrics {
  readonly ridesThisMonth: number;
  readonly ridesLimit: number;
  readonly driversCount: number;
  readonly driversLimit: number;
  readonly apiCallsThisMonth: number;
  readonly storageUsedMb: number;
}
