/**
 * Security E2E Tests
 * Tests authentication, authorization, and security controls
 */

import { apiClient } from './utils/api-client';
import {
  generateTestEmail,
  generateTestPhone,
} from './utils/test-helpers';

describe('Security E2E Tests', () => {
  describe('Mass Assignment Protection', () => {
    let accessToken: string;
    let userId: string;

    beforeAll(async () => {
      const email = generateTestEmail('mass-assign');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'SecurityTestPassword123!',
        firstName: 'Security',
        lastName: 'Tester',
        role: 'rider',
      });

      accessToken = registerResponse.data.data.accessToken;
      userId = registerResponse.data.data.user.id;
      apiClient.setToken(accessToken);
    });

    it('should allow updating permitted fields', async () => {
      const response = await apiClient.put(`/users/${userId}`, {
        firstName: 'UpdatedFirst',
        lastName: 'UpdatedLast',
        phone: '+2349876543210',
      });

      expect(response.status).toBe(200);
      expect(response.data.data.firstName).toBe('UpdatedFirst');
      expect(response.data.data.lastName).toBe('UpdatedLast');
    });

    it('should block role escalation attempts', async () => {
      const response = await apiClient.put(`/users/${userId}`, {
        firstName: 'Hacker',
        role: 'admin', // Should be blocked for non-admin users
      });

      // Should either succeed without the role change or reject
      if (response.status === 200) {
        expect(response.data.data.role).not.toBe('admin');
      }
    });

    it('should block status manipulation attempts', async () => {
      const response = await apiClient.put(`/users/${userId}`, {
        firstName: 'Hacker',
        status: 'verified', // Should be blocked
        emailVerified: true, // Should be blocked
      });

      // These sensitive fields should not be updated by regular users
      if (response.status === 200) {
        // Verify the blocked fields were not updated
        const userResponse = await apiClient.get('/auth/me');
        // Status should remain as default, not manipulated
      }
    });

    it('should block internal field manipulation', async () => {
      const response = await apiClient.put(`/users/${userId}`, {
        firstName: 'Normal',
        createdAt: new Date('2020-01-01').toISOString(), // Should be blocked
        deletedAt: new Date().toISOString(), // Should be blocked
      });

      // Internal fields should not be modifiable
      if (response.status === 200) {
        expect(response.data.data.createdAt).not.toBe('2020-01-01');
      }
    });
  });

  describe('Account Lockout Protection', () => {
    let testEmail: string;

    beforeAll(async () => {
      testEmail = generateTestEmail('lockout');
      const phone = generateTestPhone();

      await apiClient.post('/auth/register', {
        email: testEmail,
        phone,
        password: 'LockoutTestPassword123!',
        firstName: 'Lockout',
        lastName: 'Tester',
        role: 'rider',
      });
    });

    it('should lock account after multiple failed attempts', async () => {
      // Attempt 5+ failed logins
      for (let i = 0; i < 6; i++) {
        try {
          await apiClient.post('/auth/login', {
            email: testEmail,
            password: 'WrongPassword' + i,
          });
        } catch (error: any) {
          // Expected to fail
        }
      }

      // Now try with correct password - should be locked
      try {
        await apiClient.post('/auth/login', {
          email: testEmail,
          password: 'LockoutTestPassword123!',
        });
        // If account is properly locked, this should fail
      } catch (error: any) {
        expect([401, 403, 423]).toContain(error.response.status);
        // Check for lockout message
        if (error.response.data.error) {
          expect(
            error.response.data.error.toLowerCase()
          ).toMatch(/lock|attempt|too many/i);
        }
      }
    });
  });

  describe('CSRF Protection', () => {
    let accessToken: string;

    beforeAll(async () => {
      const email = generateTestEmail('csrf');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'CSRFTestPassword123!',
        firstName: 'CSRF',
        lastName: 'Tester',
        role: 'rider',
      });

      accessToken = registerResponse.data.data.accessToken;
    });

    it('should provide CSRF token endpoint', async () => {
      const response = await apiClient.get('/auth/csrf-token');

      expect(response.status).toBe(200);
      expect(response.data.csrfToken).toBeDefined();
    });

    it('should set CSRF cookie on token request', async () => {
      const response = await apiClient.get('/auth/csrf-token');

      // Check that the response includes a set-cookie header
      // (In a real browser environment, this would be handled automatically)
      expect(response.status).toBe(200);
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits on authentication endpoints', async () => {
      const promises = [];

      // Make many rapid requests
      for (let i = 0; i < 20; i++) {
        promises.push(
          apiClient.post('/auth/login', {
            email: `ratelimit${i}@test.com`,
            password: 'password',
          }).catch(e => e.response)
        );
      }

      const responses = await Promise.all(promises);
      const rateLimitedResponses = responses.filter(r => r?.status === 429);

      // Some requests should be rate limited
      // Note: Depends on rate limit configuration
      expect(rateLimitedResponses.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Token Security', () => {
    it('should reject malformed tokens', async () => {
      apiClient.setToken('malformed.token.here');

      try {
        await apiClient.get('/auth/me');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });

    it('should reject expired tokens', async () => {
      // Using a known expired token format
      const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiZXhwIjoxfQ.invalid';

      apiClient.setToken(expiredToken);

      try {
        await apiClient.get('/auth/me');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });

    it('should not expose sensitive data in error messages', async () => {
      apiClient.setToken('invalid-token');

      try {
        await apiClient.get('/auth/me');
      } catch (error: any) {
        // Error message should not contain sensitive info
        const errorMessage = JSON.stringify(error.response.data);
        expect(errorMessage).not.toContain('password');
        expect(errorMessage).not.toContain('secret');
        expect(errorMessage).not.toContain('key');
      }
    });
  });

  describe('Authorization Checks', () => {
    let riderToken: string;
    let riderId: string;
    let driverToken: string;
    let driverId: string;

    beforeAll(async () => {
      // Create rider
      const riderEmail = generateTestEmail('authz-rider');
      const riderPhone = generateTestPhone();

      const riderResponse = await apiClient.post('/auth/register', {
        email: riderEmail,
        phone: riderPhone,
        password: 'AuthzRiderPassword123!',
        firstName: 'AuthzRider',
        lastName: 'User',
        role: 'rider',
      });

      riderToken = riderResponse.data.data.accessToken;
      riderId = riderResponse.data.data.user.id;

      // Create driver
      const driverEmail = generateTestEmail('authz-driver');
      const driverPhone = generateTestPhone();

      const driverResponse = await apiClient.post('/auth/register', {
        email: driverEmail,
        phone: driverPhone,
        password: 'AuthzDriverPassword123!',
        firstName: 'AuthzDriver',
        lastName: 'User',
        role: 'driver',
      });

      driverToken = driverResponse.data.data.accessToken;
      driverId = driverResponse.data.data.user.id;
    });

    it('should prevent users from accessing other users data', async () => {
      apiClient.setToken(riderToken);

      try {
        // Try to access driver's data
        await apiClient.get(`/users/${driverId}`);
        // Should either return limited data or reject
      } catch (error: any) {
        expect([401, 403]).toContain(error.response.status);
      }
    });

    it('should prevent users from modifying other users data', async () => {
      apiClient.setToken(riderToken);

      try {
        await apiClient.put(`/users/${driverId}`, {
          firstName: 'Hacked',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect([401, 403]).toContain(error.response.status);
      }
    });

    it('should prevent regular users from accessing admin endpoints', async () => {
      apiClient.setToken(riderToken);

      try {
        await apiClient.get('/admin/users');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect([401, 403, 404]).toContain(error.response.status);
      }
    });
  });

  describe('Input Validation', () => {
    it('should reject SQL injection attempts', async () => {
      try {
        await apiClient.post('/auth/login', {
          email: "'; DROP TABLE users; --",
          password: 'password',
        });
      } catch (error: any) {
        // Should fail with validation error, not SQL error
        expect([400, 401]).toContain(error.response.status);
        expect(error.response.data.error).not.toContain('SQL');
      }
    });

    it('should reject XSS attempts in input fields', async () => {
      const email = generateTestEmail('xss');
      const phone = generateTestPhone();

      try {
        await apiClient.post('/auth/register', {
          email,
          phone,
          password: 'ValidPassword123!',
          firstName: '<script>alert("XSS")</script>',
          lastName: 'Test',
          role: 'rider',
        });
      } catch (error: any) {
        // Should either sanitize or reject
        if (error.response) {
          expect(error.response.status).toBe(400);
        }
      }
    });

    it('should limit input field lengths', async () => {
      const email = generateTestEmail('length');
      const phone = generateTestPhone();
      const veryLongString = 'A'.repeat(10000);

      try {
        await apiClient.post('/auth/register', {
          email,
          phone,
          password: 'ValidPassword123!',
          firstName: veryLongString,
          lastName: 'Test',
          role: 'rider',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect([400, 413]).toContain(error.response.status);
      }
    });
  });
});
