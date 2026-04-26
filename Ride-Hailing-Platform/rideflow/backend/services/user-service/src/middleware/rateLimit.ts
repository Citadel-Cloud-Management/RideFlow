/**
 * Rate Limiting Middleware for User Service
 * Implements request rate limiting using Redis for distributed rate limiting
 */

import { Request, Response, NextFunction } from 'express';
import { createClient, RedisClientType } from 'redis';
import { config } from '../config';
import { logger } from '../utils/logger';

let redisClient: RedisClientType | null = null;

/**
 * Initialize Redis client for rate limiting
 */
async function getRedisClient(): Promise<RedisClientType | null> {
  if (redisClient && redisClient.isOpen) {
    return redisClient;
  }

  try {
    redisClient = createClient({ url: config.redis.url });
    redisClient.on('error', (err: Error) => logger.error('Rate limit Redis error:', err));
    await redisClient.connect();
    return redisClient;
  } catch (error) {
    logger.warn('Rate limiting Redis unavailable, falling back to no rate limiting');
    return null;
  }
}

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  skipFailedRequests?: boolean;
}

/**
 * Create rate limiting middleware
 */
export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    keyPrefix = 'ratelimit',
    skipFailedRequests = false,
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const client = await getRedisClient();

    // If Redis is unavailable, skip rate limiting
    if (!client) {
      return next();
    }

    // Generate rate limit key based on user ID or IP
    const userId = (req as any).user?.id;
    const identifier = userId || req.ip || 'anonymous';
    const key = `${keyPrefix}:${identifier}`;

    try {
      const windowSeconds = Math.ceil(windowMs / 1000);

      // Get current count
      const current = await client.get(key);
      const count = current ? parseInt(current, 10) : 0;

      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', maxRequests.toString());
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - count - 1).toString());

      // Get TTL for reset header
      const ttl = await client.ttl(key);
      if (ttl > 0) {
        res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000 + ttl).toString());
      }

      if (count >= maxRequests) {
        logger.warn(`Rate limit exceeded for ${identifier}`);
        res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Too many requests. Please try again later.',
            retryAfter: ttl > 0 ? ttl : windowSeconds,
          },
        });
        return;
      }

      // Increment counter
      if (count === 0) {
        await client.setEx(key, windowSeconds, '1');
      } else {
        await client.incr(key);
      }

      // If skipFailedRequests, decrement on error response
      if (skipFailedRequests) {
        res.on('finish', async () => {
          if (res.statusCode >= 400) {
            try {
              await client.decr(key);
            } catch (error) {
              // Ignore decrement errors
            }
          }
        });
      }

      next();
    } catch (error) {
      logger.error('Rate limiting error:', error);
      // On error, allow the request through
      next();
    }
  };
}

/**
 * Standard rate limiter for general endpoints
 */
export const standardRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.maxRequests,
  keyPrefix: 'user:standard',
});

/**
 * Stricter rate limiter for profile/sensitive endpoints
 */
export const profileRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.profileMaxRequests,
  keyPrefix: 'user:profile',
});

/**
 * Very strict rate limiter for write operations
 */
export const writeRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.windowMs,
  maxRequests: 10, // 10 writes per minute
  keyPrefix: 'user:write',
});

export default {
  createRateLimiter,
  standardRateLimiter,
  profileRateLimiter,
  writeRateLimiter,
};
