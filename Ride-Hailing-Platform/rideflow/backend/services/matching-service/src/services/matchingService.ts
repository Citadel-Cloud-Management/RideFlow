import { getDistance } from 'geolib';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { driverLocationStore, matchStore } from '../database/redis';
import { driverClient } from './clients/driverClient';
import { eventPublisher } from '../events/publisher';
import {
  Location,
  VehicleType,
  MatchRequest,
  MatchedDriver,
  MatchResult,
  AreaStats,
  DriverStatus,
  GeoSearchResult,
} from '../types/index';

// ===========================================
// MATCHING ALGORITHM WEIGHTS
// ===========================================
const WEIGHTS = {
  DISTANCE: 0.4,
  RATING: 0.3,
  ACCEPTANCE_RATE: 0.2,
  RESPONSE_TIME: 0.1,
};

// Average speed for ETA calculation (km/h)
const AVERAGE_SPEED_KMH = 30;

// ===========================================
// MATCHING SERVICE
// ===========================================
class MatchingService {
  /**
   * Find available drivers for a ride request
   */
  async findDrivers(request: MatchRequest): Promise<MatchResult> {
    const startTime = Date.now();
    const {
      rideId,
      pickup,
      vehicleType,
      maxDistance = config.matching.defaultSearchRadiusKm,
      maxDrivers = config.matching.maxDriversToNotify,
      excludeDrivers = [],
    } = request;

    logger.info({ rideId, pickup, vehicleType }, 'Starting driver search');

    // Find nearby drivers using Redis GEO
    const nearbyDrivers = await driverLocationStore.findNearbyDrivers(
      pickup.lat,
      pickup.lng,
      maxDistance,
      {
        vehicleType,
        limit: maxDrivers * 3, // Get more to allow for filtering
        excludeDrivers,
      }
    );

    if (nearbyDrivers.length === 0) {
      logger.warn({ rideId }, 'No drivers found nearby');

      // Try expanding search radius
      const expandedDrivers = await this.expandedSearch(
        pickup,
        vehicleType,
        maxDistance,
        excludeDrivers
      );

      if (expandedDrivers.length === 0) {
        await eventPublisher.publishNoDriversFound(rideId, 'No drivers available');
        return {
          rideId,
          drivers: [],
          searchRadiusKm: config.matching.maxSearchRadiusKm,
          timestamp: new Date(),
        };
      }

      nearbyDrivers.push(...expandedDrivers);
    }

    // Score and rank drivers
    const scoredDrivers = await this.scoreDrivers(
      nearbyDrivers,
      pickup,
      request.preferences
    );

    // Take top N drivers
    const topDrivers = scoredDrivers.slice(0, maxDrivers);

    logger.info(
      {
        rideId,
        driversFound: topDrivers.length,
        searchTimeMs: Date.now() - startTime,
      },
      'Driver search completed'
    );

    // Store pending match
    await matchStore.storePendingMatch(rideId, {
      riderId: request.riderId,
      pickup,
      dropoff: request.dropoff,
      vehicleType,
      notifiedDrivers: topDrivers.map((d) => d.driverId),
      createdAt: new Date(),
    });

    return {
      rideId,
      drivers: topDrivers,
      searchRadiusKm: maxDistance,
      timestamp: new Date(),
    };
  }

  /**
   * Get the single best match for a ride
   */
  async getBestMatch(request: MatchRequest): Promise<MatchedDriver | null> {
    const result = await this.findDrivers({
      ...request,
      maxDrivers: 1,
    });

    return result.drivers[0] || null;
  }

  /**
   * Expand search radius to find more drivers
   */
  private async expandedSearch(
    pickup: Location,
    vehicleType: VehicleType,
    currentRadius: number,
    excludeDrivers: string[]
  ): Promise<GeoSearchResult[]> {
    const maxRadius = config.matching.maxSearchRadiusKm;

    if (currentRadius >= maxRadius) {
      return [];
    }

    // Try with max radius
    return driverLocationStore.findNearbyDrivers(pickup.lat, pickup.lng, maxRadius, {
      vehicleType,
      excludeDrivers,
      limit: 20,
    });
  }

  /**
   * Score and rank drivers based on multiple factors
   */
  private async scoreDrivers(
    drivers: GeoSearchResult[],
    pickup: Location,
    preferences?: {
      prioritizeRating?: boolean;
      prioritizeDistance?: boolean;
      minRating?: number;
    }
  ): Promise<MatchedDriver[]> {
    const scoredDrivers: MatchedDriver[] = [];

    // OPTIMIZATION: Batch fetch all driver details instead of sequential queries
    const driverIds = drivers.map(d => d.key);
    let driverInfoMap: Map<string, any>;

    try {
      // Batch fetch all driver details in a single request
      const driverInfos = await driverClient.getDrivers(driverIds);
      driverInfoMap = new Map(driverInfos.map(d => [d.id, d]));
    } catch (error) {
      logger.error({ error }, 'Failed to batch fetch driver info');
      // Fallback to empty map if batch fetch fails
      driverInfoMap = new Map();
    }

    // Filter by minimum rating
    const minRating = preferences?.minRating || config.matching.minDriverRating;

    for (const driver of drivers) {
      try {
        const driverInfo = driverInfoMap.get(driver.key);

        if (!driverInfo) {
          continue;
        }

        // Filter by minimum rating
        if (driverInfo.rating < minRating) {
          continue;
        }

        // Calculate distance in meters
        const distanceMeters = getDistance(
          { latitude: pickup.lat, longitude: pickup.lng },
          { latitude: driver.coordinates.latitude, longitude: driver.coordinates.longitude }
        );

        // Calculate ETA (seconds)
        const eta = Math.ceil((distanceMeters / 1000 / AVERAGE_SPEED_KMH) * 3600);

        // Calculate score
        const score = this.calculateScore(
          driver.distance,
          driverInfo.rating,
          driverInfo.acceptanceRate || 0.8,
          preferences
        );

        scoredDrivers.push({
          driverId: driver.key,
          distance: distanceMeters,
          eta,
          score,
          rating: driverInfo.rating,
          vehicleType: driverInfo.vehicleType,
          location: {
            lat: driver.coordinates.latitude,
            lng: driver.coordinates.longitude,
          },
        });
      } catch (error) {
        logger.error({ error, driverId: driver.key }, 'Failed to process driver info');
      }
    }

    // Sort by score (highest first)
    scoredDrivers.sort((a, b) => b.score - a.score);

    return scoredDrivers;
  }

