/**
 * Feature Engineering Module
 *
 * Extracts and computes features for the ML matching model including:
 * - Driver metrics (rating, acceptance rate, historical patterns)
 * - Distance and ETA calculations
 * - Temporal features (time of day, day of week)
 * - Geographic and traffic features
 */

import { FeatureVector, Driver, RideRequest, HistoricalData } from '../types/ml';
import { getDistance } from 'geolib';
import { logger } from '../config/logger';
import Redis from 'ioredis';

export interface FeatureEngineering {
  extractFeatures(driver: Driver, request: RideRequest): Promise<FeatureVector>;
}

export class FeatureExtractor implements FeatureEngineering {
  private redis: Redis;
  private readonly FEATURE_CACHE_TTL = 300; // 5 minutes
  private readonly HISTORICAL_WINDOW_DAYS = 30;

  constructor(redisClient: Redis) {
    this.redis = redisClient;
  }

  /**
   * Extract complete feature vector for driver-rider matching
   */
  async extractFeatures(driver: Driver, request: RideRequest): Promise<FeatureVector> {
    try {
      const [
        distanceFeatures,
        driverFeatures,
        temporalFeatures,
        historicalFeatures,
        geographicFeatures,
        trafficFeatures,
        weatherFeatures,
      ] = await Promise.all([
        this.extractDistanceFeatures(driver, request),
        this.extractDriverFeatures(driver),
        this.extractTemporalFeatures(),
        this.extractHistoricalFeatures(driver.id, request),
        this.extractGeographicFeatures(driver.location, request.pickupLocation),
        this.extractTrafficFeatures(request.pickupLocation, request.dropoffLocation),
        this.extractWeatherFeatures(request.pickupLocation),
      ]);

      const features: FeatureVector = {
        distance: distanceFeatures.distance ?? 0,
        estimatedETA: distanceFeatures.estimatedETA ?? 0,
        driverRating: driverFeatures.driverRating ?? 0,
        driverAcceptanceRate: driverFeatures.driverAcceptanceRate ?? 0,
        driverCancellationRate: driverFeatures.driverCancellationRate ?? 0,
        driverUtilizationRate: driverFeatures.driverUtilizationRate ?? 0,
        driverRecentRides: driverFeatures.driverRecentRides ?? 0,
        avgCompletionTime: driverFeatures.avgCompletionTime ?? 0,
        hourOfDay: temporalFeatures.hourOfDay ?? 0,
        dayOfWeek: temporalFeatures.dayOfWeek ?? 0,
        isRushHour: temporalFeatures.isRushHour ?? 0,
        historicalAcceptanceProbability: historicalFeatures.historicalAcceptanceProbability ?? 0.5,
        geographicDemandScore: geographicFeatures.geographicDemandScore ?? 0,
        trafficMultiplier: trafficFeatures.trafficMultiplier ?? 1.0,
        weatherScore: weatherFeatures.weatherScore ?? 1.0,
        surgeMultiplier: 1.0, // Default surge multiplier
      };

      logger.debug('Features extracted', { driverId: driver.id, requestId: request.id, features });
      return features;
    } catch (error) {
      logger.error('Feature extraction failed', { error, driverId: driver.id, requestId: request.id });
      throw error;
    }
  }

  /**
   * Extract distance-based features
   */
  private async extractDistanceFeatures(
    driver: Driver,
    request: RideRequest
  ): Promise<Partial<FeatureVector>> {
    const distance = getDistance(
      { latitude: driver.location.lat, longitude: driver.location.lng },
      { latitude: request.pickupLocation.lat, longitude: request.pickupLocation.lng }
    ) / 1000; // Convert to kilometers

    // Estimate ETA based on distance and average speed
    const averageSpeed = await this.getAverageSpeed(driver.location, request.pickupLocation);
    const estimatedETA = (distance / averageSpeed) * 60; // Minutes

    return {
      distance,
      estimatedETA,
    };
  }

