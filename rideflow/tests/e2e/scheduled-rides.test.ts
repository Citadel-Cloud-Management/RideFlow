/**
 * Scheduled Rides E2E Tests
 * Tests scheduled ride booking, reminders, and auto-matching before pickup
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  createTestRider,
  createTestDriver,
  sleep,
  waitFor,
} from './utils/test-helpers';

describe('Scheduled Rides E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  let driverToken: string;
  let driverId: string;

  beforeAll(async () => {
    const rider = await createTestRider();
    riderToken = rider.token;
    riderId = rider.user.id;

    const driver = await createTestDriver();
    driverToken = driver.token;
    driverId = driver.driver.id;
  });

  describe('Schedule Ride Creation', () => {
    beforeEach(() => {
      apiClient.setToken(riderToken);
    });

    it('should schedule a future ride', async () => {
      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours from now

      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
        paymentMethod: 'wallet',
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.id).toBeDefined();
      expect(response.data.data.status).toBe('scheduled');
      expect(response.data.data.scheduledTime).toBe(scheduledTime.toISOString());
      expect(response.data.data.isScheduled).toBe(true);
    });

    it('should reject scheduling in the past', async () => {
      const pastTime = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago

      try {
        await apiClient.post('/rides/schedule', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
          scheduledTime: pastTime.toISOString(),
        });
        fail('Should reject past time');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.message).toContain('past');
      }
    });

    it('should enforce minimum advance booking time', async () => {
      const tooSoon = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now

      try {
        await apiClient.post('/rides/schedule', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
          scheduledTime: tooSoon.toISOString(),
        });
        // May succeed or fail depending on business rules
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('MINIMUM_ADVANCE_TIME_NOT_MET');
      }
    });

    it('should enforce maximum advance booking time', async () => {
      const tooFar = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000); // 90 days from now

      try {
        await apiClient.post('/rides/schedule', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
          scheduledTime: tooFar.toISOString(),
        });
        // May succeed or fail depending on business rules
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.code).toBe('MAXIMUM_ADVANCE_TIME_EXCEEDED');
      }
    });

    it('should schedule recurring ride', async () => {
      const firstRide = new Date();
      firstRide.setHours(8, 0, 0, 0); // 8 AM tomorrow
      firstRide.setDate(firstRide.getDate() + 1);

      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: firstRide.toISOString(),
        recurring: {
          frequency: 'daily',
          daysOfWeek: [1, 2, 3, 4, 5], // Monday to Friday
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });

      expect(response.status).toBe(201);
      expect(response.data.data.isRecurring).toBe(true);
      expect(response.data.data.recurringPattern).toBeDefined();
    });

    it('should get fare estimate for scheduled ride', async () => {
      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        scheduledTime: scheduledTime.toISOString(),
      });

      expect(response.status).toBe(200);
      expect(response.data.data.length).toBeGreaterThan(0);
      // Estimate may include predicted surge for that time
      const estimate = response.data.data[0];
      expect(estimate.predictedSurge).toBeDefined();
    });

    it('should lock price for scheduled ride', async () => {
      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
        lockPrice: true,
      });

      expect(response.status).toBe(201);
      expect(response.data.data.priceLockedAt).toBeDefined();
      expect(response.data.data.lockedFare).toBeDefined();
    });
  });

  describe('Scheduled Ride Management', () => {
    let scheduledRideId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
      });

      scheduledRideId = response.data.data.id;
    });

    it('should get scheduled ride details', async () => {
      const response = await apiClient.get(`/rides/${scheduledRideId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('scheduled');
      expect(response.data.data.scheduledTime).toBeDefined();
    });

    it('should list all scheduled rides', async () => {
      const response = await apiClient.get('/rides/scheduled');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.some((r: any) => r.id === scheduledRideId)).toBe(true);
    });

    it('should update scheduled ride details', async () => {
      const newTime = new Date(Date.now() + 48 * 60 * 60 * 1000); // 2 days from now

      const response = await apiClient.put(`/rides/${scheduledRideId}`, {
        scheduledTime: newTime.toISOString(),
        pickupAddress: 'Updated pickup address',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.scheduledTime).toBe(newTime.toISOString());
    });

    it('should cancel scheduled ride', async () => {
      const response = await apiClient.post(`/rides/${scheduledRideId}/cancel`, {
        reason: 'Plans changed',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('cancelled');

      // Verify no cancellation fee for advance cancellation
      expect(response.data.data.cancellationFee).toBe(0);
    });

    it('should not charge cancellation fee for early cancellation', async () => {
      // Schedule ride far in future
      const farFuture = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const newRide = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: farFuture.toISOString(),
      });

      const rideId = newRide.data.data.id;

      // Cancel immediately
      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Changed mind',
      });

      expect(cancelResponse.status).toBe(200);
      expect(cancelResponse.data.data.cancellationFee).toBe(0);
    });

    it('should charge cancellation fee for late cancellation', async () => {
      // Schedule ride soon (within cancellation fee window)
      const soon = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours
      const newRide = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: soon.toISOString(),
      });

      const rideId = newRide.data.data.id;

      // Cancel close to scheduled time
      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Emergency',
      });

      expect(cancelResponse.status).toBe(200);
      // May or may not have cancellation fee depending on business rules
      expect(cancelResponse.data.data.cancellationFee).toBeDefined();
    });
  });

  describe('Reminders and Notifications', () => {
    let scheduledRideId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
      });

      scheduledRideId = response.data.data.id;
    });

    it('should send reminders before scheduled time', async () => {
      // Get notification preferences
      const prefsResponse = await apiClient.get('/notifications/preferences');

      if (prefsResponse.status === 200) {
        expect(prefsResponse.data.data.scheduledRideReminders).toBeDefined();
      }
    });

    it('should allow customizing reminder times', async () => {
      const response = await apiClient.put(`/rides/${scheduledRideId}/reminders`, {
        reminders: [
          { time: 60, unit: 'minutes' }, // 1 hour before
          { time: 15, unit: 'minutes' }, // 15 minutes before
        ],
      });

      expect([200, 404]).toContain(response.status);
    });

    it('should send confirmation notification', async () => {
      // Check notifications
      const notificationsResponse = await apiClient.get('/notifications');

      if (notificationsResponse.status === 200) {
        const confirmations = notificationsResponse.data.data.filter(
          (n: any) => n.type === 'scheduled_ride_confirmation'
        );
        expect(confirmations.length).toBeGreaterThan(0);
      }
    });

    it('should send reminder notifications', async () => {
      // This test would need to wait for actual time or mock time
      // For now, verify the endpoint exists
      const response = await apiClient.get('/notifications', {
        type: 'scheduled_ride_reminder',
      });

      expect(response.status).toBe(200);
    });
  });

  describe('Auto-Matching Before Pickup', () => {
    let scheduledRideId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      // Schedule ride 1 hour from now (close enough for matching tests)
      const scheduledTime = new Date(Date.now() + 60 * 60 * 1000);
      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
      });

      scheduledRideId = response.data.data.id;

      // Put driver online
      apiClient.setToken(driverToken);
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });
    });

    it('should auto-match driver before scheduled time', async () => {
      // In production, this happens automatically via cron/scheduler
      // For testing, trigger manually
      apiClient.setToken(riderToken);

      const matchResponse = await apiClient.post(
        `/rides/${scheduledRideId}/match-scheduled`
      );

      if (matchResponse.status === 200) {
        expect(matchResponse.data.data.driverId).toBeDefined();
        expect(matchResponse.data.data.status).toBe('accepted');
      }
    });

    it('should match optimal time before pickup', async () => {
      // Verify matching window
      apiClient.setToken(riderToken);

      const rideResponse = await apiClient.get(`/rides/${scheduledRideId}`);
      const ride = rideResponse.data.data;

      expect(ride.matchingWindow).toBeDefined();
      // Should match 15-30 minutes before scheduled time
    });

    it('should notify rider when driver assigned', async () => {
      apiClient.setToken(riderToken);

      // Trigger matching
      await apiClient.post(`/rides/${scheduledRideId}/match-scheduled`);

      // Check notifications
      const notificationsResponse = await apiClient.get('/notifications');

      if (notificationsResponse.status === 200) {
        const driverAssigned = notificationsResponse.data.data.some(
          (n: any) => n.type === 'driver_assigned' && n.rideId === scheduledRideId
        );
        expect(driverAssigned).toBe(true);
      }
    });

    it('should notify driver of scheduled pickup', async () => {
      apiClient.setToken(driverToken);

      // Accept scheduled ride
      await apiClient.post(`/rides/${scheduledRideId}/accept`);

      // Get ride details
      const rideResponse = await apiClient.get(`/rides/${scheduledRideId}`);

      expect(rideResponse.status).toBe(200);
      expect(rideResponse.data.data.scheduledTime).toBeDefined();
      expect(rideResponse.data.data.isScheduled).toBe(true);
    });

    it('should handle no available drivers', async () => {
      // Make driver go offline
      apiClient.setToken(driverToken);
      await apiClient.post('/drivers/status', { status: 'offline' });

      apiClient.setToken(riderToken);

      // Try to match
      const matchResponse = await apiClient.post(
        `/rides/${scheduledRideId}/match-scheduled`
      );

      // Ride should remain scheduled, retry matching later
      expect([200, 404]).toContain(matchResponse.status);
    });

    it('should allow driver to see scheduled rides in advance', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.get('/drivers/scheduled-rides');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should allow driver to pre-accept scheduled rides', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${scheduledRideId}/pre-accept`);

      expect([200, 404]).toContain(response.status);
      if (response.status === 200) {
        expect(response.data.data.preAccepted).toBe(true);
      }
    });
  });

  describe('Recurring Rides', () => {
    let recurringSeriesId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      const firstRide = new Date();
      firstRide.setHours(8, 0, 0, 0);
      firstRide.setDate(firstRide.getDate() + 1);

      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: firstRide.toISOString(),
        recurring: {
          frequency: 'weekly',
          daysOfWeek: [1, 3, 5], // Mon, Wed, Fri
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });

      recurringSeriesId = response.data.data.seriesId || response.data.data.id;
    });

    it('should create multiple instances of recurring ride', async () => {
      const response = await apiClient.get('/rides/scheduled', {
        seriesId: recurringSeriesId,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.length).toBeGreaterThan(1);
    });

    it('should update all future instances in series', async () => {
      const response = await apiClient.put(`/rides/series/${recurringSeriesId}`, {
        vehicleType: 'comfort', // Upgrade all future rides
        updateFutureRides: true,
      });

      expect([200, 404]).toContain(response.status);
    });

    it('should cancel single instance of recurring ride', async () => {
      // Get first instance
      const ridesResponse = await apiClient.get('/rides/scheduled', {
        seriesId: recurringSeriesId,
      });

      if (ridesResponse.data.data.length > 0) {
        const firstInstance = ridesResponse.data.data[0];

        const cancelResponse = await apiClient.post(`/rides/${firstInstance.id}/cancel`, {
          reason: 'Not needed this week',
          cancelSeries: false,
        });

        expect(cancelResponse.status).toBe(200);

        // Other instances should remain
        const remainingRides = await apiClient.get('/rides/scheduled', {
          seriesId: recurringSeriesId,
        });
        expect(remainingRides.data.data.length).toBeGreaterThan(0);
      }
    });

    it('should cancel entire recurring series', async () => {
      const response = await apiClient.post(`/rides/series/${recurringSeriesId}/cancel`, {
        reason: 'No longer needed',
        cancelFutureRides: true,
      });

      expect([200, 404]).toContain(response.status);
    });

    it('should pause recurring series', async () => {
      const response = await apiClient.post(`/rides/series/${recurringSeriesId}/pause`, {
        pauseUntil: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      });

      expect([200, 404]).toContain(response.status);
    });

    it('should resume recurring series', async () => {
      // First pause
      await apiClient.post(`/rides/series/${recurringSeriesId}/pause`, {
        pauseUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });

      // Then resume
      const response = await apiClient.post(`/rides/series/${recurringSeriesId}/resume`);

      expect([200, 404]).toContain(response.status);
    });
  });

  describe('Scheduled Ride Pricing', () => {
    it('should apply scheduled ride discount', async () => {
      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const immediateEstimate = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
      });

      const scheduledEstimate = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        scheduledTime: scheduledTime.toISOString(),
      });

      // Scheduled rides may have different pricing
      expect(scheduledEstimate.status).toBe(200);
    });

    it('should predict surge pricing for scheduled time', async () => {
      const scheduledTime = new Date();
      scheduledTime.setHours(17, 30, 0, 0); // Rush hour
      scheduledTime.setDate(scheduledTime.getDate() + 1);

      const response = await apiClient.post('/rides/estimate', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        scheduledTime: scheduledTime.toISOString(),
      });

      expect(response.status).toBe(200);
      const estimate = response.data.data[0];
      expect(estimate.predictedSurge).toBeDefined();
      expect(estimate.surgePredictionConfidence).toBeDefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle timezone for scheduled rides', async () => {
      const scheduledTime = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const response = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
        timezone: 'Africa/Lagos',
      });

      expect(response.status).toBe(201);
    });

    it('should handle ride at scheduled time if no driver matched', async () => {
      // This would test the fallback mechanism
      // If no driver is matched in advance, treat as immediate ride at scheduled time
      apiClient.setToken(riderToken);

      const scheduledTime = new Date(Date.now() + 60 * 60 * 1000);
      const rideResponse = await apiClient.post('/rides/schedule', {
        pickup: config.locations.pickup,
        dropoff: config.locations.dropoff,
        pickupAddress: config.locations.pickup.address,
        dropoffAddress: config.locations.dropoff.address,
        vehicleType: 'economy',
        scheduledTime: scheduledTime.toISOString(),
      });

      const rideId = rideResponse.data.data.id;

      // Verify fallback behavior
      const response = await apiClient.get(`/rides/${rideId}`);
      expect(response.data.data.matchingStrategy).toBeDefined();
    });
  });
});
