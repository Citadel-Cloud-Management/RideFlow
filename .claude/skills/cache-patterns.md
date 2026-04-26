# Redis Caching Patterns

> Redis caching strategies for the RideFlow platform using ioredis.

## Connection Setup

```typescript
// src/cache/redis.ts
import Redis from 'ioredis';
import pino from 'pino';

const logger = pino({ name: 'redis' });

export function createRedisClient(): Redis {
  const redis = new Redis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD,
    db: Number(process.env.REDIS_DB ?? 0),
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      const delay = Math.min(times * 100, 3000);
      return delay;
    },
    enableReadyCheck: true,
    lazyConnect: true,
    ...(process.env.REDIS_TLS === 'true' && { tls: {} }),
  });

  redis.on('connect', () => logger.info('Redis connected'));
  redis.on('error', (err) => logger.error({ err }, 'Redis error'));
  redis.on('close', () => logger.warn('Redis connection closed'));

  return redis;
}
```

## Cache Client Abstraction

```typescript
// src/cache/CacheClient.ts
import Redis from 'ioredis';

export class CacheClient {
  constructor(
    private readonly redis: Redis,
    private readonly prefix: string = 'rideflow',
  ) {}

  private key(k: string): string {
    return `${this.prefix}:${k}`;
  }

  async get<T>(key: string): Promise<T | null> {
    const data = await this.redis.get(this.key(key));
    if (!data) return null;
    return JSON.parse(data) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    await this.redis.setex(this.key(key), ttlSeconds, JSON.stringify(value));
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(this.key(key));
  }

  async invalidatePattern(pattern: string): Promise<void> {
    const fullPattern = this.key(pattern);
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.redis.scan(
        cursor, 'MATCH', fullPattern, 'COUNT', 100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } while (cursor !== '0');
  }

  async getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const value = await fetcher();
    await this.set(key, value, ttlSeconds);
    return value;
  }

  async exists(key: string): Promise<boolean> {
    return (await this.redis.exists(this.key(key))) === 1;
  }

  async increment(key: string, ttlSeconds?: number): Promise<number> {
    const fullKey = this.key(key);
    const value = await this.redis.incr(fullKey);
    if (ttlSeconds && value === 1) {
      await this.redis.expire(fullKey, ttlSeconds);
    }
    return value;
  }
}
```

## Read-Through Caching

```typescript
// Pattern: Check cache first, fall through to DB on miss, populate cache.
// Used for: Individual entity lookups (user profiles, ride details)

async function findRideById(rideId: string): Promise<Ride | null> {
  const cacheKey = `ride:${rideId}`;

  return cache.getOrSet(
    cacheKey,
    async () => {
      const ride = await prisma.ride.findUnique({
        where: { id: rideId },
        include: { driver: true, rider: true },
      });
      return ride;
    },
    300, // 5 minute TTL
  );
}
```

## Write-Behind (Write-Back) Caching

```typescript
// Pattern: Write to cache immediately, flush to DB asynchronously.
// Used for: High-frequency writes (driver location updates, ride tracking)

class LocationBuffer {
  private readonly buffer: Map<string, DriverLocation> = new Map();
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly redis: Redis,
    private readonly prisma: PrismaClient,
    private readonly flushIntervalMs: number = 5000,
  ) {
    this.startFlushTimer();
  }

  async updateLocation(driverId: string, lat: number, lng: number): Promise<void> {
    const location: DriverLocation = { driverId, lat, lng, timestamp: Date.now() };

    // Write to Redis immediately (for real-time reads)
    await this.redis.geoadd('driver:locations', lng, lat, driverId);
    await this.redis.setex(
      `driver:location:${driverId}`,
      60,
      JSON.stringify(location),
    );

    // Buffer for batch DB write
    this.buffer.set(driverId, location);
  }

  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => this.flush(), this.flushIntervalMs);
  }

  private async flush(): Promise<void> {
    if (this.buffer.size === 0) return;

    const entries = Array.from(this.buffer.values());
    this.buffer.clear();

    await this.prisma.driverLocation.createMany({
      data: entries.map((loc) => ({
        driverId: loc.driverId,
        latitude: loc.lat,
        longitude: loc.lng,
        recordedAt: new Date(loc.timestamp),
      })),
      skipDuplicates: true,
    });
  }

  async shutdown(): Promise<void> {
    if (this.flushTimer) clearInterval(this.flushTimer);
    await this.flush();
  }
}
```

## Cache Invalidation Strategies

### Event-Driven Invalidation

```typescript
// Invalidate cache when data changes via events
events.on('ride.updated', async (event: { id: string }) => {
  await cache.delete(`ride:${event.id}`);
  await cache.invalidatePattern(`ride:list:*`);
});

events.on('user.updated', async (event: { id: string }) => {
  await cache.delete(`user:${event.id}`);
  await cache.delete(`user:profile:${event.id}`);
});
```

### Tag-Based Invalidation

