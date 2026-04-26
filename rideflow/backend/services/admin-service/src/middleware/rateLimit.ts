import { Request, Response, NextFunction } from 'express';
import rateLimit, { RateLimitRequestHandler } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedis } from '../database/redis';
import { logger } from '../config/logger';

// ===========================================
// REDIS STORE FACTORY
// ===========================================

/**
 * Create a Redis store for rate limiting
 * Falls back to memory store if Redis is unavailable
 */
function createRedisStore(prefix: string): RedisStore | undefined {
  try {
    const redis = getRedis();

    return new RedisStore({
      sendCommand: (...args: string[]) => redis.call(...(args as [string, ...string[]])) as Promise<any>,
      prefix: `admin:ratelimit:${prefix}:`,
    });
  } catch (error) {
    logger.warn({ error }, 'Failed to create Redis store for rate limiting, using memory store');
    return undefined;
  }
}

// ===========================================
// RATE LIMIT CONFIGURATIONS
// ===========================================

/**
 * Standard admin rate limiter
 * 100 requests per 15 minutes
 * For general admin operations like viewing data
 */
export const standardAdminRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('standard'),
  keyGenerator: (req: Request): string => {
    // Use admin ID if available, otherwise fall back to IP
    const adminId = (req as any).admin?.id;
    return adminId || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({
      ip: req.ip,
      adminId: (req as any).admin?.id,
      path: req.path
    }, 'Standard admin rate limit exceeded');

    res.status(429).json({
      success: false,
      error: 'Too many requests',
      message: 'Rate limit exceeded. Maximum 100 requests per 15 minutes.',
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
  skip: (req: Request): boolean => {
    // Skip rate limiting for health checks
    return req.path === '/health';
  },
});

/**
 * Sensitive operations rate limiter
 * 20 requests per 15 minutes
 * For operations like user status changes, driver approvals
 */
export const sensitiveOperationsRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('sensitive'),
  keyGenerator: (req: Request): string => {
    const adminId = (req as any).admin?.id;
    return adminId || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({
      ip: req.ip,
      adminId: (req as any).admin?.id,
      path: req.path,
      method: req.method
    }, 'Sensitive operations rate limit exceeded');

    res.status(429).json({
      success: false,
      error: 'Too many requests',
      message: 'Rate limit exceeded for sensitive operations. Maximum 20 requests per 15 minutes.',
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * Bulk operations rate limiter
 * 10 requests per 15 minutes
 * For bulk operations like batch updates
 */
export const bulkOperationsRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('bulk'),
  keyGenerator: (req: Request): string => {
    const adminId = (req as any).admin?.id;
    return adminId || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({
      ip: req.ip,
      adminId: (req as any).admin?.id,
      path: req.path,
      method: req.method
    }, 'Bulk operations rate limit exceeded');

    res.status(429).json({
      success: false,
      error: 'Too many requests',
      message: 'Rate limit exceeded for bulk operations. Maximum 10 requests per 15 minutes.',
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * Login rate limiter
 * Stricter limit for authentication endpoints
 * 5 requests per 15 minutes per IP
 */
export const loginRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 login attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('login'),
  keyGenerator: (req: Request): string => {
    // Always use IP for login attempts
    return req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({
      ip: req.ip,
      email: req.body?.email
    }, 'Login rate limit exceeded');

    res.status(429).json({
      success: false,
      error: 'Too many login attempts',
      message: 'Rate limit exceeded. Maximum 5 login attempts per 15 minutes.',
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * Admin management rate limiter
 * Very strict for admin creation/deletion
 * 5 requests per 15 minutes
 */
export const adminManagementRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('admin-mgmt'),
  keyGenerator: (req: Request): string => {
    const adminId = (req as any).admin?.id;
    return adminId || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({
      ip: req.ip,
      adminId: (req as any).admin?.id,
      path: req.path,
      method: req.method
    }, 'Admin management rate limit exceeded');

    res.status(429).json({
      success: false,
      error: 'Too many requests',
      message: 'Rate limit exceeded for admin management. Maximum 5 requests per 15 minutes.',
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

// ===========================================
// CUSTOM RATE LIMITER MIDDLEWARE
// ===========================================

interface CustomRateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

/**
 * Create a custom Redis-backed rate limiter
 * Uses Redis directly for more control
 */
export function createCustomRateLimiter(options: CustomRateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const redis = getRedis();
      const adminId = (req as any).admin?.id || req.ip || 'unknown';
      const key = `admin:ratelimit:${options.keyPrefix}:${adminId}`;

      // Get current count
      const current = await redis.get(key);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= options.maxRequests) {
        const ttl = await redis.ttl(key);

        logger.warn({
          ip: req.ip,
          adminId,
          path: req.path,
          keyPrefix: options.keyPrefix
        }, 'Custom rate limit exceeded');

        res.status(429).json({
          success: false,
          error: 'Too many requests',
          message: options.message || 'Rate limit exceeded. Please try again later.',
          retryAfter: ttl > 0 ? ttl : Math.ceil(options.windowMs / 1000),
        });
        return;
      }

      // Increment counter
      const multi = redis.multi();
      multi.incr(key);

      if (count === 0) {
        // Set expiry on first request
        multi.pexpire(key, options.windowMs);
      }

      await multi.exec();

      // Add rate limit headers
      res.setHeader('X-RateLimit-Limit', options.maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, options.maxRequests - count - 1));
      res.setHeader('X-RateLimit-Reset', Date.now() + options.windowMs);

      next();
    } catch (error) {
      logger.error({ error }, 'Rate limiter error');
      // Don't block on rate limiter errors - fail open
      next();
    }
  };
}

// ===========================================
// EXPORTS
// ===========================================

export default {
  standardAdminRateLimit,
  sensitiveOperationsRateLimit,
  bulkOperationsRateLimit,
  loginRateLimit,
  adminManagementRateLimit,
  createCustomRateLimiter,
};
