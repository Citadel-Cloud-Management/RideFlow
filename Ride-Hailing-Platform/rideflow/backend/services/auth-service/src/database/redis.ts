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

// Refresh token operations
export const refreshTokenOps = {
  async storeRefreshToken(
    userId: string,
    refreshToken: string,
    ttlSeconds: number
  ): Promise<void> {
    const key = `refresh_token:${userId}:${refreshToken}`;
    await getRedis().setex(key, ttlSeconds, JSON.stringify({ createdAt: Date.now() }));
  },

  async isRefreshTokenValid(userId: string, refreshToken: string): Promise<boolean> {
    const key = `refresh_token:${userId}:${refreshToken}`;
    const exists = await getRedis().exists(key);
    return exists === 1;
  },

  async invalidateRefreshToken(userId: string, refreshToken: string): Promise<void> {
    const key = `refresh_token:${userId}:${refreshToken}`;
    await getRedis().del(key);
  },

  async invalidateAllRefreshTokens(userId: string): Promise<void> {
    const pattern = `refresh_token:${userId}:*`;
    const keys = await getRedis().keys(pattern);
    if (keys.length > 0) {
      await getRedis().del(...keys);
    }
  },
};

// Redis client wrapper for rate limiter, MFA, and other features
export const redisClient = {
  getClient: () => getRedis(),
  setex: (key: string, ttl: number, value: string) => getRedis().setex(key, ttl, value),
  set: (key: string, value: string, ...args: any[]) => getRedis().set(key, value, ...args),
  get: (key: string) => getRedis().get(key),
  del: (key: string) => getRedis().del(key),
  incr: (key: string) => getRedis().incr(key),
  expire: (key: string, seconds: number) => getRedis().expire(key, seconds),
  exists: (key: string) => getRedis().exists(key),
  ttl: (key: string) => getRedis().ttl(key),
};

// PKCE operations
export const pkceOps = {
  async storePKCEChallenge(
    state: string,
    challenge: string,
    method: 'S256' | 'plain',
    ttlSeconds: number = 600 // 10 minutes
  ): Promise<void> {
    const key = `pkce:${state}`;
    await getRedis().setex(
      key,
      ttlSeconds,
      JSON.stringify({ challenge, method, createdAt: Date.now() })
    );
  },

  async getPKCEChallenge(state: string): Promise<{
    challenge: string;
    method: 'S256' | 'plain';
    createdAt: number;
  } | null> {
    const key = `pkce:${state}`;
    const data = await getRedis().get(key);
    return data ? JSON.parse(data) : null;
  },

  async deletePKCEChallenge(state: string): Promise<void> {
    const key = `pkce:${state}`;
    await getRedis().del(key);
  },
};

// OAuth authorization code operations
export const oauthCodeOps = {
  async storeAuthCode(
    code: string,
    data: {
      userId: string;
      provider: string;
      redirectUri?: string;
      codeChallenge?: string;
      codeChallengeMethod?: 'S256' | 'plain';
    },
    ttlSeconds: number = 600 // 10 minutes
  ): Promise<void> {
    const key = `oauth:code:${code}`;
    await getRedis().setex(key, ttlSeconds, JSON.stringify({ ...data, createdAt: Date.now() }));
  },

  async getAuthCode(code: string): Promise<{
    userId: string;
    provider: string;
    redirectUri?: string;
    codeChallenge?: string;
    codeChallengeMethod?: 'S256' | 'plain';
    createdAt: number;
  } | null> {
    const key = `oauth:code:${code}`;
    const data = await getRedis().get(key);
    return data ? JSON.parse(data) : null;
  },

  async deleteAuthCode(code: string): Promise<void> {
    const key = `oauth:code:${code}`;
    await getRedis().del(key);
  },
};
