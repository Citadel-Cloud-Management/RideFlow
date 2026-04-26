/**
 * Multi-Tier Cache
 * L1: In-memory cache, L2: Redis distributed cache
 */

import { logger } from '../observability/logger';
import { createClient, RedisClientType } from 'redis';
import { LRUCache } from 'lru-cache';

interface CacheOptions {
  ttl?: number; // seconds
  tags?: string[];
  tier?: 'L1' | 'L2' | 'both';
}

interface CacheEntry<T = any> {
  data: T;
  timestamp: number;
  ttl: number;
  tags: string[];
}

export class MultiTierCache {
  private l1Cache: LRUCache<string, CacheEntry>;
  private l2Client: RedisClientType | null = null;
  private readonly DEFAULT_TTL = 300; // 5 minutes
  private readonly L1_MAX_SIZE = 1000;
  private readonly L1_MAX_AGE = 60 * 1000; // 1 minute

  private stats = {
    l1: { hits: 0, misses: 0 },
    l2: { hits: 0, misses: 0 },
    sets: 0,
    deletes: 0,
  };

  constructor() {
    // Initialize L1 cache (in-memory LRU)
    this.l1Cache = new LRUCache<string, CacheEntry>({
      max: this.L1_MAX_SIZE,
      maxSize: this.L1_MAX_SIZE,
      ttl: this.L1_MAX_AGE,
      sizeCalculation: () => 1,
      updateAgeOnGet: true,
      updateAgeOnHas: true,
    });

    // Initialize L2 cache (Redis)
    this.initializeRedis();
  }

  /**
   * Initialize Redis connection
   */
  private async initializeRedis(): Promise<void> {
    if (!process.env.REDIS_URL) {
      logger.warn('Redis URL not configured, L2 cache disabled');
      return;
    }

    try {
      this.l2Client = createClient({
        url: process.env.REDIS_URL,
        socket: {
          reconnectStrategy: (retries) => {
            if (retries > 10) {
              logger.error('Redis reconnection failed after 10 attempts');
              return new Error('Max reconnection attempts reached');
            }
            return Math.min(retries * 100, 3000);
          },
        },
      });

      this.l2Client.on('error', (err) => {
        logger.error('Redis L2 cache error', { error: err });
      });

      this.l2Client.on('reconnecting', () => {
        logger.info('Redis L2 cache reconnecting');
      });

      await this.l2Client.connect();
      logger.info('Multi-tier cache L2 (Redis) connected');
    } catch (error) {
      logger.error('Failed to connect to Redis for L2 cache', { error });
      this.l2Client = null;
    }
  }

  /**
   * Get value from cache (checks L1 then L2)
   */
  async get<T>(key: string): Promise<T | null> {
    const cacheKey = this.generateKey(key);

    // Try L1 cache first
    const l1Entry = this.l1Cache.get(cacheKey);
    if (l1Entry && !this.isExpired(l1Entry)) {
      this.stats.l1.hits++;
      logger.debug('Cache L1 hit', { key: cacheKey });
      return l1Entry.data as T;
    }
    this.stats.l1.misses++;

    // Try L2 cache
    if (this.l2Client) {
      try {
        const l2Data = await this.l2Client.get(cacheKey);
        if (l2Data) {
          const entry: CacheEntry<T> = JSON.parse(l2Data);

          if (!this.isExpired(entry)) {
            this.stats.l2.hits++;
            logger.debug('Cache L2 hit', { key: cacheKey });

            // Promote to L1 cache
            this.l1Cache.set(cacheKey, entry);

            return entry.data;
          }
        }
      } catch (error) {
        logger.error('L2 cache get error', { error, key: cacheKey });
      }
    }

    this.stats.l2.misses++;
    return null;
  }

