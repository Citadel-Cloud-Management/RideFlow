import { Request, Response, NextFunction } from 'express';
import { Redis } from 'ioredis';
import crypto from 'crypto';

interface CacheConfig {
  redis: Redis;
  defaultTTL?: number;
  keyPrefix?: string;
  excludePaths?: string[];
  excludeMethods?: string[];
}

interface CacheOptions {
  ttl?: number;
  key?: string;
  varyBy?: string[];
  staleWhileRevalidate?: number;
}

export class ResponseCache {
  private redis: Redis;
  private defaultTTL: number;
  private keyPrefix: string;
  private excludePaths: string[];
  private excludeMethods: string[];

  constructor(config: CacheConfig) {
    this.redis = config.redis;
    this.defaultTTL = config.defaultTTL || 60; // 1 minute default
    this.keyPrefix = config.keyPrefix || 'cache:';
    this.excludePaths = config.excludePaths || ['/health', '/metrics'];
    this.excludeMethods = config.excludeMethods || ['POST', 'PUT', 'PATCH', 'DELETE'];
  }

  // Generate cache key from request
  private generateKey(req: Request, options?: CacheOptions): string {
    const parts = [
      this.keyPrefix,
      req.method,
      req.originalUrl,
    ];

    // Add vary-by headers
    if (options?.varyBy) {
      options.varyBy.forEach(header => {
        parts.push(`${header}:${req.get(header) || ''}`);
      });
    }

    // Add user ID for personalized caching
    if (req.user?.id) {
      parts.push(`user:${req.user.id}`);
    }

    const key = options?.key || crypto.createHash('md5').update(parts.join('|')).digest('hex');
    return `${this.keyPrefix}${key}`;
  }

  // Middleware for caching GET responses
  middleware(options?: CacheOptions) {
    return async (req: Request, res: Response, next: NextFunction) => {
      // Skip caching for excluded methods
      if (this.excludeMethods.includes(req.method)) {
        return next();
      }

      // Skip caching for excluded paths
      if (this.excludePaths.some(path => req.path.startsWith(path))) {
        return next();
      }

      const cacheKey = this.generateKey(req, options);
      const ttl = options?.ttl || this.defaultTTL;
      const staleTime = options?.staleWhileRevalidate || 0;

      try {
        // Check cache
        const cached = await this.redis.get(cacheKey);

        if (cached) {
          const { data, headers, timestamp } = JSON.parse(cached);
          const age = Math.floor((Date.now() - timestamp) / 1000);

          // Set cache headers
          res.set('X-Cache', 'HIT');
          res.set('Age', String(age));
          res.set('Cache-Control', `max-age=${ttl}, stale-while-revalidate=${staleTime}`);

          // Restore original headers
          Object.entries(headers).forEach(([key, value]) => {
            res.set(key, value as string);
          });

          return res.json(data);
        }

        // Cache miss - capture response
        res.set('X-Cache', 'MISS');

        const originalJson = res.json.bind(res);
        res.json = (body: any) => {
          // Store in cache
          const cacheData = {
            data: body,
            headers: {
              'Content-Type': res.get('Content-Type'),
            },
            timestamp: Date.now(),
          };

          this.redis.setex(cacheKey, ttl + staleTime, JSON.stringify(cacheData))
            .catch(err => console.error('Cache write error:', err));

          return originalJson(body);
        };

        next();
      } catch (error) {
        console.error('Cache error:', error);
        next();
      }
    };
  }

  // Invalidate cache for a pattern
  async invalidate(pattern: string): Promise<number> {
    const keys = await this.redis.keys(`${this.keyPrefix}${pattern}`);
    if (keys.length > 0) {
      return this.redis.del(...keys);
    }
    return 0;
  }

  // Invalidate cache for a specific user
  async invalidateUser(userId: string): Promise<number> {
    return this.invalidate(`*user:${userId}*`);
  }

  // Warm cache with pre-computed data
  async warm(key: string, data: any, ttl: number): Promise<void> {
    const cacheData = {
      data,
      headers: { 'Content-Type': 'application/json' },
      timestamp: Date.now(),
    };
    await this.redis.setex(`${this.keyPrefix}${key}`, ttl, JSON.stringify(cacheData));
  }
}

// Cache decorator for service methods
export function Cached(options: CacheOptions = {}) {
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const redis = (this as any).redis as Redis;
      if (!redis) {
        return originalMethod.apply(this, args);
      }

      const cacheKey = `method:${target.constructor.name}:${propertyKey}:${JSON.stringify(args)}`;
      const ttl = options.ttl || 60;

      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return JSON.parse(cached);
        }

        const result = await originalMethod.apply(this, args);
        await redis.setex(cacheKey, ttl, JSON.stringify(result));
        return result;
      } catch (error) {
        return originalMethod.apply(this, args);
      }
    };

    return descriptor;
  };
}
