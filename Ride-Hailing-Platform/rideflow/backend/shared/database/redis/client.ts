/**
 * Redis Client Configuration for RideFlow Platform
 * Handles caching, sessions, rate limiting, real-time features, and geo operations
 */

import Redis, { RedisOptions, Cluster, ClusterOptions } from 'ioredis';

export interface RedisConfig {
  host?: string;
  port?: number;
  password?: string;
  db?: number;
  url?: string;
  cluster?: boolean;
  clusterNodes?: Array<{ host: string; port: number }>;
}

// Default configuration
const defaultConfig: RedisOptions = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD,
  db: parseInt(process.env.REDIS_DB || '0', 10),
  retryStrategy: (times: number) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
};

class RedisClient {
  private static instance: RedisClient;
  private client: Redis | Cluster | null = null;
  private subscriber: Redis | Cluster | null = null;
  private publisher: Redis | Cluster | null = null;

  private constructor() {}

  public static getInstance(): RedisClient {
    if (!RedisClient.instance) {
      RedisClient.instance = new RedisClient();
    }
    return RedisClient.instance;
  }

  public async connect(config?: RedisConfig): Promise<Redis | Cluster> {
    if (this.client) {
      return this.client;
    }

    try {
      if (config?.url) {
        this.client = new Redis(config.url, defaultConfig);
      } else if (config?.cluster && config.clusterNodes) {
        const clusterOptions: ClusterOptions = {
          redisOptions: {
            password: config.password,
          },
          scaleReads: 'slave',
        };
        this.client = new Cluster(config.clusterNodes, clusterOptions);
      } else {
        const options: RedisOptions = {
          ...defaultConfig,
          ...config,
        };
        this.client = new Redis(options);
      }

      await this.client.connect();

      this.client.on('connect', () => {
        console.log('Redis connected successfully');
      });

      this.client.on('error', (err) => {
        console.error('Redis connection error:', err);
      });

      this.client.on('ready', () => {
        console.log('Redis client ready');
      });

      return this.client;
    } catch (error) {
      console.error('Failed to connect to Redis:', error);
      throw error;
    }
  }

  public getClient(): Redis | Cluster {
    if (!this.client) {
      throw new Error('Redis client not initialized. Call connect() first.');
    }
    return this.client;
  }

  // Pub/Sub clients
  public async getSubscriber(): Promise<Redis | Cluster> {
    if (!this.subscriber) {
      this.subscriber = this.client?.duplicate() || null;
    }
    return this.subscriber!;
  }

  public async getPublisher(): Promise<Redis | Cluster> {
    if (!this.publisher) {
      this.publisher = this.client?.duplicate() || null;
    }
    return this.publisher!;
  }

  public async disconnect(): Promise<void> {
    const clients = [this.client, this.subscriber, this.publisher];
    await Promise.all(
      clients.map((client) => {
        if (client) {
          return client.quit();
        }
      })
    );
    this.client = null;
    this.subscriber = null;
    this.publisher = null;
    console.log('Redis disconnected gracefully');
  }

  public async healthCheck(): Promise<boolean> {
    try {
      if (!this.client) return false;
      const result = await this.client.ping();
      return result === 'PONG';
    } catch {
      return false;
    }
  }
}

export const redisClient = RedisClient.getInstance();

// ===================
// REDIS HELPER FUNCTIONS
// ===================

/**
 * Session Management
 */
export const sessionOps = {
  async setSession(userId: string, sessionId: string, data: object, ttl: number = 86400): Promise<void> {
    const client = redisClient.getClient();
    const key = `session:${userId}:${sessionId}`;
    await client.setex(key, ttl, JSON.stringify(data));
  },

  async getSession(userId: string, sessionId: string): Promise<object | null> {
    const client = redisClient.getClient();
    const key = `session:${userId}:${sessionId}`;
    const data = await client.get(key);
    return data ? JSON.parse(data) : null;
  },

  async deleteSession(userId: string, sessionId: string): Promise<void> {
    const client = redisClient.getClient();
    const key = `session:${userId}:${sessionId}`;
    await client.del(key);
  },

  async deleteAllUserSessions(userId: string): Promise<void> {
    const client = redisClient.getClient();
    const keys = await client.keys(`session:${userId}:*`);
    if (keys.length > 0) {
      await client.del(...keys);
    }
  },
};

/**
 * Rate Limiting
 */
export const rateLimitOps = {
  async checkLimit(
    identifier: string,
    limit: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
    const client = redisClient.getClient();
    const key = `ratelimit:${identifier}`;
    const now = Date.now();
    const windowMs = windowSeconds * 1000;

    // Use sorted set for sliding window
    await client.zremrangebyscore(key, 0, now - windowMs);
    const count = await client.zcard(key);

    if (count >= limit) {
      const oldestTimestamp = await client.zrange(key, 0, 0, 'WITHSCORES');
      const resetAt = oldestTimestamp.length > 1 ? parseInt(oldestTimestamp[1]) + windowMs : now + windowMs;
      return { allowed: false, remaining: 0, resetAt };
    }

    await client.zadd(key, now.toString(), `${now}-${Math.random()}`);
    await client.expire(key, windowSeconds);

    return { allowed: true, remaining: limit - count - 1, resetAt: now + windowMs };
  },

  async incrementCounter(key: string, ttl: number = 60): Promise<number> {
    const client = redisClient.getClient();
    const count = await client.incr(`counter:${key}`);
    if (count === 1) {
      await client.expire(`counter:${key}`, ttl);
    }
    return count;
  },
};

