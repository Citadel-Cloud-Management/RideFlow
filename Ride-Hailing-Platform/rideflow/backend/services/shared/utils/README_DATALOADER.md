# DataLoader Utility

A powerful utility for batching and caching database queries to prevent N+1 query problems.

## What is the N+1 Query Problem?

The N+1 query problem occurs when you need to load a collection and then make additional queries for each item:

```typescript
// N+1 Problem: 1 query for rides + N queries for drivers (1 per ride)
const rides = await prisma.trip.findMany(); // 1 query
for (const ride of rides) {
  const driver = await prisma.driver.findUnique({
    where: { id: ride.driver_id }
  }); // N queries!
}
// Total: 1 + N queries
```

## How DataLoader Solves This

DataLoader batches and caches requests made within a single event loop tick:

```typescript
const driverLoader = createPrismaLoader(
  async (ids: string[]) => {
    return prisma.driver.findMany({
      where: { id: { in: ids } }
    });
  },
  'id'
);

const rides = await prisma.trip.findMany(); // 1 query
const drivers = await Promise.all(
  rides.map(ride => driverLoader.load(ride.driver_id))
); // 1 batched query!
// Total: 2 queries instead of 1 + N
```

## Installation

The DataLoader utility is already available in the shared utilities:

```typescript
import { DataLoader, createPrismaLoader } from '@shared/utils/dataloader';
```

## Basic Usage

### 1. Create a DataLoader

```typescript
const userLoader = createPrismaLoader(
  async (ids: string[]) => {
    return prisma.user.findMany({
      where: { id: { in: ids } },
      include: { profile: true }
    });
  },
  'id' // The key field to match results
);
```

### 2. Load Data

```typescript
// Single load
const user = await userLoader.load('user-123');

// Multiple loads (batched automatically)
const users = await userLoader.loadMany(['user-1', 'user-2', 'user-3']);

// Loads made in parallel are batched
const [user1, user2, user3] = await Promise.all([
  userLoader.load('user-1'),
  userLoader.load('user-2'),
  userLoader.load('user-3')
]);
// All 3 loads are batched into a single database query!
```

## Advanced Usage

### Custom Batch Function

```typescript
const driverWithStatsLoader = new DataLoader<string, DriverWithStats>(
  async (driverIds: string[]) => {
    // Custom batching logic
    const drivers = await prisma.driver.findMany({
      where: { id: { in: driverIds } },
      include: {
        vehicle: true,
        earnings: {
          where: { created_at: { gte: startOfMonth } }
        }
      }
    });

    // Must return results in same order as input keys
    return driverIds.map(id =>
      drivers.find(d => d.id === id) || null
    );
  },
  {
    maxBatchSize: 100, // Maximum items per batch
    cache: true        // Enable caching (default)
  }
);
```

### Cache Management

```typescript
// Prime the cache with known values
userLoader.prime('user-123', existingUser);

// Clear a specific key
userLoader.clear('user-123');

// Clear all cached values
userLoader.clearAll();
```

### Disabling Cache

```typescript
const loader = new DataLoader(batchFn, {
  cache: false // Disable caching for this loader
});
```

### Custom Cache Implementation

```typescript
import LRU from 'lru-cache';

const cache = new LRU({ max: 500 });

const loader = new DataLoader(batchFn, {
  cacheMap: cache as any
});
```

## Real-World Examples

### Example 1: Loading Drivers for Rides

```typescript
// services/ride-service/src/loaders/driverLoader.ts
import { createPrismaLoader } from '@shared/utils/dataloader';
import { driverClient } from '../clients/driverClient';

export function createDriverLoader() {
  return new DataLoader<string, Driver>(
    async (driverIds: string[]) => {
      // Batch fetch from driver service
      const drivers = await driverClient.getDrivers(driverIds);

      // Map results back to input order
      return driverIds.map(id =>
        drivers.find(d => d.id === id) || null
      );
    }
  );
}

// Usage in service
const driverLoader = createDriverLoader();

async function getRidesWithDrivers(rideIds: string[]) {
  const rides = await prisma.trip.findMany({
    where: { id: { in: rideIds } }
  });

  // Load all drivers in a single batch
  const ridesWithDrivers = await Promise.all(
    rides.map(async ride => ({
      ...ride,
      driver: ride.driver_id
        ? await driverLoader.load(ride.driver_id)
        : null
    }))
  );

  return ridesWithDrivers;
}
```

### Example 2: Loading User Profiles

```typescript
// services/user-service/src/loaders/profileLoader.ts
import { createPrismaLoader } from '@shared/utils/dataloader';
import { prisma } from '../database/prisma';

export const profileLoader = createPrismaLoader(
  async (userIds: string[]) => {
    return prisma.profile.findMany({
      where: { userId: { in: userIds } }
    });
  },
  'userId'
);

// Usage
const profiles = await Promise.all(
  userIds.map(id => profileLoader.load(id))
);
```

### Example 3: Nested Relations

```typescript
async function getTripsWithDetails(tripIds: string[]) {
  const trips = await prisma.trip.findMany({
    where: { id: { in: tripIds } }
  });

  // Create loaders
  const riderLoader = createUserLoader();
  const driverLoader = createDriverLoader();

  // Load all relations in parallel batches
  return Promise.all(
    trips.map(async trip => ({
      ...trip,
      rider: await riderLoader.load(trip.rider_id),
      driver: trip.driver_id
        ? await driverLoader.load(trip.driver_id)
        : null
    }))
  );
}
```

