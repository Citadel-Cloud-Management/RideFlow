/**
 * Password Reset Service
 * Handles password reset token generation, validation, and password updates
 */

import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { postgresClient } from '../database/postgres';
import { getRedis } from '../database/redis';
import { emailService } from './emailService';
import { sessionOps } from '../database/redis';
import { config } from '../config';
import { logger } from '../config/logger';
import {
  ValidationError,
  AuthenticationError,
  NotFoundError,
  TooManyRequestsError,
} from '../middleware/errorHandler';

// Constants
const RESET_TOKEN_PREFIX = 'password_reset:';
const RESET_REQUEST_PREFIX = 'password_reset_request:';
const TOKEN_EXPIRY_SECONDS = 3600; // 1 hour
const MAX_REQUESTS_PER_HOUR = 3;

export interface RequestResetResult {
  success: boolean;
  message: string;
}

export interface ValidateTokenResult {
  valid: boolean;
  email?: string;
  userId?: string;
}

export interface ResetPasswordResult {
  success: boolean;
  message: string;
}

class PasswordResetService {
  /**
   * Request a password reset for an email
   */
  async requestPasswordReset(email: string): Promise<RequestResetResult> {
    // Validate email format
    if (!this.isValidEmail(email)) {
      throw new ValidationError('Invalid email format');
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Rate limiting - check if user has requested too many resets
    await this.checkRateLimit(normalizedEmail);

    // Check if user exists (but don't reveal this in the response)
    const userQuery = `
      SELECT id, email, first_name, status
      FROM users
      WHERE email = $1 AND deleted_at IS NULL
    `;
    const userResult = await postgresClient.query(userQuery, [normalizedEmail]);

    // Always return success to prevent email enumeration
    const successMessage = 'If an account exists with this email, a password reset link has been sent.';

    if (userResult.rows.length === 0) {
      logger.info('Password reset requested for non-existent email', { email: normalizedEmail });
      return { success: true, message: successMessage };
    }

    const user = userResult.rows[0];

    // Check if account is active
    if (user.status !== 'active') {
      logger.info('Password reset requested for inactive account', { email: normalizedEmail, status: user.status });
      return { success: true, message: successMessage };
    }

    // Generate reset token
    const resetToken = await this.generateResetToken(user.id, normalizedEmail);

    // Send password reset email
    try {
      await emailService.sendPasswordResetEmail(normalizedEmail, resetToken, TOKEN_EXPIRY_SECONDS);
      logger.info('Password reset email sent', { userId: user.id, email: normalizedEmail });
    } catch (error: any) {
      logger.error('Failed to send password reset email', { error: error.message, userId: user.id });
      // Still return success to prevent enumeration
    }

    // Track the request for rate limiting
    await this.trackResetRequest(normalizedEmail);

    return { success: true, message: successMessage };
  }

  /**
   * Validate a password reset token
   */
  async validateResetToken(token: string): Promise<ValidateTokenResult> {
    if (!token || token.length < 32) {
      return { valid: false };
    }

    const redis = getRedis();
    const key = `${RESET_TOKEN_PREFIX}${token}`;
    const data = await redis.get(key);

    if (!data) {
      logger.info('Invalid or expired password reset token', { token: token.substring(0, 8) + '...' });
      return { valid: false };
    }

    try {
      const parsed = JSON.parse(data);
      return {
        valid: true,
        email: parsed.email,
        userId: parsed.userId,
      };
    } catch {
      return { valid: false };
    }
  }

  /**
   * Reset password with a valid token
   */
  async resetPassword(token: string, newPassword: string): Promise<ResetPasswordResult> {
    // Validate password strength
    this.validatePasswordStrength(newPassword);

    // Validate token
    const tokenData = await this.validateResetToken(token);
    if (!tokenData.valid || !tokenData.userId) {
      throw new AuthenticationError('Invalid or expired reset token. Please request a new password reset.');
    }

    // Verify user still exists and is active
    const userQuery = `
      SELECT id, status FROM users
      WHERE id = $1 AND deleted_at IS NULL
    `;
    const userResult = await postgresClient.query(userQuery, [tokenData.userId]);

    if (userResult.rows.length === 0) {
      throw new NotFoundError('User account not found');
    }

    if (userResult.rows[0].status !== 'active') {
      throw new AuthenticationError('Account is not active');
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, config.bcryptRounds);

    // Update password
    await postgresClient.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [passwordHash, tokenData.userId]
    );

    // Invalidate the reset token
    await this.invalidateResetToken(token);

    // Invalidate all existing sessions (force re-login)
    await sessionOps.deleteAllUserSessions(tokenData.userId);

    logger.info('Password reset successful', { userId: tokenData.userId });

    return {
      success: true,
      message: 'Password has been reset successfully. Please login with your new password.',
    };
  }

