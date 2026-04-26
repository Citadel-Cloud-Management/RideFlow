/**
 * OTP Service using Twilio Verify
 * Handles phone number verification via SMS OTP
 */

import Twilio from 'twilio';
import { config } from '../config';
import { logger } from '../config/logger';
import { sessionOps, getRedis } from '../database/redis';
import { postgresClient } from '../database/postgres';
import { tokenService } from './tokenService';
import { v4 as uuidv4 } from 'uuid';
import {
  User,
  UserRole,
  UserStatus,
  TokenPair,
} from '../types';
import {
  ValidationError,
  AuthenticationError,
  TooManyRequestsError,
} from '../middleware/errorHandler';

// Initialize Twilio client
const twilioClient = config.twilio.accountSid && config.twilio.authToken
  ? Twilio(config.twilio.accountSid, config.twilio.authToken)
  : null;

// OTP rate limiting keys
const OTP_REQUEST_PREFIX = 'otp:request:';
const OTP_VERIFY_ATTEMPTS_PREFIX = 'otp:attempts:';
const MAX_OTP_REQUESTS_PER_HOUR = 5;
const MAX_VERIFY_ATTEMPTS = 5;
const VERIFY_ATTEMPTS_WINDOW = 15 * 60; // 15 minutes

export interface SendOTPResult {
  success: boolean;
  message: string;
  expiresIn?: number;
}

export interface VerifyOTPResult {
  success: boolean;
  user?: Omit<User, 'password_hash'>;
  tokens?: TokenPair;
  isNewUser?: boolean;
  message: string;
}

class OTPService {
  /**
   * Send OTP to phone number
   */
  async sendOTP(phone: string, channel: 'sms' | 'call' = 'sms'): Promise<SendOTPResult> {
    // Validate phone number format
    if (!this.isValidPhoneNumber(phone)) {
      throw new ValidationError('Invalid phone number format. Use international format (e.g., +234XXXXXXXXXX)');
    }

    // Check rate limiting
    await this.checkOTPRateLimit(phone);

    if (!twilioClient || !config.twilio.verifyServiceSid) {
      // Fallback for development/testing without Twilio
      logger.warn('Twilio not configured, using mock OTP');
      return this.sendMockOTP(phone);
    }

    try {
      // Send verification code via Twilio Verify
      const verification = await twilioClient.verify.v2
        .services(config.twilio.verifyServiceSid)
        .verifications.create({
          to: phone,
          channel: channel,
        });

      logger.info('OTP sent via Twilio', { phone: this.maskPhone(phone), status: verification.status });

      // Track OTP request for rate limiting
      await this.trackOTPRequest(phone);

      return {
        success: true,
        message: `Verification code sent to ${this.maskPhone(phone)}`,
        expiresIn: config.otp.expirySeconds,
      };
    } catch (error: any) {
      logger.error('Failed to send OTP via Twilio', { error: error.message, phone: this.maskPhone(phone) });

      if (error.code === 60203) {
        throw new TooManyRequestsError('Too many OTP requests. Please wait before trying again.');
      }

      throw new ValidationError('Failed to send verification code. Please try again.');
    }
  }

  /**
   * Verify OTP code
   */
  async verifyOTP(phone: string, code: string, deviceId?: string): Promise<VerifyOTPResult> {
    // Validate inputs
    if (!this.isValidPhoneNumber(phone)) {
      throw new ValidationError('Invalid phone number format');
    }

    if (!code || code.length !== config.otp.length) {
      throw new ValidationError(`Verification code must be ${config.otp.length} digits`);
    }

    // Check verify attempts rate limiting
    await this.checkVerifyAttempts(phone);

    let verified = false;

    if (!twilioClient || !config.twilio.verifyServiceSid) {
      // Fallback for development/testing
      verified = await this.verifyMockOTP(phone, code);
    } else {
      try {
        const verificationCheck = await twilioClient.verify.v2
          .services(config.twilio.verifyServiceSid)
          .verificationChecks.create({
            to: phone,
            code: code,
          });

        verified = verificationCheck.status === 'approved';

        logger.info('OTP verification result', { phone: this.maskPhone(phone), status: verificationCheck.status });
      } catch (error: any) {
        logger.error('Twilio verification check failed', { error: error.message, phone: this.maskPhone(phone) });

        if (error.code === 20404) {
          throw new AuthenticationError('Verification code expired. Please request a new code.');
        }

        throw new AuthenticationError('Verification failed. Please try again.');
      }
    }

    if (!verified) {
      // Track failed attempt
      await this.trackVerifyAttempt(phone);
      throw new AuthenticationError('Invalid verification code');
    }

    // Clear verify attempts on success
    await this.clearVerifyAttempts(phone);

    // Find or create user
    const result = await this.findOrCreateUserByPhone(phone, deviceId);

    return {
      success: true,
      user: result.user,
      tokens: result.tokens,
      isNewUser: result.isNewUser,
      message: result.isNewUser ? 'Phone verified. Please complete your profile.' : 'Login successful',
    };
  }

