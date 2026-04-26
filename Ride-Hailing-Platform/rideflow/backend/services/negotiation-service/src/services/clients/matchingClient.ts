import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.matching,
  timeout: 5000,
});

export interface MatchedDriver {
  driverId: string;
  eta: number;
  distance: number;
  score: number;
}

export interface MatchResult {
  drivers: MatchedDriver[];
  searchRadius: number;
}

export const matchingClient = {
  async findDrivers(params: {
    pickup: { lat: number; lng: number };
    vehicleType: VehicleType;
    maxDistance: number;
    maxDrivers: number;
    excludeDrivers?: string[];
  }): Promise<MatchResult> {
    try {
      const response = await client.post('/api/v1/matching/find', {
        pickup: params.pickup,
        vehicleType: params.vehicleType,
        maxDistance: params.maxDistance,
        maxDrivers: params.maxDrivers,
        excludeDrivers: params.excludeDrivers || [],
      });

      return {
        drivers: response.data.drivers || response.data.data?.drivers || [],
        searchRadius: response.data.searchRadius || params.maxDistance,
      };
    } catch (error: any) {
      logger.error({ error }, 'Failed to find drivers');
      return { drivers: [], searchRadius: params.maxDistance };
    }
  },
};
