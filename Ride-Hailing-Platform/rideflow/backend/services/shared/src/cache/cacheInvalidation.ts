import { Redis } from 'ioredis';
import { EventEmitter } from 'events';

interface InvalidationRule {
  event: string;
  patterns: string[];
}

export class CacheInvalidationService extends EventEmitter {
  private redis: Redis;
  private subscriber: Redis;
  private rules: InvalidationRule[] = [];

  constructor(redis: Redis) {
    super();
    this.redis = redis;
    this.subscriber = redis.duplicate();

    // Subscribe to invalidation channel
    this.subscriber.subscribe('cache:invalidate');
    this.subscriber.on('message', (channel, message) => {
      if (channel === 'cache:invalidate') {
        this.handleInvalidation(message);
      }
    });

    // Default invalidation rules
    this.addRule('user.updated', ['cache:*user:$userId*']);
    this.addRule('user.deleted', ['cache:*user:$userId*']);
    this.addRule('ride.created', ['cache:*rides*']);
    this.addRule('ride.updated', ['cache:*ride:$rideId*']);
    this.addRule('driver.statusChanged', ['cache:*driver:$driverId*', 'cache:*matching*']);
    this.addRule('pricing.updated', ['cache:*pricing*', 'cache:*fare*']);
  }

  addRule(event: string, patterns: string[]): void {
    this.rules.push({ event, patterns });
  }

  async publish(event: string, data: Record<string, string>): Promise<void> {
    await this.redis.publish('cache:invalidate', JSON.stringify({ event, data }));
  }

  private async handleInvalidation(message: string): Promise<void> {
    try {
      const { event, data } = JSON.parse(message);

      const matchingRules = this.rules.filter(r => r.event === event);
      for (const rule of matchingRules) {
        for (const pattern of rule.patterns) {
          // Replace variables in pattern
          let resolvedPattern = pattern;
          Object.entries(data).forEach(([key, value]) => {
            resolvedPattern = resolvedPattern.replace(`$${key}`, value);
          });

          // Delete matching keys
          const keys = await this.redis.keys(resolvedPattern);
          if (keys.length > 0) {
            await this.redis.del(...keys);
            this.emit('invalidated', { pattern: resolvedPattern, count: keys.length });
          }
        }
      }
    } catch (error) {
      console.error('Cache invalidation error:', error);
    }
  }

  async disconnect(): Promise<void> {
    await this.subscriber.unsubscribe('cache:invalidate');
    await this.subscriber.quit();
  }
}
