/**
 * Tenant Route Configuration
 *
 * Defines which routes require tenant context, which are exempt,
 * and which require specific tenant plans.
 */

export type TenantPlan = 'STARTER' | 'GROWTH' | 'ENTERPRISE';

const PLAN_HIERARCHY: Readonly<Record<TenantPlan, number>> = {
  STARTER: 1,
  GROWTH: 2,
  ENTERPRISE: 3,
} as const;

/**
 * Check if a plan meets the minimum required plan level.
 */
export function meetsMinimumPlan(currentPlan: TenantPlan, requiredPlan: TenantPlan): boolean {
  return PLAN_HIERARCHY[currentPlan] >= PLAN_HIERARCHY[requiredPlan];
}

/**
 * Routes that do not require tenant context.
 * These are public, system-level, or pre-authentication routes.
 */
export const TENANT_EXEMPT_PATHS: readonly string[] = [
  '/health',
  '/ready',
  '/version',
  '/config/public',
  '/api/v1/auth',
  '/api/v1/csrf-token',
  '/api/v1/pricing/public',
  '/api/v1/geocode',
  '/api/v1/promos/active',
] as const;

/**
 * Routes that require a minimum tenant plan.
 * Requests from tenants below the required plan receive 403.
 */
export interface PlanGatedRoute {
  readonly pathPrefix: string;
  readonly minimumPlan: TenantPlan;
}

export const PLAN_GATED_ROUTES: readonly PlanGatedRoute[] = [
  { pathPrefix: '/api/v1/pooling', minimumPlan: 'GROWTH' },
  { pathPrefix: '/api/v1/negotiations', minimumPlan: 'GROWTH' },
  { pathPrefix: '/api/v1/analytics/export', minimumPlan: 'GROWTH' },
  { pathPrefix: '/api/v1/ai', minimumPlan: 'ENTERPRISE' },
  { pathPrefix: '/api/v1/admin/fleet', minimumPlan: 'ENTERPRISE' },
] as const;

/**
 * Rate limits per tenant plan (requests per minute).
 */
export const PLAN_RATE_LIMITS: Readonly<Record<TenantPlan, number>> = {
  STARTER: 100,
  GROWTH: 500,
  ENTERPRISE: 2000,
} as const;

/**
 * Check if a request path is tenant-exempt.
 */
export function isTenantExemptPath(path: string): boolean {
  return TENANT_EXEMPT_PATHS.some(
    (exempt) => path === exempt || path.startsWith(`${exempt}/`)
  );
}

/**
 * Find the minimum plan required for a given path.
 * Returns undefined if no plan restriction applies.
 */
export function getRequiredPlan(path: string): TenantPlan | undefined {
  const match = PLAN_GATED_ROUTES.find(
    (route) => path === route.pathPrefix || path.startsWith(`${route.pathPrefix}/`)
  );
  return match?.minimumPlan;
}
