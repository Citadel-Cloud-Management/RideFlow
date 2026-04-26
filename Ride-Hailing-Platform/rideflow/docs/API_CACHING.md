# API Response Caching - RideFlow Platform

## Overview

RideFlow's API caching system is designed to improve performance, reduce database load, and provide faster response times for frequently accessed data. The system uses Redis as the caching layer and supports intelligent cache invalidation, CDN integration, and per-endpoint cache configuration.

## Architecture

### Components

1. **ResponseCache** - Middleware for caching API responses
2. **CacheInvalidationService** - Event-driven cache invalidation
3. **CacheHeaders** - CDN-compatible cache header management
4. **CacheConfig** - Per-endpoint caching rules

### Data Flow

```
Client Request → API Gateway → Cache Check → Cache Hit/Miss
                                    ↓                ↓
                              Return Cached    Process Request
                                                     ↓
                                                Cache Result
                                                     ↓
                                              Return Response
```

## Caching Strategy

### Cache Layers

1. **CDN Layer** (CloudFront/Cloudflare)
   - Static assets: 1 year
   - Public API responses: 1-5 minutes
   - Edge caching for global distribution

2. **Application Layer** (Redis)
   - Dynamic API responses: 30 seconds - 1 hour
   - User-specific data: 1 minute
   - Real-time data: No caching

3. **Browser Layer**
   - Static resources: 1 year
   - API responses: Based on Cache-Control headers

### Cache Key Generation

Cache keys are generated using:
- HTTP method (GET, POST, etc.)
- Request URL (full path with query parameters)
- Vary-by headers (Authorization, Accept-Encoding, etc.)
- User ID (for personalized responses)

Example cache key:
```
api:cache:e5f8a7b2c1d4e9f3a6b8c2d1e4f7a9b3
```

## Configuration

### TTL Recommendations by Endpoint Type

| Endpoint Type | TTL | Stale-While-Revalidate | Reasoning |
|---------------|-----|------------------------|-----------|
| Static Data (Vehicle Types) | 1 hour | 6 hours | Rarely changes |
| Pricing Estimates | 5 minutes | 15 minutes | Changes periodically |
| User Profiles | 1 minute | 5 minutes | Updated occasionally |
| Driver Locations | 30 seconds | 2 minutes | Frequently updated |
| Popular Locations | 1 hour | 6 hours | Stable data |
| Promo Codes | 5 minutes | 15 minutes | Moderate changes |
| Active Rides | No cache | - | Real-time data |
| Payment Status | No cache | - | Critical data |

### Endpoint Cache Configuration

Edit `backend/services/shared/src/cache/cacheConfig.ts`:

```typescript
export const apiCacheConfig: EndpointCacheConfig[] = [
  {
    path: '/api/v1/pricing/estimate',
    method: 'GET',
    ttl: 300, // 5 minutes
    varyBy: ['Authorization'],
  },
  // Add more configurations...
];
```

### Environment Variables

```env
# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your-password
REDIS_DB=0

# Cache Settings
CACHE_DEFAULT_TTL=60
CACHE_KEY_PREFIX=api:cache:
CACHE_ENABLED=true

# CDN Settings
CDN_ENABLED=true
CDN_DOMAIN=cdn.rideflow.com
```

## Usage

### Basic Middleware Usage

```typescript
import { ResponseCache } from '@rideflow/shared/cache';

const cache = new ResponseCache({
  redis,
  defaultTTL: 60,
  keyPrefix: 'api:cache:',
});

// Apply to specific routes
router.get('/api/v1/pricing/estimate',
  cache.middleware({ ttl: 300, varyBy: ['Authorization'] }),
  pricingController.getEstimate
);
```

### Cache Decorator for Service Methods

```typescript
import { Cached } from '@rideflow/shared/cache';

class PricingService {
  redis: Redis;

  @Cached({ ttl: 300 })
  async getVehicleTypes(): Promise<VehicleType[]> {
    // Method result will be cached for 5 minutes
    return await this.db.vehicleTypes.findMany();
  }
}
```

### Setting Cache Headers

```typescript
import { setCacheHeaders, CachePresets } from '@rideflow/shared/cache/cacheHeaders';

// Use preset
app.get('/api/v1/public/data', (req, res) => {
  setCacheHeaders(res, CachePresets.api);
  res.json({ data: 'public data' });
});

// Custom headers
app.get('/api/v1/user/profile', (req, res) => {
  setCacheHeaders(res, {
    private: true,
    maxAge: 60,
    staleWhileRevalidate: 300,
    varyBy: ['Authorization'],
  });
  res.json({ profile: userProfile });
});
```

### Manual Cache Operations

```typescript
// Invalidate specific pattern
await cache.invalidate('*pricing*');

// Invalidate user-specific cache
await cache.invalidateUser(userId);

// Warm cache with pre-computed data
await cache.warm('popular-locations', locations, 3600);
```

## Cache Invalidation Patterns

### Event-Driven Invalidation

The system uses Redis pub/sub for distributed cache invalidation:

```typescript
import { CacheInvalidationService } from '@rideflow/shared/cache';

const invalidation = new CacheInvalidationService(redis);

// Publish invalidation event
await invalidation.publish('user.updated', { userId: '12345' });
await invalidation.publish('pricing.updated', {});
await invalidation.publish('ride.created', { rideId: '67890' });
```

### Invalidation Rules

Default rules are configured in `CacheInvalidationService`:

| Event | Pattern | Description |
|-------|---------|-------------|
| `user.updated` | `cache:*user:$userId*` | Invalidate user-specific cache |
| `user.deleted` | `cache:*user:$userId*` | Remove deleted user's cache |
| `ride.created` | `cache:*rides*` | Invalidate ride listings |
| `ride.updated` | `cache:*ride:$rideId*` | Invalidate specific ride |
| `driver.statusChanged` | `cache:*driver:$driverId*`, `cache:*matching*` | Update driver availability |
| `pricing.updated` | `cache:*pricing*`, `cache:*fare*` | Refresh pricing data |

### Custom Invalidation Rules

```typescript
// Add custom rule
invalidation.addRule('promo.activated', [
  'cache:*promo*',
  'cache:*pricing*'
]);

// Listen to invalidation events
invalidation.on('invalidated', ({ pattern, count }) => {
  console.log(`Invalidated ${count} keys matching ${pattern}`);
});
```

## CDN Integration

### CloudFront Configuration

1. **Origin Settings**
   - Origin: API Gateway endpoint
   - Protocol: HTTPS only
   - Custom headers: Forward Authorization

2. **Cache Behavior**
   - Viewer Protocol Policy: Redirect HTTP to HTTPS
   - Allowed HTTP Methods: GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE
   - Cache Based on Selected Request Headers: Whitelist
   - Whitelist Headers: Authorization, Accept-Encoding, CloudFront-Viewer-Country

3. **Cache Policy**
   - Minimum TTL: 0
   - Maximum TTL: 31536000 (1 year)
   - Default TTL: 0 (honor origin Cache-Control)
   - Cache key parameters: Query strings (all), Headers (whitelist), Cookies (none)

### Cache-Control Headers for CDN

```typescript
// Public cacheable responses
setCacheHeaders(res, {
  public: true,
  maxAge: 60,           // Browser cache: 1 minute
  sMaxAge: 300,         // CDN cache: 5 minutes
  staleWhileRevalidate: 600,
});

// Private user-specific responses
setCacheHeaders(res, {
  private: true,
  maxAge: 60,
  varyBy: ['Authorization'],
});

// No caching for sensitive data
setCacheHeaders(res, {
  noStore: true,
});
```

## Monitoring Cache Performance

### Key Metrics

1. **Cache Hit Rate**
   ```
   Hit Rate = (Cache Hits / Total Requests) * 100
   ```
   - Target: >80% for cacheable endpoints

2. **Cache Miss Rate**
   - Indicates cache effectiveness
   - High miss rate may indicate incorrect TTL or invalidation issues

3. **Average Response Time**
   - Cache Hit: <10ms
   - Cache Miss: 50-200ms

### Monitoring Implementation

```typescript
// Add cache metrics middleware
app.use((req, res, next) => {
  const cacheStatus = res.get('X-Cache');

  if (cacheStatus) {
    metrics.increment(`cache.${cacheStatus.toLowerCase()}`, {
      endpoint: req.path,
      method: req.method,
    });
  }

  next();
});
```

### Redis Monitoring

```bash
# Check cache memory usage
redis-cli INFO memory

# Monitor cache hit/miss
redis-cli INFO stats | grep hits

# Check number of cached keys
redis-cli DBSIZE

# View cache keys matching pattern
redis-cli KEYS "api:cache:*"
```

### CloudWatch Metrics (AWS)

Monitor these CloudFront metrics:
- CacheHitRate
- BytesDownloaded
- Requests
- 4xxErrorRate
- 5xxErrorRate

## Best Practices

### DO's

1. **Cache Immutable Data Aggressively**
   - Vehicle types, service areas, static content
   - TTL: 1+ hours

2. **Use Stale-While-Revalidate**
   - Serve stale content while fetching fresh data
   - Improves perceived performance

3. **Vary by Relevant Headers**
   - Authorization for user-specific data
   - Accept-Encoding for compressed responses

4. **Implement Graceful Degradation**
   - Continue serving responses if cache fails
   - Log errors but don't break the request

5. **Monitor Cache Performance**
   - Track hit rates per endpoint
   - Adjust TTLs based on usage patterns

### DON'Ts

1. **Don't Cache Sensitive Data Without Encryption**
   - Payment information
   - Authentication tokens
   - Personal health data

2. **Don't Cache Real-Time Critical Data**
   - Active ride status
   - Driver GPS coordinates
   - Payment processing status

3. **Don't Use Long TTLs for Frequently Updated Data**
   - Driver availability
   - Surge pricing
   - Real-time inventory

4. **Don't Ignore Cache Invalidation**
   - Always invalidate on data updates
   - Use event-driven invalidation

5. **Don't Cache Errors**
   - Exclude 4xx and 5xx responses
   - Only cache successful responses (2xx)

