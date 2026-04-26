import bcrypt from 'bcrypt';
import { AuthService } from '../services/authService';
import { mockPrisma, mockPrismaUser, mockPrismaSession, mockPrismaOtp } from '../__mocks__/prisma';
import { mockRedis } from '../__mocks__/redis';

// Mock dependencies
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('bcrypt');
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

describe('AuthService', () => {
  let authService: AuthService;
  const mockBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;

  beforeEach(() => {
    jest.clearAllMocks();
    authService = new AuthService();

    // Default bcrypt mock implementations
    mockBcrypt.hash = jest.fn().mockResolvedValue('hashed-password');
    mockBcrypt.compare = jest.fn().mockResolvedValue(true);
  });

  describe('register', () => {
    const validRegistrationData = {
      email: 'newuser@example.com',
      password: 'SecurePass123!',
      firstName: 'John',
      lastName: 'Doe',
      phone: '+2341234567890',
      role: 'rider' as const,
    };

    it('should successfully register a new user', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null); // No existing user
      mockPrismaUser.create.mockResolvedValue({
        id: 'user-123',
        email: validRegistrationData.email,
        firstName: validRegistrationData.firstName,
        lastName: validRegistrationData.lastName,
        phone: validRegistrationData.phone,
        role: validRegistrationData.role,
        isVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await authService.register(validRegistrationData);

      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(result.user.email).toBe(validRegistrationData.email);
      expect(mockBcrypt.hash).toHaveBeenCalledWith(validRegistrationData.password, expect.any(Number));
    });

    it('should reject registration if email already exists', async () => {
      mockPrismaUser.findUnique.mockResolvedValue({
        id: 'existing-user',
        email: validRegistrationData.email,
      });

      const result = await authService.register(validRegistrationData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('already exists');
    });

    it('should hash password before storing', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockPrismaUser.create.mockResolvedValue({
        id: 'user-123',
        ...validRegistrationData,
        isVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await authService.register(validRegistrationData);

      expect(mockBcrypt.hash).toHaveBeenCalledWith(
        validRegistrationData.password,
        expect.any(Number)
      );
      expect(mockPrismaUser.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            password: 'hashed-password',
          }),
        })
      );
    });

    it('should handle database errors gracefully', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockPrismaUser.create.mockRejectedValue(new Error('Database connection failed'));

      const result = await authService.register(validRegistrationData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should create user with default unverified status', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockPrismaUser.create.mockResolvedValue({
        id: 'user-123',
        ...validRegistrationData,
        isVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await authService.register(validRegistrationData);

      expect(result.user.isVerified).toBe(false);
    });
  });

  describe('login', () => {
    const loginCredentials = {
      email: 'user@example.com',
      password: 'password123',
    };

    const existingUser = {
      id: 'user-123',
      email: 'user@example.com',
      password: 'hashed-password',
      firstName: 'John',
      lastName: 'Doe',
      role: 'rider',
      isVerified: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('should successfully login with valid credentials', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(true);
      mockPrismaSession.create.mockResolvedValue({
        id: 'session-123',
        userId: existingUser.id,
        createdAt: new Date(),
      });

      const result = await authService.login(loginCredentials);

      expect(result.success).toBe(true);
      expect(result.tokens).toBeDefined();
      expect(result.tokens.accessToken).toBeDefined();
      expect(result.tokens.refreshToken).toBeDefined();
    });

    it('should reject login with invalid email', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);

      const result = await authService.login(loginCredentials);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid credentials');
    });

    it('should reject login with wrong password', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(false);

      const result = await authService.login(loginCredentials);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid credentials');
    });

    it('should reject login for inactive user', async () => {
      mockPrismaUser.findUnique.mockResolvedValue({
        ...existingUser,
        isActive: false,
      });
      mockBcrypt.compare.mockResolvedValue(true);

      const result = await authService.login(loginCredentials);

      expect(result.success).toBe(false);
      expect(result.error).toContain('deactivated');
    });

    it('should create a new session on successful login', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(true);
      mockPrismaSession.create.mockResolvedValue({
        id: 'session-123',
        userId: existingUser.id,
        createdAt: new Date(),
      });

      await authService.login(loginCredentials);

      expect(mockPrismaSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: existingUser.id,
          }),
        })
      );
    });

    it('should update last login timestamp', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(true);
      mockPrismaSession.create.mockResolvedValue({
        id: 'session-123',
        userId: existingUser.id,
        createdAt: new Date(),
      });

      await authService.login(loginCredentials);

      expect(mockPrismaUser.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: existingUser.id },
          data: expect.objectContaining({
            lastLoginAt: expect.any(Date),
          }),
        })
      );
    });
  });

  describe('refreshToken', () => {
    const validRefreshToken = 'valid-refresh-token';
    const existingSession = {
      id: 'session-123',
      userId: 'user-123',
      refreshToken: 'hashed-refresh-token',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      isValid: true,
    };

    const existingUser = {
      id: 'user-123',
      email: 'user@example.com',
      role: 'rider',
      isActive: true,
    };

    it('should issue new tokens for valid refresh token', async () => {
      mockPrismaSession.findFirst.mockResolvedValue(existingSession);
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(true);

      const result = await authService.refreshToken(validRefreshToken);

      expect(result.success).toBe(true);
      expect(result.tokens).toBeDefined();
    });

    it('should reject invalid refresh token', async () => {
      mockPrismaSession.findFirst.mockResolvedValue(null);

      const result = await authService.refreshToken('invalid-token');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid');
    });

    it('should reject expired refresh token', async () => {
      mockPrismaSession.findFirst.mockResolvedValue({
        ...existingSession,
        expiresAt: new Date(Date.now() - 1000), // Expired
      });

      const result = await authService.refreshToken(validRefreshToken);

      expect(result.success).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should reject if session is invalidated', async () => {
      mockPrismaSession.findFirst.mockResolvedValue({
        ...existingSession,
        isValid: false,
      });

      const result = await authService.refreshToken(validRefreshToken);

      expect(result.success).toBe(false);
    });
  });

  describe('logout', () => {
    it('should invalidate session on logout', async () => {
      const sessionId = 'session-123';
      mockPrismaSession.update.mockResolvedValue({
        id: sessionId,
        isValid: false,
      });

      const result = await authService.logout(sessionId);

      expect(result.success).toBe(true);
      expect(mockPrismaSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: sessionId },
          data: { isValid: false },
        })
      );
    });

    it('should handle logout for non-existent session', async () => {
      mockPrismaSession.update.mockRejectedValue(new Error('Session not found'));

      const result = await authService.logout('non-existent-session');

      expect(result.success).toBe(false);
    });
  });

  describe('logoutAllDevices', () => {
    it('should invalidate all user sessions', async () => {
      const userId = 'user-123';
      mockPrismaSession.updateMany.mockResolvedValue({ count: 3 });

      const result = await authService.logoutAllDevices(userId);

      expect(result.success).toBe(true);
      expect(mockPrismaSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId },
          data: { isValid: false },
        })
      );
    });
  });

  describe('changePassword', () => {
    const userId = 'user-123';
    const existingUser = {
      id: userId,
      email: 'user@example.com',
      password: 'hashed-old-password',
    };

    it('should successfully change password', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(true);
      mockBcrypt.hash.mockResolvedValue('hashed-new-password');
      mockPrismaUser.update.mockResolvedValue({
        ...existingUser,
        password: 'hashed-new-password',
      });

      const result = await authService.changePassword(userId, {
        currentPassword: 'old-password',
        newPassword: 'new-password-123',
      });

      expect(result.success).toBe(true);
    });

    it('should reject if current password is wrong', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(existingUser);
      mockBcrypt.compare.mockResolvedValue(false);

      const result = await authService.changePassword(userId, {
        currentPassword: 'wrong-password',
        newPassword: 'new-password-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('incorrect');
    });

    it('should reject if user not found', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);

      const result = await authService.changePassword(userId, {
        currentPassword: 'old-password',
        newPassword: 'new-password-123',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('verifyOTP', () => {
    const verifyData = {
      email: 'user@example.com',
      otp: '123456',
    };

    const existingOtp = {
      id: 'otp-123',
      email: verifyData.email,
      code: '123456',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      isUsed: false,
    };

    it('should verify valid OTP', async () => {
      mockPrismaOtp.findFirst.mockResolvedValue(existingOtp);
      mockPrismaOtp.update.mockResolvedValue({ ...existingOtp, isUsed: true });
      mockPrismaUser.update.mockResolvedValue({ isVerified: true });

      const result = await authService.verifyOTP(verifyData);

      expect(result.success).toBe(true);
    });

    it('should reject invalid OTP', async () => {
      mockPrismaOtp.findFirst.mockResolvedValue(null);

      const result = await authService.verifyOTP({
        ...verifyData,
        otp: '000000',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid');
    });

    it('should reject expired OTP', async () => {
      mockPrismaOtp.findFirst.mockResolvedValue({
        ...existingOtp,
        expiresAt: new Date(Date.now() - 1000), // Expired
      });

      const result = await authService.verifyOTP(verifyData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should reject already used OTP', async () => {
      mockPrismaOtp.findFirst.mockResolvedValue({
        ...existingOtp,
        isUsed: true,
      });

      const result = await authService.verifyOTP(verifyData);

      expect(result.success).toBe(false);
    });

    it('should mark OTP as used after verification', async () => {
      mockPrismaOtp.findFirst.mockResolvedValue(existingOtp);
      mockPrismaOtp.update.mockResolvedValue({ ...existingOtp, isUsed: true });
      mockPrismaUser.update.mockResolvedValue({ isVerified: true });

      await authService.verifyOTP(verifyData);

      expect(mockPrismaOtp.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: existingOtp.id },
          data: { isUsed: true },
        })
      );
    });
  });

  describe('sendOTP', () => {
    it('should generate and store OTP', async () => {
      mockPrismaOtp.create.mockResolvedValue({
        id: 'otp-123',
        email: 'user@example.com',
        code: '123456',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      const result = await authService.sendOTP('user@example.com');

      expect(result.success).toBe(true);
      expect(mockPrismaOtp.create).toHaveBeenCalled();
    });

    it('should invalidate previous OTPs', async () => {
      mockPrismaOtp.updateMany.mockResolvedValue({ count: 1 });
      mockPrismaOtp.create.mockResolvedValue({
        id: 'otp-123',
        email: 'user@example.com',
        code: '123456',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      await authService.sendOTP('user@example.com');

      expect(mockPrismaOtp.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: 'user@example.com', isUsed: false },
          data: { isUsed: true },
        })
      );
    });
  });

  describe('forgotPassword', () => {
    it('should generate password reset token', async () => {
      const user = {
        id: 'user-123',
        email: 'user@example.com',
      };
      mockPrismaUser.findUnique.mockResolvedValue(user);
      mockPrismaUser.update.mockResolvedValue({
        ...user,
        resetToken: 'reset-token-123',
        resetTokenExpiry: new Date(),
      });

      const result = await authService.forgotPassword('user@example.com');

      expect(result.success).toBe(true);
    });

    it('should not reveal if email exists', async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);

      const result = await authService.forgotPassword('nonexistent@example.com');

      // Should still return success for security
      expect(result.success).toBe(true);
    });
  });

  describe('resetPassword', () => {
    it('should reset password with valid token', async () => {
      const user = {
        id: 'user-123',
        email: 'user@example.com',
        resetToken: 'hashed-reset-token',
        resetTokenExpiry: new Date(Date.now() + 60 * 60 * 1000),
      };
      mockPrismaUser.findFirst.mockResolvedValue(user);
      mockBcrypt.compare.mockResolvedValue(true);
      mockBcrypt.hash.mockResolvedValue('hashed-new-password');
      mockPrismaUser.update.mockResolvedValue({
        ...user,
        password: 'hashed-new-password',
        resetToken: null,
        resetTokenExpiry: null,
      });

      const result = await authService.resetPassword({
        token: 'reset-token-123',
        newPassword: 'NewSecurePass123!',
      });

      expect(result.success).toBe(true);
    });

    it('should reject invalid reset token', async () => {
      mockPrismaUser.findFirst.mockResolvedValue(null);

      const result = await authService.resetPassword({
        token: 'invalid-token',
        newPassword: 'NewSecurePass123!',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid');
    });

    it('should reject expired reset token', async () => {
      const user = {
        id: 'user-123',
        resetToken: 'hashed-reset-token',
        resetTokenExpiry: new Date(Date.now() - 1000), // Expired
      };
      mockPrismaUser.findFirst.mockResolvedValue(user);

      const result = await authService.resetPassword({
        token: 'reset-token-123',
        newPassword: 'NewSecurePass123!',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should invalidate all sessions after password reset', async () => {
      const user = {
        id: 'user-123',
        resetToken: 'hashed-reset-token',
        resetTokenExpiry: new Date(Date.now() + 60 * 60 * 1000),
      };
      mockPrismaUser.findFirst.mockResolvedValue(user);
      mockBcrypt.compare.mockResolvedValue(true);
      mockBcrypt.hash.mockResolvedValue('hashed-new-password');
      mockPrismaUser.update.mockResolvedValue({ ...user });
      mockPrismaSession.updateMany.mockResolvedValue({ count: 2 });

      await authService.resetPassword({
        token: 'reset-token-123',
        newPassword: 'NewSecurePass123!',
      });

      expect(mockPrismaSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: user.id },
          data: { isValid: false },
        })
      );
    });
  });
});
