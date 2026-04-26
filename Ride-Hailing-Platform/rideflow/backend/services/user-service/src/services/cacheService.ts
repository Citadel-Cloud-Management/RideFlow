/**
 * Redis Cache Service for User Service
 * Provides caching layer for user profiles and related data
 */

import { createClient, RedisClientType } from 'redis';
import { config } from '../config';
import { logger } from '../utils/logger';

let redisClient: RedisClientType | null = null;

/**
 * Initialize Redis connection
 */
export async function connectRedis(): Promise<RedisClientType> {
  if (redisClient && redisClient.isOpen) {
    return redisClient;
  }

  redisClient = createClient({
    url: config.redis.url,
  });

  redisClient.on('error', (err: Error) => {
    logger.error('Redis Client Error:', err);
  });

  redisClient.on('connect', () => {
    logger.info('Redis connection established');
  });

  await redisClient.connect();
  return redisClient;
}

/**
 * Get Redis client
 */
export function getRedisClient(): RedisClientType {
  if (!redisClient || !redisClient.isOpen) {
    throw new Error('Redis not connected. Call connectRedis first.');
  }
  return redisClient;
}

/**
 * Disconnect Redis
 */
export async function disconnectRedis(): Promise<void> {
  if (redisClient && redisClient.isOpen) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Redis connection closed');
  }
}

// Cache key generators
const cacheKeys = {
  userProfile: (userId: string) => `user:profile:${userId}`,
  userPreferences: (userId: string) => `user:prefs:${userId}`,
  userFavorites: (userId: string) => `user:favorites:${userId}`,
  userAddresses: (userId: string) => `user:addresses:${userId}`,
};

/**
 * Cache Service with user-specific operations
 */
export const cacheService = {
  /**
   * Get cached user profile
   */
  async getUserProfile<T>(userId: string): Promise<T | null> {
    try {
      const client = getRedisClient();
      const cached = await client.get(cacheKeys.userProfile(userId));
      if (cached) {
        logger.debug(`Cache hit: user profile ${userId}`);
        return JSON.parse(cached) as T;
      }
      logger.debug(`Cache miss: user profile ${userId}`);
      return null;
    } catch (error) {
      logger.warn('Cache get error:', error);
      return null;
    }
  },

  /**
   * Set cached user profile
   */
  async setUserProfile(userId: string, profile: object): Promise<void> {
    try {
      const client = getRedisClient();
      await client.setEx(
        cacheKeys.userProfile(userId),
        config.redis.cacheTtl.userProfile,
        JSON.stringify(profile)
      );
      logger.debug(`Cache set: user profile ${userId}`);
    } catch (error) {
      logger.warn('Cache set error:', error);
    }
  },

  /**
   * Invalidate user profile cache
   */
  async invalidateUserProfile(userId: string): Promise<void> {
    try {
      const client = getRedisClient();
      await client.del(cacheKeys.userProfile(userId));
      logger.debug(`Cache invalidated: user profile ${userId}`);
    } catch (error) {
      logger.warn('Cache invalidate error:', error);
    }
  },

  /**
   * Get cached user preferences
   */
  async getUserPreferences<T>(userId: string): Promise<T | null> {
    try {
      const client = getRedisClient();
      const cached = await client.get(cacheKeys.userPreferences(userId));
      if (cached) {
        return JSON.parse(cached) as T;
      }
      return null;
    } catch (error) {
      logger.warn('Cache get error:', error);
      return null;
    }
  },

  /**
   * Set cached user preferences
   */
  async setUserPreferences(userId: string, preferences: object): Promise<void> {
    try {
      const client = getRedisClient();
      await client.setEx(
        cacheKeys.userPreferences(userId),
        config.redis.cacheTtl.userPreferences,
        JSON.stringify(preferences)
      );
    } catch (error) {
      logger.warn('Cache set error:', error);
    }
  },

  /**
   * Invalidate user preferences cache
   */
  async invalidateUserPreferences(userId: string): Promise<void> {
    try {
      const client = getRedisClient();
      await client.del(cacheKeys.userPreferences(userId));
    } catch (error) {
      logger.warn('Cache invalidate error:', error);
    }
  },

  /**
   * Get cached user favorites
   */
  async getUserFavorites<T>(userId: string): Promise<T | null> {
    try {
      const client = getRedisClient();
      const cached = await client.get(cacheKeys.userFavorites(userId));
      if (cached) {
        return JSON.parse(cached) as T;
      }
      return null;
    } catch (error) {
      logger.warn('Cache get error:', error);
      return null;
    }
  },

  /**
   * Set cached user favorites
   */
  async setUserFavorites(userId: string, favorites: object): Promise<void> {
    try {
      const client = getRedisClient();
      await client.setEx(
        cacheKeys.userFavorites(userId),
        config.redis.cacheTtl.userFavorites,
        JSON.stringify(favorites)
      );
    } catch (error) {
      logger.warn('Cache set error:', error);
    }
  },

  /**
   * Invalidate user favorites cache
   */
  async invalidateUserFavorites(userId: string): Promise<void> {
    try {
      const client = getRedisClient();
      await client.del(cacheKeys.userFavorites(userId));
    } catch (error) {
      logger.warn('Cache invalidate error:', error);
    }
  },

  /**
   * Invalidate all caches for a user
   */
  async invalidateAllUserCaches(userId: string): Promise<void> {
    try {
      const client = getRedisClient();
      await client.del([
        cacheKeys.userProfile(userId),
        cacheKeys.userPreferences(userId),
        cacheKeys.userFavorites(userId),
        cacheKeys.userAddresses(userId),
      ]);
      logger.debug(`All caches invalidated for user ${userId}`);
    } catch (error) {
      logger.warn('Cache invalidate all error:', error);
    }
  },
};

export default cacheService;
