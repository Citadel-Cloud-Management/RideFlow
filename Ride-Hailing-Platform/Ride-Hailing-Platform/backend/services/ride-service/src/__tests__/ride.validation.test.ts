import { describe, it, expect } from 'vitest';
import { rideValidation } from '../validation/ride.validation';
import { VehicleType } from '../types/index';

describe('Ride Validation Schemas', () => {
  describe('getEstimate', () => {
    it('should validate correct estimate request', () => {
      const validData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
        },
      };

      const result = rideValidation.getEstimate.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate estimate with vehicle types', () => {
      const validData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          vehicleTypes: [VehicleType.ECONOMY, VehicleType.COMFORT],
        },
      };

      const result = rideValidation.getEstimate.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject invalid latitude', () => {
      const invalidData = {
        body: {
          pickup: { lat: 100, lng: 3.3792 }, // lat out of range
          dropoff: { lat: 6.4549, lng: 3.3941 },
        },
      };

      const result = rideValidation.getEstimate.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject invalid longitude', () => {
      const invalidData = {
        body: {
          pickup: { lat: 6.5244, lng: 200 }, // lng out of range
          dropoff: { lat: 6.4549, lng: 3.3941 },
        },
      };

      const result = rideValidation.getEstimate.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject missing pickup', () => {
      const invalidData = {
        body: {
          dropoff: { lat: 6.4549, lng: 3.3941 },
        },
      };

      const result = rideValidation.getEstimate.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('createRide', () => {
    it('should validate correct ride creation request', () => {
      const validData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St, Ikeja',
          dropoffAddress: '456 Marina Rd, VI',
          vehicleType: VehicleType.ECONOMY,
        },
      };

      const result = rideValidation.createRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate ride with all optional fields', () => {
      const validData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St, Ikeja',
          dropoffAddress: '456 Marina Rd, VI',
          vehicleType: VehicleType.COMFORT,
          scheduledAt: '2025-12-01T10:00:00Z',
          paymentMethod: 'card',
          notes: 'Please call when arriving',
          promoCode: 'SAVE20',
        },
      };

      const result = rideValidation.createRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate ride with stops', () => {
      const validData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St, Ikeja',
          dropoffAddress: '456 Marina Rd, VI',
          vehicleType: VehicleType.ECONOMY,
          stops: [
            { location: { lat: 6.5000, lng: 3.3800 }, address: '789 Stop St' },
          ],
        },
      };

      const result = rideValidation.createRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject more than 3 stops', () => {
      const invalidData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St, Ikeja',
          dropoffAddress: '456 Marina Rd, VI',
          vehicleType: VehicleType.ECONOMY,
          stops: [
            { location: { lat: 6.5000, lng: 3.3800 }, address: 'Stop 1' },
            { location: { lat: 6.5100, lng: 3.3850 }, address: 'Stop 2' },
            { location: { lat: 6.5200, lng: 3.3900 }, address: 'Stop 3' },
            { location: { lat: 6.5300, lng: 3.3950 }, address: 'Stop 4' },
          ],
        },
      };

      const result = rideValidation.createRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject empty pickup address', () => {
      const invalidData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '',
          dropoffAddress: '456 Marina Rd, VI',
          vehicleType: VehicleType.ECONOMY,
        },
      };

      const result = rideValidation.createRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject invalid vehicle type', () => {
      const invalidData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St',
          dropoffAddress: '456 Marina Rd',
          vehicleType: 'HELICOPTER',
        },
      };

      const result = rideValidation.createRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject invalid payment method', () => {
      const invalidData = {
        body: {
          pickup: { lat: 6.5244, lng: 3.3792 },
          dropoff: { lat: 6.4549, lng: 3.3941 },
          pickupAddress: '123 Main St',
          dropoffAddress: '456 Marina Rd',
          vehicleType: VehicleType.ECONOMY,
          paymentMethod: 'bitcoin',
        },
      };

      const result = rideValidation.createRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('cancelRide', () => {
    it('should validate cancellation request', () => {
      const validData = {
        body: {
          reason: 'Changed my mind',
        },
      };

      const result = rideValidation.cancelRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should allow empty cancellation body', () => {
      const validData = {
        body: {},
      };

      const result = rideValidation.cancelRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject overly long reason', () => {
      const invalidData = {
        body: {
          reason: 'a'.repeat(501),
        },
      };

      const result = rideValidation.cancelRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('rateRide', () => {
    it('should validate rating request', () => {
      const validData = {
        body: {
          rating: 5,
        },
      };

      const result = rideValidation.rateRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate rating with review', () => {
      const validData = {
        body: {
          rating: 4,
          review: 'Great ride, very smooth!',
        },
      };

      const result = rideValidation.rateRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject rating below 1', () => {
      const invalidData = {
        body: {
          rating: 0,
        },
      };

      const result = rideValidation.rateRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject rating above 5', () => {
      const invalidData = {
        body: {
          rating: 6,
        },
      };

      const result = rideValidation.rateRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject overly long review', () => {
      const invalidData = {
        body: {
          rating: 5,
          review: 'a'.repeat(1001),
        },
      };

      const result = rideValidation.rateRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('completeRide', () => {
    it('should validate completion request', () => {
      const validData = {
        body: {
          actualDistance: 12.5,
          actualDuration: 25,
        },
      };

      const result = rideValidation.completeRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should allow empty completion body', () => {
      const validData = {
        body: {},
      };

      const result = rideValidation.completeRide.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject negative distance', () => {
      const invalidData = {
        body: {
          actualDistance: -5,
        },
      };

      const result = rideValidation.completeRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject negative duration', () => {
      const invalidData = {
        body: {
          actualDuration: -10,
        },
      };

      const result = rideValidation.completeRide.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('updateLocation', () => {
    it('should validate location update', () => {
      const validData = {
        body: {
          location: { lat: 6.5244, lng: 3.3792 },
        },
      };

      const result = rideValidation.updateLocation.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate location with optional fields', () => {
      const validData = {
        body: {
          location: { lat: 6.5244, lng: 3.3792 },
          eta: 5,
          heading: 180,
          speed: 45,
        },
      };

      const result = rideValidation.updateLocation.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject invalid heading', () => {
      const invalidData = {
        body: {
          location: { lat: 6.5244, lng: 3.3792 },
          heading: 400, // > 360
        },
      };

      const result = rideValidation.updateLocation.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject negative speed', () => {
      const invalidData = {
        body: {
          location: { lat: 6.5244, lng: 3.3792 },
          speed: -10,
        },
      };

      const result = rideValidation.updateLocation.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('issueRefund', () => {
    it('should validate refund request', () => {
      const validData = {
        body: {
          amount: 1500,
          reason: 'Driver was rude',
        },
      };

      const result = rideValidation.issueRefund.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject zero amount', () => {
      const invalidData = {
        body: {
          amount: 0,
          reason: 'Test refund',
        },
      };

      const result = rideValidation.issueRefund.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject negative amount', () => {
      const invalidData = {
        body: {
          amount: -500,
          reason: 'Test refund',
        },
      };

      const result = rideValidation.issueRefund.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject empty reason', () => {
      const invalidData = {
        body: {
          amount: 1500,
          reason: '',
        },
      };

      const result = rideValidation.issueRefund.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });
});
