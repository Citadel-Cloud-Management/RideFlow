import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { Driver, Location, VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.driver,
  timeout: 10000,
});

// ===========================================
// DRIVER SERVICE CLIENT
// ===========================================
export const driverClient = {
  /**
   * Get driver details by ID
   */
  async getDriver(driverId: string): Promise<Driver> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}`);
      return this.mapToDriver(response.data);
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get driver');
      throw new Error('Failed to get driver details');
    }
  },

  /**
   * Get driver's current location
   */
  async getDriverLocation(driverId: string): Promise<Location | null> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}/location`);
      return response.data.location;
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get driver location');
      return null;
    }
  },

  /**
   * Update driver status
   */
  async updateDriverStatus(driverId: string, status: 'online' | 'offline' | 'busy'): Promise<void> {
    try {
      await client.patch(`/api/v1/drivers/${driverId}/status`, { status });
    } catch (error) {
      logger.error({ error, driverId, status }, 'Failed to update driver status');
    }
  },

  /**
   * Get driver's vehicle details
   */
  async getVehicle(driverId: string): Promise<{
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    type: VehicleType;
  } | null> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}/vehicle`);
      return response.data;
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get vehicle details');
      return null;
    }
  },

  /**
   * Update driver's current ride
   */
  async setCurrentRide(driverId: string, rideId: string | null): Promise<void> {
    try {
      await client.patch(`/api/v1/drivers/${driverId}/current-ride`, { rideId });
    } catch (error) {
      logger.error({ error, driverId, rideId }, 'Failed to set current ride');
    }
  },

  /**
   * Get driver statistics
   */
  async getDriverStats(driverId: string): Promise<{
    totalRides: number;
    completedRides: number;
    cancelledRides: number;
    rating: number;
    totalEarnings: number;
    onlineHours: number;
  }> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}/stats`);
      return response.data;
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get driver stats');
      return {
        totalRides: 0,
        completedRides: 0,
        cancelledRides: 0,
        rating: 0,
        totalEarnings: 0,
        onlineHours: 0,
      };
    }
  },

  /**
   * Update driver rating after ride
   */
  async updateDriverRating(driverId: string, rating: number): Promise<void> {
    try {
      await client.post(`/api/v1/drivers/${driverId}/ratings`, { rating });
    } catch (error) {
      logger.error({ error, driverId, rating }, 'Failed to update driver rating');
    }
  },

  /**
   * Map API response to Driver type
   */
  mapToDriver(data: any): Driver {
    return {
      id: data.id,
      userId: data.userId,
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      avatar: data.avatar,
      rating: data.rating || 5.0,
      totalRides: data.totalRides || 0,
      vehicleType: data.vehicle?.type || VehicleType.ECONOMY,
      vehicle: {
        make: data.vehicle?.make || '',
        model: data.vehicle?.model || '',
        year: data.vehicle?.year || 2020,
        color: data.vehicle?.color || '',
        licensePlate: data.vehicle?.licensePlate || '',
      },
      location: data.location || { lat: 0, lng: 0 },
      eta: data.eta,
    };
  },
};