  /**
   * Extract driver-specific features
   */
  private async extractDriverFeatures(driver: Driver): Promise<Partial<FeatureVector>> {
    const cacheKey = `features:driver:${driver.id}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    const [stats, recentActivity] = await Promise.all([
      this.getDriverStats(driver.id),
      this.getDriverRecentActivity(driver.id),
    ]);

    const features = {
      driverRating: driver.rating || 0,
      driverAcceptanceRate: stats.acceptanceRate || 0,
      driverCancellationRate: stats.cancellationRate || 0,
      driverUtilizationRate: stats.utilizationRate || 0,
      driverRecentRides: recentActivity.rideCount || 0,
      avgCompletionTime: recentActivity.avgCompletionTime || 0,
    };

    // Cache driver features
    await this.redis.setex(cacheKey, this.FEATURE_CACHE_TTL, JSON.stringify(features));

    return features;
  }

  /**
   * Extract temporal features
   */
  private extractTemporalFeatures(): Partial<FeatureVector> {
    const now = new Date();
    const hourOfDay = now.getHours();
    const dayOfWeek = now.getDay();

    // Rush hour detection (7-9 AM, 5-7 PM)
    const isRushHour = (hourOfDay >= 7 && hourOfDay <= 9) || (hourOfDay >= 17 && hourOfDay <= 19) ? 1 : 0;

    return {
      hourOfDay,
      dayOfWeek,
      isRushHour,
    };
  }

  /**
   * Extract historical matching features
   */
  private async extractHistoricalFeatures(
    driverId: string,
    request: RideRequest
  ): Promise<Partial<FeatureVector>> {
    const historicalData = await this.getHistoricalMatchingData(driverId, request);

    return {
      historicalAcceptanceProbability: historicalData.acceptanceProbability || 0.5,
    };
  }

  /**
   * Extract geographic features
   */
  private async extractGeographicFeatures(
    driverLocation: { lat: number; lng: number },
    pickupLocation: { lat: number; lng: number }
  ): Promise<Partial<FeatureVector>> {
    const demandScore = await this.getGeographicDemandScore(pickupLocation);

    return {
      geographicDemandScore: demandScore,
    };
  }

  /**
   * Extract traffic features
   */
  private async extractTrafficFeatures(
    pickupLocation: { lat: number; lng: number },
    dropoffLocation: { lat: number; lng: number }
  ): Promise<Partial<FeatureVector>> {
    const trafficData = await this.getTrafficData(pickupLocation, dropoffLocation);

    return {
      trafficMultiplier: trafficData.multiplier || 1.0,
    };
  }

  /**
   * Extract weather features
   */
  private async extractWeatherFeatures(location: { lat: number; lng: number }): Promise<Partial<FeatureVector>> {
    const weatherScore = await this.getWeatherScore(location);

    return {
      weatherScore,
    };
  }

  /**
   * Get driver statistics from cache or database
   */
  private async getDriverStats(driverId: string): Promise<{
    acceptanceRate: number;
    cancellationRate: number;
    utilizationRate: number;
  }> {
    const cacheKey = `stats:driver:${driverId}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    // In production, this would query the database
    // For now, return mock data
    const stats = {
      acceptanceRate: 0.85 + Math.random() * 0.15,
      cancellationRate: Math.random() * 0.1,
      utilizationRate: 0.6 + Math.random() * 0.3,
    };

    await this.redis.setex(cacheKey, 600, JSON.stringify(stats));
    return stats;
  }

  /**
   * Get driver recent activity
   */
  private async getDriverRecentActivity(driverId: string): Promise<{
    rideCount: number;
    avgCompletionTime: number;
  }> {
    const cacheKey = `activity:driver:${driverId}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    // Mock data - in production, query from analytics
    const activity = {
      rideCount: Math.floor(Math.random() * 20) + 5,
      avgCompletionTime: 15 + Math.random() * 15,
    };

    await this.redis.setex(cacheKey, 300, JSON.stringify(activity));
    return activity;
  }

  /**
   * Get average speed between two locations considering traffic
   */
  private async getAverageSpeed(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number }
  ): Promise<number> {
    // In production, integrate with traffic API
    // Return speed in km/h
    const baseSpeed = 30; // km/h
    const trafficFactor = 0.7 + Math.random() * 0.3;
    return baseSpeed * trafficFactor;
  }

  /**
   * Get historical matching data for driver-request pair
   */
  private async getHistoricalMatchingData(
    driverId: string,
    request: RideRequest
  ): Promise<{ acceptanceProbability: number }> {
    const cacheKey = `history:driver:${driverId}:area:${this.getAreaHash(request.pickupLocation)}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    // Mock historical data - in production, query from feature store
    const data = {
      acceptanceProbability: 0.7 + Math.random() * 0.3,
    };

    await this.redis.setex(cacheKey, 1800, JSON.stringify(data));
    return data;
  }

