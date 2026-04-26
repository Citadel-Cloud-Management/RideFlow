import { z } from 'zod';
import {
  emailSchema,
  phoneSchema,
  passwordSchema,
  simplePasswordSchema,
  otpSchema,
} from './common.js';

// ===========================================
// AUTH SCHEMAS
// ===========================================

/**
 * User roles
 */
export const userRoleSchema = z.enum(['rider', 'driver', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * Registration schema
 */
export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: z.string().min(1, 'First name is required').max(50),
  lastName: z.string().min(1, 'Last name is required').max(50),
  phone: phoneSchema.optional(),
  role: userRoleSchema.default('rider'),
});

/**
 * Login schema (email/password)
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: simplePasswordSchema,
  deviceId: z.string().optional(),
  deviceType: z.enum(['ios', 'android', 'web']).optional(),
});

/**
 * Phone login schema
 */
export const phoneLoginSchema = z.object({
  phone: phoneSchema,
  otp: otpSchema,
  deviceId: z.string().optional(),
  deviceType: z.enum(['ios', 'android', 'web']).optional(),
});

/**
 * Send OTP schema
 */
export const sendOtpSchema = z.object({
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
}).refine(
  (data) => data.email || data.phone,
  { message: 'Either email or phone is required' }
);

/**
 * Verify OTP schema
 */
export const verifyOtpSchema = z.object({
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  otp: otpSchema,
}).refine(
  (data) => data.email || data.phone,
  { message: 'Either email or phone is required' }
);

/**
 * Refresh token schema
 */
export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

/**
 * Change password schema
 */
export const changePasswordSchema = z.object({
  currentPassword: simplePasswordSchema,
  newPassword: passwordSchema,
}).refine(
  (data) => data.currentPassword !== data.newPassword,
  { message: 'New password must be different from current password' }
);

/**
 * Forgot password schema
 */
export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

/**
 * Reset password schema
 */
export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: passwordSchema,
});

/**
 * OAuth login schema
 */
export const oauthLoginSchema = z.object({
  provider: z.enum(['google', 'facebook', 'apple']),
  token: z.string().min(1, 'OAuth token is required'),
  deviceId: z.string().optional(),
  deviceType: z.enum(['ios', 'android', 'web']).optional(),
});

// ===========================================
// TYPE EXPORTS
// ===========================================
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PhoneLoginInput = z.infer<typeof phoneLoginSchema>;
export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type OAuthLoginInput = z.infer<typeof oauthLoginSchema>;
