/**
 * DataLoader implementation for batching and caching database queries
 *
 * ⚠️  CRITICAL SECURITY REQUIREMENT: REQUEST-SCOPED INSTANCES ONLY ⚠️
 *
 * DataLoader instances MUST be created per-request and NEVER shared across requests.
 * Failure to do so will cause SERIOUS SECURITY VULNERABILITIES:
 * - Data leakage between different users
 * - Cross-request cache pollution
 * - Unauthorized access to cached data
 * - Privacy violations and potential data breaches
 *
 * This utility helps prevent N+1 query problems by:
 * 1. Batching multiple requests into a single query
 * 2. Caching results within a request context (NOT across requests!)
 * 3. Deduplicating identical requests
 *
 * ❌ WRONG - SECURITY VULNERABILITY (Singleton/Shared Instance):
 * ```typescript
 * // DO NOT DO THIS - This creates a shared instance across all requests!
 * const sharedUserLoader = new DataLoader<string, User>(async (ids) => {
 *   const users = await prisma.user.findMany({
 *     where: { id: { in: ids } }
 *   });
 *   return ids.map(id => users.find(u => u.id === id) || null);
 * });
 *
 * app.get('/user/:id', async (req, res) => {
 *   // DANGER: Cache is shared between all users!
 *   const user = await sharedUserLoader.load(req.params.id);
 *   res.json(user);
 * });
 * ```
 *
 * ✅ CORRECT - Request-Scoped Pattern (New Instance Per Request):
 * ```typescript
 * // Option 1: Create loaders in middleware
 * app.use((req, res, next) => {
 *   req.loaders = {
 *     userLoader: new DataLoader<string, User>(async (ids) => {
 *       const users = await prisma.user.findMany({
 *         where: { id: { in: ids } }
 *       });
 *       return ids.map(id => users.find(u => u.id === id) || null);
 *     }),
 *     driverLoader: new DataLoader<string, Driver>(async (ids) => {
 *       const drivers = await prisma.driver.findMany({
 *         where: { id: { in: ids } }
 *       });
 *       return ids.map(id => drivers.find(d => d.id === id) || null);
 *     })
 *   };
 *   next();
 * });
 *
 * app.get('/user/:id', async (req, res) => {
 *   // Safe: Each request has its own loader with isolated cache
 *   const user = await req.loaders.userLoader.load(req.params.id);
 *   res.json(user);
 * });
 *
 * // Option 2: Use factory function (see createRequestScopedLoaders below)
 * app.use((req, res, next) => {
 *   req.loaders = createRequestScopedLoaders(prisma);
 *   next();
 * });
 * ```
 *
 * Example Express middleware for request-scoped loaders:
 * ```typescript
 * class RequestLoaders {
 *   userLoader: DataLoader<string, User>;
 *   driverLoader: DataLoader<string, Driver>;
 *   tripLoader: DataLoader<string, Trip>;
 *
 *   constructor(prisma: PrismaClient) {
 *     this.userLoader = createPrismaLoader(
 *       async (ids: string[]) => prisma.user.findMany({
 *         where: { id: { in: ids } },
 *         include: { profile: true }
 *       }),
 *       'id'
 *     );
 *
 *     this.driverLoader = createPrismaLoader(
 *       async (ids: string[]) => prisma.driver.findMany({
 *         where: { id: { in: ids } },
 *         include: { vehicle: true }
 *       }),
 *       'id'
 *     );
 *
 *     this.tripLoader = createPrismaLoader(
 *       async (ids: string[]) => prisma.trip.findMany({
 *         where: { id: { in: ids } }
 *       }),
 *       'id'
 *     );
 *   }
 * }
 *
 * app.use((req, res, next) => {
 *   req.loaders = new RequestLoaders(prisma);
 *   next();
 * });
 * ```
 *
 * Basic usage within a request:
 * ```typescript
 * // These will be batched into a single query
 * const user1 = await req.loaders.userLoader.load('id1');
 * const user2 = await req.loaders.userLoader.load('id2');
 * const user3 = await req.loaders.userLoader.load('id3');
 * ```
 */

export interface DataLoaderOptions {
  /**
   * Maximum batch size. If more items are queued, they'll be split into multiple batches.
   * Default: 100
   */
  maxBatchSize?: number;

