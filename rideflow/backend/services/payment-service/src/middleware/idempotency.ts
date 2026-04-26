/**
 * Idempotency Middleware for Payment Service
 *
 * Ensures that payment operations are idempotent by:
 * 1. Requiring an Idempotency-Key header for mutating operations
 * 2. Storing request results in Redis with the idempotency key
 * 3. Returning cached responses for duplicate requests
 * 4. Preventing concurrent processing of the same idempotency key
 */

import { Request, Response, NextFunction } from 'express';
import { Redis } from 'ioredis';
import { logger } from '../config/logger';
import crypto from 'crypto';

// Redis client initialization - lazy loaded
let redisClient: Redis | null = null;

const getRedis = (): Redis => {
  if (!redisClient) {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    redisClient.on('error', (err) => {
      logger.error({ error: err.message }, 'Redis connection error in idempotency middleware');
    });
  }
  return redisClient;
};

// Configuration
const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const LOCK_TTL_SECONDS = 30; // 30 seconds lock timeout
const KEY_PREFIX = 'idempotency:';
const LOCK_PREFIX = 'idempotency:lock:';

interface IdempotencyRecord {
  statusCode: number;
  body: string;
  headers: Record<string, string>;
  requestHash: string;
  createdAt: string;
}

interface IdempotencyOptions {
  required?: boolean; // If true, returns 400 if header is missing
  methods?: string[]; // HTTP methods to apply idempotency to (default: ['POST', 'PUT', 'PATCH', 'DELETE'])
  ttlSeconds?: number; // Custom TTL for idempotency records
}

/**
 * Generate a hash of the request body for conflict detection
 */
const hashRequestBody = (body: any): string => {
  const normalized = JSON.stringify(body || {});
  return crypto.createHash('sha256').update(normalized).digest('hex');
};

/**
 * Acquire a lock for the idempotency key to prevent concurrent processing
 */
const acquireLock = async (redis: Redis, key: string): Promise<boolean> => {
  const lockKey = `${LOCK_PREFIX}${key}`;
  const result = await redis.set(lockKey, '1', 'EX', LOCK_TTL_SECONDS, 'NX');
  return result === 'OK';
};

/**
 * Release the lock for an idempotency key
 */
const releaseLock = async (redis: Redis, key: string): Promise<void> => {
  const lockKey = `${LOCK_PREFIX}${key}`;
  await redis.del(lockKey);
};

/**
 * Store the response for an idempotency key
 */
const storeResponse = async (
  redis: Redis,
  key: string,
  statusCode: number,
  body: any,
  headers: Record<string, string>,
  requestHash: string,
  ttl: number
): Promise<void> => {
  const record: IdempotencyRecord = {
    statusCode,
    body: JSON.stringify(body),
    headers,
    requestHash,
    createdAt: new Date().toISOString(),
  };

  await redis.setex(`${KEY_PREFIX}${key}`, ttl, JSON.stringify(record));
};

/**
 * Get stored response for an idempotency key
 */
const getStoredResponse = async (redis: Redis, key: string): Promise<IdempotencyRecord | null> => {
  const data = await redis.get(`${KEY_PREFIX}${key}`);
  if (!data) return null;

  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
};

/**
 * Idempotency middleware factory
 */