  /**
   * Generate a secure reset token
   */
  private async generateResetToken(userId: string, email: string): Promise<string> {
    // Generate a cryptographically secure random token
    const token = crypto.randomBytes(32).toString('hex');

    // Store token in Redis with expiry
    const redis = getRedis();
    const key = `${RESET_TOKEN_PREFIX}${token}`;
    const data = JSON.stringify({
      userId,
      email,
      createdAt: Date.now(),
    });

    await redis.setex(key, TOKEN_EXPIRY_SECONDS, data);

    // Also invalidate any existing tokens for this user
    // This ensures only the latest token is valid
    await this.invalidatePreviousTokens(userId, token);

    return token;
  }

  /**
   * Invalidate a reset token
   */
  private async invalidateResetToken(token: string): Promise<void> {
    const redis = getRedis();
    const key = `${RESET_TOKEN_PREFIX}${token}`;
    await redis.del(key);
  }

  /**
   * Invalidate previous tokens for a user (keep only the latest)
   */
  private async invalidatePreviousTokens(userId: string, currentToken: string): Promise<void> {
    // Store the current token as the valid one for this user
    const redis = getRedis();
    const userTokenKey = `password_reset_user:${userId}`;

    // Get the previous token if any
    const previousToken = await redis.get(userTokenKey);
    if (previousToken && previousToken !== currentToken) {
      // Invalidate the previous token
      await redis.del(`${RESET_TOKEN_PREFIX}${previousToken}`);
    }

    // Store the current token reference
    await redis.setex(userTokenKey, TOKEN_EXPIRY_SECONDS, currentToken);
  }

  /**
   * Check rate limiting for reset requests
   */
  private async checkRateLimit(email: string): Promise<void> {
    const redis = getRedis();
    const key = `${RESET_REQUEST_PREFIX}${email}`;
    const count = await redis.get(key);

    if (count && parseInt(count) >= MAX_REQUESTS_PER_HOUR) {
      throw new TooManyRequestsError(
        'Too many password reset requests. Please try again later.'
      );
    }
  }

  /**
   * Track a reset request for rate limiting
   */
  private async trackResetRequest(email: string): Promise<void> {
    const redis = getRedis();
    const key = `${RESET_REQUEST_PREFIX}${email}`;
    const current = await redis.incr(key);

    if (current === 1) {
      // Set expiry on first request (1 hour)
      await redis.expire(key, 3600);
    }
  }

  /**
   * Validate email format
   */
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Validate password strength
   */
  private validatePasswordStrength(password: string): void {
    const errors: string[] = [];

    if (password.length < 8) {
      errors.push('Password must be at least 8 characters long');
    }

    if (password.length > 128) {
      errors.push('Password must be less than 128 characters');
    }

    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }

    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }

    if (!/[0-9]/.test(password)) {
      errors.push('Password must contain at least one number');
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push('Password must contain at least one special character');
    }

    // Check for common weak passwords
    const weakPasswords = [
      'password', 'password123', '12345678', 'qwerty123',
      'abc12345', 'letmein', 'welcome1', 'admin123'
    ];

    if (weakPasswords.includes(password.toLowerCase())) {
      errors.push('Password is too common. Please choose a stronger password.');
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join('. '));
    }
  }
}

export const passwordResetService = new PasswordResetService();
export default passwordResetService;
