/**
 * DataLoader Implementation
 * Batches and caches database queries to prevent N+1 problems
 */

import DataLoader from 'dataloader';
import { logger } from '../observability/logger';

interface DataLoaderOptions {
  cache?: boolean;
  batchScheduleFn?: (callback: () => void) => void;
  maxBatchSize?: number;
}

/**
 * Generic DataLoader factory
 */
export function createDataLoader<K, V>(
  batchLoadFn: (keys: readonly K[]) => Promise<V[]>,
  options: DataLoaderOptions = {}
): DataLoader<K, V> {
  return new DataLoader<K, V>(
    async (keys) => {
      const startTime = Date.now();

      try {
        const results = await batchLoadFn(keys);
        const duration = Date.now() - startTime;

        logger.debug('DataLoader batch executed', {
          keysCount: keys.length,
          duration,
        });

        return results;
      } catch (error) {
        logger.error('DataLoader batch failed', {
          error,
          keysCount: keys.length,
        });
        throw error;
      }
    },
    {
      cache: options.cache !== false,
      maxBatchSize: options.maxBatchSize || 100,
      ...options,
    }
  );
}

/**
 * DataLoader Registry
 * Manages DataLoader instances per request/context
 */
export class DataLoaderRegistry {
  private loaders: Map<string, DataLoader<any, any>> = new Map();

  /**
   * Get or create a DataLoader
   */
  getLoader<K, V>(
    key: string,
    batchLoadFn: (keys: readonly K[]) => Promise<V[]>,
    options?: DataLoaderOptions
  ): DataLoader<K, V> {
    if (!this.loaders.has(key)) {
      this.loaders.set(key, createDataLoader(batchLoadFn, options));
    }

    return this.loaders.get(key)!;
  }

  /**
   * Clear all loaders (call at end of request)
   */
  clearAll(): void {
    for (const loader of this.loaders.values()) {
      loader.clearAll();
    }
    this.loaders.clear();
  }

  /**
   * Prime a loader with data
   */
  prime<K, V>(key: string, id: K, value: V): void {
    const loader = this.loaders.get(key);
    if (loader) {
      loader.prime(id, value);
    }
  }

  /**
   * Get loader statistics
   */
  getStats(): {
    loaderCount: number;
    loaderKeys: string[];
  } {
    return {
      loaderCount: this.loaders.size,
      loaderKeys: Array.from(this.loaders.keys()),
    };
  }
}

/**
 * Common DataLoader factories for Prisma models
 */
export class PrismaDataLoaders {
  constructor(private prisma: any) {}

  /**
   * Create user loader
   */
  createUserLoader(): DataLoader<string, any> {
    return createDataLoader(async (ids) => {
      const users = await this.prisma.user.findMany({
        where: { id: { in: ids as string[] } },
      });

      const userMap = new Map(users.map((u: any) => [u.id, u]));
      return ids.map(id => userMap.get(id) || null);
    });
  }

  /**
   * Create driver loader
   */
  createDriverLoader(): DataLoader<string, any> {
    return createDataLoader(async (ids) => {
      const drivers = await this.prisma.driver.findMany({
        where: { id: { in: ids as string[] } },
      });

      const driverMap = new Map(drivers.map((d: any) => [d.id, d]));
      return ids.map(id => driverMap.get(id) || null);
    });
  }

  /**
   * Create ride loader
   */
  createRideLoader(): DataLoader<string, any> {
    return createDataLoader(async (ids) => {
      const rides = await this.prisma.ride.findMany({
        where: { id: { in: ids as string[] } },
      });

      const rideMap = new Map(rides.map((r: any) => [r.id, r]));
      return ids.map(id => rideMap.get(id) || null);
    });
  }

  /**
   * Create payment loader
   */
  createPaymentLoader(): DataLoader<string, any> {
    return createDataLoader(async (ids) => {
      const payments = await this.prisma.payment.findMany({
        where: { id: { in: ids as string[] } },
      });

      const paymentMap = new Map(payments.map((p: any) => [p.id, p]));
      return ids.map(id => paymentMap.get(id) || null);
    });
  }

