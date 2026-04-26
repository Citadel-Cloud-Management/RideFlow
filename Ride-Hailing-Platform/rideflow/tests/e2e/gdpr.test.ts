/**
 * GDPR Compliance E2E Tests
 * Tests data export, deletion, and anonymization functionality
 */

import { apiClient } from './utils/api-client';
import {
  generateTestEmail,
  generateTestPhone,
} from './utils/test-helpers';

describe('GDPR Compliance E2E Tests', () => {
  let accessToken: string;
  let userId: string;
  let testEmail: string;

  beforeAll(async () => {
    // Create a test user for GDPR tests
    testEmail = generateTestEmail('gdpr');
    const phone = generateTestPhone();

    const registerResponse = await apiClient.post('/auth/register', {
      email: testEmail,
      phone,
      password: 'GDPRTestPassword123!',
      firstName: 'GDPR',
      lastName: 'Tester',
      role: 'rider',
    });

    accessToken = registerResponse.data.data.accessToken;
    userId = registerResponse.data.data.user.id;
    apiClient.setToken(accessToken);
  });

  describe('Data Export (Article 20 - Right to Portability)', () => {
    it('should export user data in JSON format', async () => {
      const response = await apiClient.get('/users/gdpr/export');

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data).toBeDefined();
      expect(response.data.meta.gdprArticle).toContain('Article 20');
    });

    it('should include all user data categories in export', async () => {
      const response = await apiClient.get('/users/gdpr/export');

      const exportData = response.data.data;
      expect(exportData.user).toBeDefined();
      expect(exportData.profile).toBeDefined();
      expect(exportData.favorites).toBeDefined();
      expect(exportData.addresses).toBeDefined();
      expect(exportData.preferences).toBeDefined();
      expect(exportData.notificationSettings).toBeDefined();
      expect(exportData.emergencyContacts).toBeDefined();
      expect(exportData.exportedAt).toBeDefined();
      expect(exportData.format).toBe('JSON');
    });

    it('should not include sensitive internal fields in export', async () => {
      const response = await apiClient.get('/users/gdpr/export');

      const userData = response.data.data.user;
      expect(userData.password).toBeUndefined();
      expect(userData.resetToken).toBeUndefined();
      expect(userData.resetTokenExpiry).toBeUndefined();
    });

    it('should require authentication for data export', async () => {
      apiClient.clearToken();

      try {
        await apiClient.get('/users/gdpr/export');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }

      // Restore token for subsequent tests
      apiClient.setToken(accessToken);
    });
  });

  describe('Data Anonymization (Article 17 Alternative)', () => {
    let anonymizeTestToken: string;

    beforeEach(async () => {
      // Create a new user for each anonymization test
      const email = generateTestEmail('anon');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'AnonTestPassword123!',
        firstName: 'Anon',
        lastName: 'Tester',
        role: 'rider',
      });

      anonymizeTestToken = registerResponse.data.data.accessToken;
    });

    it('should require confirmation for anonymization', async () => {
      apiClient.setToken(anonymizeTestToken);

      try {
        await apiClient.post('/users/gdpr/anonymize', {});
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error).toContain('confirmation');
      }
    });

    it('should anonymize user data with correct confirmation', async () => {
      apiClient.setToken(anonymizeTestToken);

      const response = await apiClient.post('/users/gdpr/anonymize', {
        confirmation: 'ANONYMIZE_MY_DATA',
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data.anonymizedAt).toBeDefined();
    });

    it('should reject wrong confirmation string', async () => {
      apiClient.setToken(anonymizeTestToken);

      try {
        await apiClient.post('/users/gdpr/anonymize', {
          confirmation: 'wrong confirmation',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Data Deletion (Article 17 - Right to Erasure)', () => {
    let deleteTestToken: string;

    beforeEach(async () => {
      // Create a new user for each deletion test
      const email = generateTestEmail('delete');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'DeleteTestPassword123!',
        firstName: 'Delete',
        lastName: 'Tester',
        role: 'rider',
      });

      deleteTestToken = registerResponse.data.data.accessToken;
    });

    it('should require confirmation for deletion', async () => {
      apiClient.setToken(deleteTestToken);

      try {
        await apiClient.delete('/users/gdpr/delete', { data: {} });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error).toContain('confirmation');
      }
    });

    it('should permanently delete user data with correct confirmation', async () => {
      apiClient.setToken(deleteTestToken);

      const response = await apiClient.delete('/users/gdpr/delete', {
        data: { confirmation: 'DELETE_ALL_MY_DATA' },
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data.deletedRecords).toBeDefined();
      expect(response.data.data.deletedRecords.user).toBe(true);
    });

    it('should return deletion summary with record counts', async () => {
      apiClient.setToken(deleteTestToken);

      const response = await apiClient.delete('/users/gdpr/delete', {
        data: { confirmation: 'DELETE_ALL_MY_DATA' },
      });

      const deletedRecords = response.data.data.deletedRecords;
      expect(typeof deletedRecords.user).toBe('boolean');
      expect(typeof deletedRecords.profile).toBe('boolean');
      expect(typeof deletedRecords.favorites).toBe('number');
      expect(typeof deletedRecords.addresses).toBe('number');
    });

    it('should invalidate token after deletion', async () => {
      apiClient.setToken(deleteTestToken);

      await apiClient.delete('/users/gdpr/delete', {
        data: { confirmation: 'DELETE_ALL_MY_DATA' },
      });

      // Try to use the token after deletion
      try {
        await apiClient.get('/auth/me');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect([401, 404]).toContain(error.response.status);
      }
    });
  });
});
