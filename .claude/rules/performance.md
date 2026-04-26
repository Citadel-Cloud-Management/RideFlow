# Performance Optimization

## Redis Caching Strategy

### Read-Through Cache

```typescript
async function getCachedRide(rideId: string): Promise<Ride> {
  const cacheKey = `ride:${rideId}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const ride = await rideRepo.findById(rideId);
  if (ride) {
    await redis.setex(cacheKey, 300, JSON.stringify(ride)); // 5 min TTL
  }
  return ride;
}
```

### Write-Behind (Async Write)

```typescript
async function updateDriverLocation(driverId: string, location: Location): Promise<void> {
  // Write to Redis immediately (hot path)
  await redis.geoadd('driver:locations', location.lng, location.lat, driverId);
  await redis.setex(`driver:location:${driverId}`, 60, JSON.stringify(location));

  // Queue DB write (cold path)
  await locationUpdateQueue.add({ driverId, location, timestamp: Date.now() });
}
```

### Cache Key Conventions

- Pattern: `<entity>:<id>` or `<entity>:<id>:<field>`
- Examples: `ride:abc123`, `user:def456:profile`, `driver:locations`
- TTL by data volatility: location (30s), ride status (60s), user profile (5m), config (1h)
- Invalidate on write — never serve stale data for critical state (payments, ride status)

## Prisma Query Optimization

```typescript
// BAD: N+1 query
const rides = await prisma.ride.findMany();
for (const ride of rides) {
  ride.driver = await prisma.user.findUnique({ where: { id: ride.driverId } });
}

// GOOD: Single query with select
const rides = await prisma.ride.findMany({
  select: {
    id: true,
    status: true,
    fareAmount: true,
    driver: { select: { id: true, name: true, rating: true } },
  },
  where: { status: 'IN_PROGRESS' },
  take: 20,
});
```

- Always use `select` to fetch only needed fields
- Use `include` only when the full relation is needed
- Paginate with `take`/`skip` or cursor-based pagination
- Use `findFirst` instead of `findMany` when expecting one result
- Batch operations with `createMany`, `updateMany`, `$transaction`

## Connection Pooling

```typescript
// prisma/client.ts — singleton pattern
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  datasources: { db: { url: config.databaseUrl } },
  log: config.env === 'development' ? ['query', 'warn', 'error'] : ['error'],
});

if (config.env !== 'production') globalForPrisma.prisma = prisma;
```

- PgBouncer in production with transaction pooling mode
- Connection limit matches pool size (default 10 per service instance)
- Redis connection pool via `ioredis` with `maxRetriesPerRequest: 3`

## Lazy Loading

- Lazy load heavy modules (PDF generation, image processing)
- Use dynamic imports for rarely-used service dependencies
- Code split frontend routes with `React.lazy` (see `frontend.md`)

## Bundle Analysis

- Run `vite-bundle-analyzer` on every PR that touches frontend
- Initial JS bundle max: 250KB gzipped
- Tree-shake unused exports — avoid barrel files that re-export everything
- Externalize large dependencies to CDN when possible

## Image Optimization

- Serve images via CDN (CloudFront)
- Use WebP/AVIF formats with fallback
- Responsive images with `srcset` and `sizes` attributes
- Lazy load images below the fold with `loading="lazy"`
- Max upload size: 5MB, resize server-side to standard dimensions

## Compression

```typescript
import compression from 'compression';

app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) return false;
    return compression.filter(req, res);
  },
  threshold: 1024, // Only compress responses > 1KB
}));
```

- Enable gzip compression on all text responses (JSON, HTML, CSS, JS)
- Use Brotli (`br`) when supported by client — better compression ratio
- CDN handles compression for static assets — don't double-compress
- Set `Cache-Control` headers: immutable for hashed assets, short TTL for API responses

## Database Performance

- Index foreign keys and frequently queried columns (see `database.md`)
- Monitor slow queries via Prisma logging in development
- Use `EXPLAIN ANALYZE` for complex queries
- Denormalize read-heavy data when join cost is prohibitive
- Consider materialized views for dashboard/analytics queries