  /**
   * Maximum time to wait before executing a batch (in milliseconds)
   * Default: 1ms
   */
  batchScheduleFn?: (callback: () => void) => void;

  /**
   * Cache results for subsequent loads of the same key
   * Default: true
   */
  cache?: boolean;

  /**
   * Custom cache implementation
   */
  cacheMap?: Map<any, Promise<any>>;
}

export class DataLoader<K, V> {
  private batchLoadFn: (keys: K[]) => Promise<(V | null)[]>;
  private options: Required<DataLoaderOptions>;
  private cache: Map<K, Promise<V | null>>;
  private queue: Array<{
    key: K;
    resolve: (value: V | null) => void;
    reject: (error: Error) => void;
  }> = [];
  private batchScheduled = false;

  /**
   * Creates a new DataLoader instance
   *
   * ⚠️  SECURITY WARNING: This instance MUST be created per-request!
   * Do NOT create a singleton or shared instance. See file header documentation.
   *
   * @param batchLoadFn - Function that loads values for an array of keys
   * @param options - Configuration options for batching and caching
   */
  constructor(
    batchLoadFn: (keys: K[]) => Promise<(V | null)[]>,
    options: DataLoaderOptions = {}
  ) {
    this.batchLoadFn = batchLoadFn;
    this.options = {
      maxBatchSize: options.maxBatchSize || 100,
      batchScheduleFn: options.batchScheduleFn || ((fn) => process.nextTick(fn)),
      cache: options.cache !== false,
      cacheMap: options.cacheMap || new Map(),
    };
    this.cache = this.options.cacheMap as Map<K, Promise<V | null>>;
  }

  /**
   * Load a single value by key
   */
  async load(key: K): Promise<V | null> {
    // Check cache first
    if (this.options.cache) {
      const cached = this.cache.get(key);
      if (cached) {
        return cached;
      }
    }

    // Create a promise for this load
    const promise = new Promise<V | null>((resolve, reject) => {
      this.queue.push({ key, resolve, reject });

      // Schedule batch execution if not already scheduled
      if (!this.batchScheduled) {
        this.batchScheduled = true;
        this.options.batchScheduleFn(() => {
          this.batchScheduled = false;
          this.executeBatch();
        });
      }
    });

    // Cache the promise
    if (this.options.cache) {
      this.cache.set(key, promise);
    }

    return promise;
  }

  /**
   * Load multiple values by keys
   */
  async loadMany(keys: K[]): Promise<(V | null)[]> {
    return Promise.all(keys.map((key) => this.load(key)));
  }

  /**
   * Clear the cache for a specific key
   */
  clear(key: K): this {
    this.cache.delete(key);
    return this;
  }

  /**
   * Clear all cache entries
   */
  clearAll(): this {
    this.cache.clear();
    return this;
  }

  /**
   * Prime the cache with a value
   */
  prime(key: K, value: V | null): this {
    if (this.options.cache) {
      this.cache.set(key, Promise.resolve(value));
    }
    return this;
  }

  /**
   * Execute the batch of queued loads
   */
  private async executeBatch(): Promise<void> {
    const queue = this.queue;
    this.queue = [];

    if (queue.length === 0) {
      return;
    }

    // Split into batches if needed
    const batches: typeof queue[] = [];
    for (let i = 0; i < queue.length; i += this.options.maxBatchSize) {
      batches.push(queue.slice(i, i + this.options.maxBatchSize));
    }

    // Process each batch
    for (const batch of batches) {
      try {
        const keys = batch.map((item) => item.key);
        const values = await this.batchLoadFn(keys);

        if (values.length !== keys.length) {
          throw new Error(
            `DataLoader batch function must return array of same length as keys. ` +
            `Keys: ${keys.length}, Values: ${values.length}`
          );
        }

        // Resolve each promise with its corresponding value
        batch.forEach((item, index) => {
          item.resolve(values[index]);
        });
      } catch (error) {
        // Reject all promises in this batch
        batch.forEach((item) => {
          item.reject(error as Error);
          // Remove failed loads from cache
          if (this.options.cache) {
            this.cache.delete(item.key);
          }
        });
      }
    }
  }
}

