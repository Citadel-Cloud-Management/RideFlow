/**
 * Tenant Context Middleware for API Gateway
 *
 * Runs after auth middleware. Extracts tenant identity from JWT claims,
 * X-Tenant-ID header, or subdomain. Validates tenant status via Redis
 * cache or HTTP fallback to tenant-service. Sets forwarding headers
 * for downstream services.
 */

import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';
import {
  isTenantExemptPath,
  getRequiredPlan,
  meetsMinimumPlan,
  TenantPlan,
} from '../config/tenantRoutes';

// --- Types ---

interface TenantInfo {
  readonly tenantId: string;
  readonly plan: TenantPlan;
  readonly status: 'active' | 'suspended' | 'cancelled';
  readonly slug?: string;
}

/**
 * Extended tenant context used within the API gateway.
 * Compatible with the shared TenantContext type (via tenantPlan field).
 * The shared middleware declares `req.tenantContext` on Express.Request;
 * we reuse that declaration to avoid conflicting global augmentations.
 */
interface TenantContextData {
  readonly tenantId: string;
  readonly plan: TenantPlan;
  readonly status: string;
  readonly source: 'jwt' | 'header' | 'subdomain' | 'api_key';
  readonly tenantSlug?: string;
  readonly tenantPlan?: string;
}

// --- Constants ---

const CACHE_TTL_SECONDS = 300; // 5 minutes
const TENANT_CACHE_PREFIX = 'tenant:info:';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// --- Redis Client (lazy singleton) ---

let redisClient: Redis | null = null;

function getRedis(): Redis | null {
  if (!redisClient && config.redis.url) {
    try {
      redisClient = new Redis(config.redis.url, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });
      redisClient.on('error', (err) => logger.error('Tenant cache Redis error', { error: err }));
      // lazyConnect requires explicit connect() call to establish the connection
      redisClient.connect().catch((err) => {
        logger.error('Failed to connect tenant cache Redis', { error: err });
        redisClient = null;
      });
    } catch {
      redisClient = null;
    }
  }
  return redisClient;
}

// --- Tenant Lookup ---

