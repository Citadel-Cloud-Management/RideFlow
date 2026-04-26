/**
 * Historical Ride Patterns Feature Store
 *
 * Stores and retrieves historical ride patterns for ML feature engineering
 */

import Redis from 'ioredis';
import { logger } from '../../config/logger';

export interface RidePattern {
  driverId: string;
  areaHash: string;
  hourOfDay: number;
  dayOfWeek: number;
  totalRides: number;
  acceptedRides: number;
  rejectedRides: number;
  cancelledRides: number;
  avgAcceptanceTime: number; // seconds
  avgRideDistance: number; // km
  avgRideDuration: number; // minutes
  avgEarnings: number;
  lastUpdated: Date;
}

export interface AggregatedPattern {
  acceptanceRate: number;
  cancellationRate: number;
  avgResponseTime: number;
  preferredAreas: string[];
  preferredTimeSlots: Array<{ hour: number; day: number }>;
  performanceScore: number;
}

export class HistoricalPatternsStore {
  private redis: Redis;
  private readonly TTL_DAYS = 90;
  private readonly PATTERN_PREFIX = 'historical:pattern';
  private readonly AGGREGATE_PREFIX = 'historical:aggregate';

  constructor(redis: Redis) {
    this.redis = redis;
  }

  /**
   * Store ride pattern
   */
  async storePattern(pattern: RidePattern): Promise<void> {
    const key = this.getPatternKey(
      pattern.driverId,
      pattern.areaHash,
      pattern.hourOfDay,
      pattern.dayOfWeek
    );

    await this.redis.setex(
      key,
      this.TTL_DAYS * 24 * 60 * 60,
      JSON.stringify(pattern)
    );

    // Update aggregated statistics
    await this.updateAggregatedPattern(pattern.driverId);

    logger.debug('Historical pattern stored', {
      driverId: pattern.driverId,
      area: pattern.areaHash,
    });
  }

  /**
   * Get ride pattern
   */
  async getPattern(
    driverId: string,
    areaHash: string,
    hourOfDay: number,
    dayOfWeek: number
  ): Promise<RidePattern | null> {
    const key = this.getPatternKey(driverId, areaHash, hourOfDay, dayOfWeek);
    const data = await this.redis.get(key);

    if (!data) return null;

    return JSON.parse(data);
  }

  /**
   * Get aggregated pattern for driver
   */
  async getAggregatedPattern(driverId: string): Promise<AggregatedPattern | null> {
    const key = `${this.AGGREGATE_PREFIX}:${driverId}`;
    const data = await this.redis.get(key);

    if (!data) return null;

    return JSON.parse(data);
  }

  /**
   * Update aggregated pattern statistics
   */
  private async updateAggregatedPattern(driverId: string): Promise<void> {
    // Get all patterns for driver
    const patterns = await this.getAllDriverPatterns(driverId);

    if (patterns.length === 0) return;

    // Calculate aggregated statistics
    const totalRides = patterns.reduce((sum, p) => sum + p.totalRides, 0);
    const totalAccepted = patterns.reduce((sum, p) => sum + p.acceptedRides, 0);
    const totalCancelled = patterns.reduce((sum, p) => sum + p.cancelledRides, 0);

    const acceptanceRate = totalRides > 0 ? totalAccepted / totalRides : 0;
    const cancellationRate = totalRides > 0 ? totalCancelled / totalRides : 0;

    const avgResponseTime = patterns.reduce((sum, p) => sum + p.avgAcceptanceTime, 0) / patterns.length;

    // Find preferred areas (top 5 by ride count)
    const areaStats = new Map<string, number>();
    patterns.forEach(p => {
      areaStats.set(p.areaHash, (areaStats.get(p.areaHash) || 0) + p.totalRides);
    });

    const preferredAreas = Array.from(areaStats.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([area]) => area);

    // Find preferred time slots
    const timeSlotStats = new Map<string, number>();
    patterns.forEach(p => {
      const key = `${p.hourOfDay}-${p.dayOfWeek}`;
      timeSlotStats.set(key, (timeSlotStats.get(key) || 0) + p.totalRides);
    });

    const preferredTimeSlots = Array.from(timeSlotStats.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([key]) => {
        const [hour, day] = key.split('-').map(Number);
        return { hour, day };
      });

    // Calculate performance score (0-1)
    const performanceScore = (
      acceptanceRate * 0.4 +
      (1 - cancellationRate) * 0.3 +
      (avgResponseTime < 30 ? 1 : 30 / avgResponseTime) * 0.3
    );

    const aggregated: AggregatedPattern = {
      acceptanceRate,
      cancellationRate,
      avgResponseTime,
      preferredAreas,
      preferredTimeSlots,
      performanceScore,
    };

    const key = `${this.AGGREGATE_PREFIX}:${driverId}`;
    await this.redis.setex(
      key,
      this.TTL_DAYS * 24 * 60 * 60,
      JSON.stringify(aggregated)
    );
  }

  /**
   * Get all patterns for a driver
   */
  private async getAllDriverPatterns(driverId: string): Promise<RidePattern[]> {
    const pattern = `${this.PATTERN_PREFIX}:${driverId}:*`;
    const keys = await this.redis.keys(pattern);

    if (keys.length === 0) return [];

    const values = await this.redis.mget(...keys);

    return values
      .filter((v): v is string => v !== null)
      .map(v => JSON.parse(v));
  }

