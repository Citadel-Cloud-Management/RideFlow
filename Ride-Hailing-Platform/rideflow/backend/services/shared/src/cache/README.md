# RideFlow Caching System

A comprehensive Redis-based caching solution for the RideFlow platform with support for response caching, cache invalidation, and CDN integration.

## Quick Start

### Installation

```bash
npm install ioredis
npm install --save-dev @types/ioredis
```

### Basic Setup

```typescript
import Redis from 'ioredis';
import { ResponseCache, CacheInvalidationService } from '@rideflow/shared/cache';

// Initialize Redis client
const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD,
});

// Create cache instance
const cache = new ResponseCache({
  redis,
  defaultTTL: 60,
  keyPrefix: 'api:cache:',
  excludePaths: ['/health', '/metrics'],
  excludeMethods: ['POST', 'PUT', 'PATCH', 'DELETE'],
});

// Create invalidation service
const invalidation = new CacheInvalidationService(redis);
```

## Usage Examples

### 1. Middleware Caching

```typescript
import { Router } from 'express';

const router = Router();

// Cache all GET requests for 5 minutes
router.get('/api/v1/pricing/estimate',
  cache.middleware({ ttl: 300, varyBy: ['Authorization'] }),
  async (req, res) => {
    const estimate = await pricingService.getEstimate(req.query);
    res.json(estimate);
  }
);

// Cache with stale-while-revalidate
router.get('/api/v1/pricing/vehicle-types',
  cache.middleware({
    ttl: 3600,
    staleWhileRevalidate: 7200
  }),
  async (req, res) => {
    const types = await vehicleService.getTypes();
    res.json(types);
  }
);
```

### 2. Decorator Caching

```typescript
import { Cached } from '@rideflow/shared/cache';

class PricingService {
  redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  @Cached({ ttl: 300 })
  async getVehicleTypes(): Promise<VehicleType[]> {
    // This method's result will be cached for 5 minutes
    return await this.db.vehicleTypes.findMany();
  }

  @Cached({ ttl: 60 })
  async getPricingRules(location: string): Promise<PricingRule[]> {
    // Cached for 1 minute
    return await this.db.pricingRules.findMany({
      where: { location }
    });
  }
}
```

### 3. Cache Headers

```typescript
import { setCacheHeaders, CachePresets } from '@rideflow/shared/cache/cacheHeaders';

// Using presets
router.get('/api/v1/public/config', (req, res) => {
  setCacheHeaders(res, CachePresets.api);
  res.json({ config });
});

// Custom cache headers
router.get('/api/v1/user/profile', (req, res) => {
  setCacheHeaders(res, {
    private: true,
    maxAge: 60,
    staleWhileRevalidate: 300,
    varyBy: ['Authorization'],
  });
  res.json({ profile });
});

// No caching for sensitive endpoints
router.get('/api/v1/payment/status', (req, res) => {
  setCacheHeaders(res, CachePresets.noCache);
  res.json({ status });
});
```

### 4. Cache Invalidation

```typescript
// Publish invalidation events
await invalidation.publish('user.updated', {
  userId: '12345'
});

await invalidation.publish('pricing.updated', {});

await invalidation.publish('ride.created', {
  rideId: '67890'
});

// Manual cache invalidation
await cache.invalidate('*pricing*');
await cache.invalidateUser('12345');

// Listen to invalidation events
invalidation.on('invalidated', ({ pattern, count }) => {
  console.log(`Cache invalidated: ${pattern} (${count} keys)`);
});
```

### 5. Cache Warming

```typescript
// Pre-populate cache with data
await cache.warm('popular-locations', popularLocations, 3600);
await cache.warm('vehicle-types', vehicleTypes, 7200);

// Scheduled cache warming
setInterval(async () => {
  const popularLocations = await locationService.getPopular();
  await cache.warm('popular-locations', popularLocations, 3600);
}, 1800000); // Every 30 minutes
```

## Complete Integration Example

```typescript
// server.ts
import express from 'express';
import Redis from 'ioredis';
import { setupCaching } from './middleware/caching';

const app = express();
const redis = new Redis(process.env.REDIS_URL);

// Setup caching middleware
const { cache, invalidation } = setupCaching(app, redis);

// Your routes
app.get('/api/v1/pricing/estimate',
  cache.middleware({ ttl: 300, varyBy: ['Authorization'] }),
  pricingController.getEstimate
);

// Service layer with cache invalidation
class UserService {
  async updateUser(userId: string, data: any) {
    const user = await this.db.users.update({
      where: { id: userId },
      data,
    });

    // Invalidate user cache
    await invalidation.publish('user.updated', { userId });

    return user;
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  await invalidation.disconnect();
  await redis.quit();
  process.exit(0);
});
```

## Cache Configuration Per Service

### Pricing Service

```typescript
const pricingCache = {
  estimate: { ttl: 300, varyBy: ['Authorization'] },
  vehicleTypes: { ttl: 3600 },
  surgePricing: { ttl: 60 },
};
```

### User Service

```typescript
const userCache = {
  profile: { ttl: 60, varyBy: ['Authorization'] },
  preferences: { ttl: 300, varyBy: ['Authorization'] },
  history: { ttl: 120, varyBy: ['Authorization'] },
};
```

### Driver Service

```typescript
const driverCache = {
  nearby: { ttl: 30, varyBy: ['Authorization'] },
  profile: { ttl: 60, varyBy: ['Authorization'] },
  availability: { ttl: 30 },
};
```

## Files

- `responseCache.ts` - Main caching middleware and decorator
- `cacheInvalidation.ts` - Event-driven cache invalidation
- `cacheHeaders.ts` - CDN-compatible cache headers
- `cacheConfig.ts` - Per-endpoint cache configuration
- `index.ts` - Public exports

## Documentation

See [API_CACHING.md](../../../../docs/API_CACHING.md) for complete documentation including:
- Architecture overview
- Caching strategies
- TTL recommendations
- Monitoring and troubleshooting
- Best practices
- CDN integration

## Testing

```typescript
import { ResponseCache } from '@rideflow/shared/cache';
import Redis from 'ioredis-mock';

describe('ResponseCache', () => {
  let cache: ResponseCache;
  let redis: Redis;

  beforeEach(() => {
    redis = new Redis();
    cache = new ResponseCache({ redis });
  });

  afterEach(async () => {
    await redis.flushall();
  });

  it('should cache responses', async () => {
    // Test implementation
  });
});
```

## Support

For issues or questions:
- Review the [API_CACHING.md](../../../../docs/API_CACHING.md) documentation
- Check Redis connection and configuration
- Monitor cache metrics in CloudWatch/Grafana
- Contact the backend team
