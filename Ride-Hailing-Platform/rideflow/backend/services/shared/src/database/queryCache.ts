/**
 * Query Cache
 * Application-level query caching with intelligent invalidation
 */

import { createClient, RedisClientType } from 'redis';
import { logger } from '../observability/logger';
import { createHash } from 'crypto';

interface CacheEntry<T = any> {
  data: T;
  timestamp: number;
  ttl: number;
  tags: string[];
  hitCount: number;
}

interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  hitRate: number;
  totalEntries: number;
}

interface CacheOptions {
  ttl?: number; // seconds
  tags?: string[];
  invalidateOn?: string[];
  skipCache?: boolean;
}

export class QueryCache {
  private redisClient: RedisClientType | null = null;
  private memoryCache: Map<string, CacheEntry> = new Map();
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    hitRate: 0,
    totalEntries: 0,
  };
  private readonly DEFAULT_TTL = 300; // 5 minutes
  private readonly MAX_MEMORY_ENTRIES = 1000;
  private readonly USE_REDIS = process.env.REDIS_URL !== undefined;
  private tagIndex: Map<string, Set<string>> = new Map();

  constructor() {
    if (this.USE_REDIS) {
      this.initializeRedis();
    }
  }

  /**
   * Initialize Redis connection
   */
  private async initializeRedis(): Promise<void> {
    try {
      this.redisClient = createClient({
        url: process.env.REDIS_URL,
      });

      this.redisClient.on('error', (err) => {
        logger.error('Redis cache error', { error: err });
      });

      await this.redisClient.connect();
      logger.info('Query cache connected to Redis');
    } catch (error) {
      logger.error('Failed to connect to Redis for query cache', { error });
      this.redisClient = null;
    }
  }

  /**
   * Get cached query result
   */
  async get<T>(key: string): Promise<T | null> {
    const cacheKey = this.generateCacheKey(key);

    try {
      // Try L1 (memory) cache first
      const memoryEntry = this.memoryCache.get(cacheKey);
      if (memoryEntry && !this.isExpired(memoryEntry)) {
        memoryEntry.hitCount++;
        this.stats.hits++;
        this.updateHitRate();
        return memoryEntry.data as T;
      }

      // Try L2 (Redis) cache
      if (this.redisClient && this.USE_REDIS) {
        const redisData = await this.redisClient.get(cacheKey);
        if (redisData) {
          const entry: CacheEntry<T> = JSON.parse(redisData);

          if (!this.isExpired(entry)) {
            entry.hitCount++;

            // Promote to L1 cache
            this.setMemoryCache(cacheKey, entry);

            // Update Redis with new hit count
            await this.redisClient.set(cacheKey, JSON.stringify(entry), {
              EX: entry.ttl,
            });

            this.stats.hits++;
            this.updateHitRate();
            return entry.data;
          }
        }
      }

      this.stats.misses++;
      this.updateHitRate();
      return null;
    } catch (error) {
      logger.error('Cache get error', { error, key: cacheKey });
      this.stats.misses++;
      return null;
    }
  }

  /**
   * Set query result in cache
   */
  async set<T>(
    key: string,
    data: T,
    options: CacheOptions = {}
  ): Promise<void> {
    const cacheKey = this.generateCacheKey(key);
    const ttl = options.ttl || this.DEFAULT_TTL;
    const tags = options.tags || [];

    const entry: CacheEntry<T> = {
      data,
      timestamp: Date.now(),
      ttl,
      tags,
      hitCount: 0,
    };

    try {
      // Set in L1 (memory) cache
      this.setMemoryCache(cacheKey, entry);

      // Index tags
      this.indexTags(cacheKey, tags);

      // Set in L2 (Redis) cache
      if (this.redisClient && this.USE_REDIS) {
        await this.redisClient.set(cacheKey, JSON.stringify(entry), {
          EX: ttl,
        });

        // Store tag mappings in Redis
        for (const tag of tags) {
          await this.redisClient.sAdd(`tag:${tag}`, cacheKey);
          await this.redisClient.expire(`tag:${tag}`, ttl);
        }
      }

      this.stats.sets++;
      this.stats.totalEntries = this.memoryCache.size;
    } catch (error) {
      logger.error('Cache set error', { error, key: cacheKey });
    }
  }

  /**
   * Delete cached entry
   */
  async delete(key: string): Promise<void> {
    const cacheKey = this.generateCacheKey(key);

    try {
      // Remove from L1 cache
      const entry = this.memoryCache.get(cacheKey);
      if (entry) {
        this.removeFromTagIndex(cacheKey, entry.tags);
      }
      this.memoryCache.delete(cacheKey);

      // Remove from L2 cache
      if (this.redisClient && this.USE_REDIS) {
        await this.redisClient.del(cacheKey);
      }

      this.stats.deletes++;
      this.stats.totalEntries = this.memoryCache.size;
    } catch (error) {
      logger.error('Cache delete error', { error, key: cacheKey });
    }
  }

  /**
   * Invalidate by tag
   */
  async invalidateByTag(tag: string): Promise<void> {
    try {
      // Invalidate from L1 cache
      const keys = this.tagIndex.get(tag);
      if (keys) {
        for (const key of keys) {
          this.memoryCache.delete(key);
        }
        this.tagIndex.delete(tag);
      }

      // Invalidate from L2 cache
      if (this.redisClient && this.USE_REDIS) {
        const redisKeys = await this.redisClient.sMembers(`tag:${tag}`);
        if (redisKeys.length > 0) {
          await this.redisClient.del(...redisKeys);
          await this.redisClient.del(`tag:${tag}`);
        }
      }

      this.stats.totalEntries = this.memoryCache.size;
      logger.info('Cache invalidated by tag', { tag, keysInvalidated: keys?.size || 0 });
    } catch (error) {
      logger.error('Cache invalidation error', { error, tag });
    }
  }

  /**
   * Invalidate by pattern
   */
  async invalidateByPattern(pattern: string): Promise<void> {
    try {
      const regex = new RegExp(pattern);

      // Invalidate from L1 cache
      const keysToDelete: string[] = [];
      for (const [key, entry] of this.memoryCache.entries()) {
        if (regex.test(key)) {
          keysToDelete.push(key);
          this.removeFromTagIndex(key, entry.tags);
        }
      }
      keysToDelete.forEach(key => this.memoryCache.delete(key));

      // Invalidate from L2 cache
      if (this.redisClient && this.USE_REDIS) {
        const keys = await this.redisClient.keys(`cache:*`);
        const matchingKeys = keys.filter(key => regex.test(key));
        if (matchingKeys.length > 0) {
          await this.redisClient.del(...matchingKeys);
        }
      }

      this.stats.totalEntries = this.memoryCache.size;
      logger.info('Cache invalidated by pattern', {
        pattern,
        keysInvalidated: keysToDelete.length,
      });
    } catch (error) {
      logger.error('Cache pattern invalidation error', { error, pattern });
    }
  }

  /**
   * Wrap query with caching
   */
  async wrap<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheOptions = {}
  ): Promise<T> {
    if (options.skipCache) {
      return fetcher();
    }

    // Try to get from cache
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    // Execute query
    const result = await fetcher();

    // Store in cache
    await this.set(key, result, options);

    return result;
  }

  /**
   * Generate cache key with hash
   */
  private generateCacheKey(key: string): string {
    const hash = createHash('md5').update(key).digest('hex');
    return `cache:query:${hash}`;
  }

  /**
   * Check if cache entry is expired
   */
  private isExpired(entry: CacheEntry): boolean {
    const age = (Date.now() - entry.timestamp) / 1000; // seconds
    return age > entry.ttl;
  }

  /**
   * Set entry in memory cache with LRU eviction
   */
  private setMemoryCache(key: string, entry: CacheEntry): void {
    // Evict if at capacity
    if (this.memoryCache.size >= this.MAX_MEMORY_ENTRIES) {
      this.evictLRU();
    }

    this.memoryCache.set(key, entry);
  }

  /**
   * Evict least recently used entries
   */
  private evictLRU(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    let lowestHitCount = Infinity;

    for (const [key, entry] of this.memoryCache.entries()) {
      // Prioritize eviction based on hit count and age
      const score = entry.hitCount / ((Date.now() - entry.timestamp) / 1000);

      if (score < lowestHitCount) {
        lowestHitCount = score;
        oldestKey = key;
        oldestTime = entry.timestamp;
      } else if (score === lowestHitCount && entry.timestamp < oldestTime) {
        oldestKey = key;
        oldestTime = entry.timestamp;
      }
    }

    if (oldestKey) {
      const entry = this.memoryCache.get(oldestKey);
      if (entry) {
        this.removeFromTagIndex(oldestKey, entry.tags);
      }
      this.memoryCache.delete(oldestKey);
    }
  }

  /**
   * Index cache entry by tags
   */
  private indexTags(key: string, tags: string[]): void {
    for (const tag of tags) {
      if (!this.tagIndex.has(tag)) {
        this.tagIndex.set(tag, new Set());
      }
      this.tagIndex.get(tag)!.add(key);
    }
  }

  /**
   * Remove key from tag index
   */
  private removeFromTagIndex(key: string, tags: string[]): void {
    for (const tag of tags) {
      const keys = this.tagIndex.get(tag);
      if (keys) {
        keys.delete(key);
        if (keys.size === 0) {
          this.tagIndex.delete(tag);
        }
      }
    }
  }

  /**
   * Update hit rate
   */
  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    return {
      ...this.stats,
      totalEntries: this.memoryCache.size,
    };
  }

  /**
   * Get top cached queries by hit count
   */
  getTopQueries(limit = 10): Array<{
    key: string;
    hitCount: number;
    age: number;
  }> {
    const entries = Array.from(this.memoryCache.entries())
      .map(([key, entry]) => ({
        key,
        hitCount: entry.hitCount,
        age: (Date.now() - entry.timestamp) / 1000,
      }))
      .sort((a, b) => b.hitCount - a.hitCount)
      .slice(0, limit);

    return entries;
  }

  /**
   * Clear all cache
   */
  async clear(): Promise<void> {
    try {
      // Clear L1 cache
      this.memoryCache.clear();
      this.tagIndex.clear();

      // Clear L2 cache
      if (this.redisClient && this.USE_REDIS) {
        const keys = await this.redisClient.keys('cache:*');
        if (keys.length > 0) {
          await this.redisClient.del(...keys);
        }
      }

      this.stats = {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0,
        hitRate: 0,
        totalEntries: 0,
      };

      logger.info('Cache cleared');
    } catch (error) {
      logger.error('Cache clear error', { error });
    }
  }

  /**
   * Cleanup expired entries
   */
  async cleanup(): Promise<void> {
    try {
      const keysToDelete: string[] = [];

      for (const [key, entry] of this.memoryCache.entries()) {
        if (this.isExpired(entry)) {
          keysToDelete.push(key);
          this.removeFromTagIndex(key, entry.tags);
        }
      }

      keysToDelete.forEach(key => this.memoryCache.delete(key));

      this.stats.totalEntries = this.memoryCache.size;

      if (keysToDelete.length > 0) {
        logger.info('Cache cleanup completed', {
          entriesRemoved: keysToDelete.length,
        });
      }
    } catch (error) {
      logger.error('Cache cleanup error', { error });
    }
  }

  /**
   * Disconnect Redis
   */
  async disconnect(): Promise<void> {
    if (this.redisClient) {
      await this.redisClient.quit();
      this.redisClient = null;
    }
  }
}

// Singleton instance
export const queryCache = new QueryCache();

// Cleanup expired entries every 5 minutes
setInterval(() => {
  queryCache.cleanup().catch(err => {
    logger.error('Cache cleanup interval error', { error: err });
  });
}, 5 * 60 * 1000);
