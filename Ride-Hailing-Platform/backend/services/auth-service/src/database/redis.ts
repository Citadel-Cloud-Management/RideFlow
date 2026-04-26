import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../config/logger';

let redis: Redis | null = null;

export async function connectRedis(): Promise<Redis> {
  if (redis) return redis;

  redis = new Redis(config.redis.url, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => {
      const delay = Math.min(times * 50, 2000);
      return delay;
    },
  });

  redis.on('connect', () => {
    logger.info('Redis connection established');
  });

  redis.on('error', (err) => {
    logger.error('Redis connection error:', err);
  });

  return redis;
}

export function getRedis(): Redis {
  if (!redis) {
    throw new Error('Redis not connected. Call connectRedis first.');
  }
  return redis;
}

export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    redis = null;
    logger.info('Redis connection closed');
  }
}

// Session operations
export const sessionOps = {
  async setSession(
    userId: string,
    sessionId: string,
    data: object,
    ttlSeconds: number
  ): Promise<void> {
    const key = `session:${userId}:${sessionId}`;
    await getRedis().setex(key, ttlSeconds, JSON.stringify(data));
  },

  async getSession(userId: string, sessionId: string): Promise<object | null> {
    const key = `session:${userId}:${sessionId}`;
    const data = await getRedis().get(key);
    return data ? JSON.parse(data) : null;
  },

  async deleteSession(userId: string, sessionId: string): Promise<void> {
    const key = `session:${userId}:${sessionId}`;
    await getRedis().del(key);
  },

  async deleteAllUserSessions(userId: string): Promise<void> {
    const pattern = `session:${userId}:*`;
    const keys = await getRedis().keys(pattern);
    if (keys.length > 0) {
      await getRedis().del(...keys);
    }
  },
};

// Redis client wrapper for rate limiter
export const redisClient = {
  getClient: () => getRedis(),
};