```typescript
// Tag cache entries for group invalidation
class TaggedCache {
  constructor(private readonly redis: Redis) {}

  async setWithTags<T>(key: string, value: T, ttl: number, tags: string[]): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.setex(key, ttl, JSON.stringify(value));
    for (const tag of tags) {
      pipeline.sadd(`tag:${tag}`, key);
      pipeline.expire(`tag:${tag}`, ttl);
    }
    await pipeline.exec();
  }

  async invalidateTag(tag: string): Promise<void> {
    const keys = await this.redis.smembers(`tag:${tag}`);
    if (keys.length > 0) {
      await this.redis.del(...keys, `tag:${tag}`);
    }
  }
}

// Usage: invalidate all ride-related caches at once
await taggedCache.setWithTags(`ride:${id}`, ride, 300, ['rides', `user:${ride.riderId}`]);
await taggedCache.invalidateTag('rides'); // Clears all ride caches
```

## TTL Strategies

| Data Type | TTL | Rationale |
|-----------|-----|-----------|
| User profile | 5 min | Moderate change frequency |
| Ride details (active) | 30 sec | Frequently updated |
| Ride details (completed) | 1 hour | Immutable once completed |
| Driver location | 60 sec | Real-time data |
| Pricing/surge data | 2 min | Changes with demand |
| Static config | 15 min | Rarely changes |
| List/search results | 1 min | Aggregate data, stales quickly |
| Auth token blacklist | Match token expiry | Must persist until token expires |
| Rate limit counters | Window duration | Reset with rate limit window |

## Session Storage

```typescript
// src/auth/sessionStore.ts
import Redis from 'ioredis';

interface Session {
  userId: string;
  role: string;
  deviceId: string;
  ipAddress: string;
  userAgent: string;
  createdAt: number;
  lastActiveAt: number;
}

class SessionStore {
  constructor(
    private readonly redis: Redis,
    private readonly maxSessionsPerUser: number = 5,
    private readonly sessionTtl: number = 86400, // 24 hours
  ) {}

  async create(sessionId: string, session: Session): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.setex(`session:${sessionId}`, this.sessionTtl, JSON.stringify(session));
    pipeline.sadd(`user:sessions:${session.userId}`, sessionId);
    pipeline.expire(`user:sessions:${session.userId}`, this.sessionTtl);
    await pipeline.exec();
    await this.enforceMaxSessions(session.userId);
  }

  async get(sessionId: string): Promise<Session | null> {
    const data = await this.redis.get(`session:${sessionId}`);
    if (!data) return null;

    const session: Session = JSON.parse(data);
    const updated = { ...session, lastActiveAt: Date.now() };
    await this.redis.setex(`session:${sessionId}`, this.sessionTtl, JSON.stringify(updated));
    return updated;
  }

  async destroy(sessionId: string): Promise<void> {
    const session = await this.get(sessionId);
    if (session) {
      await this.redis.srem(`user:sessions:${session.userId}`, sessionId);
    }
    await this.redis.del(`session:${sessionId}`);
  }

  async destroyAllForUser(userId: string): Promise<void> {
    const sessionIds = await this.redis.smembers(`user:sessions:${userId}`);
    if (sessionIds.length > 0) {
      await this.redis.del(...sessionIds.map((id) => `session:${id}`));
    }
    await this.redis.del(`user:sessions:${userId}`);
  }

  private async enforceMaxSessions(userId: string): Promise<void> {
    const sessionIds = await this.redis.smembers(`user:sessions:${userId}`);
    if (sessionIds.length <= this.maxSessionsPerUser) return;

    const sessions = await Promise.all(
      sessionIds.map(async (id) => ({ id, data: await this.get(id) })),
    );

    const sorted = sessions
      .filter((s) => s.data)
      .sort((a, b) => (a.data!.lastActiveAt ?? 0) - (b.data!.lastActiveAt ?? 0));

    const toRemove = sorted.slice(0, sorted.length - this.maxSessionsPerUser);
    for (const session of toRemove) {
      await this.destroy(session.id);
    }
  }
}
```

## Rate Limiting with Redis

```typescript
// src/middleware/rateLimiter.ts
import { RateLimiterRedis } from 'rate-limiter-flexible';
import Redis from 'ioredis';

export function createRateLimiter(redis: Redis) {
  const limiter = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: 'rl',
    points: 100,        // requests
    duration: 60,        // per 60 seconds
    blockDuration: 120,  // block for 2 min if exceeded
  });

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = req.user?.id ?? req.ip;
      const result = await limiter.consume(key);

      res.setHeader('X-RateLimit-Limit', 100);
      res.setHeader('X-RateLimit-Remaining', result.remainingPoints);
      res.setHeader('X-RateLimit-Reset', new Date(Date.now() + result.msBeforeNext).toISOString());

      next();
    } catch (rateLimiterRes) {
      res.setHeader('Retry-After', Math.ceil((rateLimiterRes as any).msBeforeNext / 1000));
      res.status(429).json({
        success: false,
        data: null,
        error: 'Too many requests',
      });
    }
  };
}
```