## Troubleshooting

### Cache Not Working

**Problem**: Responses always show `X-Cache: MISS`

**Solutions**:
1. Check Redis connection
   ```bash
   redis-cli PING
   ```

2. Verify cache middleware is applied
   ```typescript
   router.use(cache.middleware({ ttl: 60 }));
   ```

3. Check excluded paths/methods
   ```typescript
   excludePaths: ['/health', '/metrics']
   excludeMethods: ['POST', 'PUT', 'PATCH', 'DELETE']
   ```

4. Verify request method is GET
   - Only GET requests are cached by default

### Stale Data Being Served

**Problem**: Cached data not updating after changes

**Solutions**:
1. Verify invalidation events are published
   ```typescript
   await invalidation.publish('user.updated', { userId });
   ```

2. Check invalidation patterns match cache keys
   ```typescript
   invalidation.addRule('event.name', ['cache:*pattern*']);
   ```

3. Reduce TTL for frequently updated data
   ```typescript
   ttl: 30 // 30 seconds
   ```

4. Manually invalidate cache
   ```typescript
   await cache.invalidate('*pattern*');
   ```

### High Memory Usage

**Problem**: Redis memory consumption growing unbounded

**Solutions**:
1. Set max memory policy in Redis
   ```conf
   maxmemory 2gb
   maxmemory-policy allkeys-lru
   ```

2. Review and reduce TTLs
   - Don't cache large responses with long TTLs

3. Implement key eviction
   ```typescript
   // Clean up old keys periodically
   setInterval(async () => {
     const keys = await redis.keys('api:cache:*');
     // Analyze and remove stale keys
   }, 3600000); // Every hour
   ```

4. Monitor key count
   ```bash
   redis-cli DBSIZE
   ```

### CDN Not Caching

**Problem**: CloudFront always forwarding to origin

**Solutions**:
1. Verify Cache-Control headers
   ```typescript
   setCacheHeaders(res, {
     public: true,
     maxAge: 60,
     sMaxAge: 300,
   });
   ```

2. Check CloudFront cache behavior
   - Query strings: Include all
   - Headers: Whitelist required headers only

3. Review cache policy
   - Minimum TTL: 0
   - Honor origin Cache-Control

4. Clear CloudFront cache
   ```bash
   aws cloudfront create-invalidation \
     --distribution-id DISTRIBUTION_ID \
     --paths "/*"
   ```

## Testing Cache Implementation

### Unit Tests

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

  it('should cache GET responses', async () => {
    const middleware = cache.middleware({ ttl: 60 });

    // First request - cache miss
    await middleware(req, res, next);
    expect(res.get('X-Cache')).toBe('MISS');

    // Second request - cache hit
    await middleware(req, res, next);
    expect(res.get('X-Cache')).toBe('HIT');
  });

  it('should invalidate cache by pattern', async () => {
    await cache.warm('test-key', { data: 'test' }, 60);

    const deleted = await cache.invalidate('*test*');
    expect(deleted).toBe(1);
  });
});
```

### Integration Tests

```typescript
describe('API Caching Integration', () => {
  it('should cache pricing estimates', async () => {
    const res1 = await request(app)
      .get('/api/v1/pricing/estimate?from=A&to=B')
      .set('Authorization', `Bearer ${token}`);

    expect(res1.headers['x-cache']).toBe('MISS');

    const res2 = await request(app)
      .get('/api/v1/pricing/estimate?from=A&to=B')
      .set('Authorization', `Bearer ${token}`);

    expect(res2.headers['x-cache']).toBe('HIT');
  });
});
```

### Load Testing

```bash
# Using Apache Bench
ab -n 1000 -c 10 -H "Authorization: Bearer TOKEN" \
  https://api.rideflow.com/v1/pricing/estimate?from=A&to=B

# Using Artillery
artillery quick --count 10 --num 100 \
  https://api.rideflow.com/v1/pricing/estimate
```

## Migration Guide

### Enabling Caching for Existing Endpoints

1. **Identify Cacheable Endpoints**
   - GET requests only
   - Deterministic responses
   - Not real-time critical

2. **Add Cache Configuration**
   ```typescript
   // In cacheConfig.ts
   {
     path: '/api/v1/your-endpoint',
     method: 'GET',
     ttl: 300,
     varyBy: ['Authorization'],
   }
   ```

3. **Test Cache Behavior**
   - Verify cache hits/misses
   - Check data freshness
   - Monitor performance

4. **Implement Invalidation**
   ```typescript
   // When data changes
   await invalidation.publish('event.name', { id: '123' });
   ```

5. **Monitor and Tune**
   - Adjust TTLs based on hit rate
   - Review invalidation patterns
   - Optimize cache keys

## Additional Resources

- [Redis Best Practices](https://redis.io/topics/optimization)
- [HTTP Caching (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching)
- [CloudFront Caching](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/ConfiguringCaching.html)
- [Stale-While-Revalidate](https://web.dev/stale-while-revalidate/)

## Support

For questions or issues with caching:
- Open an issue on the RideFlow repository
- Contact the backend team
- Review monitoring dashboards for cache metrics
