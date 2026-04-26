import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { Location, VehicleType, RideEstimate } from '../../types/index';

const client = axios.create({
  baseURL: config.services.pricing,
  timeout: 10000,
});

// ===========================================
// PRICING SERVICE CLIENT
// ===========================================
export const pricingClient = {
  /**
   * Get fare estimates for a ride
   */
  async getEstimates(params: {
    pickup: Location;
    dropoff: Location;
    vehicleTypes: VehicleType[];
  }): Promise<RideEstimate[]> {
    try {
      const response = await client.post('/api/v1/pricing/estimate', {
        pickup: {
          lat: params.pickup.lat,
          lng: params.pickup.lng,
        },
        dropoff: {
          lat: params.dropoff.lat,
          lng: params.dropoff.lng,
        },
        vehicleTypes: params.vehicleTypes,
      });

      return response.data.estimates;
    } catch (error) {
      logger.error({ error }, 'Failed to get pricing estimates');

      // Return fallback estimates if pricing service is down
      return params.vehicleTypes.map((vehicleType) => {
        const estimatedFare = this.getFallbackFare(vehicleType);
        const platformFee = Math.round(estimatedFare * 0.2); // 20% platform fee
        const driverEarnings = estimatedFare - platformFee;
        return {
          vehicleType,
          estimatedFare,
          platformFee,
          driverEarnings,
          estimatedDuration: 900, // 15 minutes default
          estimatedDistance: 5000, // 5km default
          currency: 'NGN',
          surgeMultiplier: 1,
          breakdown: {
            baseFare: 300,
            distanceFare: 100,
            timeFare: 50,
            surgeFee: 0,
            bookingFee: 50,
            taxes: 0,
          },
        };
      });
    }
  },

  /**
   * Calculate actual fare after ride completion
   */
  async calculateActualFare(params: {
    rideId: string;
    estimatedFare: number;
    distance: number;
    duration: number;
    surgeMultiplier: number;
  }): Promise<number> {
    try {
      const response = await client.post('/api/v1/pricing/calculate', {
        rideId: params.rideId,
        estimatedFare: params.estimatedFare,
        actualDistance: params.distance,
        actualDuration: params.duration,
        surgeMultiplier: params.surgeMultiplier,
      });

      return response.data.actualFare;
    } catch (error) {
      logger.error({ error }, 'Failed to calculate actual fare');
      // Return estimated fare as fallback
      return params.estimatedFare;
    }
  },

  /**
   * Calculate ETA between two points
   */
  async calculateETA(origin: Location, destination: Location): Promise<number> {
    try {
      const response = await client.get('/api/v1/pricing/eta', {
        params: {
          originLat: origin.lat,
          originLng: origin.lng,
          destLat: destination.lat,
          destLng: destination.lng,
        },
      });

      return response.data.eta; // in seconds
    } catch (error) {
      logger.error({ error }, 'Failed to calculate ETA');
      // Return a default ETA
      return 600; // 10 minutes
    }
  },

  /**
   * Get surge multiplier for a location
   */
  async getSurgeMultiplier(location: Location): Promise<number> {
    try {
      const response = await client.get('/api/v1/pricing/surge', {
        params: {
          lat: location.lat,
          lng: location.lng,
        },
      });

      return response.data.multiplier;
    } catch (error) {
      logger.error({ error }, 'Failed to get surge multiplier');
      return 1; // No surge as fallback
    }
  },

  /**
   * Apply promo code
   */
  async applyPromoCode(params: {
    code: string;
    riderId: string;
    fare: number;
  }): Promise<{ discount: number; newFare: number; message: string }> {
    try {
      const response = await client.post('/api/v1/pricing/promo/apply', params);
      return response.data;
    } catch (error: any) {
      logger.error({ error }, 'Failed to apply promo code');
      throw new Error(error.response?.data?.message || 'Invalid promo code');
    }
  },

  /**
   * Fallback fare calculation when service is unavailable
   */
  getFallbackFare(vehicleType: VehicleType): number {
    const baseFares: Record<VehicleType, number> = {
      [VehicleType.ECONOMY]: 500,
      [VehicleType.COMFORT]: 800,
      [VehicleType.PREMIUM]: 1500,
      [VehicleType.XL]: 1200,
      [VehicleType.BIKE]: 300,
      [VehicleType.POOL]: 350,
    };

    return baseFares[vehicleType] || 500;
  },
};
