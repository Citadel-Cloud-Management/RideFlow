/**
 * Tenant-Plan-Aware Rate Limiting Middleware
 *
 * Extends the gateway's rate limiting to enforce per-tenant limits
 * based on the tenant's subscription plan:
 *   STARTER:    100 req/min
 *   GROWTH:     500 req/min
 *   ENTERPRISE: 2000 req/min
 *
 * Uses Redis with tenant-prefixed keys. Falls through if tenant
 * context is not set (tenant-exempt routes).
 */

import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';
import { PLAN_RATE_LIMITS, TenantPlan } from '../config/tenantRoutes';

// --- Constants ---

const RATE_KEY_PREFIX = 'tenant:rate:';
const RATE_WINDOW_SECONDS = 60;

// --- Redis Client (lazy singleton) ---

let redisClient: Redis | null = null;

function getRedis(): Redis | null {
  if (!redisClient && config.redis.url) {
    try {
      redisClient = new Redis(config.redis.url, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });
      redisClient.on('error', (err) =>
        logger.error('Tenant rate limit Redis error', { error: err })
      );
      // lazyConnect requires explicit connect() call to establish the connection
      redisClient.connect().catch((err) => {
        logger.error('Failed to connect tenant rate limit Redis', { error: err });
        redisClient = null;
      });
    } catch {
      redisClient = null;
    }
  }
  return redisClient;
}

// --- Rate Check ---

async function checkTenantRate(tenantId: string, limit: number): Promise<{
  readonly allowed: boolean;
  readonly current: number;
  readonly limit: number;
  readonly remaining: number;
  readonly resetSeconds: number;
}> {
  const redis = getRedis();
  if (!redis) {
    // Fail open when Redis is unavailable
    return { allowed: true, current: 0, limit, remaining: limit, resetSeconds: RATE_WINDOW_SECONDS };
  }

  const rateKey = `${RATE_KEY_PREFIX}${tenantId}`;

  try {
    const pipeline = redis.pipeline();
    pipeline.incr(rateKey);
    pipeline.ttl(rateKey);
    const results = await pipeline.exec();

    if (!results) {
      return { allowed: true, current: 0, limit, remaining: limit, resetSeconds: RATE_WINDOW_SECONDS };
    }

    const current = (results[0]?.[1] as number) ?? 0;
    const ttl = (results[1]?.[1] as number) ?? -1;

    // Set expiry on first request in window
    if (current === 1 || ttl === -1) {
      await redis.expire(rateKey, RATE_WINDOW_SECONDS);
    }

    const resetSeconds = ttl > 0 ? ttl : RATE_WINDOW_SECONDS;
    const remaining = Math.max(0, limit - current);

    return {
      allowed: current <= limit,
      current,
      limit,
      remaining,
      resetSeconds,
    };
  } catch (error) {
    logger.warn('Tenant rate limit check failed, allowing request', { tenantId, error });
    return { allowed: true, current: 0, limit, remaining: limit, resetSeconds: RATE_WINDOW_SECONDS };
  }
}

// --- Middleware ---

export function tenantRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const tenantContext = req.tenantContext;

  // Skip if no tenant context (tenant-exempt routes)
  if (!tenantContext) {
    next();
    return;
  }

  // If API key has its own rate limit, that is handled by apiKeyAuth middleware
  if (req.apiKeyContext) {
    next();
    return;
  }

  const plan = ((tenantContext as any).plan ?? tenantContext.tenantPlan ?? 'STARTER') as TenantPlan;
  const limit = PLAN_RATE_LIMITS[plan] ?? PLAN_RATE_LIMITS.STARTER;

  applyTenantRateLimit(req, res, next, tenantContext.tenantId, limit).catch((error) => {
    logger.error('Unexpected error in tenant rate limit middleware', { error });
    next(error);
  });
}

async function applyTenantRateLimit(
  req: Request,
  res: Response,
  next: NextFunction,
  tenantId: string,
  limit: number,
): Promise<void> {
  const result = await checkTenantRate(tenantId, limit);

  // Set standard rate limit headers
  res.setHeader('X-RateLimit-Limit', result.limit);
  res.setHeader('X-RateLimit-Remaining', result.remaining);
  res.setHeader('X-RateLimit-Reset', result.resetSeconds);

  if (!result.allowed) {
    logger.warn('Tenant rate limit exceeded', {
      tenantId,
      current: result.current,
      limit: result.limit,
      path: req.path,
    });

    res.setHeader('Retry-After', result.resetSeconds);
    res.status(429).json({
      success: false,
      data: null,
      error: {
        code: 'TENANT_RATE_LIMITED',
        message: 'Tenant rate limit exceeded. Please try again later.',
      },
    });
    return;
  }

  next();
}

/**
 * Close the tenant rate limit Redis connection (for graceful shutdown).
 */
export async function closeTenantRateLimitStore(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Tenant rate limit Redis connection closed');
  }
}
