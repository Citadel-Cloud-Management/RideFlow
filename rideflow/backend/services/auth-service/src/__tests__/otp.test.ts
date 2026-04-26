/**
 * OTP Service Tests
 * Comprehensive tests for OTP generation, verification, and rate limiting
 */

import { otpService } from '../services/otpService';
import { mockRedis } from '../__mocks__/redis';
import { postgresClient } from '../database/postgres';
import { UserRole, UserStatus } from '../types';

// Mock dependencies
jest.mock('../database/redis', () => ({
  getRedis: () => mockRedis,
  sessionOps: {
    setSession: jest.fn(),
    getSession: jest.fn(),
    deleteSession: jest.fn(),
    deleteAllUserSessions: jest.fn(),
  },
  redisClient: {
    getClient: jest.fn(() => mockRedis),
  },
}));

jest.mock('../database/postgres', () => ({
  postgresClient: {
    query: jest.fn(),
  },
}));

jest.mock('../services/tokenService', () => ({
  tokenService: {
    generateTokenPair: jest.fn().mockResolvedValue({
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
      expiresIn: 900,
    }),
  },
}));

// Mock Twilio
const mockVerificationCreate = jest.fn();
const mockVerificationCheckCreate = jest.fn();
jest.mock('twilio', () => {
  return jest.fn(() => ({
    verify: {
      v2: {
        services: jest.fn(() => ({
          verifications: {
            create: mockVerificationCreate,
          },
          verificationChecks: {
            create: mockVerificationCheckCreate,
          },
        })),
      },
    },
  }));
});

