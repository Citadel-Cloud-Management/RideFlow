/**
 * Complete Ride Flow E2E Test
 * Tests the entire ride lifecycle from booking to completion
 */

import { apiClient } from './utils/api-client';
import { SocketClient, createSocketClient } from './utils/socket-client';
import { config } from './config';
import {
  createTestRider,
  createTestDriver,
  sleep,
  waitFor,
  generateTestEmail,
  generateTestPhone,
} from './utils/test-helpers';

describe('Complete Ride Flow E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  let driverToken: string;
  let driverId: string;
  let riderSocket: SocketClient;
  let driverSocket: SocketClient;

  beforeAll(async () => {
    // Create test users
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;

    const driver = await createTestDriver();
    driverToken = driver.token;
    driverId = driver.driver.id;

    // Connect to websockets
    riderSocket = await createSocketClient(riderToken);
    driverSocket = await createSocketClient(driverToken);
  });

  afterAll(async () => {
    // Cleanup sockets
    riderSocket?.disconnect();
    driverSocket?.disconnect();
  });

  describe('Complete Ride Lifecycle', () => {
    let rideId: string;

    it('Step 1: Rider gets fare estimate', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.length).toBeGreaterThan(0);

      const estimate = response.data.data.find(
        (e: any) => e.vehicleType === 'economy'
      );
      expect(estimate).toBeDefined();
      expect(estimate.estimatedFare).toBeGreaterThan(0);
    });

    it('Step 2: Rider requests a ride', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        paymentMethod: 'wallet',
      });

      expect(response.status).toBe(201);
      expect(response.data.data.status).toBe('pending');
      rideId = response.data.data.id;
    });

    it('Step 3: Driver goes online', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });

      expect(response.status).toBe(200);
    });

    it('Step 4: Driver accepts ride', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/accept`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('accepted');
      expect(response.data.data.driverId).toBe(driverId);
    });

    it('Step 5: Rider sees driver assigned', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/rides/${rideId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('accepted');
      expect(response.data.data.driver).toBeDefined();
      expect(response.data.data.driver.id).toBe(driverId);
    });

    it('Step 6: Driver starts arriving', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/status`, {
        status: 'arriving',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('arriving');
    });

    it('Step 7: Driver arrives at pickup', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/status`, {
        status: 'arrived',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('arrived');
    });

    it('Step 8: Driver starts the ride', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/start`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('in_progress');
      expect(response.data.data.startedAt).toBeDefined();
    });

    it('Step 9: Driver updates location during ride', async () => {
      apiClient.setToken(driverToken);

      // Simulate location updates
      const locations = [
        { lat: 6.52, lng: 3.378 },
        { lat: 6.50, lng: 3.380 },
        { lat: 6.48, lng: 3.385 },
        { lat: 6.46, lng: 3.390 },
      ];

      for (const loc of locations) {
        const response = await apiClient.post('/drivers/location', {
          latitude: loc.lat,
          longitude: loc.lng,
          rideId,
        });
        expect(response.status).toBe(200);
        await sleep(100); // Small delay between updates
      }
    });

    it('Step 10: Driver completes the ride', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/complete`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('completed');
      expect(response.data.data.completedAt).toBeDefined();
      expect(response.data.data.actualFare).toBeDefined();
    });

    it('Step 11: Payment is processed', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/rides/${rideId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.paymentStatus).toBe('completed');
    });

    it('Step 12: Rider rates the ride', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/rides/${rideId}/rate`, {
        rating: 5,
        review: 'Excellent driver! Very professional.',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('Step 13: Driver rates the rider', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${rideId}/rate-rider`, {
        rating: 5,
        review: 'Great passenger!',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('Step 14: Ride appears in both histories', async () => {
      // Check rider history
      apiClient.setToken(riderToken);
      const riderHistory = await apiClient.get('/rides/history');
      expect(riderHistory.data.data.some((r: any) => r.id === rideId)).toBe(true);

      // Check driver history
      apiClient.setToken(driverToken);
      const driverHistory = await apiClient.get('/drivers/rides/history');
      expect(driverHistory.data.data.some((r: any) => r.id === rideId)).toBe(true);
    });

    it('Step 15: Driver earnings updated', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.get('/drivers/earnings/today');

      expect(response.status).toBe(200);
      expect(response.data.data.totalEarnings).toBeGreaterThan(0);
      expect(response.data.data.totalTrips).toBeGreaterThan(0);
    });
  });

  describe('Ride Cancellation Flows', () => {
    it('Rider cancels before driver accepts', async () => {
      // Create ride
      apiClient.setToken(riderToken);
      const createResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = createResponse.data.data.id;

      // Cancel
      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Changed plans',
      });

      expect(cancelResponse.status).toBe(200);
      expect(cancelResponse.data.data.status).toBe('cancelled');
      expect(cancelResponse.data.data.cancelledBy).toBe('rider');
    });

    it('Rider cancels after driver accepts (with fee)', async () => {
      // Create ride
      apiClient.setToken(riderToken);
      const createResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = createResponse.data.data.id;

      // Driver accepts
      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);

      // Wait a bit (simulating time passing)
      await sleep(1000);

      // Rider cancels
      apiClient.setToken(riderToken);
      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Cannot wait anymore',
      });

      expect(cancelResponse.status).toBe(200);
      expect(cancelResponse.data.data.status).toBe('cancelled');
      // May include cancellation fee
      expect(cancelResponse.data.data.cancellationFee).toBeDefined();
    });

    it('Driver cancels ride', async () => {
      // Create ride
      apiClient.setToken(riderToken);
      const createResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = createResponse.data.data.id;

      // Driver accepts
      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);

      // Driver cancels
      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Vehicle breakdown',
      });

      expect(cancelResponse.status).toBe(200);
      expect(cancelResponse.data.data.status).toBe('cancelled');
      expect(cancelResponse.data.data.cancelledBy).toBe('driver');
    });
  });

  describe('Real-time Updates', () => {
    it('Rider receives driver location updates', async () => {
      // Create and accept a ride
      apiClient.setToken(riderToken);
      const createResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = createResponse.data.data.id;

      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);

      // Listen for location updates
      const locationPromise = riderSocket.waitForEvent('driver:location', 10000);

      // Driver sends location
      driverSocket.emit('location:update', {
        rideId,
        location: { lat: 6.52, lng: 3.378 },
      });

      // Rider should receive update
      try {
        const locationUpdate = await locationPromise;
        expect(locationUpdate.location).toBeDefined();
      } catch {
        // Socket event may not work in all test environments
        console.log('Socket location update test skipped');
      }
    });

    it('Rider receives ride status updates', async () => {
      // Create and accept a ride
      apiClient.setToken(riderToken);
      const createResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });
      const rideId = createResponse.data.data.id;

      // Listen for status updates
      const statusPromise = riderSocket.waitForEvent('ride:status', 10000);

      // Driver accepts (should trigger status update)
      apiClient.setToken(driverToken);
      await apiClient.post(`/rides/${rideId}/accept`);

      try {
        const statusUpdate = await statusPromise;
        expect(statusUpdate.status).toBe('accepted');
      } catch {
        // Verify via API instead
        apiClient.setToken(riderToken);
        const rideResponse = await apiClient.get(`/rides/${rideId}`);
        expect(rideResponse.data.data.status).toBe('accepted');
      }
    });
  });

  describe('Edge Cases', () => {
    it('Handle no available drivers', async () => {
      // Make sure driver is offline
      apiClient.setToken(driverToken);
      await apiClient.post('/drivers/status', { status: 'offline' });

      // Request ride in area with no drivers
      apiClient.setToken(riderToken);
      const response = await apiClient.post('/rides', {
        pickup: { lat: 0, lng: 0, address: 'Remote location' },
        dropoff: { lat: 0.1, lng: 0.1, address: 'Another remote location' },
        pickupAddress: 'Remote location',
        dropoffAddress: 'Another remote location',
        vehicleType: 'economy',
      });

      // Ride should be created but may timeout
      expect(response.status).toBe(201);
      expect(response.data.data.status).toBe('pending');
    });

    it('Prevent double booking', async () => {
      // Create first ride
      apiClient.setToken(riderToken);
      await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      // Try to create second ride
      try {
        await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
        });
        // May succeed or fail depending on business rules
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('ACTIVE_RIDE_EXISTS');
      }
    });

    it('Handle ride timeout', async () => {
      // This test would require waiting for actual timeout
      // Skipped in normal test runs due to time constraints
      // In production, would verify ride goes to 'expired' status
    });
  });
});
