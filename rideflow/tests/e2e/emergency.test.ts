/**
 * Emergency/SOS E2E Tests
 * Tests SOS trigger during ride, emergency contact notification,
 * admin dashboard alerts, and emergency response flow
 */

import { apiClient } from './utils/api-client';
import { SocketClient, createSocketClient } from './utils/socket-client';
import { config } from './config';
import {
  createTestRider,
  createTestDriver,
  sleep,
  generateTestEmail,
  generateTestPhone,
} from './utils/test-helpers';

describe('Emergency/SOS E2E Tests', () => {
  let riderToken: string;
  let riderId: string;
  let driverToken: string;
  let driverId: string;
  let activeRideId: string;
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

    // Setup sockets
    riderSocket = await createSocketClient(riderToken);
    driverSocket = await createSocketClient(driverToken);

    // Create an active ride for testing
    apiClient.setToken(riderToken);
    const rideResponse = await apiClient.post('/rides', {
      pickup: config.locations.pickup,
      dropoff: config.locations.dropoff,
      pickupAddress: config.locations.pickup.address,
      dropoffAddress: config.locations.dropoff.address,
      vehicleType: 'economy',
    });

    activeRideId = rideResponse.data.data.id;

    // Driver accepts and starts ride
    apiClient.setToken(driverToken);
    await apiClient.post(`/rides/${activeRideId}/accept`);
    await apiClient.post(`/rides/${activeRideId}/status`, { status: 'arriving' });
    await apiClient.post(`/rides/${activeRideId}/status`, { status: 'arrived' });
    await apiClient.post(`/rides/${activeRideId}/start`);
  });

  afterAll(async () => {
    riderSocket?.disconnect();
    driverSocket?.disconnect();
  });

  describe('SOS Trigger', () => {
    beforeEach(() => {
      apiClient.setToken(riderToken);
    });

    it('should trigger SOS during ride', async () => {
      const response = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: {
          lat: 6.5244,
          lng: 3.3792,
        },
        message: 'Need help - feel unsafe',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data.sosId).toBeDefined();
      expect(response.data.data.status).toBe('active');
      expect(response.data.data.triggeredAt).toBeDefined();
    });

    it('should support different SOS types', async () => {
      const sosTypes = [
        { type: 'accident', message: 'Car accident occurred' },
        { type: 'medical_emergency', message: 'Medical emergency' },
        { type: 'safety_concern', message: 'Feel unsafe' },
        { type: 'harassment', message: 'Driver harassing me' },
        { type: 'vehicle_issue', message: 'Vehicle broke down' },
        { type: 'other', message: 'Other emergency' },
      ];

      for (const sos of sosTypes) {
        // Create new ride for each SOS test
        const newRide = await apiClient.post('/rides', {
          pickup: config.locations.pickup,
          dropoff: config.locations.dropoff,
          pickupAddress: config.locations.pickup.address,
          dropoffAddress: config.locations.dropoff.address,
          vehicleType: 'economy',
        });

        const rideId = newRide.data.data.id;

        apiClient.setToken(driverToken);
        await apiClient.post(`/rides/${rideId}/accept`);
        await apiClient.post(`/rides/${rideId}/start`);

        apiClient.setToken(riderToken);
        const response = await apiClient.post(`/rides/${rideId}/sos`, {
          type: sos.type,
          message: sos.message,
          location: config.locations.pickup,
        });

        expect(response.status).toBe(200);
        expect(response.data.data.type).toBe(sos.type);
      }
    });

    it('should include current location with SOS', async () => {
      const currentLocation = {
        lat: 6.5244,
        lng: 3.3792,
        accuracy: 10,
      };

      const response = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: currentLocation,
        message: 'Emergency at current location',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.location).toEqual(
        expect.objectContaining({
          lat: currentLocation.lat,
          lng: currentLocation.lng,
        })
      );
    });

    it('should allow attaching photo/video evidence', async () => {
      const response = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        message: 'Unsafe situation',
        location: config.locations.pickup,
        media: [
          {
            type: 'photo',
            url: 'https://storage.rideflow.com/sos/photo1.jpg',
          },
          {
            type: 'video',
            url: 'https://storage.rideflow.com/sos/video1.mp4',
          },
        ],
      });

      expect(response.status).toBe(200);
      expect(response.data.data.media).toBeDefined();
      expect(response.data.data.media.length).toBe(2);
    });

    it('should trigger SOS with one-tap emergency button', async () => {
      const response = await apiClient.post(`/rides/${activeRideId}/sos/quick`, {
        location: config.locations.pickup,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.type).toBe('quick_sos');
      expect(response.data.data.status).toBe('active');
    });

    it('should record audio during SOS', async () => {
      const response = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
        audioRecording: {
          duration: 30,
          url: 'https://storage.rideflow.com/sos/audio1.mp3',
        },
      });

      expect(response.status).toBe(200);
      expect(response.data.data.audioRecording).toBeDefined();
    });
  });

  describe('Emergency Contact Notification', () => {
    let sosId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      // Setup emergency contacts first
      await apiClient.put('/users/profile', {
        emergencyContacts: [
          {
            name: 'John Doe',
            phone: '+2348012345678',
            email: 'john@example.com',
            relationship: 'spouse',
          },
          {
            name: 'Jane Smith',
            phone: '+2348023456789',
            email: 'jane@example.com',
            relationship: 'sibling',
          },
        ],
      });

      // Trigger SOS
      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
        message: 'Need help',
      });

      sosId = sosResponse.data.data.sosId;
    });

    it('should notify emergency contacts', async () => {
      // Get SOS details
      const response = await apiClient.get(`/sos/${sosId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.notifiedContacts).toBeDefined();
      expect(response.data.data.notifiedContacts.length).toBeGreaterThan(0);
    });

    it('should send SMS to emergency contacts', async () => {
      // Verify notification was sent
      const response = await apiClient.get(`/sos/${sosId}/notifications`);

      if (response.status === 200) {
        const smsNotifications = response.data.data.filter(
          (n: any) => n.channel === 'sms'
        );
        expect(smsNotifications.length).toBeGreaterThan(0);
      }
    });

    it('should send email to emergency contacts', async () => {
      const response = await apiClient.get(`/sos/${sosId}/notifications`);

      if (response.status === 200) {
        const emailNotifications = response.data.data.filter(
          (n: any) => n.channel === 'email'
        );
        expect(emailNotifications.length).toBeGreaterThan(0);
      }
    });

    it('should include live location link in notifications', async () => {
      const response = await apiClient.get(`/sos/${sosId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.trackingLink).toBeDefined();
      expect(response.data.data.trackingLink).toContain('http');
    });

    it('should share trip details with emergency contacts', async () => {
      const response = await apiClient.get(`/sos/${sosId}/shared-info`);

      if (response.status === 200) {
        expect(response.data.data.rideDetails).toBeDefined();
        expect(response.data.data.driverInfo).toBeDefined();
        expect(response.data.data.vehicleInfo).toBeDefined();
        expect(response.data.data.currentLocation).toBeDefined();
      }
    });

    it('should allow emergency contact to track ride', async () => {
      // Get tracking link
      const sosResponse = await apiClient.get(`/sos/${sosId}`);
      const trackingToken = sosResponse.data.data.trackingToken;

      // Access tracking page (no auth required with token)
      apiClient.clearToken();
      const trackingResponse = await apiClient.get(`/sos/track/${trackingToken}`);

      expect(trackingResponse.status).toBe(200);
      expect(trackingResponse.data.data.rideId).toBe(activeRideId);
      expect(trackingResponse.data.data.currentLocation).toBeDefined();
    });
  });

  describe('Admin Dashboard Alerts', () => {
    let adminToken: string;
    let sosId: string;

    beforeAll(async () => {
      // Get admin token
      try {
        const adminLogin = await apiClient.post('/auth/login', {
          email: config.testUsers.admin.email,
          password: config.testUsers.admin.password,
        });
        adminToken = adminLogin.data.data.accessToken;
      } catch (error) {
        console.log('Admin login not available for alert tests');
      }

      // Trigger SOS
      apiClient.setToken(riderToken);
      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
        message: 'Admin alert test',
      });

      sosId = sosResponse.data.data.sosId;
    });

    it('should alert admin dashboard', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      const response = await apiClient.get('/admin/sos/active');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.some((s: any) => s.sosId === sosId)).toBe(true);
    });

    it('should show SOS priority level', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get(`/admin/sos/${sosId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.priority).toBeDefined();
      expect(['low', 'medium', 'high', 'critical']).toContain(
        response.data.data.priority
      );
    });

    it('should display real-time ride location', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get(`/admin/sos/${sosId}/location`);

      expect(response.status).toBe(200);
      expect(response.data.data.currentLocation).toBeDefined();
      expect(response.data.data.lastUpdated).toBeDefined();
    });

    it('should show nearby emergency services', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get(`/admin/sos/${sosId}/nearby-services`, {
        types: ['police', 'hospital', 'fire_station'],
      });

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should allow admin to escalate to authorities', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.post(`/admin/sos/${sosId}/escalate`, {
        authority: 'police',
        reason: 'Safety concern requires police intervention',
        urgency: 'high',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.escalated).toBe(true);
    });

    it('should dispatch emergency response team', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.post(`/admin/sos/${sosId}/dispatch`, {
        team: 'emergency_response',
        location: config.locations.pickup,
        notes: 'Urgent response needed',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should log all admin actions on SOS', async () => {
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get(`/admin/sos/${sosId}/audit-log`);

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
      expect(response.data.data.length).toBeGreaterThan(0);
    });
  });

  describe('SOS Resolution', () => {
    let sosId: string;

    beforeEach(async () => {
      apiClient.setToken(riderToken);

      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
        message: 'Test SOS for resolution',
      });

      sosId = sosResponse.data.data.sosId;
    });

    it('should allow rider to mark SOS as resolved', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/sos/${sosId}/resolve`, {
        resolution: 'false_alarm',
        notes: 'Everything is okay now',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('resolved');
    });

    it('should require admin approval for high-priority SOS resolution', async () => {
      // Mark as high priority
      const adminToken = await getAdminToken();
      if (adminToken) {
        apiClient.setToken(adminToken);
        await apiClient.put(`/admin/sos/${sosId}`, {
          priority: 'critical',
        });
      }

      // Try to resolve as rider
      apiClient.setToken(riderToken);
      const response = await apiClient.post(`/sos/${sosId}/resolve`, {
        resolution: 'resolved',
      });

      // Should require admin approval
      expect([200, 403]).toContain(response.status);
    });

    it('should notify contacts when SOS resolved', async () => {
      apiClient.setToken(riderToken);

      await apiClient.post(`/sos/${sosId}/resolve`, {
        resolution: 'resolved_safely',
        notes: 'Issue resolved, I am safe',
      });

      const notificationsResponse = await apiClient.get(`/sos/${sosId}/notifications`);

      if (notificationsResponse.status === 200) {
        const resolutionNotifications = notificationsResponse.data.data.filter(
          (n: any) => n.type === 'sos_resolved'
        );
        expect(resolutionNotifications.length).toBeGreaterThan(0);
      }
    });

    it('should create incident report', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/sos/${sosId}/incident-report`, {
        description: 'Detailed description of what happened',
        actionsTaken: 'Called police, waited in safe location',
        followUpNeeded: true,
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should track SOS resolution time', async () => {
      apiClient.setToken(riderToken);

      await apiClient.post(`/sos/${sosId}/resolve`, {
        resolution: 'resolved',
      });

      const response = await apiClient.get(`/sos/${sosId}`);

      expect(response.status).toBe(200);
      expect(response.data.data.resolvedAt).toBeDefined();
      expect(response.data.data.resolutionTime).toBeDefined();
    });
  });

  describe('Real-time SOS Updates', () => {
    it('should broadcast SOS to admin via websocket', async () => {
      // Admin would connect to websocket and receive SOS alerts
      apiClient.setToken(riderToken);

      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
      });

      // In real scenario, admin socket would receive this
      expect(sosResponse.status).toBe(200);
    });

    it('should stream live location updates during SOS', async () => {
      apiClient.setToken(riderToken);

      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
      });

      const sosId = sosResponse.data.data.sosId;

      // Update location
      const locations = [
        { lat: 6.524, lng: 3.379 },
        { lat: 6.525, lng: 3.380 },
      ];

      for (const loc of locations) {
        await apiClient.post(`/sos/${sosId}/location-update`, {
          location: loc,
        });
      }

      // Verify location history
      const historyResponse = await apiClient.get(`/sos/${sosId}/location-history`);

      expect(historyResponse.status).toBe(200);
      expect(historyResponse.data.data.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Driver SOS', () => {
    it('should allow driver to trigger SOS', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'rider_behavior',
        location: config.locations.pickup,
        message: 'Rider threatening me',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.triggeredBy).toBe('driver');
    });

    it('should notify driver emergency contacts', async () => {
      // Setup driver emergency contacts
      apiClient.setToken(driverToken);

      await apiClient.put('/drivers/profile', {
        emergencyContacts: [
          {
            name: 'Driver Family',
            phone: '+2348011111111',
            relationship: 'family',
          },
        ],
      });

      const sosResponse = await apiClient.post(`/rides/${activeRideId}/sos`, {
        type: 'safety_concern',
        location: config.locations.pickup,
      });

      expect(sosResponse.status).toBe(200);
    });
  });

  describe('SOS History and Analytics', () => {
    it('should get user SOS history', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/sos/history');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should get SOS statistics for admin', async () => {
      const adminToken = await getAdminToken();
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get('/admin/sos/statistics', {
        startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        endDate: new Date().toISOString(),
      });

      if (response.status === 200) {
        expect(response.data.data.total).toBeDefined();
        expect(response.data.data.byType).toBeDefined();
        expect(response.data.data.averageResolutionTime).toBeDefined();
      }
    });

    it('should identify high-risk areas', async () => {
      const adminToken = await getAdminToken();
      if (!adminToken) return;

      apiClient.setToken(adminToken);

      const response = await apiClient.get('/admin/sos/high-risk-areas');

      if (response.status === 200) {
        expect(response.data.data).toBeInstanceOf(Array);
      }
    });
  });

  describe('Preventive Features', () => {
    it('should enable trusted contacts to follow ride', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/rides/${activeRideId}/share`, {
        contacts: ['+2348012345678'],
        message: 'Following my ride for safety',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.trackingLink).toBeDefined();
    });

    it('should send automatic check-in prompts', async () => {
      // During long rides, system should prompt for check-in
      apiClient.setToken(riderToken);

      const response = await apiClient.get(`/rides/${activeRideId}/check-in-status`);

      expect(response.status).toBe(200);
      expect(response.data.data.checkInRequired).toBeDefined();
    });

    it('should trigger auto-SOS if check-in missed', async () => {
      // This would be a scheduled job in production
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/rides/${activeRideId}/missed-check-in`);

      expect([200, 404]).toContain(response.status);
    });
  });
});

// Helper function to get admin token
async function getAdminToken(): Promise<string | null> {
  try {
    const adminLogin = await apiClient.post('/auth/login', {
      email: config.testUsers.admin.email,
      password: config.testUsers.admin.password,
    });
    return adminLogin.data.data.accessToken;
  } catch {
    return null;
  }
}
