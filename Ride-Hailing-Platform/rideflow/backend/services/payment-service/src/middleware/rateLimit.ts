/**
 * Payment Service Rate Limiting Middleware
 *
 * Production-ready rate limiter with Redis-backed storage for distributed systems.
 * Falls back to in-memory storage for development/testing environments.
 */

import { Request, Response, NextFunction } from 'express';
import { redis } from '../database';
import { config } from '../config';
import { logger } from '../config/logger';

// ============================================================================
// In-Memory Fallback Store (for development/testing)
// ============================================================================

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

const inMemoryStore = new Map<string, RateLimitEntry>();

// Cleanup old entries periodically (only used in fallback mode)
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of inMemoryStore.entries()) {
    if (entry.resetTime < now) {
      inMemoryStore.delete(key);
    }
  }
}, 60000); // Cleanup every minute

// ============================================================================
// Redis Rate Limit Store
// ============================================================================

interface RateLimitResult {
  count: number;
  remaining: number;
  resetTime: number;
  exceeded: boolean;
}

/**
 * Check and increment rate limit using Redis with atomic operations.
 * Uses INCR with EXPIRE for atomic rate limit tracking.
 */
async function checkRateLimitRedis(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const windowSeconds = Math.ceil(windowMs / 1000);
  const now = Date.now();

  try {
    // Use Redis MULTI/EXEC for atomic operations
    const pipeline = redis.pipeline();

    // Increment the counter
    pipeline.incr(key);
    // Get TTL to calculate reset time
    pipeline.ttl(key);

    const results = await pipeline.exec();

    if (!results) {
      throw new Error('Redis pipeline returned null');
    }

    const [incrResult, ttlResult] = results;
    const count = incrResult[1] as number;
    const ttl = ttlResult[1] as number;

    // If this is the first request in the window (count === 1), set the expiry
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }

    // Calculate reset time
    // If TTL is -1 (no expiry set) or -2 (key doesn't exist), use windowMs
    const resetTime = ttl > 0
      ? now + (ttl * 1000)
      : now + windowMs;

    return {
      count,
      remaining: Math.max(0, maxRequests - count),
      resetTime,
      exceeded: count > maxRequests,
    };
  } catch (error) {
    logger.error({ error, key }, 'Redis rate limit check failed');
    throw error;
  }
}

/**
 * Decrement rate limit counter in Redis (used for skipFailedRequests)
 */
async function decrementRateLimitRedis(key: string): Promise<void> {
  try {
    const result = await redis.decr(key);
    // Ensure count doesn't go below 0
    if (result < 0) {
      await redis.set(key, '0', 'KEEPTTL');
    }
  } catch (error) {
    logger.error({ error, key }, 'Redis rate limit decrement failed');
  }
}

// ============================================================================
// In-Memory Rate Limit Store (Fallback)
// ============================================================================

/**
 * Check and increment rate limit using in-memory store.
 * Used as fallback when Redis is unavailable or in development mode.
 */
function checkRateLimitMemory(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();

  let entry = inMemoryStore.get(key);

  // Create new entry if doesn't exist or window expired
  if (!entry || entry.resetTime < now) {
    entry = {
      count: 0,
      resetTime: now + windowMs,
    };
    inMemoryStore.set(key, entry);
  }

  // Increment counter
  entry.count++;

  return {
    count: entry.count,
    remaining: Math.max(0, maxRequests - entry.count),
    resetTime: entry.resetTime,
    exceeded: entry.count > maxRequests,
  };
}

/**
 * Decrement rate limit counter in memory (used for skipFailedRequests)
 */
function decrementRateLimitMemory(key: string): void {
  const entry = inMemoryStore.get(key);
  if (entry && entry.count > 0) {
    entry.count--;
  }
}

// ============================================================================
// Redis Connection Status
// ============================================================================

let redisAvailable = false;

// Track Redis connection status
redis.on('connect', () => {
  redisAvailable = true;
  logger.info('Rate limiter: Redis connection established');
});

redis.on('ready', () => {
  redisAvailable = true;
});

redis.on('error', () => {
  redisAvailable = false;
});

redis.on('close', () => {
  redisAvailable = false;
});

