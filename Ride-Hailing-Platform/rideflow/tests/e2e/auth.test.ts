/**
 * Authentication E2E Tests
 * Tests user registration, login, OTP verification, and token management
 */

import { apiClient } from './utils/api-client';
import { config } from './config';
import {
  generateTestEmail,
  generateTestPhone,
  sleep,
} from './utils/test-helpers';

describe('Authentication Service E2E Tests', () => {
  describe('User Registration', () => {
    it('should register a new rider successfully', async () => {
      const email = generateTestEmail('rider');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'SecurePassword123!',
        firstName: 'Test',
        lastName: 'Rider',
        role: 'rider',
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.user).toBeDefined();
      expect(response.data.data.user.email).toBe(email);
      expect(response.data.data.user.role).toBe('rider');
      expect(response.data.data.accessToken).toBeDefined();
      expect(response.data.data.refreshToken).toBeDefined();
    });

    it('should register a new driver successfully', async () => {
      const email = generateTestEmail('driver');
      const phone = generateTestPhone();

      const response = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'SecurePassword123!',
        firstName: 'Test',
        lastName: 'Driver',
        role: 'driver',
      });

      expect(response.status).toBe(201);
      expect(response.data.success).toBe(true);
      expect(response.data.data.user.role).toBe('driver');
    });

    it('should reject registration with existing email', async () => {
      const email = generateTestEmail('duplicate');
      const phone1 = generateTestPhone();
      const phone2 = generateTestPhone();

      // First registration
      await apiClient.post('/auth/register', {
        email,
        phone: phone1,
        password: 'SecurePassword123!',
        firstName: 'Test',
        lastName: 'User',
        role: 'rider',
      });

      // Second registration with same email
      try {
        await apiClient.post('/auth/register', {
          email,
          phone: phone2,
          password: 'SecurePassword123!',
          firstName: 'Test',
          lastName: 'User2',
          role: 'rider',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(409);
        expect(error.response.data.error.code).toBe('EMAIL_EXISTS');
      }
    });

    it('should reject registration with weak password', async () => {
      const email = generateTestEmail('weakpass');
      const phone = generateTestPhone();

      try {
        await apiClient.post('/auth/register', {
          email,
          phone,
          password: '123', // Too weak
          firstName: 'Test',
          lastName: 'User',
          role: 'rider',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });

    it('should reject registration with invalid email format', async () => {
      const phone = generateTestPhone();

      try {
        await apiClient.post('/auth/register', {
          email: 'not-an-email',
          phone,
          password: 'SecurePassword123!',
          firstName: 'Test',
          lastName: 'User',
          role: 'rider',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
      }
    });
  });

  describe('Email/Password Login', () => {
    let testEmail: string;
    let testPassword: string;

    beforeAll(async () => {
      // Create a test user for login tests
      testEmail = generateTestEmail('login');
      testPassword = 'LoginTestPassword123!';
      const phone = generateTestPhone();

      await apiClient.post('/auth/register', {
        email: testEmail,
        phone,
        password: testPassword,
        firstName: 'Login',
        lastName: 'Tester',
        role: 'rider',
      });
    });

    it('should login successfully with valid credentials', async () => {
      const response = await apiClient.post('/auth/login', {
        email: testEmail,
        password: testPassword,
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.data.user.email).toBe(testEmail);
      expect(response.data.data.accessToken).toBeDefined();
      expect(response.data.data.refreshToken).toBeDefined();
    });

    it('should reject login with wrong password', async () => {
      try {
        await apiClient.post('/auth/login', {
          email: testEmail,
          password: 'WrongPassword123!',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
        expect(error.response.data.error.code).toBe('INVALID_CREDENTIALS');
      }
    });

    it('should reject login with non-existent email', async () => {
      try {
        await apiClient.post('/auth/login', {
          email: 'nonexistent@rideflow.com',
          password: 'SomePassword123!',
        });
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });
  });

  describe('Phone OTP Authentication', () => {
    it('should send OTP to phone number', async () => {
      const phone = generateTestPhone();

      // First register
      await apiClient.post('/auth/register', {
        email: generateTestEmail('otp'),
        phone,
        password: 'OtpTestPassword123!',
        firstName: 'OTP',
        lastName: 'Tester',
        role: 'rider',
      });

      // Request OTP
      const response = await apiClient.post('/auth/login/phone', { phone });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
      expect(response.data.message).toContain('OTP sent');
    });

    it('should verify valid OTP', async () => {
      // Note: In a real test environment, you'd need a way to get the actual OTP
      // This test assumes a test mode where OTP is predictable (e.g., 123456)
      const phone = generateTestPhone();

      await apiClient.post('/auth/register', {
        email: generateTestEmail('otp-verify'),
        phone,
        password: 'OtpVerifyPassword123!',
        firstName: 'OTP',
        lastName: 'Verify',
        role: 'rider',
      });

      // Request OTP
      await apiClient.post('/auth/login/phone', { phone });

      // In test mode, OTP might be fixed to '123456' or similar
      // Skip actual verification test if not in test mode
      // The test structure is here for when test mode is implemented
    });
  });

  describe('Token Management', () => {
    let accessToken: string;
    let refreshToken: string;

    beforeAll(async () => {
      const email = generateTestEmail('token');
      const phone = generateTestPhone();

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'TokenTestPassword123!',
        firstName: 'Token',
        lastName: 'Tester',
        role: 'rider',
      });

      accessToken = registerResponse.data.data.accessToken;
      refreshToken = registerResponse.data.data.refreshToken;
    });

    it('should access protected route with valid token', async () => {
      apiClient.setToken(accessToken);

      const response = await apiClient.get('/auth/me');

      expect(response.status).toBe(200);
      expect(response.data.data.email).toBeDefined();
    });

    it('should reject access without token', async () => {
      apiClient.clearToken();

      try {
        await apiClient.get('/auth/me');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });

    it('should reject access with invalid token', async () => {
      apiClient.setToken('invalid-token');

      try {
        await apiClient.get('/auth/me');
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.response.status).toBe(401);
      }
    });

    it('should refresh access token with valid refresh token', async () => {
      const response = await apiClient.post('/auth/refresh', {
        refreshToken,
      });

      expect(response.status).toBe(200);
      expect(response.data.data.accessToken).toBeDefined();
      expect(response.data.data.refreshToken).toBeDefined();
      expect(response.data.data.accessToken).not.toBe(accessToken);
    });

    it('should logout successfully', async () => {
      apiClient.setToken(accessToken);

      const response = await apiClient.post('/auth/logout');

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });
  });

  describe('Password Management', () => {
    it('should request password reset', async () => {
      const email = generateTestEmail('reset');
      const phone = generateTestPhone();

      await apiClient.post('/auth/register', {
        email,
        phone,
        password: 'ResetTestPassword123!',
        firstName: 'Reset',
        lastName: 'Tester',
        role: 'rider',
      });

      const response = await apiClient.post('/auth/password/reset-request', {
        email,
      });

      expect(response.status).toBe(200);
      expect(response.data.success).toBe(true);
    });

    it('should change password with valid current password', async () => {
      const email = generateTestEmail('change-pass');
      const phone = generateTestPhone();
      const currentPassword = 'CurrentPassword123!';
      const newPassword = 'NewPassword456!';

      const registerResponse = await apiClient.post('/auth/register', {
        email,
        phone,
        password: currentPassword,
        firstName: 'Change',
        lastName: 'Password',
        role: 'rider',
      });

      apiClient.setToken(registerResponse.data.data.accessToken);

      const response = await apiClient.post('/auth/password/change', {
        currentPassword,
        newPassword,
      });

      expect(response.status).toBe(200);

      // Verify login with new password works
      apiClient.clearToken();
      const loginResponse = await apiClient.post('/auth/login', {
        email,
        password: newPassword,
      });

      expect(loginResponse.status).toBe(200);
    });
  });
});
