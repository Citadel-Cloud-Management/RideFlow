import rateLimit, { RateLimitRequestHandler, Options } from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import Redis from 'ioredis';
import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { logger } from '../utils/logger';

// ============================================
// Redis Client for Distributed Rate Limiting
// ============================================

let redisClient: Redis | null = null;

const getRedisClient = (): Redis | null => {
  if (!redisClient && config.redis.url) {
    try {
      redisClient = new Redis(config.redis.url, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        retryStrategy: (times) => {
          if (times > 3) {
            logger.warn('Redis rate limit store unavailable, falling back to memory store');
            return null;
          }
          return Math.min(times * 100, 3000);
        },
      });

      redisClient.on('error', (err) => {
        logger.error('Redis rate limit error:', err);
      });

      redisClient.on('connect', () => {
        logger.info('Redis rate limit store connected');
      });
    } catch (error) {
      logger.warn('Failed to initialize Redis for rate limiting, using memory store');
      redisClient = null;
    }
  }
  return redisClient;
};

// ============================================
// Rate Limit Configuration Types
// ============================================

export interface RateLimitConfig {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  handler?: (req: Request, res: Response, next: NextFunction, options: Options) => void;
}

export interface EndpointRateLimitConfig {
  [path: string]: RateLimitConfig;
}

// ============================================
// Service-to-Service Bypass Check
// ============================================

const INTERNAL_SERVICE_HEADER = 'X-Internal-Service-Secret';

const isInternalServiceRequest = (req: Request): boolean => {
  const internalSecret = req.headers[INTERNAL_SERVICE_HEADER.toLowerCase()];
  const expectedSecret = config.internalServiceSecret;

  if (!expectedSecret) {
    return false;
  }

  // Constant-time comparison to prevent timing attacks
  if (typeof internalSecret !== 'string' || internalSecret.length !== expectedSecret.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < internalSecret.length; i++) {
    result |= internalSecret.charCodeAt(i) ^ expectedSecret.charCodeAt(i);
  }

  return result === 0;
};

// ============================================
// Key Generators
// ============================================

/**
 * Generate rate limit key based on IP address
 */
const ipKeyGenerator = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = forwarded
    ? (Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0].trim())
    : req.ip || req.socket.remoteAddress || 'unknown';
  return `ratelimit:ip:${ip}`;
};

/**
 * Generate rate limit key based on user ID (for authenticated requests)
 * Falls back to IP if no user is authenticated
 */
const userKeyGenerator = (req: Request): string => {
  const user = (req as any).user;
  if (user?.userId) {
    return `ratelimit:user:${user.userId}`;
  }
  return ipKeyGenerator(req);
};

/**
 * Generate rate limit key combining user ID and endpoint
 */
const userEndpointKeyGenerator = (endpoint: string) => (req: Request): string => {
  const user = (req as any).user;
  if (user?.userId) {
    return `ratelimit:user:${user.userId}:${endpoint}`;
  }
  return `${ipKeyGenerator(req)}:${endpoint}`;
};

// ============================================
// Rate Limit Response Handler
// ============================================

const rateLimitHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
  options: Options
): void => {
  const retryAfter = Math.ceil(options.windowMs / 1000);

  logger.warn(`Rate limit exceeded for ${ipKeyGenerator(req)}`, {
    path: req.path,
    method: req.method,
    userId: (req as any).user?.userId,
  });

  res.status(429).json({
    success: false,
    error: options.message || 'Too many requests, please try again later',
    retryAfter,
  });
};

// ============================================
// Rate Limiter Factory
// ============================================

