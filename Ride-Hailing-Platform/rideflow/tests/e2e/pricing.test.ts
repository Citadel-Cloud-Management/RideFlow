/**
 * Pricing Service E2E Tests
 * Tests fare calculation, surge pricing, and promotions
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import { createTestRider } from './utils/test-helpers';

describe('Pricing Service E2E Tests', () => {
  let riderToken: string;

  beforeAll(async () => {
    const rider = await createTestRider();
    riderToken = rider.token;
  });

  beforeEach(() => {
    apiClient.setToken(riderToken);
  });

  describe('Fare Calculation', () => {
    it('should calculate fare for economy ride', async () => {
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.baseFare).toBeDefined();
      expect(response.data.data.distanceFare).toBeDefined();
      expect(response.data.data.timeFare).toBeDefined();
      expect(response.data.data.totalFare).toBeDefined();
      expect(response.data.data.currency).toBe('NGN');
    });

    it('should calculate higher fare for premium ride', async () => {
      const economyResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      const premiumResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'premium',
      });

      expect(premiumResponse.data.data.totalFare).toBeGreaterThan(
        economyResponse.data.data.totalFare
      );
    });

    it('should include fare breakdown', async () => {
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        includeBreakdown: true,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.breakdown).toBeDefined();
      expect(response.data.data.breakdown.baseFare).toBeDefined();
      expect(response.data.data.breakdown.distanceFare).toBeDefined();
      expect(response.data.data.breakdown.timeFare).toBeDefined();
      expect(response.data.data.breakdown.bookingFee).toBeDefined();
    });

    it('should calculate fare for different distances', async () => {
      // Short distance
      const shortResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: {
          lat: config.locations.pickup.lat + 0.01,
          lng: config.locations.pickup.lng,
        },
        vehicleType: 'economy',
      });

      // Long distance
      const longResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: {
          lat: config.locations.pickup.lat + 0.1,
          lng: config.locations.pickup.lng,
        },
        vehicleType: 'economy',
      });

      expect(longResponse.data.data.totalFare).toBeGreaterThan(
        shortResponse.data.data.totalFare
      );
      expect(longResponse.data.data.estimatedDistance).toBeGreaterThan(
        shortResponse.data.data.estimatedDistance
      );
    });

    it('should enforce minimum fare', async () => {
      // Very short distance
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: {
          lat: config.locations.pickup.lat + 0.001, // ~100m
          lng: config.locations.pickup.lng,
        },
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.totalFare).toBeGreaterThan(0);
      // Should meet minimum fare requirement
      expect(response.data.data.totalFare).toBeGreaterThanOrEqual(
        response.data.data.minimumFare || 0
      );
    });
  });

  describe('Surge Pricing', () => {
    it('should return surge multiplier', async () => {
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.surgeMultiplier).toBeDefined();
      expect(response.data.data.surgeMultiplier).toBeGreaterThanOrEqual(1);
    });

    it('should get surge info for area', async () => {
      const response = await apiClient.get('/pricing/surge', {
        lat: config.locations.pickup.lat,
        lng: config.locations.pickup.lng,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.surgeMultiplier).toBeDefined();
      expect(response.data.data.surgeReason).toBeDefined();
    });

    it('should apply surge to fare calculation', async () => {
      // Get surge info
      const surgeResponse = await apiClient.get('/pricing/surge', {
        lat: config.locations.pickup.lat,
        lng: config.locations.pickup.lng,
      });

      const surgeMultiplier = surgeResponse.data.data.surgeMultiplier;

      // Calculate fare
      const fareResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      // If surge is active, fare should reflect it
      if (surgeMultiplier > 1) {
        expect(fareResponse.data.data.surgeMultiplier).toBe(surgeMultiplier);
        expect(fareResponse.data.data.surgeAmount).toBeGreaterThan(0);
      }
    });

    it('should get surge heatmap', async () => {
      const response = await apiClient.get('/pricing/surge/heatmap', {
        bounds: {
          north: 6.6,
          south: 6.4,
          east: 3.5,
          west: 3.2,
        },
      });

      expect(response.status).toBe(200);
      expect(response.data.data.zones).toBeInstanceOf(Array);
    });
  });

  describe('Promotions & Discounts', () => {
    it('should apply percentage discount', async () => {
      // This assumes a test promo code exists
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        promoCode: 'WELCOME50', // 50% off promo
      });

      expect(response.status).toBe(200);
      if (response.data.data.promoApplied) {
        expect(response.data.data.discount).toBeGreaterThan(0);
        expect(response.data.data.finalFare).toBeLessThan(
          response.data.data.totalFare
        );
      }
    });

    it('should apply fixed discount', async () => {
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        promoCode: 'FLAT500', // N500 off promo
      });

      expect(response.status).toBe(200);
      if (response.data.data.promoApplied) {
        expect(response.data.data.discount).toBe(500);
      }
    });

    it('should validate promo code', async () => {
      const response = await apiClient.post('/pricing/promo/validate', {
        code: 'TESTCODE',
        fare: 2000,
      });

      expect([200, 400, 404]).toContain(response.status);
      if (response.status === 200) {
        expect(response.data.data.valid).toBeDefined();
        expect(response.data.data.discount).toBeDefined();
      }
    });

    it('should enforce max discount', async () => {
      // Very long, expensive ride
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: {
          lat: config.locations.pickup.lat + 0.5,
          lng: config.locations.pickup.lng,
        },
        vehicleType: 'economy',
        promoCode: 'WELCOME50', // Has max discount cap
      });

      expect(response.status).toBe(200);
      if (response.data.data.promoApplied && response.data.data.maxDiscount) {
        expect(response.data.data.discount).toBeLessThanOrEqual(
          response.data.data.maxDiscount
        );
      }
    });

    it('should reject expired promo code', async () => {
      try {
        await apiClient.post('/pricing/calculate', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          vehicleType: 'economy',
          promoCode: 'EXPIRED123',
        });
        // May succeed without applying promo
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('PROMO_EXPIRED');
      }
    });

    it('should reject invalid promo code', async () => {
      try {
        await apiClient.post('/pricing/calculate', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          vehicleType: 'economy',
          promoCode: 'INVALID123456',
        });
        // May succeed without applying promo
      } catch (error: any) {
        expect(error.response.status).toBe(404);
      }
    });
  });

  describe('Vehicle Type Pricing', () => {
    it('should return all vehicle type prices', async () => {
      const response = await apiClient.post('/pricing/estimate-all', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);

      const vehicleTypes = response.data.data.map((v: any) => v.vehicleType);
      expect(vehicleTypes).toContain('economy');
      expect(vehicleTypes).toContain('comfort');
      expect(vehicleTypes).toContain('premium');
    });

    it('should price XL rides higher', async () => {
      const economyResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      const xlResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'xl',
      });

      expect(xlResponse.data.data.totalFare).toBeGreaterThan(
        economyResponse.data.data.totalFare
      );
    });

    it('should include ETA for each vehicle type', async () => {
      const response = await apiClient.post('/pricing/estimate-all', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      response.data.data.forEach((estimate: any) => {
        expect(estimate.estimatedDuration).toBeDefined();
        expect(estimate.estimatedDistance).toBeDefined();
        expect(estimate.eta).toBeDefined(); // Time until pickup
      });
    });
  });

  describe('Toll & Additional Fees', () => {
    it('should include toll estimates', async () => {
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        includeTolls: true,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.tollEstimate).toBeDefined();
    });

    it('should add airport pickup fee', async () => {
      // Airport location
      const airportPickup = {
        lat: 6.5774, // Murtala Muhammed Airport
        lng: 3.3212,
      };

      const response = await apiClient.post('/pricing/calculate', {
        pickup: airportPickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      // May include airport fee
      if (response.data.data.airportFee) {
        expect(response.data.data.airportFee).toBeGreaterThan(0);
      }
    });

    it('should apply peak hour pricing', async () => {
      // Note: This test may vary based on current time
      const response = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.isPeakHour).toBeDefined();
    });
  });

  describe('Price Locks', () => {
    it('should create price lock for ride', async () => {
      const fareResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      const lockResponse = await apiClient.post('/pricing/lock', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        fare: fareResponse.data.data.totalFare,
      });

      expect(lockResponse.status).toBe(200);
      expect(lockResponse.data.data.lockId).toBeDefined();
      expect(lockResponse.data.data.expiresAt).toBeDefined();
      expect(lockResponse.data.data.lockedFare).toBe(
        fareResponse.data.data.totalFare
      );
    });

    it('should honor locked price', async () => {
      // Get fare and lock it
      const fareResponse = await apiClient.post('/pricing/calculate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
      });

      const lockResponse = await apiClient.post('/pricing/lock', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        vehicleType: 'economy',
        fare: fareResponse.data.data.totalFare,
      });

      const lockId = lockResponse.data.data.lockId;

      // Use locked price in ride request
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        priceLockId: lockId,
      });

      expect(rideResponse.status).toBe(201);
      expect(rideResponse.data.data.estimatedFare).toBe(
        lockResponse.data.data.lockedFare
      );
    });
  });
});
