/**
 * Rate Limiting Middleware
 */

import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redisClient } from '../database/redis';
import { config } from '../config';
import { RateLimitError } from './errorHandler';

// General API rate limiter
export const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  keyGenerator: (req) => {
    // Use user ID if authenticated, otherwise IP
    return req.user?.userId || req.ip || 'unknown';
  },
  handler: (_req, res) => {
    const retryAfter = Math.ceil(config.rateLimit.windowMs / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again later',
        retryAfter,
      },
    });
  },
  // Use Redis store in production
  ...(config.nodeEnv === 'production' && {
    store: new RedisStore({
      // @ts-expect-error - RedisStore types are not fully compatible
      sendCommand: (...args: string[]) => redisClient.getClient().call(...args),
      prefix: 'rl:api:',
    }),
  }),
});

// Stricter rate limiter for auth endpoints
export const authRateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.authMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Always use IP for auth endpoints (user not authenticated yet)
    return req.ip || 'unknown';
  },
  handler: (_req, res) => {
    const retryAfter = Math.ceil(config.rateLimit.windowMs / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts, please try again later',
        retryAfter,
      },
    });
  },
  ...(config.nodeEnv === 'production' && {
    store: new RedisStore({
      // @ts-expect-error - RedisStore types are not fully compatible
      sendCommand: (...args: string[]) => redisClient.getClient().call(...args),
      prefix: 'rl:auth:',
    }),
  }),
});

// Very strict limiter for password reset
export const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 requests per hour
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.ip || 'unknown';
  },
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many password reset attempts, please try again in an hour',
        retryAfter: 3600,
      },
    });
  },
});

export default rateLimiter;
