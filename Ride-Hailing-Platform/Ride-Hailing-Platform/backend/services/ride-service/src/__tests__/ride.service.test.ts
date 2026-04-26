import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('Ride Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Ride Status Management', () => {
    type RideStatus =
      | 'pending'
      | 'searching'
      | 'driver_assigned'
      | 'driver_arrived'
      | 'in_progress'
      | 'completed'
      | 'cancelled';

    const rideStatusTransitions: Record<RideStatus, RideStatus[]> = {
      pending: ['searching', 'cancelled'],
      searching: ['driver_assigned', 'cancelled'],
      driver_assigned: ['driver_arrived', 'cancelled'],
      driver_arrived: ['in_progress', 'cancelled'],
      in_progress: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };

    const canTransition = (current: RideStatus, next: RideStatus): boolean => {
      return rideStatusTransitions[current]?.includes(next) ?? false;
    };

    it('should allow valid status transitions', () => {
      expect(canTransition('pending', 'searching')).toBe(true);
      expect(canTransition('searching', 'driver_assigned')).toBe(true);
      expect(canTransition('driver_assigned', 'driver_arrived')).toBe(true);
      expect(canTransition('driver_arrived', 'in_progress')).toBe(true);
      expect(canTransition('in_progress', 'completed')).toBe(true);
    });

    it('should prevent invalid status transitions', () => {
      expect(canTransition('pending', 'completed')).toBe(false);
      expect(canTransition('completed', 'in_progress')).toBe(false);
      expect(canTransition('cancelled', 'pending')).toBe(false);
    });

    it('should allow cancellation from any active status', () => {
      expect(canTransition('pending', 'cancelled')).toBe(true);
      expect(canTransition('searching', 'cancelled')).toBe(true);
      expect(canTransition('driver_assigned', 'cancelled')).toBe(true);
      expect(canTransition('in_progress', 'cancelled')).toBe(true);
    });
  });

  describe('Distance Calculation', () => {
    const haversineDistance = (
      lat1: number,
      lon1: number,
      lat2: number,
      lon2: number
    ): number => {
      const R = 6371; // Earth's radius in km
      const toRad = (deg: number) => (deg * Math.PI) / 180;

      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);

      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
          Math.cos(toRad(lat2)) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);

      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

      return Math.round(R * c * 100) / 100;
    };

    it('should calculate distance between two points', () => {
      // New York to Los Angeles (approximately 3940 km)
      const nyLat = 40.7128;
      const nyLon = -74.006;
      const laLat = 34.0522;
      const laLon = -118.2437;

      const distance = haversineDistance(nyLat, nyLon, laLat, laLon);
      expect(distance).toBeGreaterThan(3900);
      expect(distance).toBeLessThan(4000);
    });

    it('should return zero for same location', () => {
      const distance = haversineDistance(40.7128, -74.006, 40.7128, -74.006);
      expect(distance).toBe(0);
    });

    it('should handle crossing equator', () => {
      // Lagos to Johannesburg
      const lagosLat = 6.5244;
      const lagosLon = 3.3792;
      const joLat = -26.2041;
      const joLon = 28.0473;

      const distance = haversineDistance(lagosLat, lagosLon, joLat, joLon);
      expect(distance).toBeGreaterThan(4500);
      expect(distance).toBeLessThan(5000);
    });
  });

  describe('ETA Calculation', () => {
    const calculateETA = (
      distanceKm: number,
      averageSpeedKmh: number = 30
    ): number => {
      if (distanceKm <= 0 || averageSpeedKmh <= 0) return 0;
      return Math.round((distanceKm / averageSpeedKmh) * 60); // Returns minutes
    };

    it('should calculate ETA in minutes', () => {
      expect(calculateETA(30, 30)).toBe(60); // 30km at 30km/h = 60 min
      expect(calculateETA(15, 30)).toBe(30); // 15km at 30km/h = 30 min
      expect(calculateETA(5, 60)).toBe(5); // 5km at 60km/h = 5 min
    });

    it('should handle zero distance', () => {
      expect(calculateETA(0, 30)).toBe(0);
    });

    it('should handle zero speed', () => {
      expect(calculateETA(10, 0)).toBe(0);
    });
  });

  describe('Ride Validation', () => {
    interface RideRequest {
      pickupLat: number;
      pickupLon: number;
      dropoffLat: number;
      dropoffLon: number;
      vehicleType: string;
      paymentMethod: string;
    }

    const validateRideRequest = (request: RideRequest): { valid: boolean; errors: string[] } => {
      const errors: string[] = [];

      // Validate coordinates
      if (request.pickupLat < -90 || request.pickupLat > 90) {
        errors.push('Invalid pickup latitude');
      }
      if (request.pickupLon < -180 || request.pickupLon > 180) {
        errors.push('Invalid pickup longitude');
      }
      if (request.dropoffLat < -90 || request.dropoffLat > 90) {
        errors.push('Invalid dropoff latitude');
      }
      if (request.dropoffLon < -180 || request.dropoffLon > 180) {
        errors.push('Invalid dropoff longitude');
      }

      // Validate pickup != dropoff
      if (
        request.pickupLat === request.dropoffLat &&
        request.pickupLon === request.dropoffLon
      ) {
        errors.push('Pickup and dropoff cannot be the same location');
      }

      // Validate vehicle type
      const validVehicleTypes = ['economy', 'standard', 'comfort', 'premium', 'xl'];
      if (!validVehicleTypes.includes(request.vehicleType)) {
        errors.push('Invalid vehicle type');
      }

      // Validate payment method
      const validPaymentMethods = ['card', 'cash', 'wallet'];
      if (!validPaymentMethods.includes(request.paymentMethod)) {
        errors.push('Invalid payment method');
      }

      return { valid: errors.length === 0, errors };
    };

    it('should validate a correct ride request', () => {
      const request: RideRequest = {
        pickupLat: 40.7128,
        pickupLon: -74.006,
        dropoffLat: 40.758,
        dropoffLon: -73.9855,
        vehicleType: 'standard',
        paymentMethod: 'card',
      };

      const result = validateRideRequest(request);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject invalid coordinates', () => {
      const request: RideRequest = {
        pickupLat: 100, // Invalid
        pickupLon: -74.006,
        dropoffLat: 40.758,
        dropoffLon: -73.9855,
        vehicleType: 'standard',
        paymentMethod: 'card',
      };

      const result = validateRideRequest(request);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid pickup latitude');
    });

    it('should reject same pickup and dropoff', () => {
      const request: RideRequest = {
        pickupLat: 40.7128,
        pickupLon: -74.006,
        dropoffLat: 40.7128,
        dropoffLon: -74.006,
        vehicleType: 'standard',
        paymentMethod: 'card',
      };

      const result = validateRideRequest(request);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Pickup and dropoff cannot be the same location');
    });

    it('should reject invalid vehicle type', () => {
      const request: RideRequest = {
        pickupLat: 40.7128,
        pickupLon: -74.006,
        dropoffLat: 40.758,
        dropoffLon: -73.9855,
        vehicleType: 'helicopter',
        paymentMethod: 'card',
      };

      const result = validateRideRequest(request);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid vehicle type');
    });
  });

  describe('Rating System', () => {
    const calculateAverageRating = (ratings: number[]): number => {
      if (ratings.length === 0) return 0;
      const sum = ratings.reduce((acc, rating) => acc + rating, 0);
      return Math.round((sum / ratings.length) * 10) / 10;
    };

    const isValidRating = (rating: number): boolean => {
      return rating >= 1 && rating <= 5 && Number.isInteger(rating);
    };

    it('should calculate average rating', () => {
      expect(calculateAverageRating([5, 4, 5, 4, 5])).toBe(4.6);
      expect(calculateAverageRating([5, 5, 5])).toBe(5);
      expect(calculateAverageRating([1, 2, 3])).toBe(2);
    });

    it('should return 0 for no ratings', () => {
      expect(calculateAverageRating([])).toBe(0);
    });

    it('should validate rating values', () => {
      expect(isValidRating(1)).toBe(true);
      expect(isValidRating(5)).toBe(true);
      expect(isValidRating(3)).toBe(true);
      expect(isValidRating(0)).toBe(false);
      expect(isValidRating(6)).toBe(false);
      expect(isValidRating(3.5)).toBe(false);
    });
  });

  describe('Cancellation Policy', () => {
    const calculateCancellationFee = (
      rideStatus: string,
      minutesSinceRequest: number,
      baseFare: number
    ): number => {
      // Free cancellation within 2 minutes of request
      if (minutesSinceRequest <= 2) return 0;

      // Cancellation fees based on status
      switch (rideStatus) {
        case 'pending':
        case 'searching':
          return 0;
        case 'driver_assigned':
          return baseFare * 0.25; // 25% of base fare
        case 'driver_arrived':
          return baseFare * 0.5; // 50% of base fare
        case 'in_progress':
          return baseFare; // Full base fare
        default:
          return 0;
      }
    };

    it('should allow free cancellation within 2 minutes', () => {
      expect(calculateCancellationFee('driver_assigned', 1, 10)).toBe(0);
      expect(calculateCancellationFee('driver_arrived', 2, 10)).toBe(0);
    });

    it('should charge cancellation fee after 2 minutes', () => {
      expect(calculateCancellationFee('driver_assigned', 5, 10)).toBe(2.5);
      expect(calculateCancellationFee('driver_arrived', 5, 10)).toBe(5);
      expect(calculateCancellationFee('in_progress', 15, 10)).toBe(10);
    });

    it('should not charge for pending/searching status', () => {
      expect(calculateCancellationFee('pending', 10, 10)).toBe(0);
      expect(calculateCancellationFee('searching', 10, 10)).toBe(0);
    });
  });
});