  /**
   * Set value in cache
   */
  async set<T>(
    key: string,
    value: T,
    options: CacheOptions = {}
  ): Promise<void> {
    const cacheKey = this.generateKey(key);
    const ttl = options.ttl || this.DEFAULT_TTL;
    const tier = options.tier || 'both';

    const entry: CacheEntry<T> = {
      data: value,
      timestamp: Date.now(),
      ttl,
      tags: options.tags || [],
    };

    try {
      // Set in L1 cache
      if (tier === 'L1' || tier === 'both') {
        this.l1Cache.set(cacheKey, entry);
      }

      // Set in L2 cache
      if ((tier === 'L2' || tier === 'both') && this.l2Client) {
        await this.l2Client.set(cacheKey, JSON.stringify(entry), {
          EX: ttl,
        });

        // Store tag mappings
        for (const tag of entry.tags) {
          await this.l2Client.sAdd(`tag:${tag}`, cacheKey);
          await this.l2Client.expire(`tag:${tag}`, ttl);
        }
      }

      this.stats.sets++;
      logger.debug('Cache set', { key: cacheKey, tier, ttl });
    } catch (error) {
      logger.error('Cache set error', { error, key: cacheKey });
    }
  }

  /**
   * Delete from cache
   */
  async delete(key: string): Promise<void> {
    const cacheKey = this.generateKey(key);

    try {
      // Delete from L1
      this.l1Cache.delete(cacheKey);

      // Delete from L2
      if (this.l2Client) {
        await this.l2Client.del(cacheKey);
      }

      this.stats.deletes++;
      logger.debug('Cache delete', { key: cacheKey });
    } catch (error) {
      logger.error('Cache delete error', { error, key: cacheKey });
    }
  }

  /**
   * Invalidate by tag
   */
  async invalidateByTag(tag: string): Promise<void> {
    try {
      // Invalidate from L1
      for (const [key, entry] of this.l1Cache.entries()) {
        if (entry.tags.includes(tag)) {
          this.l1Cache.delete(key);
        }
      }

      // Invalidate from L2
      if (this.l2Client) {
        const keys = await this.l2Client.sMembers(`tag:${tag}`);
        if (keys.length > 0) {
          await this.l2Client.del(...keys);
          await this.l2Client.del(`tag:${tag}`);
        }
      }

      logger.info('Cache invalidated by tag', { tag });
    } catch (error) {
      logger.error('Cache invalidation error', { error, tag });
    }
  }

  /**
   * Wrap function with caching
   */
  async wrap<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheOptions = {}
  ): Promise<T> {
    // Try to get from cache
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    // Execute fetcher
    const result = await fetcher();

    // Store in cache
    await this.set(key, result, options);

    return result;
  }

  /**
   * Generate cache key
   */
  private generateKey(key: string): string {
    return `cache:${key}`;
  }

  /**
   * Check if entry is expired
   */
  private isExpired(entry: CacheEntry): boolean {
    const age = (Date.now() - entry.timestamp) / 1000;
    return age > entry.ttl;
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const l1Size = this.l1Cache.size;

    return {
      l1: {
        ...this.stats.l1,
        hitRate: this.calculateHitRate(this.stats.l1),
        size: l1Size,
        maxSize: this.L1_MAX_SIZE,
      },
      l2: {
        ...this.stats.l2,
        hitRate: this.calculateHitRate(this.stats.l2),
      },
      overall: {
        sets: this.stats.sets,
        deletes: this.stats.deletes,
        totalHits: this.stats.l1.hits + this.stats.l2.hits,
        totalMisses: this.stats.l1.misses + this.stats.l2.misses,
        overallHitRate: this.calculateHitRate({
          hits: this.stats.l1.hits + this.stats.l2.hits,
          misses: this.stats.l1.misses + this.stats.l2.misses,
        }),
      },
    };
  }

  /**
   * Calculate hit rate
   */
  private calculateHitRate(stats: { hits: number; misses: number }): number {
    const total = stats.hits + stats.misses;
    return total > 0 ? stats.hits / total : 0;
  }

  /**
   * Clear all caches
   */
  async clear(): Promise<void> {
    try {
      // Clear L1
      this.l1Cache.clear();

      // Clear L2
      if (this.l2Client) {
        const keys = await this.l2Client.keys('cache:*');
        if (keys.length > 0) {
          await this.l2Client.del(...keys);
        }
      }

      logger.info('All caches cleared');
    } catch (error) {
      logger.error('Cache clear error', { error });
    }
  }

  /**
   * Disconnect Redis
   */
  async disconnect(): Promise<void> {
    if (this.l2Client) {
      await this.l2Client.quit();
      this.l2Client = null;
    }
  }
}

// Singleton instance
export const multiTierCache = new MultiTierCache();
