import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { Location, VehicleType, MatchedDriver } from '../../types/index';

const client = axios.create({
  baseURL: config.services.matching,
  timeout: 15000,
});

// ===========================================
// MATCHING SERVICE CLIENT
// ===========================================
export const matchingClient = {
  /**
   * Find available drivers near a pickup location
   */
  async findDrivers(params: {
    rideId: string;
    pickup: Location;
    vehicleType: VehicleType;
    maxDistance: number;
    maxDrivers?: number;
    excludeDrivers?: string[];
  }): Promise<{ drivers: MatchedDriver[] }> {
    try {
      const response = await client.post('/api/v1/matching/find', {
        rideId: params.rideId,
        pickup: {
          lat: params.pickup.lat,
          lng: params.pickup.lng,
        },
        vehicleType: params.vehicleType,
        maxDistance: params.maxDistance,
        maxDrivers: params.maxDrivers || 5,
        excludeDrivers: params.excludeDrivers || [],
      });

      return {
        drivers: response.data.drivers.map((d: any) => ({
          driverId: d.driverId,
          distance: d.distance,
          eta: d.eta,
          score: d.score,
        })),
      };
    } catch (error) {
      logger.error({ error, params }, 'Failed to find drivers');
      return { drivers: [] };
    }
  },

  /**
   * Get the best driver for a ride
   */
  async getBestMatch(params: {
    rideId: string;
    pickup: Location;
    dropoff: Location;
    vehicleType: VehicleType;
    preferences?: {
      prioritizeRating?: boolean;
      prioritizeDistance?: boolean;
      minRating?: number;
    };
  }): Promise<MatchedDriver | null> {
    try {
      const response = await client.post('/api/v1/matching/best', {
        rideId: params.rideId,
        pickup: params.pickup,
        dropoff: params.dropoff,
        vehicleType: params.vehicleType,
        preferences: params.preferences,
      });

      if (!response.data.driver) {
        return null;
      }

      return {
        driverId: response.data.driver.driverId,
        distance: response.data.driver.distance,
        eta: response.data.driver.eta,
        score: response.data.driver.score,
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get best match');
      return null;
    }
  },

  /**
   * Notify matching service that a ride has been assigned
   */
  async notifyAssignment(params: {
    rideId: string;
    driverId: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/matching/assigned', params);
    } catch (error) {
      logger.error({ error }, 'Failed to notify assignment');
    }
  },

  /**
   * Notify matching service that a ride has been cancelled
   */
  async notifyCancellation(params: {
    rideId: string;
    driverId?: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/matching/cancelled', params);
    } catch (error) {
      logger.error({ error }, 'Failed to notify cancellation');
    }
  },

  /**
   * Get driver availability stats for an area
   */
  async getAreaStats(params: {
    lat: number;
    lng: number;
    radiusKm: number;
  }): Promise<{
    totalDrivers: number;
    availableDrivers: number;
    byVehicleType: Record<VehicleType, number>;
  }> {
    try {
      const response = await client.get('/api/v1/matching/stats', {
        params: {
          lat: params.lat,
          lng: params.lng,
          radius: params.radiusKm,
        },
      });

      return response.data;
    } catch (error) {
      logger.error({ error }, 'Failed to get area stats');
      return {
        totalDrivers: 0,
        availableDrivers: 0,
        byVehicleType: {} as Record<VehicleType, number>,
      };
    }
  },

  /**
   * Check if a specific driver is available
   */
  async isDriverAvailable(driverId: string): Promise<boolean> {
    try {
      const response = await client.get(`/api/v1/matching/driver/${driverId}/available`);
      return response.data.available;
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to check driver availability');
      return false;
    }
  },
};
