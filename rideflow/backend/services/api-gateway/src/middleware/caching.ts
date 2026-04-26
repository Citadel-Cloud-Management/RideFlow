import { Router, Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import crypto from 'crypto';
import { logger } from '../utils/logger';

interface CacheConfig {
  path: string;
  method: string;
  ttl: number;
  varyBy?: string[];
  condition?: (req: Request) => boolean;
}

interface CacheOptions {
  ttl?: number;
  varyBy?: string[];
  keyPrefix?: string;
  condition?: (req: Request) => boolean;
}

interface CacheStats {
  hits: number;
  misses: number;
  errors: number;
}

class CacheManager {
  private redis: Redis;
  private stats: CacheStats = { hits: 0, misses: 0, errors: 0 };
  private defaultTTL: number;
  private keyPrefix: string;

  constructor(redis: Redis, options?: { defaultTTL?: number; keyPrefix?: string }) {
    this.redis = redis;
    this.defaultTTL = options?.defaultTTL || 300; // 5 minutes default
    this.keyPrefix = options?.keyPrefix || 'cache:api:';
  }

  /**
   * Generate cache key from request
   */
  private generateCacheKey(req: Request, varyBy?: string[]): string {
    const parts: string[] = [
      req.method,
      req.originalUrl || req.url,
    ];

    // Add vary-by headers/params
    if (varyBy && varyBy.length > 0) {
      for (const key of varyBy) {
        if (key.startsWith('header:')) {
          const headerName = key.replace('header:', '');
          parts.push(`h:${headerName}=${req.headers[headerName.toLowerCase()] || ''}`);
        } else if (key.startsWith('query:')) {
          const queryName = key.replace('query:', '');
          parts.push(`q:${queryName}=${req.query[queryName] || ''}`);
        } else if (key.startsWith('param:')) {
          const paramName = key.replace('param:', '');
          parts.push(`p:${paramName}=${req.params[paramName] || ''}`);
        } else {
          // Default to header
          parts.push(`h:${key}=${req.headers[key.toLowerCase()] || ''}`);
        }
      }
    }

    const hash = crypto.createHash('sha256').update(parts.join('|')).digest('hex').substring(0, 16);
    return `${this.keyPrefix}${hash}`;
  }

  /**
   * Get cached response
   */
  async get(key: string): Promise<{ body: any; headers: Record<string, string>; statusCode: number } | null> {
    try {
      const cached = await this.redis.get(key);
      if (cached) {
        this.stats.hits++;
        return JSON.parse(cached);
      }
      this.stats.misses++;
      return null;
    } catch (error) {
      this.stats.errors++;
      logger.error('Cache get error', { key, error });
      return null;
    }
  }

  /**
   * Set cached response
   */
  async set(
    key: string,
    data: { body: any; headers: Record<string, string>; statusCode: number },
    ttl?: number
  ): Promise<void> {
    try {
      const expiry = ttl || this.defaultTTL;
      await this.redis.setex(key, expiry, JSON.stringify(data));
    } catch (error) {
      this.stats.errors++;
      logger.error('Cache set error', { key, error });
    }
  }

  /**
   * Invalidate cache by pattern
   */
  async invalidate(pattern: string): Promise<number> {
    try {
      const keys = await this.redis.keys(`${this.keyPrefix}${pattern}`);
      if (keys.length > 0) {
        await this.redis.del(...keys);
        logger.info('Cache invalidated', { pattern, count: keys.length });
        return keys.length;
      }
      return 0;
    } catch (error) {
      this.stats.errors++;
      logger.error('Cache invalidate error', { pattern, error });
      return 0;
    }
  }

  /**
   * Create caching middleware
   */
  middleware(options?: CacheOptions) {
    const ttl = options?.ttl || this.defaultTTL;
    const varyBy = options?.varyBy;
    const condition = options?.condition;

    return async (req: Request, res: Response, next: NextFunction) => {
      // Skip non-GET requests
      if (req.method !== 'GET') {
        return next();
      }

      // Check condition
      if (condition && !condition(req)) {
        return next();
      }

      // Skip if authenticated (unless explicitly cached)
      if (req.headers.authorization && !options?.keyPrefix?.includes('auth')) {
        return next();
      }

      const cacheKey = this.generateCacheKey(req, varyBy);

      // Try to get from cache
      const cached = await this.get(cacheKey);
      if (cached) {
        res.set('X-Cache', 'HIT');
        res.set('X-Cache-Key', cacheKey);

        // Restore cached headers
        for (const [key, value] of Object.entries(cached.headers)) {
          if (!['content-length', 'transfer-encoding'].includes(key.toLowerCase())) {
            res.set(key, value);
          }
        }

        return res.status(cached.statusCode).json(cached.body);
      }

      // Store original res.json
      const originalJson = res.json.bind(res);

      // Override res.json to capture response
      res.json = (body: any) => {
        // Only cache successful responses
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const headersToCache: Record<string, string> = {};
          const cacheableHeaders = ['content-type', 'etag', 'last-modified', 'cache-control'];

          for (const header of cacheableHeaders) {
            const value = res.get(header);
            if (value) {
              headersToCache[header] = value;
            }
          }

          this.set(cacheKey, {
            body,
            headers: headersToCache,
            statusCode: res.statusCode,
          }, ttl).catch(() => {});
        }

        res.set('X-Cache', 'MISS');
        return originalJson(body);
      };

      next();
    };
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats & { hitRate: number } {
    const total = this.stats.hits + this.stats.misses;
    return {
      ...this.stats,
      hitRate: total > 0 ? this.stats.hits / total : 0,
    };
  }
}

class CacheInvalidationManager {
  private handlers: Map<string, ((data: { pattern: string; count: number }) => void)[]> = new Map();
  private cacheManager: CacheManager;

  constructor(cacheManager: CacheManager) {
    this.cacheManager = cacheManager;
  }

  on(event: string, callback: (data: { pattern: string; count: number }) => void) {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, []);
    }
    this.handlers.get(event)!.push(callback);
  }

  async trigger(event: string, pattern: string): Promise<void> {
    const count = await this.cacheManager.invalidate(pattern);
    const handlers = this.handlers.get(event) || [];
    for (const handler of handlers) {
      handler({ pattern, count });
    }
  }
}

