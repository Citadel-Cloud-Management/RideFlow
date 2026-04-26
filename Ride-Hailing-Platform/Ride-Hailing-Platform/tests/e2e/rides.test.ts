/**
 * Rides E2E Tests
 * Tests ride request, estimation, tracking, and completion
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  generateTestEmail,
  generateTestPhone,
  createTestRider,
  createTestDriver,
  sleep,
  waitFor,
} from './utils/test-helpers';

describe('Rides Service E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  let driverToken: string;
  let driverId: string;

  beforeAll(async () => {
    // Create test rider
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;

    // Create test driver
    const driver = await createTestDriver();
    driverToken = driver.token;
    driverId = driver.driver.id;
  });

  describe('Ride Estimation', () => {
    beforeEach(() => {
      apiClient.setToken(riderToken);
    });

    it('should get ride estimates for valid locations', async () => {
      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);

      // Check estimate structure
      const estimate = response.data.data[0];
      expect(estimate.vehicleType).toBeDefined();
      expect(estimate.estimatedFare).toBeGreaterThan(0);
      expect(estimate.estimatedDuration).toBeGreaterThan(0);
      expect(estimate.estimatedDistance).toBeGreaterThan(0);
    });

    it('should return estimates for all vehicle types', async () => {
      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      const vehicleTypes = response.data.data.map((e: any) => e.vehicleType);
      expect(vehicleTypes).toContain('economy');
      expect(vehicleTypes).toContain('comfort');
      expect(vehicleTypes).toContain('premium');
    });

    it('should include surge pricing info when applicable', async () => {
      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      const estimate = response.data.data[0];
      expect(estimate.surgeMultiplier).toBeDefined();
      expect(estimate.surgeMultiplier).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Ride Request', () => {
    beforeEach(() => {
      apiClient.setToken(riderToken);
    });

    it('should create a new ride request', async () => {
      const response = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.id).toBeDefined();
      expect(response.data.data.status).toBe('pending');
      expect(response.data.data.riderId).toBe(riderId);
    });

    it('should reject ride request without authentication', async () => {
      apiClient.clearToken();

      try {
        await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });

    it('should reject ride request with invalid vehicle type', async () => {
      apiClient.setToken(riderToken);

      try {
        await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'invalid-type',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should reject ride request with same pickup and dropoff', async () => {
      apiClient.setToken(riderToken);

      try {
        await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.pickup, // Same as pickup
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.pickup.address,
          vehicleType: 'economy',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Ride Lifecycle', () => {
    let rideId: string;

    beforeEach(async () => {
      // Create a new ride for each test
      apiClient.setToken(riderToken);
      const response = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      rideId = response.data.data.id;
    });

    it('should get ride details', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/rides/${rideId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.id).toBe(rideId);
      expect(response.data.data.pickup).toBeDefined();
      expect(response.data.data.dropoff).toBeDefined();
    });

    it('should cancel ride as rider', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Changed my mind',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);

      // Verify ride is cancelled
      const rideResponse = await apiClient.get(`/rides/${rideId}`);
      expect(rideResponse.data.data.status).toBe('cancelled');
    });

    it('should not allow double cancellation', async () => {
      apiClient.setToken(riderToken);

      // First cancellation
      await apiClient.post(`/rides/${rideId}/cancel`, { reason: 'Test' });

      // Second cancellation attempt
      try {
        await apiClient.post(`/rides/${rideId}/cancel`, { reason: 'Test again' });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Ride History', () => {
    beforeAll(async () => {
      // Create some completed rides for history
      apiClient.setToken(riderToken);

      // Create and cancel a few rides to build history
      for (let i = 0; i < 3; i++) {
        const response = await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
        });
        await apiClient.post(`/rides/${response.data.data.id}/cancel`, {
          reason: 'Test ride',
        });
      }
    });

    it('should get rider ride history', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/rides/history');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);
    });

    it('should paginate ride history', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/rides/history', {
        page: 1,
        limit: 2,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.length).toBeLessThanOrEqual(2);
      expect(response.data.meta).toBeDefined();
      expect(response.data.meta.page).toBe(1);
    });

    it('should filter ride history by status', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/rides/history', {
        status: 'cancelled',
      });

      expect(response.status).toBe(200);
      response.data.data.forEach((ride: any) => {
        expect(ride.status).toBe('cancelled');
      });
    });
  });

  describe('Driver Ride Operations', () => {
    let rideId: string;

    beforeEach(async () => {
      // Create ride as rider
      apiClient.setToken(riderToken);
      const response = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      rideId = response.data.data.id;
    });

    it('should allow driver to accept ride', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/accept`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('accepted');
      expect(response.data.data.driverId).toBe(driverId);
    });

    it('should transition ride through status stages', async () => {
      apiClient.setToken(driverToken);

      // Accept
      await apiClient.post(`/rides/${rideId}/accept`);

      // Arriving
      let response = await apiClient.post(`/rides/${rideId}/status`, {
        status: 'arriving',
      });
      expect(response.data.data.status).toBe('arriving');

      // Arrived
      response = await apiClient.post(`/rides/${rideId}/status`, {
        status: 'arrived',
      });
      expect(response.data.data.status).toBe('arrived');

      // Start ride
      response = await apiClient.post(`/rides/${rideId}/start`);
      expect(response.data.data.status).toBe('in_progress');

      // Complete ride
      response = await apiClient.post(`/rides/${rideId}/complete`);
      expect(response.data.data.status).toBe('completed');
    });

    it('should not allow invalid status transitions', async () => {
      apiClient.setToken(driverToken);

      // Accept first
      await apiClient.post(`/rides/${rideId}/accept`);

      // Try to complete without starting
      try {
        await apiClient.post(`/rides/${rideId}/complete`);
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Ride Rating', () => {
    it('should allow rider to rate completed ride', async () => {
      // Create and complete a ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = rideResponse.data.data.id;

      // Accept and complete as driver
      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/status`, { status: 'arriving' });
      await apiClient.post(`/rides/${rideId}/status`, { status: 'arrived' });
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      // Rate as rider
      apiClient.setToken(riderToken);
      const response = await apiClient.post(`/rides/${rideId}/rate`, {
        rating: 5,
        review: 'Great ride!',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('should not allow rating twice', async () => {
      // Create and complete a ride (abbreviated)
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = rideResponse.data.data.id;

      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);
      await apiClient.post(`/rides/${rideId}/status`, { status: 'arriving' });
      await apiClient.post(`/rides/${rideId}/status`, { status: 'arrived' });
      await apiClient.post(`/rides/${rideId}/start`);
      await apiClient.post(`/rides/${rideId}/complete`);

      apiClient.setToken(riderToken);
      await apiClient.post(`/rides/${rideId}/rate`, { rating: 5 });

      // Try to rate again
      try {
        await apiClient.post(`/rides/${rideId}/rate`, { rating: 4 });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });
});