/**
 * Create a DataLoader for batching Prisma queries
 *
 * ⚠️  SECURITY: The returned DataLoader instance MUST be request-scoped!
 * Use this function inside middleware or request handlers, never at module level.
 *
 * Example (request-scoped):
 * ```typescript
 * app.use((req, res, next) => {
 *   req.loaders = {
 *     userLoader: createPrismaLoader(
 *       async (ids: string[]) => {
 *         return prisma.user.findMany({
 *           where: { id: { in: ids } }
 *         });
 *       },
 *       'id' // key field to map results back to input order
 *     )
 *   };
 *   next();
 * });
 * ```
 *
 * @param findManyFn - Function that queries multiple records by keys
 * @param keyField - Field name to use for mapping results back to input order
 * @param options - Optional DataLoader configuration
 * @returns A new DataLoader instance (must be request-scoped!)
 */
export function createPrismaLoader<T extends Record<string, any>>(
  findManyFn: (keys: any[]) => Promise<T[]>,
  keyField: keyof T,
  options?: DataLoaderOptions
): DataLoader<any, T> {
  return new DataLoader<any, T>(async (keys) => {
    const results = await findManyFn(keys);

    // Create a map for O(1) lookup
    const resultMap = new Map(results.map((item) => [item[keyField], item]));

    // Return results in the same order as keys
    return keys.map((key) => resultMap.get(key) || null);
  }, options);
}

/**
 * ✅ RECOMMENDED: Factory function for creating request-scoped loaders
 *
 * This function creates a new set of DataLoader instances that are isolated
 * per-request, preventing cache pollution and data leakage between users.
 *
 * Usage in Express middleware:
 * ```typescript
 * import { createRequestScopedLoaders } from './utils/dataloader';
 *
 * app.use((req, res, next) => {
 *   req.loaders = createRequestScopedLoaders(prisma);
 *   next();
 * });
 * ```
 *
 * @param prisma - PrismaClient instance
 * @returns Object containing request-scoped DataLoader instances
 */
export function createRequestScopedLoaders(prisma: any) {
  return {
    /**
     * User loader with profile
     * Batches and caches user queries within this request only
     */
    userLoader: createPrismaLoader(
      async (ids: string[]) => {
        return prisma.user.findMany({
          where: { id: { in: ids } },
          include: { profile: true },
        });
      },
      'id'
    ),

    /**
     * Driver loader with vehicle
     * Batches and caches driver queries within this request only
     */
    driverLoader: createPrismaLoader(
      async (ids: string[]) => {
        return prisma.driver.findMany({
          where: { id: { in: ids } },
          include: { vehicle: true },
        });
      },
      'id'
    ),

    /**
     * Trip/Ride loader
     * Batches and caches trip queries within this request only
     */
    tripLoader: createPrismaLoader(
      async (ids: string[]) => {
        return prisma.trip.findMany({
          where: { id: { in: ids } },
        });
      },
      'id'
    ),
  };
}

/**
 * TypeScript type declaration for request-scoped loaders
 * Add this to your Express Request type:
 *
 * ```typescript
 * declare global {
 *   namespace Express {
 *     interface Request {
 *       loaders: ReturnType<typeof createRequestScopedLoaders>;
 *     }
 *   }
 * }
 * ```
 */
export type RequestScopedLoaders = ReturnType<typeof createRequestScopedLoaders>;

/**
 * Example usage patterns (for reference only - DO NOT use as singletons!)
 *
 * These examples show how to structure loader creation, but remember:
 * ALWAYS create new instances per-request using createRequestScopedLoaders()
 * or similar patterns shown in the file header documentation.
 */
export const DataLoaderExamples = {
  /**
   * User loader with profile
   */
  userWithProfile: (prisma: any) => createPrismaLoader(
    async (ids: string[]) => {
      return prisma.user.findMany({
        where: { id: { in: ids } },
        include: { profile: true },
      });
    },
    'id'
  ),

  /**
   * Driver loader with vehicle
   */
  driverWithVehicle: (prisma: any) => createPrismaLoader(
    async (ids: string[]) => {
      return prisma.driver.findMany({
        where: { id: { in: ids } },
        include: { vehicle: true },
      });
    },
    'id'
  ),

  /**
   * Ride loader
   */
  ride: (prisma: any) => createPrismaLoader(
    async (ids: string[]) => {
      return prisma.trip.findMany({
        where: { id: { in: ids } },
      });
    },
    'id'
  ),
};
