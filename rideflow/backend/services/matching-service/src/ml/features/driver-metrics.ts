/**
 * Driver Behavior Metrics Feature Store
 *
 * Tracks and stores driver behavior metrics for ML matching
 */

import Redis from 'ioredis';
import { logger } from '../../config/logger';

export interface DriverMetrics {
  driverId: string;
  // Performance metrics
  totalRides: number;
  completedRides: number;
  cancelledRides: number;
  acceptanceRate: number;
  cancellationRate: number;
  completionRate: number;

  // Quality metrics
  averageRating: number;
  totalRatings: number;
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;

  // Efficiency metrics
  averageResponseTime: number; // seconds to accept
  averagePickupTime: number; // minutes to reach rider
  averageRideDuration: number; // minutes
  averageRideDistance: number; // km

  // Utilization metrics
  totalOnlineTime: number; // hours
  totalActiveTime: number; // hours with rider
  utilizationRate: number;
  ridesPerHour: number;

  // Earnings metrics
  totalEarnings: number;
  averageEarningsPerRide: number;
  averageEarningsPerHour: number;

  // Recent performance (last 7 days)
  recentAcceptanceRate: number;
  recentCancellationRate: number;
  recentAverageRating: number;
  recentRidesCount: number;

  // Timestamps
  lastRideAt?: Date;
  lastOnlineAt?: Date;
  metricsUpdatedAt: Date;

  // Flags
  isNewDriver: boolean;
  hasWarnings: boolean;
  isTopPerformer: boolean;
}

export class DriverMetricsStore {
  private redis: Redis;
  private readonly METRICS_PREFIX = 'driver:metrics';
  private readonly RECENT_WINDOW_DAYS = 7;
  private readonly TTL_DAYS = 365;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  /**
   * Get driver metrics
   */
  async getMetrics(driverId: string): Promise<DriverMetrics | null> {
    const key = `${this.METRICS_PREFIX}:${driverId}`;
    const data = await this.redis.get(key);

    if (!data) return null;

    return JSON.parse(data);
  }

  /**
   * Update driver metrics
   */
  async updateMetrics(metrics: DriverMetrics): Promise<void> {
    const key = `${this.METRICS_PREFIX}:${metrics.driverId}`;

    // Calculate derived metrics
    metrics.acceptanceRate = metrics.totalRides > 0
      ? metrics.completedRides / metrics.totalRides
      : 0;

    metrics.cancellationRate = metrics.totalRides > 0
      ? metrics.cancelledRides / metrics.totalRides
      : 0;

    metrics.completionRate = metrics.totalRides > 0
      ? metrics.completedRides / metrics.totalRides
      : 0;

    metrics.utilizationRate = metrics.totalOnlineTime > 0
      ? metrics.totalActiveTime / metrics.totalOnlineTime
      : 0;

    metrics.ridesPerHour = metrics.totalOnlineTime > 0
      ? metrics.completedRides / metrics.totalOnlineTime
      : 0;

    metrics.averageEarningsPerRide = metrics.completedRides > 0
      ? metrics.totalEarnings / metrics.completedRides
      : 0;

    metrics.averageEarningsPerHour = metrics.totalOnlineTime > 0
      ? metrics.totalEarnings / metrics.totalOnlineTime
      : 0;

    // Determine flags
    metrics.isNewDriver = metrics.completedRides < 50;
    metrics.isTopPerformer =
      metrics.averageRating >= 4.8 &&
      metrics.acceptanceRate >= 0.9 &&
      metrics.cancellationRate <= 0.05 &&
      metrics.completedRides >= 100;

    metrics.metricsUpdatedAt = new Date();

    await this.redis.setex(
      key,
      this.TTL_DAYS * 24 * 60 * 60,
      JSON.stringify(metrics)
    );

    // Update sorted sets for ranking
    await this.updateRankings(metrics);
  }

