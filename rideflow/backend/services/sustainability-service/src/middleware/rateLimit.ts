import { Request, Response, NextFunction } from 'express';
import rateLimit, { RateLimitRequestHandler } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import Redis from 'ioredis';
import { logger } from '../config/logger';

// ===========================================
// REDIS CLIENT
// ===========================================

let redis: Redis | null = null;

function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
    redis.on('error', (error) => {
      logger.error({ error }, 'Redis connection error for rate limiting');
    });
  }
  return redis;
}

// ===========================================
// REDIS STORE FACTORY
// ===========================================

/**
 * Create a Redis store for rate limiting
 * Falls back to memory store if Redis is unavailable
 */
function createRedisStore(prefix: string): RedisStore | undefined {
  try {
    const redisClient = getRedis();

    return new RedisStore({
      sendCommand: (...args: string[]) => redisClient.call(...(args as [string, ...string[]])) as Promise<any>,
      prefix: `sustainability:ratelimit:${prefix}:`,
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
 * Admin operations rate limiter
 * 100 requests per 15 minutes for admin routes
 */
export const adminRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('admin'),
  keyGenerator: (req: Request): string => {
    // Use x-admin-key or IP for rate limiting
    const adminKey = req.headers['x-admin-key'] as string;
    return adminKey || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({ ip: req.ip, path: req.path }, 'Admin rate limit exceeded');

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Rate limit exceeded. Maximum 100 requests per 15 minutes for admin operations.',
      },
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * Sensitive admin operations rate limiter
 * 20 requests per 15 minutes for configuration changes
 */
export const sensitiveAdminRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('admin-sensitive'),
  keyGenerator: (req: Request): string => {
    const adminKey = req.headers['x-admin-key'] as string;
    return adminKey || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({ ip: req.ip, path: req.path, method: req.method }, 'Sensitive admin rate limit exceeded');

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Rate limit exceeded for sensitive operations. Maximum 20 requests per 15 minutes.',
      },
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * Bulk operations rate limiter
 * 10 requests per 15 minutes for bulk admin operations
 */
export const bulkAdminRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('admin-bulk'),
  keyGenerator: (req: Request): string => {
    const adminKey = req.headers['x-admin-key'] as string;
    return adminKey || req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    logger.warn({ ip: req.ip, path: req.path, method: req.method }, 'Bulk admin rate limit exceeded');

    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Rate limit exceeded for bulk operations. Maximum 10 requests per 15 minutes.',
      },
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 900),
    });
  },
});

/**
 * General API rate limiter
 * Higher limit for standard operations
 */
export const generalRateLimit: RateLimitRequestHandler = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('general'),
  keyGenerator: (req: Request): string => {
    return req.ip || 'unknown';
  },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please slow down.',
      },
      retryAfter: Math.ceil((res.getHeader('Retry-After') as number) || 60),
    });
  },
  skip: (req: Request): boolean => {
    // Skip rate limiting for health checks
    return req.path === '/health';
  },
});

// ===========================================
// EXPORTS
// ===========================================

export default {
  adminRateLimit,
  sensitiveAdminRateLimit,
  bulkAdminRateLimit,
  generalRateLimit,
};