export const idempotency = (options: IdempotencyOptions = {}) => {
  const {
    required = true,
    methods = ['POST', 'PUT', 'PATCH', 'DELETE'],
    ttlSeconds = IDEMPOTENCY_TTL_SECONDS,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    // Skip for non-matching methods
    if (!methods.includes(req.method)) {
      return next();
    }

    const idempotencyKey = req.headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()] as string;

    // Check if idempotency key is required
    if (!idempotencyKey) {
      if (required) {
        return res.status(400).json({
          success: false,
          error: `${IDEMPOTENCY_KEY_HEADER} header is required for ${req.method} requests`,
          code: 'IDEMPOTENCY_KEY_REQUIRED',
        });
      }
      // If not required and not provided, skip idempotency check
      return next();
    }

    // Validate idempotency key format (UUID or custom string up to 64 chars)
    if (idempotencyKey.length > 64) {
      return res.status(400).json({
        success: false,
        error: `${IDEMPOTENCY_KEY_HEADER} must be at most 64 characters`,
        code: 'INVALID_IDEMPOTENCY_KEY',
      });
    }

    const redis = getRedis();
    const requestHash = hashRequestBody(req.body);

    try {
      // Check for existing response
      const existingRecord = await getStoredResponse(redis, idempotencyKey);

      if (existingRecord) {
        // Verify request body matches
        if (existingRecord.requestHash !== requestHash) {
          logger.warn(
            { idempotencyKey, path: req.path },
            'Idempotency key reused with different request body'
          );
          return res.status(422).json({
            success: false,
            error: 'Idempotency key was used with a different request payload',
            code: 'IDEMPOTENCY_KEY_CONFLICT',
          });
        }

        // Return cached response
        logger.info({ idempotencyKey, path: req.path }, 'Returning cached idempotent response');

        // Set original headers
        for (const [key, value] of Object.entries(existingRecord.headers)) {
          if (key.toLowerCase() !== 'content-length') {
            res.setHeader(key, value);
          }
        }

        // Add idempotency replay header
        res.setHeader('Idempotent-Replayed', 'true');

        return res.status(existingRecord.statusCode).send(JSON.parse(existingRecord.body));
      }

      // Try to acquire lock
      const lockAcquired = await acquireLock(redis, idempotencyKey);

      if (!lockAcquired) {
        // Another request is processing with this key
        return res.status(409).json({
          success: false,
          error: 'A request with this idempotency key is currently being processed',
          code: 'IDEMPOTENCY_KEY_IN_PROGRESS',
        });
      }

      // Store original response methods
      const originalJson = res.json.bind(res);
      const originalSend = res.send.bind(res);
      let responseCaptured = false;

      // Capture response headers we want to store
      const captureHeaders = (): Record<string, string> => {
        const headers: Record<string, string> = {};
        const headersToCapture = ['content-type', 'x-request-id'];
        for (const header of headersToCapture) {
          const value = res.getHeader(header);
          if (value) {
            headers[header] = String(value);
          }
        }
        return headers;
      };

      // Override response methods to capture and store the response
      res.json = function (body: any) {
        if (!responseCaptured) {
          responseCaptured = true;

          // Store response asynchronously (don't block the response)
          storeResponse(redis, idempotencyKey, res.statusCode, body, captureHeaders(), requestHash, ttlSeconds)
            .then(() => releaseLock(redis, idempotencyKey))
            .catch((err) => {
              logger.error({ error: err.message, idempotencyKey }, 'Failed to store idempotent response');
              releaseLock(redis, idempotencyKey).catch(() => {});
            });
        }

        return originalJson(body);
      };

      res.send = function (body: any) {
        if (!responseCaptured && typeof body === 'object') {
          responseCaptured = true;

          storeResponse(redis, idempotencyKey, res.statusCode, body, captureHeaders(), requestHash, ttlSeconds)
            .then(() => releaseLock(redis, idempotencyKey))
            .catch((err) => {
              logger.error({ error: err.message, idempotencyKey }, 'Failed to store idempotent response');
              releaseLock(redis, idempotencyKey).catch(() => {});
            });
        }

        return originalSend(body);
      };

      // Ensure lock is released on response finish/error
      res.on('finish', () => {
        if (!responseCaptured) {
          releaseLock(redis, idempotencyKey).catch(() => {});
        }
      });

      res.on('error', () => {
        releaseLock(redis, idempotencyKey).catch(() => {});
      });

      next();
    } catch (error: any) {
      logger.error({ error: error.message, idempotencyKey }, 'Idempotency middleware error');

      // On Redis errors, allow request to proceed (fail open)
      // This is a design decision - could also fail closed for stricter guarantees
      next();
    }
  };
};

/**
 * Pre-configured idempotency middleware for payment mutations
 * Requires Idempotency-Key header for POST, PUT, PATCH, DELETE requests
 */
export const paymentIdempotency = idempotency({
  required: true,
  methods: ['POST', 'PUT', 'PATCH', 'DELETE'],
  ttlSeconds: IDEMPOTENCY_TTL_SECONDS,
});

/**
 * Optional idempotency middleware - doesn't require header but will use it if provided
 */
export const optionalIdempotency = idempotency({
  required: false,
  methods: ['POST', 'PUT', 'PATCH', 'DELETE'],
  ttlSeconds: IDEMPOTENCY_TTL_SECONDS,
});

/**
 * Cleanup function for graceful shutdown
 */
export const closeIdempotencyRedis = async (): Promise<void> => {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
  }
};