  /**
   * Get pattern key
   */
  private getPatternKey(
    driverId: string,
    areaHash: string,
    hourOfDay: number,
    dayOfWeek: number
  ): string {
    return `${this.PATTERN_PREFIX}:${driverId}:${areaHash}:${hourOfDay}:${dayOfWeek}`;
  }

  /**
   * Batch update patterns from ride completions
   */
  async batchUpdatePatterns(rides: Array<{
    driverId: string;
    areaHash: string;
    completedAt: Date;
    distance: number;
    duration: number;
    earnings: number;
    wasAccepted: boolean;
    wasCancelled: boolean;
    acceptanceTime: number;
  }>): Promise<void> {
    const pipeline = this.redis.pipeline();

    for (const ride of rides) {
      const hour = ride.completedAt.getHours();
      const day = ride.completedAt.getDay();

      const key = this.getPatternKey(ride.driverId, ride.areaHash, hour, day);

      // Get existing pattern or create new
      const existing = await this.getPattern(ride.driverId, ride.areaHash, hour, day);

      const pattern: RidePattern = existing || {
        driverId: ride.driverId,
        areaHash: ride.areaHash,
        hourOfDay: hour,
        dayOfWeek: day,
        totalRides: 0,
        acceptedRides: 0,
        rejectedRides: 0,
        cancelledRides: 0,
        avgAcceptanceTime: 0,
        avgRideDistance: 0,
        avgRideDuration: 0,
        avgEarnings: 0,
        lastUpdated: new Date(),
      };

      // Update pattern with new ride data
      pattern.totalRides++;
      if (ride.wasAccepted) pattern.acceptedRides++;
      else pattern.rejectedRides++;
      if (ride.wasCancelled) pattern.cancelledRides++;

      // Update running averages
      const n = pattern.totalRides;
      pattern.avgAcceptanceTime = ((pattern.avgAcceptanceTime * (n - 1)) + ride.acceptanceTime) / n;
      pattern.avgRideDistance = ((pattern.avgRideDistance * (n - 1)) + ride.distance) / n;
      pattern.avgRideDuration = ((pattern.avgRideDuration * (n - 1)) + ride.duration) / n;
      pattern.avgEarnings = ((pattern.avgEarnings * (n - 1)) + ride.earnings) / n;
      pattern.lastUpdated = new Date();

      pipeline.setex(
        key,
        this.TTL_DAYS * 24 * 60 * 60,
        JSON.stringify(pattern)
      );
    }

    await pipeline.exec();

    // Update aggregated patterns for affected drivers
    const uniqueDrivers = [...new Set(rides.map(r => r.driverId))];
    await Promise.all(uniqueDrivers.map(driverId => this.updateAggregatedPattern(driverId)));
  }

  /**
   * Get acceptance probability for driver in specific context
   */
  async getAcceptanceProbability(
    driverId: string,
    areaHash: string,
    hourOfDay: number,
    dayOfWeek: number
  ): Promise<number> {
    // Try to get specific pattern
    const pattern = await this.getPattern(driverId, areaHash, hourOfDay, dayOfWeek);

    if (pattern && pattern.totalRides >= 5) {
      return pattern.acceptedRides / pattern.totalRides;
    }

    // Fallback to broader patterns
    const similarPatterns = await this.getSimilarPatterns(driverId, areaHash, hourOfDay, dayOfWeek);

    if (similarPatterns.length > 0) {
      const totalRides = similarPatterns.reduce((sum, p) => sum + p.totalRides, 0);
      const totalAccepted = similarPatterns.reduce((sum, p) => sum + p.acceptedRides, 0);

      return totalRides > 0 ? totalAccepted / totalRides : 0.5;
    }

    // Fallback to aggregated pattern
    const aggregated = await this.getAggregatedPattern(driverId);
    return aggregated?.acceptanceRate || 0.5;
  }

  /**
   * Get similar patterns (same hour or same area)
   */
  private async getSimilarPatterns(
    driverId: string,
    areaHash: string,
    hourOfDay: number,
    dayOfWeek: number
  ): Promise<RidePattern[]> {
    const allPatterns = await this.getAllDriverPatterns(driverId);

    return allPatterns.filter(p =>
      p.areaHash === areaHash || p.hourOfDay === hourOfDay || p.dayOfWeek === dayOfWeek
    );
  }

  /**
   * Clear old patterns
   */
  async clearOldPatterns(daysOld: number = 90): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    const pattern = `${this.PATTERN_PREFIX}:*`;
    const keys = await this.redis.keys(pattern);

    let deletedCount = 0;

    for (const key of keys) {
      const data = await this.redis.get(key);
      if (!data) continue;

      const pattern: RidePattern = JSON.parse(data);
      if (new Date(pattern.lastUpdated) < cutoffDate) {
        await this.redis.del(key);
        deletedCount++;
      }
    }

    logger.info('Old patterns cleared', { deletedCount, daysOld });
    return deletedCount;
  }
}
