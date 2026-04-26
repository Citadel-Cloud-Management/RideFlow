import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { Driver, VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.driver,
  timeout: 5000,
});

export const driverClient = {
  /**
   * Get driver details by ID
   */
  async getDriver(driverId: string): Promise<Driver | null> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}`);
      return {
        id: response.data.id,
        userId: response.data.userId,
        firstName: response.data.firstName,
        lastName: response.data.lastName,
        phone: response.data.phone,
        rating: response.data.rating || 5.0,
        totalRides: response.data.totalRides || 0,
        acceptanceRate: response.data.acceptanceRate || 0.8,
        vehicleType: response.data.vehicle?.type || VehicleType.ECONOMY,
        vehicle: response.data.vehicle || {
          make: '',
          model: '',
          year: 2020,
          color: '',
          licensePlate: '',
        },
        location: response.data.location || { lat: 0, lng: 0 },
        status: response.data.status || 'offline',
        lastLocationUpdate: new Date(response.data.lastLocationUpdate || Date.now()),
      };
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to get driver from service');
      return null;
    }
  },

  /**
   * Get multiple drivers
   */
  async getDrivers(driverIds: string[]): Promise<Driver[]> {
    try {
      const response = await client.post('/api/v1/drivers/bulk', { ids: driverIds });
      return response.data.drivers || [];
    } catch (error) {
      logger.error({ error }, 'Failed to get bulk drivers');
      return [];
    }
  },

  /**
   * Notify driver of ride request
   */
  async notifyRideRequest(
    driverId: string,
    rideDetails: {
      rideId: string;
      pickup: { lat: number; lng: number; address?: string };
      dropoff: { lat: number; lng: number; address?: string };
      estimatedFare: number;
      distance: number;
      timeout: number;
    }
  ): Promise<boolean> {
    try {
      await client.post(`/api/v1/drivers/${driverId}/notify`, {
        type: 'ride_request',
        data: rideDetails,
      });
      return true;
    } catch (error) {
      logger.error({ error, driverId }, 'Failed to notify driver');
      return false;
    }
  },

  /**
   * Update driver status
   */
  async updateStatus(driverId: string, status: string): Promise<void> {
    try {
      await client.patch(`/api/v1/drivers/${driverId}/status`, { status });
    } catch (error) {
      logger.error({ error, driverId, status }, 'Failed to update driver status');
    }
  },
};
