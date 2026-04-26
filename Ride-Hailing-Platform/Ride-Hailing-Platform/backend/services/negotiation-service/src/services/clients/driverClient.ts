import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { DriverInfo, VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.driver,
  timeout: 5000,
});

export const driverClient = {
  async getDriver(driverId: string): Promise<DriverInfo | null> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}`);
      const data = response.data.driver || response.data.data?.driver || response.data;

      return {
        id: data.id,
        firstName: data.firstName || data.first_name || 'Driver',
        lastName: data.lastName || data.last_name || '',
        phone: data.phone || '',
        avatar: data.avatar,
        rating: data.rating || 4.5,
        totalRides: data.totalRides || data.total_rides || 0,
        vehicle: {
          make: data.vehicle?.make || 'Toyota',
          model: data.vehicle?.model || 'Camry',
          color: data.vehicle?.color || 'Black',
          licensePlate: data.vehicle?.licensePlate || data.vehicle?.license_plate || 'XXX-XXX',
          type: (data.vehicle?.type || 'economy') as VehicleType,
        },
        location: data.location || { lat: 0, lng: 0 },
        eta: data.eta,
      };
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to get driver info');
      return null;
    }
  },

  async getDriverLocation(driverId: string): Promise<{ lat: number; lng: number } | null> {
    try {
      const response = await client.get(`/api/v1/drivers/${driverId}/location`);
      return response.data.location || response.data.data?.location;
    } catch (error: any) {
      logger.error({ error, driverId }, 'Failed to get driver location');
      return null;
    }
  },
};
