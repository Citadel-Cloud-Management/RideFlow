/**
 * OAuth Service
 * Handles OAuth authentication with Google, Apple, and Facebook
 */

import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { logger } from '../config/logger';
import { postgresClient } from '../database/postgres';
import { sessionOps, redisClient } from '../database/redis';
import { tokenService } from './tokenService';
import { v4 as uuidv4 } from 'uuid';
import {
  User,
  UserRole,
  UserStatus,
  TokenPair,
} from '../types';
import {
  AuthenticationError,
  ValidationError,
} from '../middleware/errorHandler';
import {
  verifyAppleToken as verifyAppleIdToken,
  normalizeEmailVerified,
  normalizeIsPrivateEmail,
} from '../utils/appleAuth';

export interface OAuthUserData {
  provider: 'google' | 'apple' | 'facebook';
  providerId: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  profilePhotoUrl?: string;
  emailVerified?: boolean;
}

export interface OAuthResult {
  user: Omit<User, 'password_hash'>;
  tokens: TokenPair;
  isNewUser: boolean;
}

// Google OAuth Client
const googleClient = config.oauth.google.clientId
  ? new OAuth2Client(config.oauth.google.clientId)
  : null;

class OAuthService {
  /**
   * Verify and authenticate with Google OAuth
   */
  async verifyGoogleToken(idToken: string, deviceId?: string): Promise<OAuthResult> {
    if (!googleClient || !config.oauth.google.clientId) {
      throw new ValidationError('Google OAuth is not configured');
    }

    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: config.oauth.google.clientId,
      });

      const payload = ticket.getPayload();
      if (!payload) {
        throw new AuthenticationError('Invalid Google token');
      }

      const userData: OAuthUserData = {
        provider: 'google',
        providerId: payload.sub,
        email: payload.email,
        firstName: payload.given_name,
        lastName: payload.family_name,
        profilePhotoUrl: payload.picture,
        emailVerified: payload.email_verified,
      };

      logger.info('Google OAuth verified', { email: userData.email });

      return this.findOrCreateOAuthUser(userData, deviceId);
    } catch (error: any) {
      logger.error('Google OAuth verification failed', { error: error.message });
      throw new AuthenticationError('Invalid or expired Google token');
    }
  }

  /**
   * Verify and authenticate with Apple OAuth
   * Now with complete signature verification using Apple's public keys
   */
  async verifyAppleToken(idToken: string, deviceId?: string): Promise<OAuthResult> {
    if (!config.oauth.apple.clientId) {
      throw new ValidationError('Apple OAuth is not configured');
    }

    try {
      // Verify the Apple ID token with complete signature validation
      const payload = await verifyAppleIdToken(idToken, config.oauth.apple.clientId, {
        requireEmail: false, // Apple may not always provide email
        maxTokenAge: 300, // 5 minutes
        allowExpiredKeys: true, // Allow using cached keys if fetch fails
      });

      // Extract user data from verified token
      const userData: OAuthUserData = {
        provider: 'apple',
        providerId: payload.sub,
        email: payload.email,
        emailVerified: normalizeEmailVerified(payload.email_verified),
      };

      // Log additional Apple-specific information
      logger.info('Apple OAuth verified', {
        sub: payload.sub,
        email: payload.email,
        emailVerified: userData.emailVerified,
        isPrivateEmail: normalizeIsPrivateEmail(payload.is_private_email),
        realUserStatus: payload.real_user_status,
      });

      return this.findOrCreateOAuthUser(userData, deviceId);
    } catch (error: any) {
      logger.error('Apple OAuth verification failed', { error: error.message });
      if (error instanceof AuthenticationError) throw error;
      throw new AuthenticationError('Invalid or expired Apple token');
    }
  }

  /**
   * Verify and authenticate with Facebook OAuth
   */
  async verifyFacebookToken(accessToken: string, deviceId?: string): Promise<OAuthResult> {
    if (!config.oauth.facebook.appId || !config.oauth.facebook.appSecret) {
      throw new ValidationError('Facebook OAuth is not configured');
    }

    try {
      // Verify the access token with Facebook
      const verifyUrl = `https://graph.facebook.com/debug_token?input_token=${accessToken}&access_token=${config.oauth.facebook.appId}|${config.oauth.facebook.appSecret}`;

      const verifyResponse = await fetch(verifyUrl);
      const verifyData = await verifyResponse.json() as { data?: { is_valid: boolean } };

      if (!verifyData.data?.is_valid) {
        throw new AuthenticationError('Invalid Facebook token');
      }

      // Get user data from Facebook
      const userUrl = `https://graph.facebook.com/me?fields=id,email,first_name,last_name,picture.type(large)&access_token=${accessToken}`;

      const userResponse = await fetch(userUrl);
      const userData = await userResponse.json() as { id?: string; email?: string; first_name?: string; last_name?: string; picture?: { data?: { url?: string } } };

      if (!userData.id) {
        throw new AuthenticationError('Failed to get Facebook user data');
      }

      const oauthUserData: OAuthUserData = {
        provider: 'facebook',
        providerId: userData.id,
        email: userData.email,
        firstName: userData.first_name,
        lastName: userData.last_name,
        profilePhotoUrl: userData.picture?.data?.url,
        emailVerified: !!userData.email, // Facebook only returns verified emails
      };

      logger.info('Facebook OAuth verified', { id: userData.id });

      return this.findOrCreateOAuthUser(oauthUserData, deviceId);
    } catch (error: any) {
      logger.error('Facebook OAuth verification failed', { error: error.message });
      if (error instanceof AuthenticationError) throw error;
      throw new AuthenticationError('Invalid or expired Facebook token');
    }
  }

  /**
   * Generic OAuth verification dispatcher
   */
  async verifyOAuth(
    provider: 'google' | 'apple' | 'facebook',
    token: string,
    deviceId?: string
  ): Promise<OAuthResult> {
    switch (provider) {
      case 'google':
        return this.verifyGoogleToken(token, deviceId);
      case 'apple':
        return this.verifyAppleToken(token, deviceId);
      case 'facebook':
        return this.verifyFacebookToken(token, deviceId);
      default:
        throw new ValidationError(`Unsupported OAuth provider: ${provider}`);
    }
  }

  /**
   * Find or create user from OAuth data
   */
  private async findOrCreateOAuthUser(
    data: OAuthUserData,
    deviceId?: string
  ): Promise<OAuthResult> {
    let user: Omit<User, 'password_hash'>;
    let isNewUser = false;

    // First, check if user exists by OAuth provider ID
    const oauthQuery = `
      SELECT user_id FROM oauth_accounts
      WHERE provider = $1 AND provider_user_id = $2
    `;
    const oauthResult = await postgresClient.query(oauthQuery, [data.provider, data.providerId]);

    if (oauthResult.rows.length > 0) {
      // User exists with this OAuth account
      const userQuery = `
        SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
               profile_photo_url, role, status, preferred_language, timezone,
               created_at, updated_at, last_login_at
        FROM users
        WHERE id = $1 AND deleted_at IS NULL
      `;
      const userResult = await postgresClient.query(userQuery, [oauthResult.rows[0].user_id]);

      if (userResult.rows.length === 0) {
        throw new AuthenticationError('User account not found');
      }

      user = this.mapUserRow(userResult.rows[0]);

      // Update last login
      await postgresClient.query(
        'UPDATE users SET last_login_at = NOW() WHERE id = $1',
        [user.id]
      );

      logger.info('OAuth login successful', { userId: user.id, provider: data.provider });
    } else if (data.email) {
      // Check if user exists by email
      const emailQuery = `
        SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
               profile_photo_url, role, status, preferred_language, timezone,
               created_at, updated_at, last_login_at
        FROM users
        WHERE email = $1 AND deleted_at IS NULL
      `;
      const emailResult = await postgresClient.query(emailQuery, [data.email]);

      if (emailResult.rows.length > 0) {
        // Link OAuth account to existing user
        user = this.mapUserRow(emailResult.rows[0]);

        await this.linkOAuthAccount(user.id, data);

        // Update profile if needed
        await this.updateUserFromOAuth(user.id, data);

        logger.info('OAuth account linked to existing user', { userId: user.id, provider: data.provider });
      } else {
        // Create new user
        user = await this.createUserFromOAuth(data);
        isNewUser = true;

        logger.info('New user created via OAuth', { userId: user.id, provider: data.provider });
      }
    } else {
      // No email provided (rare case for some providers)
      user = await this.createUserFromOAuth(data);
      isNewUser = true;

      logger.info('New user created via OAuth without email', { userId: user.id, provider: data.provider });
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
      loginMethod: `oauth_${data.provider}`,
    }, config.session.sessionTtlSeconds);

    return { user, tokens, isNewUser };
  }

  /**
   * Create new user from OAuth data
   */
  private async createUserFromOAuth(data: OAuthUserData): Promise<Omit<User, 'password_hash'>> {
    const userId = uuidv4();

    // Create user
    const createUserQuery = `
      INSERT INTO users (id, email, email_verified, first_name, last_name, profile_photo_url, role, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, email, phone, phone_verified, email_verified, first_name, last_name,
                profile_photo_url, role, status, preferred_language, timezone, created_at, updated_at
    `;

    const userResult = await postgresClient.query(createUserQuery, [
      userId,
      data.email || null,
      data.emailVerified || false,
      data.firstName || '',
      data.lastName || '',
      data.profilePhotoUrl || null,
      UserRole.RIDER,
      UserStatus.ACTIVE,
    ]);

    // Link OAuth account
    await this.linkOAuthAccount(userId, data);

    return this.mapUserRow(userResult.rows[0]);
  }

  /**
   * Link OAuth account to user
   */
  private async linkOAuthAccount(userId: string, data: OAuthUserData): Promise<void> {
    const query = `
      INSERT INTO oauth_accounts (user_id, provider, provider_user_id, provider_email, created_at)
      VALUES ($1, $2, $3, $4, NOW())
      ON CONFLICT (provider, provider_user_id) DO UPDATE
      SET provider_email = EXCLUDED.provider_email, updated_at = NOW()
    `;

    await postgresClient.query(query, [
      userId,
      data.provider,
      data.providerId,
      data.email || null,
    ]);
  }

  /**
   * Update user profile from OAuth data if fields are empty
   */
  private async updateUserFromOAuth(userId: string, data: OAuthUserData): Promise<void> {
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (data.firstName) {
      updates.push(`first_name = COALESCE(NULLIF(first_name, ''), $${paramIndex})`);
      values.push(data.firstName);
      paramIndex++;
    }

    if (data.lastName) {
      updates.push(`last_name = COALESCE(NULLIF(last_name, ''), $${paramIndex})`);
      values.push(data.lastName);
      paramIndex++;
    }

    if (data.profilePhotoUrl) {
      updates.push(`profile_photo_url = COALESCE(profile_photo_url, $${paramIndex})`);
      values.push(data.profilePhotoUrl);
      paramIndex++;
    }

    if (data.emailVerified && data.email) {
      updates.push(`email_verified = TRUE`);
    }

    if (updates.length > 0) {
      updates.push(`updated_at = NOW()`, `last_login_at = NOW()`);
      values.push(userId);

      const query = `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex}`;
      await postgresClient.query(query, values);
    }
  }

  private mapUserRow(row: any): Omit<User, 'password_hash'> {
    return {
      id: row.id,
      email: row.email,
      phone: row.phone,
      phoneVerified: row.phone_verified || false,
      emailVerified: row.email_verified || false,
      firstName: row.first_name || '',
      lastName: row.last_name || '',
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

  /**
   * Generate authorization code for OAuth flow with PKCE support
   */
  async generateAuthorizationCode(
    userId: string,
    provider: 'google' | 'apple' | 'facebook',
    redirectUri: string,
    codeChallenge?: string,
    codeChallengeMethod?: 'S256' | 'plain'
  ): Promise<string> {
    const code = uuidv4();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Store authorization code in Redis with PKCE parameters
    await sessionOps.setSession(userId, `oauth:code:${code}`, {
      provider,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      expiresAt,
    }, 600); // 10 minutes TTL

    logger.info('Authorization code generated', { userId, provider, code: code.substring(0, 8) + '...' });

    return code;
  }

  /**
   * Exchange authorization code for tokens with PKCE verification
   */
  async exchangeAuthorizationCode(
    code: string,
    redirectUri: string,
    codeVerifier?: string,
    deviceId?: string
  ): Promise<OAuthResult> {
    // Get authorization code data from Redis using direct pattern search
    const pattern = `session:*:oauth:code:${code}`;
    const keys = await redisClient.getClient().keys(pattern);
    
    if (keys.length === 0) {
      throw new AuthenticationError('Invalid or expired authorization code');
    }

    // Extract userId from key pattern "session:userId:oauth:code:..."
    const keyParts = keys[0].split(':');
    const userId = keyParts[1];
    
    // Get the code data
    const sessionData = await sessionOps.getSession(userId, `oauth:code:${code}`);
    
    if (!sessionData) {
      throw new AuthenticationError('Invalid or expired authorization code');
    }

    const codeData = sessionData as any;

    // Verify redirect URI matches
    if (codeData.redirectUri !== redirectUri) {
      throw new ValidationError('Redirect URI mismatch');
    }

    // Verify PKCE if code challenge was provided
    if (codeData.codeChallenge) {
      if (!codeVerifier) {
        throw new ValidationError('Code verifier is required for PKCE flow');
      }

      // Verify code verifier matches code challenge
      const crypto = await import('crypto');
      let computedChallenge: string;

      if (codeData.codeChallengeMethod === 'S256') {
        computedChallenge = crypto
          .createHash('sha256')
          .update(codeVerifier)
          .digest('base64url');
      } else {
        computedChallenge = codeVerifier;
      }

      if (computedChallenge !== codeData.codeChallenge) {
        throw new AuthenticationError('Invalid code verifier');
      }
    }

    // Delete the authorization code (single use)
    await sessionOps.deleteSession(userId, `oauth:code:${code}`);

    // Get user data
    const userQuery = `
      SELECT id, email, phone, phone_verified, email_verified, first_name, last_name,
             profile_photo_url, role, status, preferred_language, timezone,
             created_at, updated_at, last_login_at
      FROM users
      WHERE id = $1 AND deleted_at IS NULL
    `;
    const userResult = await postgresClient.query(userQuery, [userId]);

    if (userResult.rows.length === 0) {
      throw new AuthenticationError('User not found');
    }

    const user = this.mapUserRow(userResult.rows[0]);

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
      loginMethod: `oauth_${codeData.provider}`,
    }, config.session.sessionTtlSeconds);

    logger.info('Authorization code exchanged', { userId, provider: codeData.provider });

    return {
      user,
      tokens,
      isNewUser: false, // Existing user from authorization flow
    };
  }
}

export const oauthService = new OAuthService();
export default oauthService;
