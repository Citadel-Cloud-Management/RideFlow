/**
 * Authentication Service
 * Core business logic for authentication
 */

import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { postgresClient } from '../database/postgres';
import { sessionOps, refreshTokenOps } from '../database/redis';
import { tokenService } from './tokenService';
import { config } from '../config';
import { logger } from '../config/logger';
import {
  User,
  UserRole,
  UserStatus,
  TokenPair,
  JWTPayload,
} from '../types';
import {
  AuthenticationError,
  ValidationError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
} from '../middleware/errorHandler';

// Account lockout constants
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_SECONDS = 900; // 15 minutes
const LOGIN_ATTEMPT_WINDOW_SECONDS = 300; // 5 minutes

export interface RegisterDTO {
  email?: string;
  phone?: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface LoginDTO {
  email?: string;
  phone?: string;
  password: string;
  deviceId?: string;
}

export interface AuthResult {
  user: Omit<User, 'password_hash'>;
  tokens: TokenPair;
}

class AuthService {
  /**
   * Register a new user
   */
  async register(data: RegisterDTO): Promise<AuthResult> {
    // Validate that at least email or phone is provided
    if (!data.email && !data.phone) {
      throw new ValidationError('Either email or phone is required');
    }

    // Check for existing user
    const existingUser = await this.findUserByEmailOrPhone(data.email, data.phone);
    if (existingUser) {
      throw new ConflictError('User with this email or phone already exists');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(data.password, config.bcryptRounds);

    // Create user
    const userId = uuidv4();
    const query = `
      INSERT INTO users (id, email, phone, password_hash, first_name, last_name, role, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, email, phone, phone_verified, email_verified, first_name, last_name,
                profile_photo_url, role, status, preferred_language, timezone, created_at, updated_at
    `;

    const result = await postgresClient.query(query, [
      userId,
      data.email || null,
      data.phone || null,
      passwordHash,
      data.firstName,
      data.lastName,
      UserRole.RIDER,
      UserStatus.ACTIVE, // or PENDING_VERIFICATION if email verification required
    ]);

    const user = this.mapUserRow(result.rows[0]);

    // Generate tokens
    const sessionId = uuidv4();
    const tokens = await tokenService.generateTokenPair({
      userId: user.id,
      sessionId,
      role: user.role,
    });

    // Store refresh token
    const ttl = tokenService.getRefreshTokenTTL();
    await refreshTokenOps.storeRefreshToken(user.id, tokens.refreshToken, ttl);

    // Store session
    await sessionOps.setSession(user.id, sessionId, {
      deviceId: null,
      createdAt: Date.now(),
    }, config.session.sessionTtlSeconds);

    logger.info('User registered', { userId: user.id, email: user.email });

    return { user, tokens };
  }

  /**
   * Login with email/phone and password
   */
  async login(data: LoginDTO): Promise<AuthResult> {
    // Create identifier for rate limiting (email or phone)
    const identifier = data.email || data.phone || '';

    // Check for account lockout
    await this.checkAccountLockout(identifier);

    // Find user
    const user = await this.findUserByEmailOrPhone(data.email, data.phone);
    if (!user) {
      // Track failed attempt even for non-existent users (prevent enumeration)
      await this.trackFailedLoginAttempt(identifier);
      throw new AuthenticationError('Invalid credentials');
    }

    // Check user status
    if (user.status !== UserStatus.ACTIVE) {
      throw new AuthenticationError(`Account is ${user.status}`);
    }

    // Get password hash
    const passwordQuery = `SELECT password_hash FROM users WHERE id = $1`;
    const passwordResult = await postgresClient.query(passwordQuery, [user.id]);

    if (!passwordResult.rows[0]?.password_hash) {
      await this.trackFailedLoginAttempt(identifier);
      throw new AuthenticationError('Invalid credentials');
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(data.password, passwordResult.rows[0].password_hash);
    if (!isValidPassword) {
      await this.trackFailedLoginAttempt(identifier);
      throw new AuthenticationError('Invalid credentials');
    }

    // Clear failed attempts on successful login
    await this.clearFailedLoginAttempts(identifier);

    // Check concurrent sessions limit
    await this.enforceConcurrentSessionLimit(user.id);

    // Generate tokens
    const sessionId = uuidv4();
    const tokens = await tokenService.generateTokenPair({
      userId: user.id,
      sessionId,
      role: user.role,
      deviceId: data.deviceId,
    });

    // Store refresh token
    const ttl = tokenService.getRefreshTokenTTL();
    await refreshTokenOps.storeRefreshToken(user.id, tokens.refreshToken, ttl);

    // Store session
    await sessionOps.setSession(user.id, sessionId, {
      deviceId: data.deviceId,
      createdAt: Date.now(),
    }, config.session.sessionTtlSeconds);

    // Update last login
    await postgresClient.query(
      `UPDATE users SET last_login_at = NOW() WHERE id = $1`,
      [user.id]
    );

    logger.info('User logged in', { userId: user.id });

    return { user, tokens };
  }

  /**
   * Refresh access token
   */
  async refreshToken(oldRefreshToken: string): Promise<TokenPair> {
    // Verify the token
    const payload = await tokenService.verifyRefreshToken(oldRefreshToken);

    // Check if token is valid in Redis
    const isValid = await refreshTokenOps.isRefreshTokenValid(payload.userId, oldRefreshToken);
    if (!isValid) {
      // Token reuse detected - invalidate all tokens for security
      await refreshTokenOps.invalidateAllRefreshTokens(payload.userId);
      throw new AuthenticationError('Token has been revoked. Please login again.');
    }

    // Invalidate old token
    await refreshTokenOps.invalidateRefreshToken(payload.userId, oldRefreshToken);

    // Generate new tokens
    const newAccessToken = tokenService.generateAccessToken(payload);
    const newRefreshToken = tokenService.generateRefreshToken(payload);

    // Store new refresh token
    const ttl = tokenService.getRefreshTokenTTL();
    await refreshTokenOps.storeRefreshToken(payload.userId, newRefreshToken, ttl);

    // Verify session still exists
    const session = await sessionOps.getSession(payload.userId, payload.sessionId);
    if (session) {
      // Refresh session TTL
      await sessionOps.setSession(
        payload.userId,
        payload.sessionId,
        session as object,
        config.session.sessionTtlSeconds
      );
    }

    logger.info('Token refreshed', { userId: payload.userId });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: tokenService.getRefreshTokenTTL(),
    };
  }

  /**
   * Logout and invalidate session
   */
  async logout(userId: string, sessionId: string, refreshToken?: string): Promise<void> {
    await sessionOps.deleteSession(userId, sessionId);

    // Invalidate refresh token if provided
    if (refreshToken) {
      await refreshTokenOps.invalidateRefreshToken(userId, refreshToken);
    }

    logger.info('User logged out', { userId });
  }

  /**
   * Logout from all devices
   */
  async logoutAll(userId: string): Promise<void> {
    await sessionOps.deleteAllUserSessions(userId);

    // Invalidate all refresh tokens
    await refreshTokenOps.invalidateAllRefreshTokens(userId);

    logger.info('User logged out from all devices', { userId });
  }

  /**
   * Get user by ID
   */
  async getUserById(userId: string): Promise<Omit<User, 'password_hash'> | null> {
    const query = `
      SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
             profile_photo_url, role, status, preferred_language, timezone,
             created_at, updated_at, last_login_at
      FROM users
      WHERE id = $1 AND deleted_at IS NULL
    `;
    const result = await postgresClient.query(query, [userId]);

    if (result.rows.length === 0) {
      return null;
    }

    return this.mapUserRow(result.rows[0]);
  }

  /**
   * Verify session is valid
   */
  async verifySession(payload: JWTPayload): Promise<boolean> {
    const session = await sessionOps.getSession(payload.userId, payload.sessionId);
    return session !== null;
  }

  /**
   * Change password
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    // Get current password hash
    const query = `SELECT password_hash FROM users WHERE id = $1`;
    const result = await postgresClient.query(query, [userId]);

    if (!result.rows[0]) {
      throw new NotFoundError('User not found');
    }

    // Verify current password
    const isValid = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!isValid) {
      throw new AuthenticationError('Current password is incorrect');
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, config.bcryptRounds);

    // Update password
    await postgresClient.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [newPasswordHash, userId]
    );

    // Revoke all sessions (force re-login)
    await sessionOps.deleteAllUserSessions(userId);

    // Invalidate all refresh tokens
    await refreshTokenOps.invalidateAllRefreshTokens(userId);

    logger.info('Password changed', { userId });
  }

  // ===================
  // PRIVATE METHODS
  // ===================

  private async findUserByEmailOrPhone(
    email?: string,
    phone?: string
  ): Promise<Omit<User, 'password_hash'> | null> {
    let query: string;
    let params: (string | undefined)[];

    if (email && phone) {
      query = `
        SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
               profile_photo_url, role, status, preferred_language, timezone,
               created_at, updated_at
        FROM users
        WHERE (email = $1 OR phone = $2) AND deleted_at IS NULL
      `;
      params = [email, phone];
    } else if (email) {
      query = `
        SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
               profile_photo_url, role, status, preferred_language, timezone,
               created_at, updated_at
        FROM users
        WHERE email = $1 AND deleted_at IS NULL
      `;
      params = [email];
    } else if (phone) {
      query = `
        SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
               profile_photo_url, role, status, preferred_language, timezone,
               created_at, updated_at
        FROM users
        WHERE phone = $1 AND deleted_at IS NULL
      `;
      params = [phone];
    } else {
      return null;
    }

    const result = await postgresClient.query(query, params);

    if (result.rows.length === 0) {
      return null;
    }

    return this.mapUserRow(result.rows[0]);
  }

  private async enforceConcurrentSessionLimit(userId: string): Promise<void> {
    // In a production system, you'd query Redis for all user sessions
    // and remove the oldest ones if exceeding the limit
    // This is a simplified implementation
    const maxSessions = config.session.maxConcurrentSessions;
    // Implementation would involve:
    // 1. Get all sessions for user from Redis
    // 2. If count >= maxSessions, delete oldest session
    logger.debug(`Checking concurrent sessions for user ${userId}, limit: ${maxSessions}`);
  }

  /**
   * Check if account is locked due to too many failed login attempts
   */
  private async checkAccountLockout(identifier: string): Promise<void> {
    if (!identifier) return;

    const lockoutKey = `lockout:${identifier}`;
    const redis = await import('../database/redis');
    const lockoutData = await redis.getRedis().get(lockoutKey);

    if (lockoutData) {
      const lockoutInfo = JSON.parse(lockoutData);
      const remainingTime = Math.ceil((lockoutInfo.expiresAt - Date.now()) / 1000);

      if (remainingTime > 0) {
        logger.warn('Account lockout active', { identifier, remainingTime });
        throw new TooManyRequestsError(
          `Account temporarily locked due to too many failed login attempts. Try again in ${Math.ceil(remainingTime / 60)} minutes.`
        );
      }
    }
  }

  /**
   * Track a failed login attempt
   */
  private async trackFailedLoginAttempt(identifier: string): Promise<void> {
    if (!identifier) return;

    const attemptKey = `login_attempts:${identifier}`;
    const lockoutKey = `lockout:${identifier}`;
    const redis = await import('../database/redis');
    const redisClient = redis.getRedis();

    // Increment attempt counter
    const attempts = await redisClient.incr(attemptKey);

    // Set expiry on first attempt
    if (attempts === 1) {
      await redisClient.expire(attemptKey, LOGIN_ATTEMPT_WINDOW_SECONDS);
    }

    logger.info('Failed login attempt', { identifier, attempts, maxAttempts: MAX_LOGIN_ATTEMPTS });

    // Check if lockout threshold reached
    if (attempts >= MAX_LOGIN_ATTEMPTS) {
      const lockoutData = {
        attempts,
        lockedAt: Date.now(),
        expiresAt: Date.now() + (LOCKOUT_DURATION_SECONDS * 1000),
      };

      await redisClient.setex(lockoutKey, LOCKOUT_DURATION_SECONDS, JSON.stringify(lockoutData));
      await redisClient.del(attemptKey); // Clear attempts counter

      logger.warn('Account locked due to failed attempts', { identifier, attempts });

      throw new TooManyRequestsError(
        `Account temporarily locked due to too many failed login attempts. Try again in ${LOCKOUT_DURATION_SECONDS / 60} minutes.`
      );
    }
  }

  /**
   * Clear failed login attempts on successful login
   */
  private async clearFailedLoginAttempts(identifier: string): Promise<void> {
    if (!identifier) return;

    const attemptKey = `login_attempts:${identifier}`;
    const lockoutKey = `lockout:${identifier}`;
    const redis = await import('../database/redis');
    const redisClient = redis.getRedis();

    await redisClient.del(attemptKey);
    await redisClient.del(lockoutKey);

    logger.debug('Cleared failed login attempts', { identifier });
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

export const authService = new AuthService();
export default authService;