  /**
   * Update driver rankings
   */
  private async updateRankings(metrics: DriverMetrics): Promise<void> {
    const pipeline = this.redis.pipeline();

    // Rating ranking
    pipeline.zadd('rankings:rating', metrics.averageRating, metrics.driverId);

    // Acceptance rate ranking
    pipeline.zadd('rankings:acceptance', metrics.acceptanceRate, metrics.driverId);

    // Earnings ranking
    pipeline.zadd('rankings:earnings', metrics.totalEarnings, metrics.driverId);

    // Performance score ranking (composite)
    const performanceScore = this.calculatePerformanceScore(metrics);
    pipeline.zadd('rankings:performance', performanceScore, metrics.driverId);

    await pipeline.exec();
  }

  /**
   * Calculate composite performance score
   */
  private calculatePerformanceScore(metrics: DriverMetrics): number {
    return (
      metrics.averageRating / 5 * 0.3 +
      metrics.acceptanceRate * 0.25 +
      (1 - metrics.cancellationRate) * 0.2 +
      metrics.utilizationRate * 0.15 +
      Math.min(metrics.ridesPerHour / 2, 1) * 0.1
    ) * 100;
  }

  /**
   * Record ride completion and update metrics
   */
  async recordRideCompletion(rideData: {
    driverId: string;
    wasAccepted: boolean;
    wasCancelled: boolean;
    wasCompleted: boolean;
    rating?: number;
    responseTime: number; // seconds
    pickupTime: number; // minutes
    duration: number; // minutes
    distance: number; // km
    earnings: number;
    completedAt: Date;
  }): Promise<void> {
    const metrics = await this.getMetrics(rideData.driverId) || this.createInitialMetrics(rideData.driverId);

    // Update counters
    metrics.totalRides++;
    if (rideData.wasCompleted) metrics.completedRides++;
    if (rideData.wasCancelled) metrics.cancelledRides++;

    // Update rating
    if (rideData.rating) {
      const totalRating = metrics.averageRating * metrics.totalRatings;
      metrics.totalRatings++;
      metrics.averageRating = (totalRating + rideData.rating) / metrics.totalRatings;

      // Update rating distribution
      switch (rideData.rating) {
        case 5: metrics.fiveStarCount++; break;
        case 4: metrics.fourStarCount++; break;
        case 3: metrics.threeStarCount++; break;
        case 2: metrics.twoStarCount++; break;
        case 1: metrics.oneStarCount++; break;
      }
    }

    // Update running averages
    const n = metrics.completedRides;
    if (n > 0 && rideData.wasCompleted) {
      metrics.averageResponseTime = ((metrics.averageResponseTime * (n - 1)) + rideData.responseTime) / n;
      metrics.averagePickupTime = ((metrics.averagePickupTime * (n - 1)) + rideData.pickupTime) / n;
      metrics.averageRideDuration = ((metrics.averageRideDuration * (n - 1)) + rideData.duration) / n;
      metrics.averageRideDistance = ((metrics.averageRideDistance * (n - 1)) + rideData.distance) / n;
      metrics.totalEarnings += rideData.earnings;
    }

    metrics.lastRideAt = rideData.completedAt;

    // Update recent metrics
    await this.updateRecentMetrics(metrics);

    await this.updateMetrics(metrics);

    logger.debug('Driver metrics updated', {
      driverId: rideData.driverId,
      totalRides: metrics.totalRides,
      averageRating: metrics.averageRating,
    });
  }

