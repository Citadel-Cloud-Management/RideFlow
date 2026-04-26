/**
 * Shared Tenant Types
 *
 * Canonical type definitions for tenant domain objects used across
 * tenant-service, billing-service, onboarding-service, and middleware.
 *
 * These types mirror the Prisma schema in tenant-service and should
 * be kept in sync with prisma/schema.prisma enums and models.
 */

// --- Enums (string literal unions for portability) ---

export const TENANT_STATUSES = ['TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED', 'DELINQUENT'] as const;
export type TenantStatus = typeof TENANT_STATUSES[number];

export const TENANT_PLANS = ['STARTER', 'GROWTH', 'ENTERPRISE'] as const;
export type TenantPlan = typeof TENANT_PLANS[number];

export const TENANT_ISOLATIONS = ['RLS', 'SCHEMA'] as const;
export type TenantIsolation = typeof TENANT_ISOLATIONS[number];

export const MEMBER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'USER', 'GUEST'] as const;
export type MemberRole = typeof MEMBER_ROLES[number];

// --- Core Interfaces ---

export interface Tenant {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly domain: string | null;
  readonly status: TenantStatus;
  readonly plan: TenantPlan;
  readonly isolation: TenantIsolation;
  readonly stripeCustomerId: string | null;
  readonly stripeSubscriptionId: string | null;
  readonly settings: TenantSettings;
  readonly featureFlags: FeatureFlags;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly maxDrivers: number;
  readonly maxRidesPerMonth: number;
  readonly trialEndsAt: Date | null;
  readonly activatedAt: Date | null;
  readonly suspendedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
}

export interface TenantMember {
  readonly id: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly role: MemberRole;
  readonly invitedBy: string | null;
  readonly joinedAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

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

// --- DTOs ---

export interface CreateTenantDto {
  readonly name: string;
  readonly slug: string;
  readonly plan?: TenantPlan;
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

// --- API Key ---

export interface ApiKeyResult {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly keyPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

// --- Usage ---

export interface UsageMetrics {
  readonly ridesThisMonth: number;
  readonly ridesLimit: number;
  readonly driversCount: number;
  readonly driversLimit: number;
  readonly apiCallsThisMonth: number;
  readonly storageUsedMb: number;
}

// --- Middleware Context ---

export interface TenantContext {
  readonly tenantId: string;
  readonly tenantSlug?: string;
  readonly tenantPlan?: TenantPlan;
  readonly tenantStatus?: TenantStatus;
  readonly source?: 'jwt' | 'header' | 'api_key' | 'subdomain';
}