  /**
   * Resend OTP
   */
  async resendOTP(phone: string, channel: 'sms' | 'call' = 'sms'): Promise<SendOTPResult> {
    return this.sendOTP(phone, channel);
  }

  /**
   * Verify phone for existing user (for adding/updating phone)
   */
  async verifyPhoneForUser(userId: string, phone: string, code: string): Promise<{ success: boolean; message: string }> {
    if (!this.isValidPhoneNumber(phone)) {
      throw new ValidationError('Invalid phone number format');
    }

    // Check if phone is already used by another user
    const existingUser = await postgresClient.query(
      'SELECT id FROM users WHERE phone = $1 AND id != $2 AND deleted_at IS NULL',
      [phone, userId]
    );

    if (existingUser.rows.length > 0) {
      throw new ValidationError('This phone number is already registered to another account');
    }

    let verified = false;

    if (!twilioClient || !config.twilio.verifyServiceSid) {
      verified = await this.verifyMockOTP(phone, code);
    } else {
      try {
        const verificationCheck = await twilioClient.verify.v2
          .services(config.twilio.verifyServiceSid)
          .verificationChecks.create({
            to: phone,
            code: code,
          });

        verified = verificationCheck.status === 'approved';
      } catch (error: any) {
        if (error.code === 20404) {
          throw new AuthenticationError('Verification code expired');
        }
        throw new AuthenticationError('Verification failed');
      }
    }

    if (!verified) {
      throw new AuthenticationError('Invalid verification code');
    }

    // Update user's phone
    await postgresClient.query(
      'UPDATE users SET phone = $1, phone_verified = true, updated_at = NOW() WHERE id = $2',
      [phone, userId]
    );

    logger.info('Phone verified and updated for user', { userId, phone: this.maskPhone(phone) });

    return {
      success: true,
      message: 'Phone number verified successfully',
    };
  }

  // ===================
  // PRIVATE METHODS
  // ===================

  private isValidPhoneNumber(phone: string): boolean {
    // International phone format: +[country code][number]
    const phoneRegex = /^\+[1-9]\d{6,14}$/;
    return phoneRegex.test(phone);
  }

  private maskPhone(phone: string): string {
    if (phone.length < 8) return '***';
    return phone.slice(0, 4) + '****' + phone.slice(-4);
  }

  private async checkOTPRateLimit(phone: string): Promise<void> {
    const key = `${OTP_REQUEST_PREFIX}${phone}`;
    const count = await getRedis().get(key);

    if (count && parseInt(count) >= MAX_OTP_REQUESTS_PER_HOUR) {
      throw new TooManyRequestsError('Too many OTP requests. Please try again later.');
    }
  }

  private async trackOTPRequest(phone: string): Promise<void> {
    const key = `${OTP_REQUEST_PREFIX}${phone}`;
    const current = await getRedis().incr(key);

    if (current === 1) {
      // Set expiry on first request (1 hour)
      await getRedis().expire(key, 3600);
    }
  }

  private async checkVerifyAttempts(phone: string): Promise<void> {
    const key = `${OTP_VERIFY_ATTEMPTS_PREFIX}${phone}`;
    const attempts = await getRedis().get(key);

    if (attempts && parseInt(attempts) >= MAX_VERIFY_ATTEMPTS) {
      throw new TooManyRequestsError('Too many verification attempts. Please request a new code.');
    }
  }

  private async trackVerifyAttempt(phone: string): Promise<void> {
    const key = `${OTP_VERIFY_ATTEMPTS_PREFIX}${phone}`;
    const current = await getRedis().incr(key);

    if (current === 1) {
      await getRedis().expire(key, VERIFY_ATTEMPTS_WINDOW);
    }
  }