describe('OTPService', () => {
  const mockPostgres = postgresClient as jest.Mocked<typeof postgresClient>;

  beforeEach(() => {
    jest.clearAllMocks();

    // Set Twilio env vars for production-like testing
    process.env.TWILIO_ACCOUNT_SID = 'test-account-sid';
    process.env.TWILIO_AUTH_TOKEN = 'test-auth-token';
    process.env.TWILIO_VERIFY_SERVICE_SID = 'test-service-sid';
    process.env.NODE_ENV = 'development';

    // Reset Redis mocks
    mockRedis.get.mockResolvedValue(null);
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.setex.mockResolvedValue('OK');
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.del.mockResolvedValue(1);
  });

  afterEach(() => {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_VERIFY_SERVICE_SID;
  });

  describe('sendOTP', () => {
    const validPhone = '+2341234567890';

    it('should generate OTP with correct length in dev mode', async () => {
      delete process.env.TWILIO_ACCOUNT_SID; // Force dev mode

      const result = await otpService.sendOTP(validPhone);

      expect(result.success).toBe(true);
      expect(result.message).toContain('123456'); // Mock OTP in dev
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should send OTP via Twilio when configured', async () => {
      mockVerificationCreate.mockResolvedValue({
        status: 'pending',
        to: validPhone,
      });

      const result = await otpService.sendOTP(validPhone);

      expect(result.success).toBe(true);
      expect(mockVerificationCreate).toHaveBeenCalledWith({
        to: validPhone,
        channel: 'sms',
      });
    });

    it('should send OTP via call when channel is call', async () => {
      mockVerificationCreate.mockResolvedValue({
        status: 'pending',
        to: validPhone,
      });

      const result = await otpService.sendOTP(validPhone, 'call');

      expect(result.success).toBe(true);
      expect(mockVerificationCreate).toHaveBeenCalledWith({
        to: validPhone,
        channel: 'call',
      });
    });

    it('should reject invalid phone number format', async () => {
      await expect(otpService.sendOTP('1234567890')).rejects.toThrow('Invalid phone number');
    });

    it('should reject phone number without country code', async () => {
      await expect(otpService.sendOTP('08012345678')).rejects.toThrow('Invalid phone number');
    });

    it('should accept valid international phone formats', async () => {
      const validPhones = [
        '+2348012345678', // Nigeria
        '+14155552671',   // USA
        '+447911123456',  // UK
        '+918123456789',  // India
      ];

      for (const phone of validPhones) {
        mockVerificationCreate.mockResolvedValue({ status: 'pending', to: phone });
        const result = await otpService.sendOTP(phone);
        expect(result.success).toBe(true);
      }
    });

    it('should return expiresIn with the OTP', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;

      const result = await otpService.sendOTP(validPhone);

      expect(result.expiresIn).toBeDefined();
      expect(result.expiresIn).toBe(300); // 5 minutes default
    });

    it('should track OTP request for rate limiting', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;

      await otpService.sendOTP(validPhone);

      expect(mockRedis.incr).toHaveBeenCalledWith(`otp:request:${validPhone}`);
      expect(mockRedis.expire).toHaveBeenCalled();
    });
  });

  describe('OTP Rate Limiting', () => {
    const validPhone = '+2341234567890';

    it('should allow requests under limit', async () => {
      mockRedis.get.mockResolvedValue('3'); // 3 requests made

      const result = await otpService.sendOTP(validPhone);

      expect(result.success).toBe(true);
    });

    it('should block requests over limit', async () => {
      mockRedis.get.mockResolvedValue('5'); // 5 requests already made

      await expect(otpService.sendOTP(validPhone)).rejects.toThrow('Too many OTP requests');
    });

    it('should set 1-hour expiry on first request', async () => {
      mockRedis.incr.mockResolvedValue(1); // First request

      await otpService.sendOTP(validPhone);

      expect(mockRedis.expire).toHaveBeenCalledWith(
        `otp:request:${validPhone}`,
        3600 // 1 hour
      );
    });

    it('should not reset expiry on subsequent requests', async () => {
      mockRedis.incr.mockResolvedValue(2); // Not first request

      await otpService.sendOTP(validPhone);

      // Expire should not be called for non-first requests
      const expireCalls = (mockRedis.expire as jest.Mock).mock.calls;
      expect(expireCalls.length).toBe(0);
    });

    it('should handle Twilio rate limit error', async () => {
      const error: any = new Error('Too many requests');
      error.code = 60203;
      mockVerificationCreate.mockRejectedValue(error);

      await expect(otpService.sendOTP(validPhone)).rejects.toThrow('Too many OTP requests');
    });
  });

  describe('verifyOTP', () => {
    const validPhone = '+2341234567890';
    const validCode = '123456';

    beforeEach(() => {
      // Mock successful user creation
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });
    });

    it('should verify valid OTP in dev mode', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;

      // Mock OTP storage
      mockRedis.get.mockResolvedValue('123456');

      // Mock user creation
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [{
          id: 'user-123',
          phone: validPhone,
          phone_verified: true,
          email_verified: false,
          first_name: '',
          last_name: '',
          role: UserRole.RIDER,
          status: UserStatus.ACTIVE,
          preferred_language: 'en',
          timezone: 'UTC',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await otpService.verifyOTP(validPhone, validCode);

      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(result.tokens).toBeDefined();
    });

    it('should verify valid OTP via Twilio', async () => {
      mockVerificationCheckCreate.mockResolvedValue({
        status: 'approved',
        valid: true,
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [{
          id: 'user-new',
          phone: validPhone,
          phone_verified: true,
          email_verified: false,
          first_name: '',
          last_name: '',
          role: UserRole.RIDER,
          status: UserStatus.ACTIVE,
          preferred_language: 'en',
          timezone: 'UTC',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await otpService.verifyOTP(validPhone, validCode);

      expect(result.success).toBe(true);
      expect(mockVerificationCheckCreate).toHaveBeenCalledWith({
        to: validPhone,
        code: validCode,
      });
    });

    it('should reject expired OTP', async () => {
      const error: any = new Error('Resource not found');
      error.code = 20404;
      mockVerificationCheckCreate.mockRejectedValue(error);

      await expect(otpService.verifyOTP(validPhone, validCode)).rejects.toThrow('expired');
    });

    it('should reject invalid OTP', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('654321'); // Different code

      await expect(otpService.verifyOTP(validPhone, '123456')).rejects.toThrow('Invalid verification code');
    });

    it('should reject invalid OTP code length', async () => {
      await expect(otpService.verifyOTP(validPhone, '12345')).rejects.toThrow('must be 6 digits');
    });

    it('should reject invalid phone number', async () => {
      await expect(otpService.verifyOTP('invalid', validCode)).rejects.toThrow('Invalid phone number');
    });

    it('should track failed verification attempts', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue(null); // No OTP stored

      try {
        await otpService.verifyOTP(validPhone, validCode);
      } catch (error) {
        // Expected to fail
      }

      expect(mockRedis.incr).toHaveBeenCalledWith(`otp:attempts:${validPhone}`);
    });

    it('should clear verification attempts on success', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('123456');

      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      mockPostgres.query.mockResolvedValueOnce({
        rows: [{
          id: 'user-123',
          phone: validPhone,
          phone_verified: true,
          email_verified: false,
          first_name: '',
          last_name: '',
          role: UserRole.RIDER,
          status: UserStatus.ACTIVE,
          preferred_language: 'en',
          timezone: 'UTC',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await otpService.verifyOTP(validPhone, validCode);

      expect(mockRedis.del).toHaveBeenCalledWith(`otp:attempts:${validPhone}`);
    });

    it('should block after too many verification attempts', async () => {
      mockRedis.get.mockResolvedValue('5'); // 5 attempts already made

      await expect(otpService.verifyOTP(validPhone, validCode)).rejects.toThrow('Too many verification attempts');
    });

    it('should create new user for unregistered phone', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('123456');

      // No existing user
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });

      // User creation
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      // Get created user
      mockPostgres.query.mockResolvedValueOnce({
        rows: [{
          id: 'new-user-123',
          phone: validPhone,
          phone_verified: true,
          email_verified: false,
          first_name: '',
          last_name: '',
          role: UserRole.RIDER,
          status: UserStatus.ACTIVE,
          preferred_language: 'en',
          timezone: 'UTC',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await otpService.verifyOTP(validPhone, validCode);

      expect(result.success).toBe(true);
      expect(result.isNewUser).toBe(true);
      expect(result.message).toContain('complete your profile');
    });

    it('should login existing user', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('123456');

      // Existing user
      mockPostgres.query.mockResolvedValueOnce({
        rows: [{
          id: 'existing-user-123',
          phone: validPhone,
          phone_verified: false,
          email_verified: false,
          first_name: 'John',
          last_name: 'Doe',
          role: UserRole.RIDER,
          status: UserStatus.ACTIVE,
          preferred_language: 'en',
          timezone: 'UTC',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      // Update phone_verified
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'UPDATE',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await otpService.verifyOTP(validPhone, validCode);

      expect(result.success).toBe(true);
      expect(result.isNewUser).toBe(false);
      expect(result.message).toBe('Login successful');
    });
  });

  describe('resendOTP', () => {
    const validPhone = '+2341234567890';

    it('should resend OTP successfully', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;

      const result = await otpService.resendOTP(validPhone);

      expect(result.success).toBe(true);
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should respect rate limits on resend', async () => {
      mockRedis.get.mockResolvedValue('5');

      await expect(otpService.resendOTP(validPhone)).rejects.toThrow('Too many OTP requests');
    });
  });

  describe('verifyPhoneForUser', () => {
    const userId = 'existing-user-123';
    const newPhone = '+2349087654321';
    const validCode = '123456';

    it('should verify and update phone for existing user', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('123456');

      // Check phone not used by another user
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });

      // Update user's phone
      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'UPDATE',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await otpService.verifyPhoneForUser(userId, newPhone, validCode);

      expect(result.success).toBe(true);
      expect(result.message).toContain('verified successfully');
    });

    it('should reject if phone already used by another user', async () => {
      // Phone already used
      mockPostgres.query.mockResolvedValueOnce({
        rows: [{ id: 'another-user-456' }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await expect(
        otpService.verifyPhoneForUser(userId, newPhone, validCode)
      ).rejects.toThrow('already registered to another account');
    });

    it('should reject invalid verification code', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      mockRedis.get.mockResolvedValue('654321'); // Different code

      mockPostgres.query.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      });

      await expect(
        otpService.verifyPhoneForUser(userId, newPhone, '123456')
      ).rejects.toThrow('Invalid verification code');
    });
  });

  describe('Phone Number Masking', () => {
    it('should mask phone numbers in logs', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      const phone = '+2341234567890';

      const result = await otpService.sendOTP(phone);

      // Message should contain masked phone
      expect(result.message).toContain('+234****7890');
    });
  });
});
