import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

interface RateLimitOptions {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests in window
  keyPrefix?: string;
  skipSuccessfulRequests?: boolean;
  message?: string;
}

/**
 * Generic rate limiter middleware
 */
export const rateLimiter = (options: RateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as any).userId || req.ip;
      const key = `${options.keyPrefix || 'ratelimit'}:${userId}`;

      // Get current count
      const current = await redis.get(key);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= options.maxRequests) {
        const ttl = await redis.ttl(key);
        res.status(429).json({
          success: false,
          error: 'Too many requests',
          message: options.message || 'Rate limit exceeded. Please try again later.',
          retryAfter: ttl,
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
      console.error('Rate limiter error:', error);
      // Don't block on rate limiter errors
      next();
    }
  };
};

/**
 * SOS-specific rate limiter
 * More lenient to allow genuine emergencies, but prevents spam
 */
export const sosRateLimit = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as any).userId;
    if (!userId) {
      next();
      return;
    }

    // Check for spam pattern
    const spamKey = `sos:spam:${userId}`;
    const recentCount = await redis.get(spamKey);
    const count = recentCount ? parseInt(recentCount, 10) : 0;

    // Allow up to 5 SOS alerts in 5 minutes (genuine emergencies might retry)
    if (count >= 5) {
      // Check if user has been flagged for SOS spam
      const isFlagged = await redis.get(`sos:flagged:${userId}`);

      if (isFlagged) {
        res.status(429).json({
          success: false,
          error: 'SOS limit exceeded',
          message: 'Too many SOS alerts. If this is a genuine emergency, please call local emergency services directly.',
        });
        return;
      }

      // Flag user for review but allow this request
      await redis.setex(`sos:flagged:${userId}`, 3600, 'true'); // 1 hour flag
      console.warn(`User ${userId} flagged for excessive SOS alerts`);
    }

    // Increment counter with 5-minute window
    await redis.incr(spamKey);
    await redis.expire(spamKey, 300); // 5 minutes

    // Add informational headers
    res.setHeader('X-SOS-Count', count + 1);
    res.setHeader('X-SOS-Window', '5 minutes');

    next();
  } catch (error) {
    console.error('SOS rate limiter error:', error);
    // Don't block genuine emergencies on rate limiter errors
    next();
  }
};

/**
 * Incident reporting rate limiter
 * Prevents spam while allowing legitimate reports
 */
export const incidentRateLimit = rateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 10,
  keyPrefix: 'incident',
  message: 'Too many incident reports. Please wait before submitting more.',
});

/**
 * Trip sharing rate limiter
 * Prevents excessive sharing
 */
export const tripShareRateLimit = rateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 5,
  keyPrefix: 'tripshare',
  message: 'Too many trip share requests. Please wait a moment.',
});

/**
 * General API rate limiter
 * Protects all endpoints
 */
export const generalRateLimit = rateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 60,
  keyPrefix: 'api',
  message: 'Too many requests. Please slow down.',
});

/**
 * Verification rate limiter
 * Limits verification status checks
 */
export const verificationRateLimit = rateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 10,
  keyPrefix: 'verification',
  message: 'Too many verification requests.',
});

/**
 * IP-based rate limiter for public endpoints
 */
export const ipRateLimit = (options: { windowMs: number; maxRequests: number }) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const key = `ratelimit:ip:${ip}`;

      const current = await redis.get(key);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= options.maxRequests) {
        const ttl = await redis.ttl(key);
        res.status(429).json({
          success: false,
          error: 'Too many requests from this IP',
          retryAfter: ttl,
        });
        return;
      }

      const multi = redis.multi();
      multi.incr(key);

      if (count === 0) {
        multi.pexpire(key, options.windowMs);
      }

      await multi.exec();

      next();
    } catch (error) {
      console.error('IP rate limiter error:', error);
      next();
    }
  };
};

/**
 * Adaptive rate limiter
 * Adjusts limits based on user's safety score
 */
export const adaptiveRateLimit = (baseOptions: RateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as any).userId;
      if (!userId) {
        next();
        return;
      }

      // Get user's safety score
      const scoreData = await redis.get(`safety:score:${userId}`);
      const safetyScore = scoreData ? parseFloat(scoreData) : 100;

      // Adjust rate limit based on safety score
      let maxRequests = baseOptions.maxRequests;

      if (safetyScore >= 90) {
        maxRequests = Math.floor(maxRequests * 1.5); // 50% more for high-score users
      } else if (safetyScore < 50) {
        maxRequests = Math.floor(maxRequests * 0.5); // 50% less for low-score users
      }

      const key = `${baseOptions.keyPrefix || 'adaptive'}:${userId}`;
      const current = await redis.get(key);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= maxRequests) {
        const ttl = await redis.ttl(key);
        res.status(429).json({
          success: false,
          error: 'Rate limit exceeded',
          message: baseOptions.message || 'Too many requests',
          retryAfter: ttl,
        });
        return;
      }

      const multi = redis.multi();
      multi.incr(key);

      if (count === 0) {
        multi.pexpire(key, baseOptions.windowMs);
      }

      await multi.exec();

      res.setHeader('X-RateLimit-Limit', maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - count - 1));

      next();
    } catch (error) {
      console.error('Adaptive rate limiter error:', error);
      next();
    }
  };
};

// ===========================================
// ADMIN RATE LIMITERS
// ===========================================

/**
 * Admin operations rate limiter
 * 100 requests per 15 minutes for admin routes
 */
export const adminRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 100,
  keyPrefix: 'admin',
  message: 'Rate limit exceeded for admin operations. Maximum 100 requests per 15 minutes.',
});

/**
 * Sensitive admin operations rate limiter
 * 20 requests per 15 minutes
 */
export const sensitiveAdminRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 20,
  keyPrefix: 'admin-sensitive',
  message: 'Rate limit exceeded for sensitive admin operations. Maximum 20 requests per 15 minutes.',
});
