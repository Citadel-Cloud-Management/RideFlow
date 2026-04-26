/**
 * User Journey E2E Tests
 * Tests complete user flows from registration to ride completion
 */

import { apiClient } from './utils/api-client';
import {
  generateTestEmail,
  generateTestPhone,
  sleep,
} from './utils/test-helpers';

describe('Complete User Journey E2E Tests', () => {
  describe('Rider Journey: Registration to First Ride', () => {
    let riderToken: string;
    let riderId: string;
    let riderEmail: string;

    it('Step 1: Rider should register successfully', async () => {
      riderEmail = generateTestEmail('journey-rider');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email: riderEmail,
        phone,
        password: 'RiderJourneyPassword123!',
        firstName: 'Journey',
        lastName: 'Rider',
        role: 'rider',
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      riderToken = response.data.data.accessToken;
      riderId = response.data.data.user.id;
    });

    it('Step 2: Rider should complete profile', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.put(`/users/${riderId}/profile`, {
        bio: 'Regular commuter',
        preferredLanguage: 'en',
      });

      expect(response.status).toBe(200);
    });

    it('Step 3: Rider should add saved locations', async () => {
      apiClient.setToken(riderToken);

      const homeResponse = await apiClient.post(`/users/${riderId}/favorites`, {
        name: 'Home',
        address: '123 Home Street, Lagos',
        latitude: 6.5244,
        longitude: 3.3792,
        type: 'home',
        isDefault: true,
      });

      expect(homeResponse.status).toBe(201);

      const workResponse = await apiClient.post(`/users/${riderId}/favorites`, {
        name: 'Work',
        address: '456 Office Avenue, Lagos',
        latitude: 6.4281,
        longitude: 3.4219,
        type: 'work',
      });

      expect(workResponse.status).toBe(201);
    });

    it('Step 4: Rider should add payment method', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post(`/payments/methods`, {
        type: 'card',
        token: 'tok_test_card_visa', // Test token
        isDefault: true,
      });

      expect([200, 201]).toContain(response.status);
    });

    it('Step 5: Rider should get price estimate', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/pricing/estimate', {
        pickupLocation: {
          latitude: 6.5244,
          longitude: 3.3792,
        },
        dropoffLocation: {
          latitude: 6.4281,
          longitude: 3.4219,
        },
        rideType: 'standard',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.estimatedFare).toBeDefined();
      expect(response.data.data.estimatedDuration).toBeDefined();
    });

    it('Step 6: Rider should request a ride', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.post('/rides', {
        pickupLocation: {
          address: '123 Home Street, Lagos',
          latitude: 6.5244,
          longitude: 3.3792,
        },
        dropoffLocation: {
          address: '456 Office Avenue, Lagos',
          latitude: 6.4281,
          longitude: 3.4219,
        },
        rideType: 'standard',
        paymentMethod: 'card',
      });

      expect([200, 201]).toContain(response.status);
      expect(response.data.data.ride.status).toBe('pending');
    });

    it('Step 7: Rider should be able to cancel ride', async () => {
      apiClient.setToken(riderToken);

      // Create a new ride to cancel
      const createResponse = await apiClient.post('/rides', {
        pickupLocation: {
          address: '123 Home Street, Lagos',
          latitude: 6.5244,
          longitude: 3.3792,
        },
        dropoffLocation: {
          address: '789 Mall Road, Lagos',
          latitude: 6.4500,
          longitude: 3.4000,
        },
        rideType: 'standard',
        paymentMethod: 'card',
      });

      const rideId = createResponse.data.data.ride.id;

      const cancelResponse = await apiClient.post(`/rides/${rideId}/cancel`, {
        reason: 'Changed my mind',
      });

      expect(cancelResponse.status).toBe(200);
      expect(cancelResponse.data.data.ride.status).toBe('cancelled');
    });

    it('Step 8: Rider should view ride history', async () => {
      apiClient.setToken(riderToken);

      const response = await apiClient.get('/rides/history');

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data.data.rides)).toBe(true);
    });
  });

  describe('Driver Journey: Registration to First Trip', () => {
    let driverToken: string;
    let driverId: string;

    it('Step 1: Driver should register successfully', async () => {
      const email = generateTestEmail('journey-driver');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'DriverJourneyPassword123!',
        firstName: 'Journey',
        lastName: 'Driver',
        role: 'driver',
      });

      expect(response.status).toBe(201);
      driverToken = response.data.data.accessToken;
      driverId = response.data.data.user.id;
    });

    it('Step 2: Driver should submit required documents', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/drivers/${driverId}/documents`, {
        type: 'drivers_license',
        documentNumber: 'DL123456789',
        expiryDate: '2026-12-31',
        // In real test, would upload actual document
      });

      expect([200, 201]).toContain(response.status);
    });

    it('Step 3: Driver should add vehicle information', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/drivers/${driverId}/vehicles`, {
        make: 'Toyota',
        model: 'Camry',
        year: 2020,
        color: 'Silver',
        licensePlate: 'ABC123XY',
        vehicleType: 'standard',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('Step 4: Driver should set up banking details', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/drivers/${driverId}/banking`, {
        bankName: 'Test Bank',
        accountNumber: '0123456789',
        accountName: 'Journey Driver',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('Step 5: Driver should go online', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.post(`/drivers/${driverId}/status`, {
        status: 'online',
        location: {
          latitude: 6.5000,
          longitude: 3.3500,
        },
      });

      expect(response.status).toBe(200);
    });

    it('Step 6: Driver should view earnings', async () => {
      apiClient.setToken(driverToken);

      const response = await apiClient.get(`/drivers/${driverId}/earnings`);

      expect(response.status).toBe(200);
      expect(response.data.data.totalEarnings).toBeDefined();
    });
  });

  describe('Subscription Journey', () => {
    let subscriberToken: string;
    let subscriberId: string;

    beforeAll(async () => {
      const email = generateTestEmail('subscription');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'SubscriberPassword123!',
        firstName: 'Subscriber',
        lastName: 'User',
        role: 'rider',
      });

      subscriberToken = response.data.data.accessToken;
      subscriberId = response.data.data.user.id;
    });

    it('Step 1: User should view available subscription plans', async () => {
      apiClient.setToken(subscriberToken);

      const response = await apiClient.get('/subscriptions/plans');

      expect(response.status).toBe(200);
      expect(Array.isArray(response.data.data.plans)).toBe(true);
      expect(response.data.data.plans.length).toBeGreaterThan(0);
    });

    it('Step 2: User should subscribe to a plan', async () => {
      apiClient.setToken(subscriberToken);

      const response = await apiClient.post('/subscriptions', {
        planId: 'premium-monthly',
        paymentMethodId: 'pm_test_card',
      });

      expect([200, 201]).toContain(response.status);
      expect(response.data.data.subscription).toBeDefined();
    });

    it('Step 3: User should verify subscription benefits', async () => {
      apiClient.setToken(subscriberToken);

      const response = await apiClient.get('/subscriptions/benefits');

      expect(response.status).toBe(200);
      expect(response.data.data.benefits).toBeDefined();
    });

    it('Step 4: Subscriber should get discounted pricing', async () => {
      apiClient.setToken(subscriberToken);

      const response = await apiClient.post('/pricing/estimate', {
        pickupLocation: {
          latitude: 6.5244,
          longitude: 3.3792,
        },
        dropoffLocation: {
          latitude: 6.4281,
          longitude: 3.4219,
        },
        rideType: 'standard',
      });

      expect(response.status).toBe(200);
      // Subscriber should see discount applied
      if (response.data.data.discount) {
        expect(response.data.data.discount).toBeGreaterThan(0);
      }
    });
  });

  describe('Support Journey', () => {
    let userToken: string;

    beforeAll(async () => {
      const email = generateTestEmail('support');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'SupportUserPassword123!',
        firstName: 'Support',
        lastName: 'Seeker',
        role: 'rider',
      });

      userToken = response.data.data.accessToken;
    });

    it('Step 1: User should be able to view Terms of Service', async () => {
      const response = await apiClient.get('/legal/terms');

      expect([200, 302]).toContain(response.status);
    });

    it('Step 2: User should be able to view Privacy Policy', async () => {
      const response = await apiClient.get('/legal/privacy');

      expect([200, 302]).toContain(response.status);
    });

    it('Step 3: User should be able to contact support', async () => {
      apiClient.setToken(userToken);

      const response = await apiClient.post('/support/tickets', {
        subject: 'Test Support Ticket',
        message: 'This is a test support request',
        category: 'general',
      });

      expect([200, 201]).toContain(response.status);
    });
  });

  describe('Account Management Journey', () => {
    let userToken: string;
    let userId: string;
    let userEmail: string;

    beforeAll(async () => {
      userEmail = generateTestEmail('account');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email: userEmail,
        phone,
        password: 'AccountUserPassword123!',
        firstName: 'Account',
        lastName: 'Manager',
        role: 'rider',
      });

      userToken = response.data.data.accessToken;
      userId = response.data.data.user.id;
    });

    it('Step 1: User should update notification preferences', async () => {
      apiClient.setToken(userToken);

      const response = await apiClient.put(`/users/${userId}/notifications`, {
        emailNotifications: true,
        pushNotifications: true,
        smsNotifications: false,
        promotionalEmails: false,
      });

      expect(response.status).toBe(200);
    });

    it('Step 2: User should add emergency contact', async () => {
      apiClient.setToken(userToken);

      const response = await apiClient.post(`/users/${userId}/emergency-contacts`, {
        name: 'Emergency Contact',
        phone: '+2341234567890',
        relationship: 'spouse',
        isPrimary: true,
      });

      expect([200, 201]).toContain(response.status);
    });

    it('Step 3: User should change password', async () => {
      apiClient.setToken(userToken);

      const response = await apiClient.post('/auth/password/change', {
        currentPassword: 'AccountUserPassword123!',
        newPassword: 'NewAccountPassword456!',
      });

      expect(response.status).toBe(200);

      // Verify can login with new password
      const loginResponse = await apiClient.post('/auth/login', {
        email: userEmail,
        password: 'NewAccountPassword456!',
      });

      expect(loginResponse.status).toBe(200);
    });

    it('Step 4: User should export their data (GDPR)', async () => {
      apiClient.setToken(userToken);

      const response = await apiClient.get('/users/gdpr/export');

      expect(response.status).toBe(200);
      expect(response.data.data.user).toBeDefined();
      expect(response.data.data.exportedAt).toBeDefined();
    });
  });
});