const createRateLimiter = (
  rateLimitConfig: RateLimitConfig,
  name: string
): RateLimitRequestHandler => {
  const redis = getRedisClient();

  const options: Partial<Options> = {
    windowMs: rateLimitConfig.windowMs,
    max: rateLimitConfig.max,
    message: {
      success: false,
      error: rateLimitConfig.message || 'Too many requests, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitConfig.keyGenerator || ipKeyGenerator,
    skip: (req: Request) => {
      // Skip rate limiting for internal service calls
      if (isInternalServiceRequest(req)) {
        logger.debug(`Rate limit bypassed for internal service call to ${req.path}`);
        return true;
      }
      return rateLimitConfig.skip ? rateLimitConfig.skip(req) : false;
    },
    handler: rateLimitConfig.handler || rateLimitHandler,
  };

  // Use Redis store in production for distributed rate limiting
  if (redis && config.isProduction) {
    options.store = new RedisStore({
      sendCommand: (...args: string[]) => redis.call(args[0], ...args.slice(1)) as any,
      prefix: `ratelimit:${name}:`,
    });
    logger.info(`Rate limiter '${name}' using Redis store`);
  } else {
    logger.info(`Rate limiter '${name}' using memory store`);
  }

  return rateLimit(options as Options);
};

// ============================================
// Endpoint-Specific Rate Limit Configurations
// ============================================

export const rateLimitConfigs: { [key: string]: RateLimitConfig } = {
  // Default rate limit
  default: {
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    message: 'Too many requests, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  // Authentication endpoints - very strict
  authLogin: {
    windowMs: 60 * 1000, // 1 minute
    max: 5, // 5 requests per minute
    message: 'Too many login attempts, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  authRegister: {
    windowMs: 60 * 1000, // 1 minute
    max: 3, // 3 requests per minute
    message: 'Too many registration attempts, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  authPasswordReset: {
    windowMs: 60 * 1000, // 1 minute
    max: 3, // 3 requests per minute
    message: 'Too many password reset attempts, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  authVerify: {
    windowMs: 60 * 1000, // 1 minute
    max: 10, // 10 requests per minute
    message: 'Too many verification attempts, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  // Payment endpoints - strict
  payments: {
    windowMs: 60 * 1000, // 1 minute
    max: 10, // 10 requests per minute
    message: 'Too many payment requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Ride endpoints - moderate limits per user
  rides: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute per user
    message: 'Too many ride requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Ride creation - stricter to prevent spam
  rideCreate: {
    windowMs: 60 * 1000, // 1 minute
    max: 5, // 5 ride creation requests per minute
    message: 'Too many ride requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Driver endpoints
  drivers: {
    windowMs: 60 * 1000, // 1 minute
    max: 30, // 30 requests per minute (drivers need more for location updates)
    message: 'Too many requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // User profile endpoints
  users: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Matching endpoints
  matching: {
    windowMs: 60 * 1000, // 1 minute
    max: 15, // 15 requests per minute
    message: 'Too many matching requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Pricing endpoints - more lenient as users check prices often
  pricing: {
    windowMs: 60 * 1000, // 1 minute
    max: 30, // 30 requests per minute
    message: 'Too many pricing requests, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  // Notifications
  notifications: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many notification requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Admin endpoints - moderate limits
  admin: {
    windowMs: 60 * 1000, // 1 minute
    max: 50, // 50 requests per minute for admin operations
    message: 'Too many admin requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Safety endpoints
  safety: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many safety requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Subscription endpoints
  subscriptions: {
    windowMs: 60 * 1000, // 1 minute
    max: 15, // 15 requests per minute
    message: 'Too many subscription requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Negotiation endpoints
  negotiations: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many negotiation requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Loyalty endpoints
  loyalty: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many loyalty requests, please try again later',
    keyGenerator: userKeyGenerator,
  },

  // Geocoding endpoints
  geocode: {
    windowMs: 60 * 1000, // 1 minute
    max: 30, // 30 requests per minute
    message: 'Too many geocoding requests, please try again later',
    keyGenerator: ipKeyGenerator,
  },

  // Promos endpoints
  promos: {
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 requests per minute
    message: 'Too many promo requests, please try again later',
    keyGenerator: userKeyGenerator,
  },
};

// ============================================
// Pre-built Rate Limiters
// ============================================

// Default rate limiter (backward compatible)
export const rateLimiter = createRateLimiter(rateLimitConfigs.default, 'default');

// Auth rate limiters
export const authRateLimiter = createRateLimiter(rateLimitConfigs.authLogin, 'auth');
export const loginRateLimiter = createRateLimiter(rateLimitConfigs.authLogin, 'login');
export const registerRateLimiter = createRateLimiter(rateLimitConfigs.authRegister, 'register');
export const passwordResetRateLimiter = createRateLimiter(rateLimitConfigs.authPasswordReset, 'password-reset');
export const verifyRateLimiter = createRateLimiter(rateLimitConfigs.authVerify, 'verify');

// Resource rate limiters
export const paymentsRateLimiter = createRateLimiter(rateLimitConfigs.payments, 'payments');
export const ridesRateLimiter = createRateLimiter(rateLimitConfigs.rides, 'rides');
export const rideCreateRateLimiter = createRateLimiter(rateLimitConfigs.rideCreate, 'ride-create');
export const driversRateLimiter = createRateLimiter(rateLimitConfigs.drivers, 'drivers');
export const usersRateLimiter = createRateLimiter(rateLimitConfigs.users, 'users');
export const matchingRateLimiter = createRateLimiter(rateLimitConfigs.matching, 'matching');
export const pricingRateLimiter = createRateLimiter(rateLimitConfigs.pricing, 'pricing');
export const notificationsRateLimiter = createRateLimiter(rateLimitConfigs.notifications, 'notifications');
export const adminRateLimiter = createRateLimiter(rateLimitConfigs.admin, 'admin');
export const safetyRateLimiter = createRateLimiter(rateLimitConfigs.safety, 'safety');
export const subscriptionsRateLimiter = createRateLimiter(rateLimitConfigs.subscriptions, 'subscriptions');
export const negotiationsRateLimiter = createRateLimiter(rateLimitConfigs.negotiations, 'negotiations');
export const loyaltyRateLimiter = createRateLimiter(rateLimitConfigs.loyalty, 'loyalty');
export const geocodeRateLimiter = createRateLimiter(rateLimitConfigs.geocode, 'geocode');
export const promosRateLimiter = createRateLimiter(rateLimitConfigs.promos, 'promos');

// ============================================
// Dynamic Rate Limiter Factory
// ============================================

/**
 * Create a custom rate limiter with specific configuration
 */
export const createCustomRateLimiter = (
  name: string,
  customConfig: Partial<RateLimitConfig>
): RateLimitRequestHandler => {
  const finalConfig: RateLimitConfig = {
    ...rateLimitConfigs.default,
    ...customConfig,
  };
  return createRateLimiter(finalConfig, name);
};

// ============================================
// Auth Endpoint Rate Limit Middleware
// ============================================

/**
 * Middleware that applies different rate limits based on auth endpoint
 */
export const authEndpointRateLimiter = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const path = req.path.toLowerCase();

  if (path.includes('/login') || path.includes('/signin')) {
    return loginRateLimiter(req, res, next);
  }

  if (path.includes('/register') || path.includes('/signup')) {
    return registerRateLimiter(req, res, next);
  }

  if (path.includes('/reset') || path.includes('/forgot')) {
    return passwordResetRateLimiter(req, res, next);
  }

  if (path.includes('/verify') || path.includes('/confirm')) {
    return verifyRateLimiter(req, res, next);
  }

  // Default auth rate limit
  return authRateLimiter(req, res, next);
};

// ============================================
// Ride Endpoint Rate Limit Middleware
// ============================================

/**
 * Middleware that applies different rate limits based on ride operation
 */
export const rideEndpointRateLimiter = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Stricter limit for ride creation
  if (req.method === 'POST' && (req.path === '/' || req.path === '')) {
    return rideCreateRateLimiter(req, res, next);
  }

  // Default ride rate limit
  return ridesRateLimiter(req, res, next);
};

// ============================================
// Utility Functions
// ============================================

/**
 * Get current rate limit config for debugging/monitoring
 */
export const getRateLimitConfigs = (): { [key: string]: RateLimitConfig } => {
  return { ...rateLimitConfigs };
};

/**
 * Check if Redis store is available
 */
export const isRedisStoreAvailable = (): boolean => {
  const redis = getRedisClient();
  return redis !== null && redis.status === 'ready';
};

/**
 * Get the Redis client instance for use by other modules (e.g., socket authentication)
 */
export const getSharedRedisClient = (): Redis | null => {
  return getRedisClient();
};

/**
 * Close Redis connection (for graceful shutdown)
 */
export const closeRateLimitStore = async (): Promise<void> => {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Rate limit Redis store closed');
  }
};

// ============================================
// Constants Export
// ============================================

export const RATE_LIMIT_HEADERS = {
  LIMIT: 'X-RateLimit-Limit',
  REMAINING: 'X-RateLimit-Remaining',
  RESET: 'X-RateLimit-Reset',
  POLICY: 'X-RateLimit-Policy',
  RETRY_AFTER: 'Retry-After',
};

export { INTERNAL_SERVICE_HEADER };