### Example 4: Request-Scoped Loaders

```typescript
// middleware/loaders.ts
import { Request, Response, NextFunction } from 'express';

export interface Loaders {
  userLoader: DataLoader<string, User>;
  driverLoader: DataLoader<string, Driver>;
  profileLoader: DataLoader<string, Profile>;
}

export function createLoaders(): Loaders {
  return {
    userLoader: createUserLoader(),
    driverLoader: createDriverLoader(),
    profileLoader: createProfileLoader()
  };
}

// Attach loaders to request
export function loadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  req.loaders = createLoaders();
  next();
}

// Use in route handlers
app.get('/trips/:id/details', async (req, res) => {
  const trip = await prisma.trip.findUnique({
    where: { id: req.params.id }
  });

  const [rider, driver] = await Promise.all([
    req.loaders.userLoader.load(trip.rider_id),
    trip.driver_id
      ? req.loaders.driverLoader.load(trip.driver_id)
      : null
  ]);

  res.json({ trip, rider, driver });
});
```

## Performance Tips

### 1. Batch Size Configuration

```typescript
const loader = new DataLoader(batchFn, {
  maxBatchSize: 100 // Limit batch size for very large collections
});
```

### 2. Request-Scoped Loaders

Always create new loader instances per request to prevent caching across requests:

```typescript
// GOOD: New loaders per request
app.use((req, res, next) => {
  req.loaders = createLoaders();
  next();
});

// BAD: Shared loader across all requests
const globalLoader = createUserLoader(); // Don't do this!
```

### 3. Selective Loading

Only load what you need:

```typescript
const loader = createPrismaLoader(
  async (ids: string[]) => {
    return prisma.user.findMany({
      where: { id: { in: ids } },
      select: { // Only fetch needed fields
        id: true,
        firstName: true,
        lastName: true,
        email: true
      }
    });
  },
  'id'
);
```

### 4. Parallel vs Sequential Loading

```typescript
// GOOD: Parallel loading (batched)
const [users, drivers] = await Promise.all([
  userLoader.loadMany(userIds),
  driverLoader.loadMany(driverIds)
]);

// BAD: Sequential loading (not batched)
const users = await userLoader.loadMany(userIds);
const drivers = await driverLoader.loadMany(driverIds);
```

## Testing

```typescript
import { DataLoader } from '@shared/utils/dataloader';

describe('UserLoader', () => {
  let userLoader: DataLoader<string, User>;

  beforeEach(() => {
    userLoader = createUserLoader();
  });

  it('batches multiple loads', async () => {
    const spy = jest.spyOn(prisma.user, 'findMany');

    await Promise.all([
      userLoader.load('1'),
      userLoader.load('2'),
      userLoader.load('3')
    ]);

    // Should only call findMany once with all 3 IDs
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({
      where: { id: { in: ['1', '2', '3'] } }
    });
  });

  it('caches loaded values', async () => {
    const spy = jest.spyOn(prisma.user, 'findMany');

    await userLoader.load('1');
    await userLoader.load('1'); // Should use cache

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('clears cache', async () => {
    const spy = jest.spyOn(prisma.user, 'findMany');

    await userLoader.load('1');
    userLoader.clear('1');
    await userLoader.load('1'); // Should reload

    expect(spy).toHaveBeenCalledTimes(2);
  });
});
```

## Common Pitfalls

### 1. Not Returning Correct Order

```typescript
// WRONG: Results not in same order as input
const loader = new DataLoader(async (ids) => {
  return prisma.user.findMany({ where: { id: { in: ids } } });
  // findMany doesn't guarantee order!
});

// CORRECT: Map results to input order
const loader = new DataLoader(async (ids) => {
  const users = await prisma.user.findMany({
    where: { id: { in: ids } }
  });
  return ids.map(id => users.find(u => u.id === id) || null);
});
```

### 2. Sharing Loaders Across Requests

```typescript
// WRONG: Single loader for all requests
const userLoader = createUserLoader();
app.get('/users/:id', async (req, res) => {
  const user = await userLoader.load(req.params.id);
  // Cache persists across requests!
});

// CORRECT: Loader per request
app.use((req, res, next) => {
  req.loaders = { userLoader: createUserLoader() };
  next();
});
```

### 3. Not Handling Null Values

```typescript
// WRONG: Assumes all IDs exist
const loader = new DataLoader(async (ids) => {
  const users = await prisma.user.findMany({
    where: { id: { in: ids } }
  });
  return users; // Missing users = incorrect array length!
});

// CORRECT: Return null for missing records
const loader = new DataLoader(async (ids) => {
  const users = await prisma.user.findMany({
    where: { id: { in: ids } }
  });
  return ids.map(id => users.find(u => u.id === id) || null);
});
```

## When to Use DataLoader

### ✅ Good Use Cases

- Loading related records in loops
- GraphQL resolvers
- REST API endpoints loading multiple resources
- Microservices fetching from other services

### ❌ Don't Use When

- You only load one item (no batching benefit)
- Data changes frequently (caching causes stale data)
- You need real-time data (cache can be stale)
- Simple one-to-one relationships (use Prisma include)

## References

- [Original DataLoader (Facebook)](https://github.com/graphql/dataloader)
- [Prisma Best Practices](https://www.prisma.io/docs/guides/performance-and-optimization)
- [N+1 Query Problem](https://stackoverflow.com/questions/97197/what-is-the-n1-selects-problem)

## License

MIT
