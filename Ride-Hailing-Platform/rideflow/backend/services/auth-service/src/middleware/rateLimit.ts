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

// Stricter rate limiter for auth endpoints (login, register, verify-otp)
export const authRateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs, // 15 minutes
  max: config.rateLimit.authMaxRequests, // 5 attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Combine IP with email or phone for more granular rate limiting
    const identifier = req.body.email || req.body.phone || '';
    return `${req.ip}:${identifier}`;
  },
  handler: (_req, res) => {
    const retryAfter = Math.ceil(config.rateLimit.windowMs / 1000);
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many login attempts. Please try again later.',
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

// Stricter rate limiter for OTP endpoints (send-otp, login/phone)
export const otpRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 OTP requests per hour
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Use phone or email as the key to prevent OTP spam
    return req.body.phone || req.body.email || req.ip || 'unknown';
  },
  handler: (_req, res) => {
    const retryAfter = 3600; // 1 hour in seconds
    res.setHeader('Retry-After', retryAfter.toString());
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many OTP requests. Please try again later.',
        retryAfter,
      },
    });
  },
  ...(config.nodeEnv === 'production' && {
    store: new RedisStore({
      // @ts-expect-error - RedisStore types are not fully compatible
      sendCommand: (...args: string[]) => redisClient.getClient().call(...args),
      prefix: 'rl:otp:',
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
  ...(config.nodeEnv === 'production' && {
    store: new RedisStore({
      // @ts-expect-error - RedisStore types are not fully compatible
      sendCommand: (...args: string[]) => redisClient.getClient().call(...args),
      prefix: 'rl:password:',
    }),
  }),
});

export default rateLimiter;

// Alias for stricter rate limiting (used in MFA routes)
export const rateLimitStrict = authRateLimiter;
