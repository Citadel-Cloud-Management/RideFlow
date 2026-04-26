import type { Request, Response, NextFunction } from 'express';
import { AppError, errorCodes } from '../errors/AppError.js';

export interface RateLimiterOptions {
  windowMs: number;      // Time window in milliseconds
  maxRequests: number;   // Max requests per window
  keyGenerator?: (req: Request) => string;
  skipFailedRequests?: boolean;
  skip?: (req: Request) => boolean;
  message?: string;
}

interface RateLimitInfo {
  count: number;
  resetTime: number;
}

const store = new Map<string, RateLimitInfo>();

/**
 * Create a rate limiter middleware
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    keyGenerator = defaultKeyGenerator,
    skipFailedRequests = false,
    skip,
    message = 'Too many requests, please try again later',
  } = options;

  // Cleanup expired entries periodically
  setInterval(() => {
    const now = Date.now();
    for (const [key, info] of store.entries()) {
      if (info.resetTime <= now) {
        store.delete(key);
      }
    }
  }, windowMs);

  return (req: Request, res: Response, next: NextFunction): void => {
    // Check if should skip
    if (skip && skip(req)) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();

    let info = store.get(key);

    // Reset if window has expired
    if (!info || info.resetTime <= now) {
      info = {
        count: 0,
        resetTime: now + windowMs,
      };
      store.set(key, info);
    }

    // Increment count
    info.count++;

    // Set headers
    const remaining = Math.max(0, maxRequests - info.count);
    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(info.resetTime / 1000));

    // Check if exceeded
    if (info.count > maxRequests) {
      const retryAfter = Math.ceil((info.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfter);

      const error = new AppError(message, 429, errorCodes.TOO_MANY_REQUESTS, {
        details: { retryAfter },
        requestId: req.requestId,
      });
      return next(error);
    }

    // Track successful requests only if configured
    if (skipFailedRequests) {
      res.on('finish', () => {
        if (res.statusCode >= 400) {
          info!.count = Math.max(0, info!.count - 1);
        }
      });
    }

    next();
  };
}

function defaultKeyGenerator(req: Request): string {
  // Use user ID if authenticated, otherwise IP
  const userId = (req as any).user?.id;
  return userId || req.ip || 'unknown';
}

/**
 * Default rate limiter for API endpoints
 * 100 requests per 15 minutes
 */
export const rateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 100,
});