/**
 * Determine if Redis should be used for rate limiting
 */
function shouldUseRedis(): boolean {
  // Use in-memory in development unless explicitly configured otherwise
  if (config.isDev && process.env.RATE_LIMIT_USE_REDIS !== 'true') {
    return false;
  }

  return redisAvailable;
}

// ============================================================================
// Rate Limiter Middleware Factory
// ============================================================================

/**
 * Create a rate limiter middleware with Redis-backed storage for production
 * and in-memory fallback for development/testing.
 */
export const createRateLimiter = (options: {
  windowMs: number;      // Time window in milliseconds
  maxRequests: number;   // Max requests per window
  keyGenerator?: (req: Request) => string; // Custom key generator
  skipFailedRequests?: boolean;
  message?: string;
  keyPrefix?: string;    // Optional prefix for rate limit keys
}) => {
  const {
    windowMs,
    maxRequests,
    keyGenerator = (req) => req.user?.id || req.ip || 'unknown',
    skipFailedRequests = false,
    message = 'Too many requests, please try again later',
    keyPrefix = 'payment-service',
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const baseKey = keyGenerator(req);
    const key = `ratelimit:${keyPrefix}:${baseKey}`;

    let result: RateLimitResult;
    let useRedis = shouldUseRedis();

    try {
      if (useRedis) {
        result = await checkRateLimitRedis(key, maxRequests, windowMs);
      } else {
        result = checkRateLimitMemory(key, maxRequests, windowMs);
      }
    } catch (error) {
      // If Redis fails, fall back to in-memory
      logger.warn({ error, key }, 'Redis rate limit failed, using in-memory fallback');
      useRedis = false;
      result = checkRateLimitMemory(key, maxRequests, windowMs);
    }

    // Set rate limit headers
    res.set('X-RateLimit-Limit', maxRequests.toString());
    res.set('X-RateLimit-Remaining', result.remaining.toString());
    res.set('X-RateLimit-Reset', result.resetTime.toString());

    // Check if limit exceeded
    if (result.exceeded) {
      const retryAfter = Math.ceil((result.resetTime - Date.now()) / 1000);

      logger.warn('Rate limit exceeded', {
        key,
        count: result.count,
        maxRequests,
        ip: req.ip,
        path: req.path,
        storage: useRedis ? 'redis' : 'memory',
      });

      res.set('Retry-After', Math.max(1, retryAfter).toString());

      res.status(429).json({
        success: false,
        error: message,
        retryAfter: Math.max(1, retryAfter),
      });
      return;
    }

    // Handle response to track failed requests if needed
    if (skipFailedRequests) {
      const originalEnd = res.end;
      const currentUseRedis = useRedis; // Capture current state

      res.end = function (this: Response, ...args: any[]) {
        if (res.statusCode >= 400) {
          // Decrement counter for failed requests
          if (currentUseRedis) {
            decrementRateLimitRedis(key).catch((err) => {
              logger.error({ err, key }, 'Failed to decrement Redis rate limit');
            });
          } else {
            decrementRateLimitMemory(key);
          }
        }
        return (originalEnd as Function).apply(this, args);
      } as typeof res.end;
    }

    next();
  };
};

/**
 * Payment API rate limiter
 * Stricter limits for payment operations
 */
export const paymentRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,  // 1 minute window
  maxRequests: 30,      // 30 requests per minute
  message: 'Too many payment requests, please try again later',
});

/**
 * Strict rate limiter for sensitive operations (refunds, captures)
 */
export const strictPaymentRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,  // 1 minute window
  maxRequests: 10,      // 10 requests per minute
  message: 'Too many payment operation requests, please try again later',
});

/**
 * Transaction rate limiter (per user)
 */
export const transactionRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,  // 5 minute window
  maxRequests: 20,          // 20 transactions per 5 minutes
  message: 'Transaction limit exceeded, please wait before trying again',
});

/**
 * Wallet top-up rate limiter
 */
export const walletTopUpRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,  // 1 hour window
  maxRequests: 10,           // 10 top-ups per hour
  message: 'Wallet top-up limit exceeded, please try again later',
});
