/**
 * Cache Warming Strategies
 * Pre-populate cache with frequently accessed data
 */

import { logger } from '../observability/logger';
import { multiTierCache } from './multiTierCache';

interface WarmingStrategy {
  name: string;
  description: string;
  interval: number; // milliseconds
  enabled: boolean;
  execute: () => Promise<void>;
}

export class CacheWarmer {
  private strategies: Map<string, WarmingStrategy> = new Map();
  private intervals: Map<string, NodeJS.Timeout> = new Map();

  constructor(private prisma: any) {
    this.registerDefaultStrategies();
  }

  /**
   * Register default warming strategies
   */
  private registerDefaultStrategies(): void {
    // Warm popular routes/endpoints
    this.registerStrategy({
      name: 'popular-routes',
      description: 'Pre-load popular pickup/dropoff locations',
      interval: 5 * 60 * 1000, // 5 minutes
      enabled: true,
      execute: async () => {
        const popularLocations = await this.prisma.$queryRaw`
          SELECT pickup_location, COUNT(*) as count
          FROM rides
          WHERE created_at > NOW() - INTERVAL '7 days'
          GROUP BY pickup_location
          ORDER BY count DESC
          LIMIT 100
        `;

        await multiTierCache.set(
          'popular-pickup-locations',
          popularLocations,
          { ttl: 300, tags: ['locations', 'analytics'] }
        );

        logger.info('Warmed popular routes cache', {
          count: popularLocations.length,
        });
      },
    });

    // Warm active drivers
    this.registerStrategy({
      name: 'active-drivers',
      description: 'Pre-load active and available drivers',
      interval: 30 * 1000, // 30 seconds
      enabled: true,
      execute: async () => {
        const activeDrivers = await this.prisma.driver.findMany({
          where: {
            status: 'available',
            isOnline: true,
          },
          select: {
            id: true,
            userId: true,
            location: true,
            rating: true,
            vehicleType: true,
          },
          take: 500,
        });

        await multiTierCache.set('active-drivers', activeDrivers, {
          ttl: 60,
          tags: ['drivers', 'matching'],
        });

        logger.info('Warmed active drivers cache', {
          count: activeDrivers.length,
        });
      },
    });

    // Warm pricing config
    this.registerStrategy({
      name: 'pricing-config',
      description: 'Pre-load pricing configuration and surge multipliers',
      interval: 2 * 60 * 1000, // 2 minutes
      enabled: true,
      execute: async () => {
        const pricingConfig = await this.prisma.pricingConfig.findMany({
          where: { active: true },
        });

        await multiTierCache.set('pricing-config', pricingConfig, {
          ttl: 300,
          tags: ['pricing', 'config'],
        });

        logger.info('Warmed pricing config cache', {
          count: pricingConfig.length,
        });
      },
    });

    // Warm user session data
    this.registerStrategy({
      name: 'active-sessions',
      description: 'Pre-load active user sessions',
      interval: 60 * 1000, // 1 minute
      enabled: true,
      execute: async () => {
        // This would typically come from session store
        const activeSessions = await this.prisma.session.findMany({
          where: {
            expiresAt: { gt: new Date() },
          },
          take: 1000,
        });

        for (const session of activeSessions) {
          await multiTierCache.set(
            `session:${session.id}`,
            session,
            { ttl: 3600, tags: ['sessions'] }
          );
        }

        logger.info('Warmed active sessions cache', {
          count: activeSessions.length,
        });
      },
    });

    // Warm driver ratings
    this.registerStrategy({
      name: 'driver-ratings',
      description: 'Pre-load top-rated driver information',
      interval: 10 * 60 * 1000, // 10 minutes
      enabled: true,
      execute: async () => {
        const topDrivers = await this.prisma.driver.findMany({
          where: { rating: { gte: 4.5 } },
          orderBy: { rating: 'desc' },
          take: 200,
        });

        await multiTierCache.set('top-rated-drivers', topDrivers, {
          ttl: 600,
          tags: ['drivers', 'ratings'],
        });

        logger.info('Warmed driver ratings cache', {
          count: topDrivers.length,
        });
      },
    });

    // Warm geographic zones
    this.registerStrategy({
      name: 'geographic-zones',
      description: 'Pre-load geographic zone definitions',
      interval: 15 * 60 * 1000, // 15 minutes
      enabled: true,
      execute: async () => {
        const zones = await this.prisma.geographicZone.findMany({
          where: { active: true },
        });

        await multiTierCache.set('geographic-zones', zones, {
          ttl: 900,
          tags: ['zones', 'geo'],
        });

        logger.info('Warmed geographic zones cache', {
          count: zones.length,
        });
      },
    });
  }