  /**
   * Get geographic demand score for location
   */
  private async getGeographicDemandScore(location: { lat: number; lng: number }): Promise<number> {
    const areaHash = this.getAreaHash(location);
    const cacheKey = `demand:area:${areaHash}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return parseFloat(cached);
    }

    // Mock demand score - in production, use demand heatmap
    const score = Math.random();
    await this.redis.setex(cacheKey, 180, score.toString());
    return score;
  }

  /**
   * Get traffic data between two locations
   */
  private async getTrafficData(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number }
  ): Promise<{ multiplier: number }> {
    const routeHash = this.getRouteHash(from, to);
    const cacheKey = `traffic:route:${routeHash}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    // Mock traffic data - in production, integrate with traffic API
    const data = {
      multiplier: 1.0 + Math.random() * 0.5,
    };

    await this.redis.setex(cacheKey, 300, JSON.stringify(data));
    return data;
  }

  /**
   * Get weather score for location
   */
  private async getWeatherScore(location: { lat: number; lng: number }): Promise<number> {
    const areaHash = this.getAreaHash(location);
    const cacheKey = `weather:area:${areaHash}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      return parseFloat(cached);
    }

    // Mock weather score - in production, integrate with weather API
    // 0 = bad weather, 1 = good weather
    const score = 0.6 + Math.random() * 0.4;
    await this.redis.setex(cacheKey, 600, score.toString());
    return score;
  }

  /**
   * Generate area hash for geohashing
   */
  private getAreaHash(location: { lat: number; lng: number }): string {
    // Simple grid-based hashing (in production, use proper geohashing)
    const latGrid = Math.floor(location.lat * 100);
    const lngGrid = Math.floor(location.lng * 100);
    return `${latGrid}_${lngGrid}`;
  }

  /**
   * Generate route hash
   */
  private getRouteHash(from: { lat: number; lng: number }, to: { lat: number; lng: number }): string {
    const fromHash = this.getAreaHash(from);
    const toHash = this.getAreaHash(to);
    return `${fromHash}_${toHash}`;
  }

  /**
   * Normalize features for model input
   */
  normalizeFeatures(features: FeatureVector): FeatureVector {
    return {
      distance: features.distance / 50, // Normalize to 0-1 range (assuming max 50km)
      driverRating: features.driverRating / 5, // Normalize to 0-1
      driverAcceptanceRate: features.driverAcceptanceRate,
      driverCancellationRate: features.driverCancellationRate,
      estimatedETA: features.estimatedETA / 60, // Normalize to 0-1 (assuming max 60 min)
      hourOfDay: features.hourOfDay / 24,
      dayOfWeek: features.dayOfWeek / 7,
      isRushHour: features.isRushHour,
      historicalAcceptanceProbability: features.historicalAcceptanceProbability,
      driverUtilizationRate: features.driverUtilizationRate,
      geographicDemandScore: features.geographicDemandScore,
      trafficMultiplier: (features.trafficMultiplier - 1) / 2, // Normalize assuming max 3x
      weatherScore: features.weatherScore,
      driverRecentRides: features.driverRecentRides / 50, // Normalize assuming max 50 rides
      avgCompletionTime: features.avgCompletionTime / 60,
      surgeMultiplier: (features.surgeMultiplier - 1) / 4, // Normalize assuming max 5x
    };
  }

  /**
   * Validate feature vector completeness
   */
  validateFeatures(features: FeatureVector): boolean {
    const requiredFields: (keyof FeatureVector)[] = [
      'distance',
      'driverRating',
      'driverAcceptanceRate',
      'estimatedETA',
      'hourOfDay',
      'dayOfWeek',
    ];

    for (const field of requiredFields) {
      if (features[field] === undefined || features[field] === null) {
        logger.warn(`Missing required feature: ${field}`);
        return false;
      }
    }

    return true;
  }
}

/**
 * Feature importance tracker for model interpretability
 */
export class FeatureImportanceTracker {
  private redis: Redis;

  constructor(redisClient: Redis) {
    this.redis = redisClient;
  }

  /**
   * Track feature importance from SHAP values or model weights
   */
  async trackImportance(features: string[], importanceScores: number[]): Promise<void> {
    const importance = features.reduce((acc, feature, idx) => {
      acc[feature] = importanceScores[idx];
      return acc;
    }, {} as Record<string, number>);

    await this.redis.hset('ml:feature_importance', importance);
  }

  /**
   * Get feature importance rankings
   */
  async getImportanceRankings(): Promise<Record<string, number>> {
    const data = await this.redis.hgetall('ml:feature_importance');
    return Object.entries(data).reduce((acc, [key, value]) => {
      acc[key] = parseFloat(value);
      return acc;
    }, {} as Record<string, number>);
  }
}
