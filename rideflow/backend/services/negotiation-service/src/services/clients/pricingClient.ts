import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { VehicleType } from '../../types/index';

const client = axios.create({
  baseURL: config.services.pricing,
  timeout: 5000,
});

export interface PricingEstimate {
  estimatedFare: number;
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  distance: number;
  duration: number;
  surgeMultiplier: number;
  currency: string;
}

export const pricingClient = {
  async getEstimate(params: {
    pickup: { lat: number; lng: number };
    dropoff: { lat: number; lng: number };
    vehicleType: VehicleType;
  }): Promise<PricingEstimate> {
    try {
      const response = await client.post('/api/v1/pricing/estimate', {
        pickup: params.pickup,
        dropoff: params.dropoff,
        vehicleTypes: [params.vehicleType],
      });

      const estimate = response.data.estimates?.[0] || response.data.data?.estimates?.[0];

      return {
        estimatedFare: estimate.estimatedFare || estimate.fare,
        baseFare: estimate.breakdown?.baseFare || estimate.baseFare || 0,
        distanceFare: estimate.breakdown?.distanceFare || estimate.distanceFare || 0,
        timeFare: estimate.breakdown?.timeFare || estimate.timeFare || 0,
        distance: estimate.distance || 0,
        duration: estimate.duration || 0,
        surgeMultiplier: estimate.surgeMultiplier || 1.0,
        currency: estimate.currency || 'NGN',
      };
    } catch (error: any) {
      logger.error({ error }, 'Failed to get pricing estimate');

      // Return a fallback estimate for development
      const distance = 5000; // 5km default
      const baseFare = 500;
      const distanceFare = distance * 0.1;
      const timeFare = 200;

      return {
        estimatedFare: baseFare + distanceFare + timeFare,
        baseFare,
        distanceFare,
        timeFare,
        distance,
        duration: 900, // 15 minutes
        surgeMultiplier: 1.0,
        currency: 'NGN',
      };
    }
  },
};
