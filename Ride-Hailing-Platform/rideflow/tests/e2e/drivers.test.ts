/**
 * Driver Service E2E Tests
 * Tests driver registration, status management, and earnings
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  generateTestEmail,
  generateTestPhone,
  createTestDriver,
} from './utils/test-helpers';

describe('Driver Service E2E Tests', () => {
  describe('Driver Registration', () => {
    it('should register as a driver with vehicle', async () => {
      const email = generateTestEmail('driver-reg');
      const phone = generateTestPhone();

      // First register as user
      const userResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'DriverPassword123!',
        firstName: 'New',
        lastName: 'Driver',
        role: 'driver',
      });

      const token = userResponse.data.data.accessToken;
      apiClient.setToken(token);

      // Register driver profile with vehicle
      const response = await apiClient.post('/drivers/register', {
        vehicle: {
          type: 'economy',
          make: 'Toyota',
          model: 'Camry',
          year: 2019,
          color: 'Silver',
          licensePlate: `LAG-${Math.floor(Math.random() * 900) + 100}-XY`,
        },
        licenseNumber: `LIC-${Date.now()}`,
        licenseExpiry: new Date(
          Date.now() + 365 * 24 * 60 * 60 * 1000
        ).toISOString(),
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.vehicle).toBeDefined();
      expect(response.data.data.status).toBe('pending_verification');
    });

    it('should reject invalid vehicle data', async () => {
      const email = generateTestEmail('driver-invalid');
      const phone = generateTestPhone();

      const userResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'DriverPassword123!',
        firstName: 'Bad',
        lastName: 'Driver',
        role: 'driver',
      });

      apiClient.setToken(userResponse.data.data.accessToken);

      try {
        await apiClient.post('/drivers/register', {
          vehicle: {
            type: 'invalid-type',
            make: 'Toyota',
            model: 'Camry',
            year: 2019,
            color: 'Silver',
            licensePlate: 'ABC-123',
          },
          licenseNumber: 'LIC-123',
          licenseExpiry: new Date(
            Date.now() + 365 * 24 * 60 * 60 * 1000
          ).toISOString(),
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should reject expired license', async () => {
      const email = generateTestEmail('driver-expired');
      const phone = generateTestPhone();

      const userResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'DriverPassword123!',
        firstName: 'Expired',
        lastName: 'License',
        role: 'driver',
      });

      apiClient.setToken(userResponse.data.data.accessToken);

      try {
        await apiClient.post('/drivers/register', {
          vehicle: config.testVehicle,
          licenseNumber: 'LIC-EXP',
          licenseExpiry: new Date('2020-01-01').toISOString(), // Expired
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Driver Status Management', () => {
    let driverToken: string;

    beforeAll(async () => {
      const driver = await createTestDriver();
      driverToken = driver.token;
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should go online', async () => {
      const response = await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('online');
    });

    it('should go offline', async () => {
      // First go online
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });

      // Then go offline
      const response = await apiClient.post('/drivers/status', {
        status: 'offline',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBe('offline');
    });

    it('should get current status', async () => {
      const response = await apiClient.get('/drivers/status');

      expect(response.status).toBe(200);
      expect(response.data.data.status).toBeDefined();
      expect(['online', 'offline', 'busy']).toContain(response.data.data.status);
    });

    it('should update location while online', async () => {
      // Go online first
      await apiClient.post('/drivers/status', {
        status: 'online',
        location: config.locations.driver,
      });

      // Update location
      const newLocation = {
        latitude: 6.525,
        longitude: 3.380,
      };

      const response = await apiClient.post('/drivers/location', newLocation);

      expect(response.status).toBe(200);
    });
  });

  describe('Driver Profile', () => {
    let driverToken: string;

    beforeAll(async () => {
      const driver = await createTestDriver();
      driverToken = driver.token;
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should get driver profile', async () => {
      const response = await apiClient.get('/drivers/profile');

      expect(response.status).toBe(200);
      expect(response.data.data.vehicle).toBeDefined();
      expect(response.data.data.rating).toBeDefined();
    });

    it('should update vehicle info', async () => {
      const response = await apiClient.put('/drivers/vehicle', {
        color: 'Blue',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.color).toBe('Blue');
    });

    it('should upload document', async () => {
      // This would typically require file upload
      // Simplified for API testing
      const response = await apiClient.post('/drivers/documents', {
        type: 'license',
        documentUrl: 'https://example.com/license.jpg',
      });

      expect([200, 201]).toContain(response.status);
    });
  });

  describe('Driver Earnings', () => {
    let driverToken: string;

    beforeAll(async () => {
      const driver = await createTestDriver();
      driverToken = driver.token;
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should get today earnings', async () => {
      const response = await apiClient.get('/drivers/earnings/today');

      expect(response.status).toBe(200);
      expect(response.data.data.totalEarnings).toBeDefined();
      expect(response.data.data.totalTrips).toBeDefined();
      expect(response.data.data.totalHours).toBeDefined();
    });

    it('should get weekly earnings', async () => {
      const response = await apiClient.get('/drivers/earnings/weekly');

      expect(response.status).toBe(200);
      expect(response.data.data.totalEarnings).toBeDefined();
      expect(response.data.data.dailyBreakdown).toBeDefined();
    });

    it('should get earnings by date range', async () => {
      const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const endDate = new Date();

      const response = await apiClient.get('/drivers/earnings', {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });

      expect(response.status).toBe(200);
      expect(response.data.data.totalEarnings).toBeDefined();
    });

    it('should get earnings breakdown', async () => {
      const response = await apiClient.get('/drivers/earnings/breakdown');

      expect(response.status).toBe(200);
      expect(response.data.data.baseFare).toBeDefined();
      expect(response.data.data.tips).toBeDefined();
      expect(response.data.data.bonuses).toBeDefined();
    });
  });

  describe('Driver Stats', () => {
    let driverToken: string;

    beforeAll(async () => {
      const driver = await createTestDriver();
      driverToken = driver.token;
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should get driver statistics', async () => {
      const response = await apiClient.get('/drivers/stats');

      expect(response.status).toBe(200);
      expect(response.data.data.rating).toBeDefined();
      expect(response.data.data.totalRides).toBeDefined();
      expect(response.data.data.acceptanceRate).toBeDefined();
      expect(response.data.data.cancellationRate).toBeDefined();
    });

    it('should get ride history', async () => {
      const response = await apiClient.get('/drivers/rides/history');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should get performance metrics', async () => {
      const response = await apiClient.get('/drivers/performance');

      expect(response.status).toBe(200);
      expect(response.data.data.rating).toBeDefined();
      expect(response.data.data.onTimePickup).toBeDefined();
    });
  });

  describe('Driver Withdrawals', () => {
    let driverToken: string;

    beforeAll(async () => {
      const driver = await createTestDriver();
      driverToken = driver.token;
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should get available balance', async () => {
      const response = await apiClient.get('/drivers/balance');

      expect(response.status).toBe(200);
      expect(response.data.data.available).toBeDefined();
      expect(response.data.data.pending).toBeDefined();
    });

    it('should add bank account', async () => {
      const response = await apiClient.post('/drivers/bank-account', {
        bankCode: '058',
        accountNumber: '0123456789',
        accountName: 'Test Driver',
      });

      expect([200, 201]).toContain(response.status);
    });

    it('should request withdrawal', async () => {
      // First add bank account
      await apiClient.post('/drivers/bank-account', {
        bankCode: '058',
        accountNumber: '0123456789',
        accountName: 'Test Driver',
      });

      // Request withdrawal
      try {
        const response = await apiClient.post('/drivers/withdraw', {
          amount: 1000,
        });
        expect(response.status).toBe(200);
      } catch (error: any) {
        // May fail if no balance
        expect(error.response.data.error.code).toBe('INSUFFICIENT_BALANCE');
      }
    });
  });
});