  /**
   * Create rides by rider ID loader
   */
  createRidesByRiderLoader(): DataLoader<string, any[]> {
    return createDataLoader(async (riderIds) => {
      const rides = await this.prisma.ride.findMany({
        where: { riderId: { in: riderIds as string[] } },
        orderBy: { createdAt: 'desc' },
      });

      const ridesByRider = new Map<string, any[]>();
      for (const ride of rides) {
        if (!ridesByRider.has(ride.riderId)) {
          ridesByRider.set(ride.riderId, []);
        }
        ridesByRider.get(ride.riderId)!.push(ride);
      }

      return riderIds.map(id => ridesByRider.get(id) || []);
    });
  }

  /**
   * Create rides by driver ID loader
   */
  createRidesByDriverLoader(): DataLoader<string, any[]> {
    return createDataLoader(async (driverIds) => {
      const rides = await this.prisma.ride.findMany({
        where: { driverId: { in: driverIds as string[] } },
        orderBy: { createdAt: 'desc' },
      });

      const ridesByDriver = new Map<string, any[]>();
      for (const ride of rides) {
        if (ride.driverId) {
          if (!ridesByDriver.has(ride.driverId)) {
            ridesByDriver.set(ride.driverId, []);
          }
          ridesByDriver.get(ride.driverId)!.push(ride);
        }
      }

      return driverIds.map(id => ridesByDriver.get(id) || []);
    });
  }

  /**
   * Create payments by ride ID loader
   */
  createPaymentsByRideLoader(): DataLoader<string, any> {
    return createDataLoader(async (rideIds) => {
      const payments = await this.prisma.payment.findMany({
        where: { rideId: { in: rideIds as string[] } },
      });

      const paymentMap = new Map(payments.map((p: any) => [p.rideId, p]));
      return rideIds.map(id => paymentMap.get(id) || null);
    });
  }

  /**
   * Create driver by user ID loader
   */
  createDriverByUserIdLoader(): DataLoader<string, any> {
    return createDataLoader(async (userIds) => {
      const drivers = await this.prisma.driver.findMany({
        where: { userId: { in: userIds as string[] } },
      });

      const driverMap = new Map(drivers.map((d: any) => [d.userId, d]));
      return userIds.map(id => driverMap.get(id) || null);
    });
  }

  /**
   * Create all loaders registry
   */
  createAllLoaders(): DataLoaderRegistry {
    const registry = new DataLoaderRegistry();

    // Register all standard loaders
    registry.getLoader('user', async (ids) => {
      const users = await this.prisma.user.findMany({
        where: { id: { in: ids as string[] } },
      });
      const userMap = new Map(users.map((u: any) => [u.id, u]));
      return ids.map(id => userMap.get(id) || null);
    });

    registry.getLoader('driver', async (ids) => {
      const drivers = await this.prisma.driver.findMany({
        where: { id: { in: ids as string[] } },
      });
      const driverMap = new Map(drivers.map((d: any) => [d.id, d]));
      return ids.map(id => driverMap.get(id) || null);
    });

    registry.getLoader('ride', async (ids) => {
      const rides = await this.prisma.ride.findMany({
        where: { id: { in: ids as string[] } },
      });
      const rideMap = new Map(rides.map((r: any) => [r.id, r]));
      return ids.map(id => rideMap.get(id) || null);
    });

    registry.getLoader('payment', async (ids) => {
      const payments = await this.prisma.payment.findMany({
        where: { id: { in: ids as string[] } },
      });
      const paymentMap = new Map(payments.map((p: any) => [p.id, p]));
      return ids.map(id => paymentMap.get(id) || null);
    });

    return registry;
  }
}

/**
 * Request-scoped DataLoader context
 */
export function createDataLoaderContext(prisma: any): {
  loaders: DataLoaderRegistry;
  cleanup: () => void;
} {
  const prismaLoaders = new PrismaDataLoaders(prisma);
  const loaders = prismaLoaders.createAllLoaders();

  return {
    loaders,
    cleanup: () => loaders.clearAll(),
  };
}

/**
 * Express middleware to attach DataLoaders to request
 */
export function dataLoaderMiddleware(prisma: any) {
  return (req: any, res: any, next: any) => {
    const context = createDataLoaderContext(prisma);
    req.loaders = context.loaders;

    // Cleanup after request
    res.on('finish', () => {
      context.cleanup();
    });

    next();
  };
}