/**
 * Setup caching for the API Gateway
 */
export function setupCaching(router: Router, redis: Redis) {
  const cacheManager = new CacheManager(redis, {
    defaultTTL: parseInt(process.env.CACHE_DEFAULT_TTL || '300', 10),
    keyPrefix: 'cache:api:',
  });

  const invalidation = new CacheInvalidationManager(cacheManager);

  logger.info('Caching middleware initialized with Redis');

  // Log cache stats periodically
  setInterval(() => {
    const stats = cacheManager.getStats();
    if (stats.hits + stats.misses > 0) {
      logger.info('Cache statistics', stats);
    }
  }, 60000); // Every minute

  return {
    cache: cacheManager,
    invalidation,
  };
}

/**
 * Create route-specific cache middleware
 */
export function cacheRoute(options: CacheOptions) {
  // This function is called with a shared Redis instance
  return (redis: Redis) => {
    const cacheManager = new CacheManager(redis, {
      defaultTTL: options.ttl || 300,
      keyPrefix: options.keyPrefix || 'cache:route:',
    });
    return cacheManager.middleware(options);
  };
}

/**
 * Common cache configurations for different route types
 */
export const CacheConfigs = {
  // Static data - long cache (1 hour)
  static: {
    ttl: 3600,
    keyPrefix: 'cache:static:',
  },
  // Dynamic data - short cache (1 minute)
  dynamic: {
    ttl: 60,
    keyPrefix: 'cache:dynamic:',
  },
  // User-specific data - very short cache (30 seconds)
  user: {
    ttl: 30,
    keyPrefix: 'cache:user:',
    varyBy: ['header:authorization'],
  },
  // Public API data - medium cache (5 minutes)
  public: {
    ttl: 300,
    keyPrefix: 'cache:public:',
  },
  // Fare estimates - short cache (2 minutes)
  fareEstimate: {
    ttl: 120,
    keyPrefix: 'cache:fare:',
    varyBy: ['query:origin', 'query:destination', 'query:vehicle_type'],
  },
  // Vehicle availability - very short cache (15 seconds)
  vehicleAvailability: {
    ttl: 15,
    keyPrefix: 'cache:vehicles:',
    varyBy: ['query:lat', 'query:lng', 'query:radius'],
  },
};

export { CacheManager, CacheInvalidationManager, CacheOptions, CacheConfig };