async function fetchTenantFromService(tenantId: string): Promise<TenantInfo | null> {
  const tenantServiceUrl = (config.services as Record<string, string>).tenant
    ?? 'http://localhost:3020';
  const url = `${tenantServiceUrl}/api/v1/tenants/${encodeURIComponent(tenantId)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) return null;

    const body = (await response.json()) as {
      success: boolean;
      data?: { id: string; plan: TenantPlan; status: string; slug?: string };
    };

    if (!body.success || !body.data) return null;

    return {
      tenantId: body.data.id,
      plan: body.data.plan,
      status: body.data.status as TenantInfo['status'],
      slug: body.data.slug,
    };
  } catch (error) {
    logger.error('Failed to fetch tenant info', { tenantId, error });
    return null;
  }
}

async function lookupTenant(tenantId: string): Promise<TenantInfo | null> {
  const redis = getRedis();
  const cacheKey = `${TENANT_CACHE_PREFIX}${tenantId}`;

  // Try cache first
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as TenantInfo;
      }
    } catch (error) {
      logger.warn('Tenant cache read failed, falling back to service', { tenantId, error });
    }
  }

  // Fetch from tenant-service
  const tenant = await fetchTenantFromService(tenantId);
  if (!tenant) return null;

  // Write to cache
  if (redis) {
    try {
      await redis.setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(tenant));
    } catch (error) {
      logger.warn('Tenant cache write failed', { tenantId, error });
    }
  }

  return tenant;
}

// --- Tenant ID Extraction ---

function extractTenantId(req: Request): { tenantId: string; source: TenantContextData['source'] } | null {
  // 1. JWT claim (highest priority)
  const user = req.user as Record<string, unknown> | undefined;
  if (user?.tenantId && typeof user.tenantId === 'string' && UUID_REGEX.test(user.tenantId)) {
    return { tenantId: user.tenantId, source: 'jwt' };
  }

  // 2. X-Tenant-ID header
  const headerValue = req.headers['x-tenant-id'];
  if (typeof headerValue === 'string' && UUID_REGEX.test(headerValue)) {
    return { tenantId: headerValue, source: 'header' };
  }

  // 3. Subdomain extraction (acme.api.rideflow.io)
  const host = req.hostname;
  const parts = host.split('.');
  if (parts.length >= 3) {
    const subdomain = parts[0];
    if (SLUG_REGEX.test(subdomain) && subdomain !== 'www' && subdomain !== 'api') {
      return { tenantId: subdomain, source: 'subdomain' };
    }
  }

  return null;
}

// --- Middleware ---

export function tenantContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip tenant-exempt paths
  if (isTenantExemptPath(req.path)) {
    next();
    return;
  }

  // Delegate to async handler
  resolveTenantContext(req, res, next).catch((error) => {
    logger.error('Unexpected error in tenant context middleware', { error });
    next(error);
  });
}

async function resolveTenantContext(req: Request, res: Response, next: NextFunction): Promise<void> {
  // If API key middleware already set tenant context, use it
  if (req.tenantContext) {
    const tenant = await lookupTenant(req.tenantContext.tenantId);
    if (!tenant) {
      res.status(403).json({
        success: false,
        data: null,
        error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found' },
      });
      return;
    }

    if (tenant.status !== 'active') {
      res.status(403).json({
        success: false,
        data: null,
        error: { code: 'TENANT_INACTIVE', message: `Tenant account is ${tenant.status}` },
      });
      return;
    }

    req.tenantContext = {
      tenantId: tenant.tenantId,
      plan: tenant.plan,
      status: tenant.status,
      source: req.tenantContext.source,
      tenantPlan: tenant.plan,
    } as TenantContextData;
    setTenantHeaders(req, tenant);
    return checkPlanGating(req, res, next, tenant);
  }

  const extracted = extractTenantId(req);
  if (!extracted) {
    res.status(400).json({
      success: false,
      data: null,
      error: {
        code: 'TENANT_REQUIRED',
        message: 'Tenant context is required. Provide X-Tenant-ID header or authenticate with a tenant-scoped token.',
      },
    });
    return;
  }

  const tenant = await lookupTenant(extracted.tenantId);
  if (!tenant) {
    res.status(403).json({
      success: false,
      data: null,
      error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found' },
    });
    return;
  }

  if (tenant.status !== 'active') {
    res.status(403).json({
      success: false,
      data: null,
      error: { code: 'TENANT_INACTIVE', message: `Tenant account is ${tenant.status}` },
    });
    return;
  }

  req.tenantContext = {
    tenantId: tenant.tenantId,
    plan: tenant.plan,
    status: tenant.status,
    source: extracted.source,
    tenantPlan: tenant.plan,
  } as TenantContextData;

  setTenantHeaders(req, tenant);
  checkPlanGating(req, res, next, tenant);
}

function setTenantHeaders(req: Request, tenant: TenantInfo): void {
  req.headers['x-tenant-id'] = tenant.tenantId;
  req.headers['x-tenant-plan'] = tenant.plan;
  req.headers['x-tenant-status'] = tenant.status;
}

function checkPlanGating(req: Request, res: Response, next: NextFunction, tenant: TenantInfo): void {
  const requiredPlan = getRequiredPlan(req.path);
  if (requiredPlan && !meetsMinimumPlan(tenant.plan, requiredPlan)) {
    res.status(403).json({
      success: false,
      data: null,
      error: {
        code: 'PLAN_INSUFFICIENT',
        message: `This feature requires the ${requiredPlan} plan or higher`,
      },
    });
    return;
  }

  next();
}

/**
 * Close the tenant cache Redis connection (for graceful shutdown).
 */
export async function closeTenantCache(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Tenant cache Redis connection closed');
  }
}
