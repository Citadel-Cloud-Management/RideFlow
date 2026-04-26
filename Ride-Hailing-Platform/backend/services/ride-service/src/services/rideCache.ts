import { redis } from '../database/index';
import { Ride, Location } from '../types/index';
import { logger } from '../config/logger';

const RIDE_PREFIX = 'ride:';
const PENDING_DRIVER_PREFIX = 'ride:pending_driver:';
const DECLINED_DRIVERS_PREFIX = 'ride:declined_drivers:';
const DRIVER_LOCATION_PREFIX = 'ride:driver_location:';

const RIDE_TTL = 24 * 60 * 60; // 24 hours
const PENDING_DRIVER_TTL = 60; // 60 seconds
const DECLINED_DRIVERS_TTL = 10 * 60; // 10 minutes

// ===========================================
// RIDE CACHE SERVICE
// ===========================================
export class RideCache {
  // ===========================================
  // RIDE DATA
  // ===========================================
  async setRide(ride: Ride): Promise<void> {
    try {
      await redis.setex(
        `${RIDE_PREFIX}${ride.id}`,
        RIDE_TTL,
        JSON.stringify(ride)
      );
    } catch (error) {
      logger.error({ error, rideId: ride.id }, 'Failed to cache ride');
    }
  }

  async getRide(rideId: string): Promise<Ride | null> {
    try {
      const data = await redis.get(`${RIDE_PREFIX}${rideId}`);
      if (!data) return null;

      const ride = JSON.parse(data);
      // Convert date strings back to Date objects
      return {
        ...ride,
        scheduledAt: ride.scheduledAt ? new Date(ride.scheduledAt) : undefined,
        requestedAt: new Date(ride.requestedAt),
        driverAssignedAt: ride.driverAssignedAt ? new Date(ride.driverAssignedAt) : undefined,
        driverArrivedAt: ride.driverArrivedAt ? new Date(ride.driverArrivedAt) : undefined,
        startedAt: ride.startedAt ? new Date(ride.startedAt) : undefined,
        completedAt: ride.completedAt ? new Date(ride.completedAt) : undefined,
        cancelledAt: ride.cancelledAt ? new Date(ride.cancelledAt) : undefined,
        createdAt: new Date(ride.createdAt),
        updatedAt: new Date(ride.updatedAt),
      };
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to get ride from cache');
      return null;
    }
  }

  async deleteRide(rideId: string): Promise<void> {
    try {
      await redis.del(`${RIDE_PREFIX}${rideId}`);
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to delete ride from cache');
    }
  }

  // ===========================================
  // PENDING DRIVER
  // ===========================================
  async setPendingDriver(rideId: string, driverId: string, ttlMs?: number): Promise<void> {
    try {
      const ttl = Math.ceil((ttlMs || PENDING_DRIVER_TTL * 1000) / 1000);
      await redis.setex(
        `${PENDING_DRIVER_PREFIX}${rideId}`,
        ttl,
        driverId
      );
    } catch (error) {
      logger.error({ error, rideId, driverId }, 'Failed to set pending driver');
    }
  }

  async getPendingDriver(rideId: string): Promise<string | null> {
    try {
      return await redis.get(`${PENDING_DRIVER_PREFIX}${rideId}`);
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to get pending driver');
      return null;
    }
  }

  async clearPendingDriver(rideId: string): Promise<void> {
    try {
      await redis.del(`${PENDING_DRIVER_PREFIX}${rideId}`);
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to clear pending driver');
    }
  }

  // ===========================================
  // DECLINED DRIVERS
  // ===========================================
  async addDeclinedDriver(rideId: string, driverId: string): Promise<void> {
    try {
      const key = `${DECLINED_DRIVERS_PREFIX}${rideId}`;
      await redis.sadd(key, driverId);
      await redis.expire(key, DECLINED_DRIVERS_TTL);
    } catch (error) {
      logger.error({ error, rideId, driverId }, 'Failed to add declined driver');
    }
  }

  async getDeclinedDrivers(rideId: string): Promise<string[]> {
    try {
      return await redis.smembers(`${DECLINED_DRIVERS_PREFIX}${rideId}`);
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to get declined drivers');
      return [];
    }
  }

  async clearDeclinedDrivers(rideId: string): Promise<void> {
    try {
      await redis.del(`${DECLINED_DRIVERS_PREFIX}${rideId}`);
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to clear declined drivers');
    }
  }

  // ===========================================
  // DRIVER LOCATION TRACKING
  // ===========================================
  async setDriverLocation(rideId: string, location: Location, eta: number): Promise<void> {
    try {
      await redis.setex(
        `${DRIVER_LOCATION_PREFIX}${rideId}`,
        60, // 60 seconds TTL
        JSON.stringify({ location, eta, timestamp: Date.now() })
      );
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to set driver location');
    }
  }

  async getDriverLocation(rideId: string): Promise<{ location: Location; eta: number; timestamp: number } | null> {
    try {
      const data = await redis.get(`${DRIVER_LOCATION_PREFIX}${rideId}`);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to get driver location');
      return null;
    }
  }

  // ===========================================
  // ACTIVE RIDES BY USER
  // ===========================================
  async setActiveRideForRider(riderId: string, rideId: string): Promise<void> {
    try {
      await redis.setex(`rider:active_ride:${riderId}`, RIDE_TTL, rideId);
    } catch (error) {
      logger.error({ error, riderId, rideId }, 'Failed to set active ride for rider');
    }
  }

  async getActiveRideForRider(riderId: string): Promise<string | null> {
    try {
      return await redis.get(`rider:active_ride:${riderId}`);
    } catch (error) {
      logger.error({ error, riderId }, 'Failed to get active ride for rider');
      return null;
    }
  }

  async clearActiveRideForRider(riderId: string): Promise<void> {
    try {
      await redis.del(`rider:active_ride:${riderId}`);
    } catch (error) {
      logger.error({ error, riderId }, 'Failed to clear active ride for rider');
    }
  }

  async setActiveRideForDriver(driverId: string, rideId: string): Promise<void> {
    try {
      await redis.setex(`driver:active_ride:${driverId}`, RIDE_TTL, rideId);
    } catch (error) {
      logger.error({ error, driverId, rideId }, 'Failed to set active ride for driver');
    }
  }

  async getActiveRideForDriver(driverId: string): Promise<string | null> {
    try {
      return await redis.get(`driver:active_ride:${driverId}`);
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get active ride for driver');
      return null;
    }
  }

  async clearActiveRideForDriver(driverId: string): Promise<void> {
    try {
      await redis.del(`driver:active_ride:${driverId}`);
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to clear active ride for driver');
    }
  }

  // ===========================================
  // METRICS
  // ===========================================
  async incrementMetric(metric: string, value: number = 1): Promise<void> {
    try {
      await redis.incrby(`metrics:${metric}:${this.getHourKey()}`, value);
      await redis.expire(`metrics:${metric}:${this.getHourKey()}`, 24 * 60 * 60);
    } catch (error) {
      logger.error({ error, metric }, 'Failed to increment metric');
    }
  }

  private getHourKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${now.getHours()}`;
  }
}

export const rideCache = new RideCache();