  private async clearVerifyAttempts(phone: string): Promise<void> {
    const key = `${OTP_VERIFY_ATTEMPTS_PREFIX}${phone}`;
    await getRedis().del(key);
  }

  private async sendMockOTP(phone: string): Promise<SendOTPResult> {
    // Security: Generate a random code even in development - no hardcoded values
    const mockCode = this.generateSecureOTP();
    const key = `otp:mock:${phone}`;

    await getRedis().setex(key, config.otp.expirySeconds, mockCode);

    logger.info('Mock OTP generated (dev only)', { phone: this.maskPhone(phone), code: mockCode });

    return {
      success: true,
      message: `Verification code sent to ${this.maskPhone(phone)} (dev mode: ${mockCode})`,
      expiresIn: config.otp.expirySeconds,
    };
  }

  private generateSecureOTP(): string {
    // Generate cryptographically secure random OTP
    const crypto = require('crypto');
    const digits = config.otp.length || 6;
    let code = '';
    for (let i = 0; i < digits; i++) {
      code += crypto.randomInt(0, 10).toString();
    }
    return code;
  }

  private async verifyMockOTP(phone: string, code: string): Promise<boolean> {
    const key = `otp:mock:${phone}`;
    const storedCode = await getRedis().get(key);

    // Security: Only accept dynamically generated codes stored in Redis
    // No hardcoded test codes allowed - this prevents auth bypass attacks
    if (storedCode && storedCode === code) {
      await getRedis().del(key);
      return true;
    }

    return false;
  }

  private async findOrCreateUserByPhone(
    phone: string,
    deviceId?: string
  ): Promise<{ user: Omit<User, 'password_hash'>; tokens: TokenPair; isNewUser: boolean }> {
    // Check if user exists
    const existingUser = await postgresClient.query(
      `SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
              profile_photo_url, role, status, preferred_language, timezone,
              created_at, updated_at
       FROM users
       WHERE phone = $1 AND deleted_at IS NULL`,
      [phone]
    );

    let user: Omit<User, 'password_hash'>;
    let isNewUser = false;

    if (existingUser.rows.length > 0) {
      // Existing user - update phone_verified and login
      await postgresClient.query(
        'UPDATE users SET phone_verified = true, last_login_at = NOW() WHERE id = $1',
        [existingUser.rows[0].id]
      );

      user = this.mapUserRow(existingUser.rows[0]);
      user.phoneVerified = true;
    } else {
      // Create new user with minimal info
      const userId = uuidv4();

      await postgresClient.query(
        `INSERT INTO users (id, phone, phone_verified, role, status, first_name, last_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [userId, phone, true, UserRole.RIDER, UserStatus.ACTIVE, '', '']
      );

      const newUser = await postgresClient.query(
        `SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
                profile_photo_url, role, status, preferred_language, timezone,
                created_at, updated_at
         FROM users
         WHERE id = $1`,
        [userId]
      );

      user = this.mapUserRow(newUser.rows[0]);
      isNewUser = true;

      logger.info('New user created via phone verification', { userId, phone: this.maskPhone(phone) });
    }

    // Generate tokens
    const sessionId = uuidv4();
    const tokens = await tokenService.generateTokenPair({
      userId: user.id,
      sessionId,
      role: user.role,
      deviceId,
    });

    // Store session
    await sessionOps.setSession(user.id, sessionId, {
      deviceId,
      createdAt: Date.now(),
      loginMethod: 'phone_otp',
    }, config.session.sessionTtlSeconds);

    return { user, tokens, isNewUser };
  }

  private mapUserRow(row: any): Omit<User, 'password_hash'> {
    return {
      id: row.id,
      email: row.email,
      phone: row.phone,
      phoneVerified: row.phone_verified,
      emailVerified: row.email_verified,
      firstName: row.first_name,
      lastName: row.last_name,
      profilePhotoUrl: row.profile_photo_url,
      role: row.role as UserRole,
      status: row.status as UserStatus,
      preferredLanguage: row.preferred_language || 'en',
      timezone: row.timezone || 'UTC',
      metadata: row.metadata || {},
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastLoginAt: row.last_login_at,
    };
  }
}

export const otpService = new OTPService();
export default otpService;
