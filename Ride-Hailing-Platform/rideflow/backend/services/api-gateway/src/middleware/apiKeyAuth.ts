/**
 * API Key Authentication Middleware for API Gateway
 *
 * Checks for API keys with rf_ prefix in X-API-Key header or
 * Authorization: Bearer rf_xxx. Validates via tenant-service HTTP
 * call or Redis cache. Sets tenant context from the key. Falls
 * through to JWT auth if no API key is present.
 */

import { Request, Response, NextFunction } from 'express';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';

// --- Types ---

interface ApiKeyRecord {
  readonly tenantId: string;
  readonly scopes: readonly string[];
  readonly rateLimitPerMinute: number;
  readonly status: 'active' | 'revoked';
}

/**
 * Gateway-specific API key context with additional fields beyond the shared type.
 * The shared middleware declares `req.apiKeyContext` on Express.Request;
 * we reuse that declaration and extend via type assertion to avoid
 * conflicting global augmentations.
 */
interface GatewayApiKeyContext {
  readonly tenantId: string;
  readonly scopes: readonly string[];
  readonly rateLimit: number;
  readonly rateLimitPerMinute: number;
  readonly keyHash: string;
}

// --- Constants ---

const API_KEY_PREFIX = 'rf_';
const KEY_CACHE_PREFIX = 'apikey:hash:';
const KEY_CACHE_TTL_SECONDS = 300; // 5 minutes
const KEY_RATE_PREFIX = 'apikey:rate:';
const RATE_WINDOW_SECONDS = 60;

// --- Redis Client (lazy singleton) ---

let redisClient: Redis | null = null;

function getRedis(): Redis | null {
  if (!redisClient && config.redis.url) {
    try {
      redisClient = new Redis(config.redis.url, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });
      redisClient.on('error', (err) => logger.error('API key auth Redis error', { error: err }));
      // lazyConnect requires explicit connect() call to establish the connection
      redisClient.connect().catch((err) => {
        logger.error('Failed to connect API key auth Redis', { error: err });
        redisClient = null;
      });
    } catch {
      redisClient = null;
    }
  }
  return redisClient;
}

// --- Key Extraction ---

function extractApiKey(req: Request): string | null {
  // 1. X-API-Key header (preferred)
  const xApiKey = req.headers['x-api-key'];
  if (typeof xApiKey === 'string' && xApiKey.startsWith(API_KEY_PREFIX)) {
    return xApiKey;
  }

  // 2. Authorization: Bearer rf_xxx
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    if (token.startsWith(API_KEY_PREFIX)) {
      return token;
    }
  }

  return null;
}

// --- Key Validation ---

async function validateKeyViaService(keyHash: string): Promise<ApiKeyRecord | null> {
  const tenantServiceUrl = (config.services as Record<string, string>).tenant
    ?? 'http://localhost:3020';
  const url = `${tenantServiceUrl}/api/v1/tenants/validate-key`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyHash }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) return null;

    const body = (await response.json()) as {
      success: boolean;
      data?: ApiKeyRecord;
    };

    if (!body.success || !body.data) return null;
    return body.data;
  } catch (error) {
    logger.error('Failed to validate API key via tenant-service', { error });
    return null;
  }
}

async function lookupApiKey(keyHash: string): Promise<ApiKeyRecord | null> {
  const redis = getRedis();
  const cacheKey = `${KEY_CACHE_PREFIX}${keyHash}`;

  // Try cache
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as ApiKeyRecord;
      }
    } catch (error) {
      logger.warn('API key cache read failed', { error });
    }
  }

  // Fetch from tenant-service
  const record = await validateKeyViaService(keyHash);
  if (!record) return null;

  // Cache the result
  if (redis) {
    try {
      await redis.setex(cacheKey, KEY_CACHE_TTL_SECONDS, JSON.stringify(record));
    } catch (error) {
      logger.warn('API key cache write failed', { error });
    }
  }

  return record;
}

// --- Per-Key Rate Limiting ---

async function checkKeyRateLimit(keyHash: string, limitPerMinute: number): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return true; // Allow if Redis unavailable

  const rateKey = `${KEY_RATE_PREFIX}${keyHash}`;

  try {
    const pipeline = redis.pipeline();
    pipeline.incr(rateKey);
    pipeline.ttl(rateKey);
    const results = await pipeline.exec();

    const current = (results?.[0]?.[1] as number) ?? 0;
    const ttl = (results?.[1]?.[1] as number) ?? -1;

    // Set expiry on first request in window or if key has no TTL
    if (current === 1 || ttl === -1) {
      await redis.expire(rateKey, RATE_WINDOW_SECONDS);
    }
    return current <= limitPerMinute;
  } catch (error) {
    logger.warn('API key rate limit check failed', { error });
    return true; // Fail open
  }
}

// --- Middleware ---

export function apiKeyAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rawKey = extractApiKey(req);

  // No API key present — fall through to JWT auth
  if (!rawKey) {
    next();
    return;
  }

  handleApiKeyAuth(req, res, next, rawKey).catch((error) => {
    logger.error('Unexpected error in API key auth middleware', { error });
    next(error);
  });
}

async function handleApiKeyAuth(
  req: Request,
  res: Response,
  next: NextFunction,
  rawKey: string,
): Promise<void> {
  const keyHash = createHash('sha256').update(rawKey).digest('hex');
  const record = await lookupApiKey(keyHash);

  if (!record) {
    res.status(401).json({
      success: false,
      data: null,
      error: { code: 'INVALID_API_KEY', message: 'Invalid or expired API key' },
    });
    return;
  }

  if (record.status !== 'active') {
    res.status(401).json({
      success: false,
      data: null,
      error: { code: 'API_KEY_REVOKED', message: 'This API key has been revoked' },
    });
    return;
  }

  // Per-key rate limiting
  const withinLimit = await checkKeyRateLimit(keyHash, record.rateLimitPerMinute);
  if (!withinLimit) {
    res.status(429).json({
      success: false,
      data: null,
      error: { code: 'RATE_LIMITED', message: 'API key rate limit exceeded' },
    });
    return;
  }

  // Set API key context and tenant context for downstream middleware
  req.apiKeyContext = {
    tenantId: record.tenantId,
    scopes: record.scopes,
    rateLimit: record.rateLimitPerMinute,
    rateLimitPerMinute: record.rateLimitPerMinute,
    keyHash,
  } as GatewayApiKeyContext;

  (req as any).tenantContext = {
    tenantId: record.tenantId,
    plan: 'STARTER', // Will be enriched by tenantContext middleware
    status: 'active',
    source: 'api_key' as const,
    tenantPlan: 'STARTER',
  };

  // Forward tenant header for downstream services
  req.headers['x-tenant-id'] = record.tenantId;

  logger.debug('API key authenticated', { tenantId: record.tenantId, keyHash: keyHash.substring(0, 8) });
  next();
}

/**
 * Close the API key auth Redis connection (for graceful shutdown).
 */
export async function closeApiKeyAuthCache(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('API key auth Redis connection closed');
  }
}