  /**
   * Update recent performance metrics (last 7 days)
   */
  private async updateRecentMetrics(metrics: DriverMetrics): Promise<void> {
    const recentKey = `driver:recent:${metrics.driverId}`;

    // Get recent rides from a time-series structure
    const cutoffTime = Date.now() - (this.RECENT_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const recentData = await this.redis.zrangebyscore(
      recentKey,
      cutoffTime,
      '+inf',
      'WITHSCORES'
    );

    if (recentData.length === 0) {
      metrics.recentAcceptanceRate = metrics.acceptanceRate;
      metrics.recentCancellationRate = metrics.cancellationRate;
      metrics.recentAverageRating = metrics.averageRating;
      metrics.recentRidesCount = 0;
      return;
    }

    // Parse recent data
    let recentRides = 0;
    let recentAccepted = 0;
    let recentCancelled = 0;
    let recentRatingSum = 0;
    let recentRatingCount = 0;

    for (let i = 0; i < recentData.length; i += 2) {
      const data = JSON.parse(recentData[i]);
      recentRides++;
      if (data.accepted) recentAccepted++;
      if (data.cancelled) recentCancelled++;
      if (data.rating) {
        recentRatingSum += data.rating;
        recentRatingCount++;
      }
    }

    metrics.recentRidesCount = recentRides;
    metrics.recentAcceptanceRate = recentRides > 0 ? recentAccepted / recentRides : 0;
    metrics.recentCancellationRate = recentRides > 0 ? recentCancelled / recentRides : 0;
    metrics.recentAverageRating = recentRatingCount > 0 ? recentRatingSum / recentRatingCount : metrics.averageRating;
  }

  /**
   * Create initial metrics for new driver
   */
  private createInitialMetrics(driverId: string): DriverMetrics {
    return {
      driverId,
      totalRides: 0,
      completedRides: 0,
      cancelledRides: 0,
      acceptanceRate: 0,
      cancellationRate: 0,
      completionRate: 0,
      averageRating: 5.0,
      totalRatings: 0,
      fiveStarCount: 0,
      fourStarCount: 0,
      threeStarCount: 0,
      twoStarCount: 0,
      oneStarCount: 0,
      averageResponseTime: 0,
      averagePickupTime: 0,
      averageRideDuration: 0,
      averageRideDistance: 0,
      totalOnlineTime: 0,
      totalActiveTime: 0,
      utilizationRate: 0,
      ridesPerHour: 0,
      totalEarnings: 0,
      averageEarningsPerRide: 0,
      averageEarningsPerHour: 0,
      recentAcceptanceRate: 0,
      recentCancellationRate: 0,
      recentAverageRating: 5.0,
      recentRidesCount: 0,
      metricsUpdatedAt: new Date(),
      isNewDriver: true,
      hasWarnings: false,
      isTopPerformer: false,
    };
  }

  /**
   * Get top performing drivers
   */
  async getTopPerformers(limit: number = 100): Promise<string[]> {
    return await this.redis.zrevrange('rankings:performance', 0, limit - 1);
  }

  /**
   * Get driver rank
   */
  async getDriverRank(driverId: string): Promise<{
    performanceRank: number;
    ratingRank: number;
    earningsRank: number;
  }> {
    const [performanceRank, ratingRank, earningsRank] = await Promise.all([
      this.redis.zrevrank('rankings:performance', driverId),
      this.redis.zrevrank('rankings:rating', driverId),
      this.redis.zrevrank('rankings:earnings', driverId),
    ]);

    return {
      performanceRank: performanceRank !== null ? performanceRank + 1 : -1,
      ratingRank: ratingRank !== null ? ratingRank + 1 : -1,
      earningsRank: earningsRank !== null ? earningsRank + 1 : -1,
    };
  }

  /**
   * Get drivers by performance score range
   */
  async getDriversByPerformance(minScore: number, maxScore: number, limit: number = 100): Promise<string[]> {
    return await this.redis.zrangebyscore(
      'rankings:performance',
      minScore,
      maxScore,
      'LIMIT', 0, limit
    );
  }

  /**
   * Batch get metrics for multiple drivers
   */
  async batchGetMetrics(driverIds: string[]): Promise<Map<string, DriverMetrics>> {
    const keys = driverIds.map(id => `${this.METRICS_PREFIX}:${id}`);
    const values = await this.redis.mget(...keys);

    const result = new Map<string, DriverMetrics>();

    values.forEach((value, index) => {
      if (value) {
        const metrics = JSON.parse(value);
        result.set(driverIds[index], metrics);
      }
    });

    return result;
  }
}
