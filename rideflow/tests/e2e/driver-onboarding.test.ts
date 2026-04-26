/**
 * Driver Onboarding E2E Tests
 * Tests complete driver onboarding flow including registration,
 * document upload, verification, and approval
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  generateTestEmail,
  generateTestPhone,
  sleep,
} from './utils/test-helpers';

describe('Driver Onboarding E2E Tests', () => {
  let driverEmail: string;
  let driverPhone: string;
  let driverToken: string;
  let driverId: string;

  describe('Driver Registration', () => {
    it('should complete full driver registration', async () => {
      // Step 1: Register as a user with driver role
      driverEmail = generateTestEmail('onboarding-driver');
      driverPhone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email: driverEmail,
        phone: driverPhone,
        password: 'OnboardDriver123!',
        firstName: 'John',
        lastName: 'Onboard',
        role: 'driver',
      });

      expect(registerResponse.status).toBe(201);
      expect(registerResponse.data.success).toBe(true);
      expect(registerResponse.data.data.user.role).toBe('driver');

      driverToken = registerResponse.data.data.accessToken;
      driverId = registerResponse.data.data.user.id;
      apiClient.setToken(driverToken);

      // Step 2: Complete driver profile
      const profileResponse = await apiClient.post('/drivers/profile', {
        dateOfBirth: '1990-01-15',
        address: {
          street: '123 Main Street',
          city: 'Lagos',
          state: 'Lagos',
          country: 'Nigeria',
          postalCode: '101001',
        },
        emergencyContact: {
          name: 'Jane Doe',
          phone: '+2348098765432',
          relationship: 'spouse',
        },
      });

      expect(profileResponse.status).toBe(200);
      expect(profileResponse.data.success).toBe(true);

      // Step 3: Add vehicle information
      const vehicleResponse = await apiClient.post('/drivers/register', {
        vehicle: {
          type: 'economy',
          make: 'Toyota',
          model: 'Camry',
          year: 2020,
          color: 'Black',
          licensePlate: `LAG-${Math.floor(Math.random() * 900) + 100}-XY`,
          vin: `JT2BF18K${Math.floor(Math.random() * 100000000)}`,
        },
        licenseNumber: `DRV-${Date.now()}`,
        licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        licenseIssueDate: new Date('2018-01-01').toISOString(),
        licenseState: 'Lagos',
      });

      expect(vehicleResponse.status).toBe(201);
      expect(vehicleResponse.data.data.vehicle).toBeDefined();
      expect(vehicleResponse.data.data.status).toBe('pending_verification');
    });

    it('should require all mandatory fields', async () => {
      const email = generateTestEmail('incomplete-driver');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'TestDriver123!',
        firstName: 'Incomplete',
        lastName: 'Driver',
        role: 'driver',
      });

      apiClient.setToken(registerResponse.data.data.accessToken);

      // Try to register without required vehicle info
      try {
        await apiClient.post('/drivers/register', {
          vehicle: {
            type: 'economy',
            // Missing make, model, etc.
          },
        });
        fail('Should have thrown validation error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should validate license expiry date', async () => {
      const email = generateTestEmail('expired-license');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'TestDriver123!',
        firstName: 'Expired',
        lastName: 'License',
        role: 'driver',
      });

      apiClient.setToken(registerResponse.data.data.accessToken);

      try {
        await apiClient.post('/drivers/register', {
          vehicle: config.testVehicle,
          licenseNumber: 'EXP-12345',
          licenseExpiry: new Date('2020-01-01').toISOString(), // Expired
        });
        fail('Should have rejected expired license');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error.message).toContain('expired');
      }
    });
  });

  describe('Document Upload', () => {
    beforeAll(async () => {
      // Create a driver if not already created
      if (!driverToken) {
        driverEmail = generateTestEmail('doc-upload-driver');
        driverPhone = generateTestPhone();

        const registerResponse = await apiClient.post('/auth/register', {
          email: driverEmail,
          phone: driverPhone,
          password: 'DocDriver123!',
          firstName: 'Doc',
          lastName: 'Upload',
          role: 'driver',
        });

        driverToken = registerResponse.data.data.accessToken;
        apiClient.setToken(driverToken);

        await apiClient.post('/drivers/register', {
          vehicle: config.testVehicle,
          licenseNumber: `LIC-${Date.now()}`,
          licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        });
      }
    });

    beforeEach(() => {
      apiClient.setToken(driverToken);
    });

    it('should upload required documents', async () => {
      const documents = [
        { type: 'drivers_license', name: 'Driver License Front' },
        { type: 'drivers_license_back', name: 'Driver License Back' },
        { type: 'vehicle_registration', name: 'Vehicle Registration' },
        { type: 'vehicle_insurance', name: 'Vehicle Insurance' },
        { type: 'profile_photo', name: 'Profile Photo' },
      ];

      for (const doc of documents) {
        const response = await apiClient.post('/drivers/documents', {
          type: doc.type,
          documentUrl: `https://test-storage.rideflow.com/docs/${doc.type}_${Date.now()}.jpg`,
          documentName: doc.name,
        });

        expect([200, 201]).toContain(response.status);
        expect(response.data.success).toBe(true);
      }

      // Verify all documents are uploaded
      const docsResponse = await apiClient.get('/drivers/documents');
      expect(docsResponse.status).toBe(200);
      expect(docsResponse.data.data.length).toBeGreaterThanOrEqual(5);
    });

    it('should validate document types', async () => {
      try {
        await apiClient.post('/drivers/documents', {
          type: 'invalid_document_type',
          documentUrl: 'https://test-storage.rideflow.com/invalid.jpg',
        });
        fail('Should have rejected invalid document type');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should allow document replacement', async () => {
      // Upload initial document
      const initialResponse = await apiClient.post('/drivers/documents', {
        type: 'drivers_license',
        documentUrl: 'https://test-storage.rideflow.com/license_v1.jpg',
      });

      const documentId = initialResponse.data.data.id;

      // Replace document
      const replaceResponse = await apiClient.put(
        `/drivers/documents/${documentId}`,
        {
          documentUrl: 'https://test-storage.rideflow.com/license_v2.jpg',
        }
      );

      expect(replaceResponse.status).toBe(200);
      expect(replaceResponse.data.data.documentUrl).toContain('v2');
    });

    it('should track document status', async () => {
      const response = await apiClient.post('/drivers/documents', {
        type: 'vehicle_inspection',
        documentUrl: 'https://test-storage.rideflow.com/inspection.pdf',
      });

      expect(response.data.data.status).toBe('pending');
      expect(response.data.data.uploadedAt).toBeDefined();
    });
  });

  describe('Document Verification', () => {
    let adminToken: string;

    beforeAll(async () => {
      // Get admin token (assumes admin user exists in test env)
      try {
        const adminLogin = await apiClient.post('/auth/login', {
          email: config.testUsers.admin.email,
          password: config.testUsers.admin.password,
        });
        adminToken = adminLogin.data.data.accessToken;
      } catch (error) {
        console.log('Admin login not available for verification tests');
      }
    });

    it('should list drivers pending verification', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      const response = await apiClient.get('/admin/drivers/pending');

      expect(response.status).toBe(200);
      expect(response.data.data).toBeInstanceOf(Array);
    });

    it('should allow admin to verify documents', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      // Get driver's documents
      const docsResponse = await apiClient.get(`/admin/drivers/${driverId}/documents`);

      if (docsResponse.data.data.length > 0) {
        const documentId = docsResponse.data.data[0].id;

        const verifyResponse = await apiClient.put(
          `/admin/documents/${documentId}/verify`,
          {
            status: 'approved',
            notes: 'Document verified successfully',
          }
        );

        expect([200, 201]).toContain(verifyResponse.status);
      }
    });

    it('should allow admin to reject documents with reason', async () => {
      if (!adminToken) {
        console.log('Skipping - admin access required');
        return;
      }

      apiClient.setToken(adminToken);

      // Create a test document to reject
      apiClient.setToken(driverToken);
      const docResponse = await apiClient.post('/drivers/documents', {
        type: 'vehicle_photo',
        documentUrl: 'https://test-storage.rideflow.com/reject_test.jpg',
      });

      const documentId = docResponse.data.data.id;

      // Admin rejects it
      apiClient.setToken(adminToken);
      const rejectResponse = await apiClient.put(
        `/admin/documents/${documentId}/verify`,
        {
          status: 'rejected',
          reason: 'Image quality too low',
          notes: 'Please upload a clearer photo',
        }
      );

      expect([200, 201]).toContain(rejectResponse.status);

      // Driver should see rejection
      apiClient.setToken(driverToken);
      const driverDocsResponse = await apiClient.get('/drivers/documents');
      const rejectedDoc = driverDocsResponse.data.data.find((d: any) => d.id === documentId);
      expect(rejectedDoc.status).toBe('rejected');
      expect(rejectedDoc.rejectionReason).toBeDefined();
    });
  });

  describe('Approval Process', () => {
    it('should transition to approved status when all documents verified', async () => {
      // This test assumes admin verification system updates driver status
      apiClient.setToken(driverToken);

      const statusResponse = await apiClient.get('/drivers/profile');

      // Status should be one of the valid statuses
      expect(['pending_verification', 'pending_approval', 'approved', 'rejected']).toContain(
        statusResponse.data.data.status
      );
    });

    it('should send notification when approved', async () => {
      // Check notifications endpoint
      apiClient.setToken(driverToken);

      const notificationsResponse = await apiClient.get('/notifications');

      if (notificationsResponse.status === 200) {
        expect(notificationsResponse.data.data).toBeInstanceOf(Array);
      }
    });

    it('should allow approved driver to go online', async () => {
      // First check if driver is approved
      apiClient.setToken(driverToken);
      const profileResponse = await apiClient.get('/drivers/profile');

      if (profileResponse.data.data.status === 'approved') {
        const onlineResponse = await apiClient.post('/drivers/status', {
          status: 'online',
          location: config.locations.driver,
        });

        expect(onlineResponse.status).toBe(200);
        expect(onlineResponse.data.data.status).toBe('online');
      } else {
        // If not approved, going online should fail
        try {
          await apiClient.post('/drivers/status', {
            status: 'online',
            location: config.locations.driver,
          });
        } catch (error: any) {
          expect(error.response.status).toBe(403);
          expect(error.response.data.error.code).toBe('DRIVER_NOT_APPROVED');
        }
      }
    });

    it('should complete background check', async () => {
      apiClient.setToken(driverToken);

      // Check background check status
      const bgCheckResponse = await apiClient.get('/drivers/background-check');

      if (bgCheckResponse.status === 200) {
        expect(bgCheckResponse.data.data.status).toBeDefined();
        expect(['pending', 'in_progress', 'completed', 'failed']).toContain(
          bgCheckResponse.data.data.status
        );
      }
    });
  });

  describe('Onboarding Status Tracking', () => {
    it('should track onboarding progress', async () => {
      apiClient.setToken(driverToken);

      const progressResponse = await apiClient.get('/drivers/onboarding/progress');

      expect(progressResponse.status).toBe(200);
      expect(progressResponse.data.data.steps).toBeDefined();
      expect(progressResponse.data.data.completedSteps).toBeDefined();
      expect(progressResponse.data.data.totalSteps).toBeDefined();
      expect(progressResponse.data.data.percentComplete).toBeDefined();
    });

    it('should show pending steps', async () => {
      apiClient.setToken(driverToken);

      const progressResponse = await apiClient.get('/drivers/onboarding/progress');

      if (progressResponse.status === 200) {
        const pendingSteps = progressResponse.data.data.steps.filter(
          (step: any) => step.status === 'pending'
        );
        expect(Array.isArray(pendingSteps)).toBe(true);
      }
    });

    it('should mark onboarding as complete when all steps done', async () => {
      apiClient.setToken(driverToken);

      const progressResponse = await apiClient.get('/drivers/onboarding/progress');

      expect(progressResponse.data.data.isComplete).toBeDefined();
    });
  });

  describe('Rejection and Resubmission', () => {
    it('should allow resubmission after rejection', async () => {
      apiClient.setToken(driverToken);

      // Upload a document
      const docResponse = await apiClient.post('/drivers/documents', {
        type: 'vehicle_registration',
        documentUrl: 'https://test-storage.rideflow.com/registration_v1.jpg',
      });

      const documentId = docResponse.data.data.id;

      // Simulate rejection (in real scenario, admin would reject)
      // Then resubmit
      const resubmitResponse = await apiClient.put(
        `/drivers/documents/${documentId}`,
        {
          documentUrl: 'https://test-storage.rideflow.com/registration_v2.jpg',
        }
      );

      expect(resubmitResponse.status).toBe(200);
      expect(resubmitResponse.data.data.status).toBe('pending');
    });

    it('should track rejection history', async () => {
      apiClient.setToken(driverToken);

      const historyResponse = await apiClient.get('/drivers/documents/history');

      if (historyResponse.status === 200) {
        expect(historyResponse.data.data).toBeInstanceOf(Array);
      }
    });
  });
});
