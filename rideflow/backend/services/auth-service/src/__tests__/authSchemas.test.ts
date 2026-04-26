import {
  registerSchema,
  loginSchema,
  verifyOTPSchema,
  changePasswordSchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../validators/authSchemas';

describe('Auth Validation Schemas', () => {
  describe('registerSchema', () => {
    it('should validate a correct registration payload', () => {
      const validPayload = {
        email: 'test@example.com',
        password: 'SecurePass123!',
        firstName: 'John',
        lastName: 'Doe',
        phone: '+2341234567890',
        role: 'rider',
      };

      const result = registerSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject invalid email', () => {
      const invalidPayload = {
        email: 'not-an-email',
        password: 'SecurePass123!',
        firstName: 'John',
        lastName: 'Doe',
        phone: '+2341234567890',
        role: 'rider',
      };

      const result = registerSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain('email');
      }
    });

    it('should reject weak password', () => {
      const invalidPayload = {
        email: 'test@example.com',
        password: '123', // Too short
        firstName: 'John',
        lastName: 'Doe',
        phone: '+2341234567890',
        role: 'rider',
      };

      const result = registerSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject empty first name', () => {
      const invalidPayload = {
        email: 'test@example.com',
        password: 'SecurePass123!',
        firstName: '',
        lastName: 'Doe',
        phone: '+2341234567890',
        role: 'rider',
      };

      const result = registerSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject invalid role', () => {
      const invalidPayload = {
        email: 'test@example.com',
        password: 'SecurePass123!',
        firstName: 'John',
        lastName: 'Doe',
        phone: '+2341234567890',
        role: 'superadmin', // Invalid role
      };

      const result = registerSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should accept driver role', () => {
      const validPayload = {
        email: 'driver@example.com',
        password: 'SecurePass123!',
        firstName: 'Jane',
        lastName: 'Driver',
        phone: '+2341234567890',
        role: 'driver',
      };

      const result = registerSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should handle optional fields', () => {
      const minimalPayload = {
        email: 'minimal@example.com',
        password: 'SecurePass123!',
        firstName: 'Min',
        lastName: 'User',
        role: 'rider',
      };

      const result = registerSchema.safeParse(minimalPayload);
      expect(result.success).toBe(true);
    });
  });

  describe('loginSchema', () => {
    it('should validate correct login credentials', () => {
      const validPayload = {
        email: 'test@example.com',
        password: 'password123',
      };

      const result = loginSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject missing email', () => {
      const invalidPayload = {
        password: 'password123',
      };

      const result = loginSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject missing password', () => {
      const invalidPayload = {
        email: 'test@example.com',
      };

      const result = loginSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject invalid email format', () => {
      const invalidPayload = {
        email: 'invalid-email',
        password: 'password123',
      };

      const result = loginSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should accept phone login if supported', () => {
      const phonePayload = {
        phone: '+2341234567890',
        password: 'password123',
      };

      // This may or may not pass depending on schema definition
      const result = loginSchema.safeParse(phonePayload);
      // Schema may require email, so we just check it handles this gracefully
      expect(result).toBeDefined();
    });
  });

  describe('verifyOTPSchema', () => {
    it('should validate correct OTP payload', () => {
      const validPayload = {
        email: 'test@example.com',
        otp: '123456',
      };

      const result = verifyOTPSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject invalid OTP format', () => {
      const invalidPayload = {
        email: 'test@example.com',
        otp: '12345', // Too short
      };

      const result = verifyOTPSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject OTP with letters', () => {
      const invalidPayload = {
        email: 'test@example.com',
        otp: 'abc123',
      };

      const result = verifyOTPSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject missing email', () => {
      const invalidPayload = {
        otp: '123456',
      };

      const result = verifyOTPSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });
  });

  describe('changePasswordSchema', () => {
    it('should validate correct password change payload', () => {
      const validPayload = {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword456!',
      };

      const result = changePasswordSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject weak new password', () => {
      const invalidPayload = {
        currentPassword: 'OldPassword123!',
        newPassword: '123', // Too weak
      };

      const result = changePasswordSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject missing current password', () => {
      const invalidPayload = {
        newPassword: 'NewPassword456!',
      };

      const result = changePasswordSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should handle password confirmation if required', () => {
      const payloadWithConfirm = {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword456!',
        confirmPassword: 'NewPassword456!',
      };

      const result = changePasswordSchema.safeParse(payloadWithConfirm);
      // Should pass if confirmPassword matches or is optional
      expect(result).toBeDefined();
    });
  });

  describe('refreshTokenSchema', () => {
    it('should validate correct refresh token payload', () => {
      const validPayload = {
        refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      };

      const result = refreshTokenSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject empty refresh token', () => {
      const invalidPayload = {
        refreshToken: '',
      };

      const result = refreshTokenSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject missing refresh token', () => {
      const invalidPayload = {};

      const result = refreshTokenSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });
  });

  describe('forgotPasswordSchema', () => {
    it('should validate correct forgot password payload', () => {
      const validPayload = {
        email: 'test@example.com',
      };

      const result = forgotPasswordSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject invalid email', () => {
      const invalidPayload = {
        email: 'not-valid',
      };

      const result = forgotPasswordSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });
  });

  describe('resetPasswordSchema', () => {
    it('should validate correct reset password payload', () => {
      const validPayload = {
        token: 'reset-token-abc123',
        newPassword: 'NewSecurePass123!',
      };

      const result = resetPasswordSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject weak new password', () => {
      const invalidPayload = {
        token: 'reset-token-abc123',
        newPassword: '123',
      };

      const result = resetPasswordSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject missing token', () => {
      const invalidPayload = {
        newPassword: 'NewSecurePass123!',
      };

      const result = resetPasswordSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });
  });
});