/**
 * Geospatial Operations (for driver locations)
 */
export const geoOps = {
  async addDriverLocation(
    driverId: string,
    longitude: number,
    latitude: number,
    vehicleType: string
  ): Promise<void> {
    const client = redisClient.getClient();
    const key = `drivers:${vehicleType}:available`;
    await client.geoadd(key, longitude, latitude, driverId);
    // Set TTL for automatic cleanup
    await client.expire(key, 300);
  },

  async removeDriverLocation(driverId: string, vehicleType: string): Promise<void> {
    const client = redisClient.getClient();
    const key = `drivers:${vehicleType}:available`;
    await client.zrem(key, driverId);
  },

  async findNearbyDrivers(
    longitude: number,
    latitude: number,
    radiusKm: number,
    vehicleType: string,
    limit: number = 20
  ): Promise<Array<{ driverId: string; distance: number; coordinates: [number, number] }>> {
    const client = redisClient.getClient();
    const key = `drivers:${vehicleType}:available`;

    const results = await client.georadius(
      key,
      longitude,
      latitude,
      radiusKm,
      'km',
      'WITHCOORD',
      'WITHDIST',
      'ASC',
      'COUNT',
      limit
    );

    return results.map((result: any) => ({
      driverId: result[0],
      distance: parseFloat(result[1]),
      coordinates: [parseFloat(result[2][0]), parseFloat(result[2][1])],
    }));
  },

  async getDriverLocation(driverId: string, vehicleType: string): Promise<[number, number] | null> {
    const client = redisClient.getClient();
    const key = `drivers:${vehicleType}:available`;
    const pos = await client.geopos(key, driverId);
    if (pos && pos[0]) {
      return [parseFloat(pos[0][0]), parseFloat(pos[0][1])];
    }
    return null;
  },
};

/**
 * Surge Pricing Cache
 */
export const surgeOps = {
  async setSurge(zoneId: string, multiplier: number, ttl: number = 300): Promise<void> {
    const client = redisClient.getClient();
    const key = `surge:${zoneId}`;
    await client.hset(key, 'multiplier', multiplier.toString(), 'updated_at', Date.now().toString());
    await client.expire(key, ttl);
  },

  async getSurge(zoneId: string): Promise<{ multiplier: number; updatedAt: number } | null> {
    const client = redisClient.getClient();
    const key = `surge:${zoneId}`;
    const data = await client.hgetall(key);
    if (data && data.multiplier) {
      return {
        multiplier: parseFloat(data.multiplier),
        updatedAt: parseInt(data.updated_at),
      };
    }
    return null;
  },

  async getAllSurges(): Promise<Map<string, number>> {
    const client = redisClient.getClient();
    const keys = await client.keys('surge:*');
    const surges = new Map<string, number>();

    for (const key of keys) {
      const data = await client.hget(key, 'multiplier');
      if (data) {
        const zoneId = key.replace('surge:', '');
        surges.set(zoneId, parseFloat(data));
      }
    }

    return surges;
  },
};

/**
 * Trip Status Cache
 */
export const tripOps = {
  async setTripStatus(tripId: string, status: object, ttl: number = 3600): Promise<void> {
    const client = redisClient.getClient();
    const key = `trip:${tripId}`;
    await client.setex(key, ttl, JSON.stringify(status));
  },

  async getTripStatus(tripId: string): Promise<object | null> {
    const client = redisClient.getClient();
    const key = `trip:${tripId}`;
    const data = await client.get(key);
    return data ? JSON.parse(data) : null;
  },

  async deleteTripStatus(tripId: string): Promise<void> {
    const client = redisClient.getClient();
    await client.del(`trip:${tripId}`);
  },
};

/**
 * Pub/Sub for real-time updates
 */
export const pubsubOps = {
  async publish(channel: string, message: object): Promise<void> {
    const publisher = await redisClient.getPublisher();
    await publisher.publish(channel, JSON.stringify(message));
  },

  async subscribe(
    channel: string,
    handler: (message: object) => void
  ): Promise<void> {
    const subscriber = await redisClient.getSubscriber();
    await subscriber.subscribe(channel);
    subscriber.on('message', (ch, message) => {
      if (ch === channel) {
        handler(JSON.parse(message));
      }
    });
  },

  async unsubscribe(channel: string): Promise<void> {
    const subscriber = await redisClient.getSubscriber();
    await subscriber.unsubscribe(channel);
  },
};

/**
 * Caching utilities
 */
export const cacheOps = {
  async get<T>(key: string): Promise<T | null> {
    const client = redisClient.getClient();
    const data = await client.get(`cache:${key}`);
    return data ? JSON.parse(data) : null;
  },

  async set(key: string, value: any, ttl: number = 3600): Promise<void> {
    const client = redisClient.getClient();
    await client.setex(`cache:${key}`, ttl, JSON.stringify(value));
  },

  async delete(key: string): Promise<void> {
    const client = redisClient.getClient();
    await client.del(`cache:${key}`);
  },

  async deletePattern(pattern: string): Promise<void> {
    const client = redisClient.getClient();
    const keys = await client.keys(`cache:${pattern}`);
    if (keys.length > 0) {
      await client.del(...keys);
    }
  },
};

// Helper function to connect from environment
export async function connectRedis(): Promise<Redis | Cluster> {
  const url = process.env.REDIS_URL;
  if (url) {
    return redisClient.connect({ url });
  }
  return redisClient.connect();
}

export default redisClient;
