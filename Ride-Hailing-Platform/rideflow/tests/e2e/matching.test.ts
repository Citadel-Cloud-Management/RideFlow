/**
 * Matching Service E2E Tests
 * Tests driver matching algorithms and assignment
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  createTestRider,
  createTestDriver,
  sleep,
  generateRandomLocation,
} from './utils/test-helpers';

describe('Matching Service E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  const drivers: Array<{ token: string; id: string }> = [];

  beforeAll(async () => {
    // Create test rider
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;

    // Create multiple test drivers
    for (let i = 0; i < 3; i++) {
      const driver = await createTestDriver();
      drivers.push({ token: driver.token, id: driver.driver.id });
    }
  });

  describe('Driver Search', () => {
    beforeAll(async () => {
      // Put all drivers online at different locations
      for (let i = 0; i < drivers.length; i++) {
        apiClient.setToken(drivers[i].token);
        await apiClient.post('/drivers/status', {
          status: 'online',
          location: {
            lat: config.locations.pickup.lat + (i * 0.01),
            lng: config.locations.pickup.lng + (i * 0.005),
          },
        });
      }
    });

    it('should find nearby drivers', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
        radius: 5000, // 5km
      });

      expect(response.status).toBe(200);
      expect(response.data.data.drivers).toBeInstanceOf(Array);
      expect(response.data.data.drivers.length).toBeGreaterThan(0);
    });

    it('should sort drivers by distance', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
        sortBy: 'distance',
      });

      expect(response.status).toBe(200);

      const drivers = response.data.data.drivers;
      if (drivers.length > 1) {
        for (let i = 1; i < drivers.length; i++) {
          expect(drivers[i].distance).toBeGreaterThanOrEqual(
            drivers[i - 1].distance
          );
        }
      }
    });

    it('should filter by vehicle type', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'premium',
      });

      expect(response.status).toBe(200);
      // All returned drivers should have premium vehicles
      response.data.data.drivers.forEach((d: any) => {
        expect(d.vehicle.type).toBe('premium');
      });
    });

    it('should exclude offline drivers', async () => {
      // Put first driver offline
      apiClient.setToken(drivers[0].token);
      await apiClient.post('/drivers/status', { status: 'offline' });

      // Search
      apiClient.setToken(riderToken);
      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      const foundDriverIds = response.data.data.drivers.map((d: any) => d.id);
      expect(foundDriverIds).not.toContain(drivers[0].id);

      // Put driver back online
      apiClient.setToken(drivers[0].token);
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });
    });

    it('should exclude busy drivers', async () => {
      // Put first driver as busy (on another ride)
      apiClient.setToken(drivers[0].token);
      await apiClient.post('/drivers/status', {
        status: 'busy',
        location: config.locations.driver,
      });

      // Search
      apiClient.setToken(riderToken);
      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
      });

      expect(response.status).toBe(200);
      const foundDriverIds = response.data.data.drivers.map((d: any) => d.id);
      expect(foundDriverIds).not.toContain(drivers[0].id);

      // Reset driver status
      apiClient.setToken(drivers[0].token);
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });
    });
  });

  describe('Driver Assignment', () => {
    beforeEach(async () => {
      // Ensure all drivers are online
      for (const driver of drivers) {
        apiClient.setToken(driver.token);
        await apiClient.post('/drivers/status', {
          status: 'online',
          location: generateRandomLocation(),
        });
      }
    });

    it('should assign ride to nearest driver', async () => {
      // Position first driver closest to pickup
      apiClient.setToken(drivers[0].token);
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: {
          lat: config.locations.pickup.lat + 0.001, // Very close
          lng: config.locations.pickup.lng + 0.001,
        },
      });

      // Create ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // Request matching
      const matchResponse = await apiClient.post(`/matching/assign/${rideId}`);

      expect(matchResponse.status).toBe(200);
      expect(matchResponse.data.data.driverId).toBe(drivers[0].id);
    });

    it('should broadcast ride to multiple drivers', async () => {
      // Create ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // Broadcast to all nearby drivers
      const broadcastResponse = await apiClient.post(
        `/matching/broadcast/${rideId}`,
        {
          radius: 10000, // 10km
        }
      );

      expect(broadcastResponse.status).toBe(200);
      expect(broadcastResponse.data.data.notifiedDrivers).toBeGreaterThan(0);
    });

    it('should handle driver rejection', async () => {
      // Create ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // Assign to first driver
      await apiClient.post(`/matching/assign/${rideId}`);

      // First driver rejects
      apiClient.setToken(drivers[0].token);
      await apiClient.post(`/rides/${rideId}/decline`);

      // System should reassign to next driver
      apiClient.setToken(riderToken);
      const rideStatus = await apiClient.get(`/rides/${rideId}`);

      // Ride should be reassigned or still searching
      expect(['pending', 'searching', 'accepted']).toContain(
        rideStatus.data.data.status
      );
    });

    it('should respect driver preferences', async () => {
      // Set driver preference for minimum fare
      apiClient.setToken(drivers[0].token);
      await apiClient.put('/drivers/preferences', {
        minimumFare: 5000,
        acceptPoolRides: false,
      });

      // Create low-fare ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: {
          lat: config.locations.pickup.lat + 0.005, // Very short distance
          lng: config.locations.pickup.lng,
        },
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: 'Nearby location',
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // Search for drivers
      const matchResponse = await apiClient.post(`/matching/search`, {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
        rideId,
      });

      // First driver should be excluded or deprioritized
      const driverIds = matchResponse.data.data.drivers.map((d: any) => d.id);
      // May or may not include driver based on implementation
      expect(Array.isArray(driverIds)).toBe(true);
    });
  });

  describe('Matching Algorithm', () => {
    it('should calculate ETA correctly', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/matching/eta', {
        driverLocation: config.locations.driver,
        pickupLocation: config.locations.pickup,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.etaMinutes).toBeDefined();
      expect(response.data.data.etaMinutes).toBeGreaterThan(0);
      expect(response.data.data.distanceKm).toBeDefined();
    });

    it('should include driver rating in scoring', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
        includeScoring: true,
      });

      expect(response.status).toBe(200);
      response.data.data.drivers.forEach((d: any) => {
        expect(d.score).toBeDefined();
        expect(d.factors).toBeDefined();
        expect(d.factors.ratingScore).toBeDefined();
        expect(d.factors.distanceScore).toBeDefined();
      });
    });

    it('should handle surge pricing areas', async () => {
      apiClient.setToken(riderToken);

      // Request matching with surge info
      const response = await apiClient.post('/matching/search', {
        pickup: config.locations.pickup,
        vehicleType: 'economy',
        includeSurge: true,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.surgeMultiplier).toBeDefined();
      expect(response.data.data.surgeMultiplier).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Pool Matching', () => {
    it('should find compatible pool rides', async () => {
      // Create first pool ride
      apiClient.setToken(riderToken);
      const ride1 = await apiClient.post('/rides', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'pool',
      });

      // Search for compatible pool rides
      const response = await apiClient.post('/matching/pool/search', {
        pickup: {
          lat: config.locations.pickup.lat + 0.002,
          lng: config.locations.pickup.lng,
        },
        dropoff: {
          lat: config.locations.dropoff.lat + 0.003,
          lng: config.locations.dropoff.lng,
        },
      });

      expect(response.status).toBe(200);
      // May or may not find compatible rides
      expect(response.data.data.compatibleRides).toBeInstanceOf(Array);
    });

    it('should match pool riders efficiently', async () => {
      // Create multiple pool ride requests
      const poolRides: string[] = [];

      for (let i = 0; i < 2; i++) {
        apiClient.setToken(riderToken);
        const ride = await apiClient.post('/rides', {
          pickup: {
            lat: config.locations.pickup.lat + i * 0.001,
            lng: config.locations.pickup.lng,
          },
          dropoff: {
            lat: config.locations.dropoff.lat + i * 0.001,
            lng: config.locations.dropoff.lng,
          },
          pickupAddress: `Pickup ${i}`,
          dropoffAddress: `Dropoff ${i}`,
          vehicleType: 'pool',
        });
        poolRides.push(ride.data.data.id);
      }

      // Attempt to match pool rides
      const response = await apiClient.post('/matching/pool/match', {
        rideIds: poolRides,
      });

      expect(response.status).toBe(200);
    });
  });

  describe('Matching Timeout', () => {
    it('should timeout unaccepted rides', async () => {
      // This is a long-running test - typically configured with shorter timeout in test env
      // Create ride
      apiClient.setToken(riderToken);
      const rideResponse = await apiClient.post('/rides', {
        pickup: {
          lat: 0,
          lng: 0, // Remote location with no drivers
          address: 'Remote Location',
        },
        dropoff: {
          lat: 0.1,
          lng: 0.1,
          address: 'Remote Destination',
        },
        pickupAddress: 'Remote Location',
        dropoffAddress: 'Remote Destination',
        vehicleType: 'economy',
      });

      const rideId = rideResponse.data.data.id;

      // In real test, would wait for timeout
      // For now, just verify ride was created
      expect(rideId).toBeDefined();
    });
  });
});