  /**
   * Register a custom warming strategy
   */
  registerStrategy(strategy: WarmingStrategy): void {
    this.strategies.set(strategy.name, strategy);
    logger.info('Cache warming strategy registered', {
      name: strategy.name,
      interval: strategy.interval,
    });
  }

  /**
   * Start all enabled warming strategies
   */
  startAll(): void {
    for (const [name, strategy] of this.strategies.entries()) {
      if (strategy.enabled) {
        this.start(name);
      }
    }

    logger.info('All cache warming strategies started', {
      count: this.intervals.size,
    });
  }

  /**
   * Start a specific warming strategy
   */
  start(name: string): void {
    const strategy = this.strategies.get(name);
    if (!strategy) {
      logger.warn('Cache warming strategy not found', { name });
      return;
    }

    if (this.intervals.has(name)) {
      logger.warn('Cache warming strategy already running', { name });
      return;
    }

    // Execute immediately
    strategy.execute().catch((err) => {
      logger.error('Cache warming strategy failed', { name, error: err });
    });

    // Schedule periodic execution
    const interval = setInterval(() => {
      strategy.execute().catch((err) => {
        logger.error('Cache warming strategy failed', { name, error: err });
      });
    }, strategy.interval);

    this.intervals.set(name, interval);

    logger.info('Cache warming strategy started', {
      name,
      interval: strategy.interval,
    });
  }

  /**
   * Stop a specific warming strategy
   */
  stop(name: string): void {
    const interval = this.intervals.get(name);
    if (interval) {
      clearInterval(interval);
      this.intervals.delete(name);
      logger.info('Cache warming strategy stopped', { name });
    }
  }

  /**
   * Stop all warming strategies
   */
  stopAll(): void {
    for (const name of this.intervals.keys()) {
      this.stop(name);
    }

    logger.info('All cache warming strategies stopped');
  }

  /**
   * Enable/disable a strategy
   */
  setEnabled(name: string, enabled: boolean): void {
    const strategy = this.strategies.get(name);
    if (strategy) {
      strategy.enabled = enabled;

      if (enabled) {
        this.start(name);
      } else {
        this.stop(name);
      }

      logger.info('Cache warming strategy updated', { name, enabled });
    }
  }

  /**
   * Get all strategies
   */
  getStrategies(): WarmingStrategy[] {
    return Array.from(this.strategies.values());
  }

  /**
   * Get running strategies
   */
  getRunningStrategies(): string[] {
    return Array.from(this.intervals.keys());
  }

  /**
   * Warm cache on-demand
   */
  async warmNow(strategyName?: string): Promise<void> {
    if (strategyName) {
      const strategy = this.strategies.get(strategyName);
      if (strategy) {
        await strategy.execute();
        logger.info('Cache warmed on-demand', { strategy: strategyName });
      }
    } else {
      // Warm all strategies
      for (const strategy of this.strategies.values()) {
        await strategy.execute().catch((err) => {
          logger.error('Cache warming failed', {
            strategy: strategy.name,
            error: err,
          });
        });
      }
      logger.info('All caches warmed on-demand');
    }
  }
}

/**
 * Intelligent cache pre-loading based on access patterns
 */
export class IntelligentCacheWarmer {
  private accessPatterns: Map<string, number> = new Map();
  private readonly ACCESS_THRESHOLD = 10;

  /**
   * Record access pattern
   */
  recordAccess(key: string): void {
    const count = this.accessPatterns.get(key) || 0;
    this.accessPatterns.set(key, count + 1);
  }

  /**
   * Get frequently accessed keys
   */
  getHotKeys(limit = 100): string[] {
    return Array.from(this.accessPatterns.entries())
      .filter(([_, count]) => count >= this.ACCESS_THRESHOLD)
      .sort(([_, a], [__, b]) => b - a)
      .slice(0, limit)
      .map(([key, _]) => key);
  }

  /**
   * Pre-load hot keys
   */
  async warmHotKeys(
    fetcher: (key: string) => Promise<any>
  ): Promise<void> {
    const hotKeys = this.getHotKeys();

    for (const key of hotKeys) {
      try {
        const data = await fetcher(key);
        await multiTierCache.set(key, data, { ttl: 300 });
      } catch (error) {
        logger.error('Failed to warm hot key', { key, error });
      }
    }

    logger.info('Hot keys warmed', { count: hotKeys.length });
  }

  /**
   * Reset access patterns
   */
  reset(): void {
    this.accessPatterns.clear();
  }
}

// Export singleton
export const createCacheWarmer = (prisma: any) => new CacheWarmer(prisma);
export const intelligentCacheWarmer = new IntelligentCacheWarmer();
