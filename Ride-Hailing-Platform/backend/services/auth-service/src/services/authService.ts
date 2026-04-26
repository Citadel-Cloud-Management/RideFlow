/**
 * Authentication Service
 * Core business logic for authentication
 */

import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { postgresClient } from '../database/postgres';
import { sessionOps } from '../database/redis';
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
} from '../middleware/errorHandler';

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
    // Find user
    const user = await this.findUserByEmailOrPhone(data.email, data.phone);
    if (!user) {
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
      throw new AuthenticationError('Invalid credentials');
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(data.password, passwordResult.rows[0].password_hash);
    if (!isValidPassword) {
      throw new AuthenticationError('Invalid credentials');
    }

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
  async refreshToken(refreshToken: string): Promise<TokenPair> {
    const payload = await tokenService.verifyRefreshToken(refreshToken);

    // Verify session still exists
    const session = await sessionOps.getSession(payload.userId, payload.sessionId);
    if (!session) {
      throw new AuthenticationError('Session expired or revoked');
    }

    // Generate new token pair
    const newTokens = await tokenService.generateTokenPair({
      userId: payload.userId,
      sessionId: payload.sessionId,
      role: payload.role,
      deviceId: payload.deviceId,
    });

    // Refresh session TTL
    await sessionOps.setSession(
      payload.userId,
      payload.sessionId,
      session as object,
      config.session.sessionTtlSeconds
    );

    logger.info('Token refreshed', { userId: payload.userId });

    return newTokens;
  }

  /**
   * Logout and invalidate session
   */
  async logout(userId: string, sessionId: string): Promise<void> {
    await sessionOps.deleteSession(userId, sessionId);
    logger.info('User logged out', { userId });
  }

  /**
   * Logout from all devices
   */
  async logoutAll(userId: string): Promise<void> {
    await sessionOps.deleteAllUserSessions(userId);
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