  /**
   * Calculate driver matching score
   */
  private calculateScore(
    distanceKm: number,
    rating: number,
    acceptanceRate: number,
    preferences?: {
      prioritizeRating?: boolean;
      prioritizeDistance?: boolean;
    }
  ): number {
    // Normalize values to 0-1 scale
    const normalizedDistance = Math.max(0, 1 - distanceKm / config.matching.maxSearchRadiusKm);
    const normalizedRating = rating / 5;
    const normalizedAcceptance = acceptanceRate;

    // Apply weights
    let weights = { ...WEIGHTS };

    if (preferences?.prioritizeRating) {
      weights.RATING = 0.5;
      weights.DISTANCE = 0.2;
    } else if (preferences?.prioritizeDistance) {
      weights.DISTANCE = 0.6;
      weights.RATING = 0.2;
    }

    const score =
      normalizedDistance * weights.DISTANCE +
      normalizedRating * weights.RATING +
      normalizedAcceptance * weights.ACCEPTANCE_RATE;

    return Math.round(score * 100) / 100;
  }

  /**
   * Handle ride assignment notification
   */
  async notifyAssignment(rideId: string, driverId: string): Promise<void> {
    logger.info({ rideId, driverId }, 'Ride assigned to driver');

    // Remove pending match
    await matchStore.removePendingMatch(rideId);

    // Update driver status
    await driverLocationStore.updateDriverStatus(driverId, DriverStatus.BUSY);

    // Publish event
    await eventPublisher.publishRideAssigned(rideId, driverId);
  }

  /**
   * Handle ride cancellation
   */
  async notifyCancellation(rideId: string, driverId?: string): Promise<void> {
    logger.info({ rideId, driverId }, 'Ride cancelled');

    // Remove pending match
    await matchStore.removePendingMatch(rideId);

    // If driver was assigned, make them available again
    if (driverId) {
      await driverLocationStore.updateDriverStatus(driverId, DriverStatus.ONLINE);
    }

    // Publish event
    await eventPublisher.publishRideCancelled(rideId, driverId);
  }

  /**
   * Get area statistics
   */
  async getAreaStats(lat: number, lng: number, radiusKm: number): Promise<AreaStats> {
    // Get total drivers in area
    const allDrivers = await driverLocationStore.findNearbyDrivers(lat, lng, radiusKm, {
      limit: 100,
    });

    // Get available counts by vehicle type
    const byVehicleType = await driverLocationStore.getCountsByVehicleType(lat, lng, radiusKm);

    const availableCount = Object.values(byVehicleType).reduce((sum, count) => sum + count, 0);

    // Calculate average ETA
    let totalEta = 0;
    for (const driver of allDrivers.slice(0, 10)) {
      const distanceMeters = getDistance(
        { latitude: lat, longitude: lng },
        { latitude: driver.coordinates.latitude, longitude: driver.coordinates.longitude }
      );
      totalEta += (distanceMeters / 1000 / AVERAGE_SPEED_KMH) * 3600;
    }
    const averageEta = allDrivers.length > 0 ? totalEta / Math.min(allDrivers.length, 10) : 0;

    // Determine demand level
    let demandLevel: 'low' | 'normal' | 'high' | 'surge' = 'normal';
    if (availableCount <= 2) {
      demandLevel = 'surge';
    } else if (availableCount <= 5) {
      demandLevel = 'high';
    } else if (availableCount >= 15) {
      demandLevel = 'low';
    }

    return {
      totalDrivers: allDrivers.length,
      availableDrivers: availableCount,
      byVehicleType,
      averageEta: Math.round(averageEta),
      demandLevel,
    };
  }

  /**
   * Check if a specific driver is available
   */
  async isDriverAvailable(driverId: string): Promise<boolean> {
    const driverInfo = await driverLocationStore.getDriverInfo(driverId);
    return driverInfo?.status === DriverStatus.ONLINE;
  }

  /**
   * Update driver location
   */
  async updateDriverLocation(
    driverId: string,
    location: Location,
    status: DriverStatus,
    vehicleType: VehicleType,
    heading?: number,
    speed?: number
  ): Promise<void> {
    await driverLocationStore.updateLocation({
      driverId,
      location,
      status,
      vehicleType,
      heading,
      speed,
      timestamp: new Date(),
    });
  }

  /**
   * Remove driver from matching pool
   */
  async removeDriver(driverId: string): Promise<void> {
    await driverLocationStore.removeDriver(driverId);
    logger.info({ driverId }, 'Driver removed from matching pool');
  }
}

export const matchingService = new MatchingService();
