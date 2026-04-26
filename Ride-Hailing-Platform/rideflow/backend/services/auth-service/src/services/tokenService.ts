/**
 * Token Service
 * Handles JWT token generation and verification
 */

import jwt, { SignOptions, JwtPayload } from 'jsonwebtoken';
import { config } from '../config';
import { JWTPayload, TokenPair, UserRole } from '../types';
import { AuthenticationError } from '../middleware/errorHandler';

interface TokenPayloadInput {
  userId: string;
  sessionId: string;
  role: UserRole;
  deviceId?: string;
}

class TokenService {
  /**
   * Generate access and refresh tokens
   */
  async generateTokenPair(payload: TokenPayloadInput): Promise<TokenPair> {
    const accessToken = this.generateAccessToken(payload);
    const refreshToken = this.generateRefreshToken(payload);

    // Parse expiry for response
    const expiresIn = this.parseExpiryToSeconds(config.jwt.accessExpiresIn);

    return {
      accessToken,
      refreshToken,
      expiresIn,
    };
  }

  /**
   * Generate access token (short-lived)
   */
  generateAccessToken(payload: TokenPayloadInput): string {
    const jwtPayload: Partial<JWTPayload> = {
      userId: payload.userId,
      sessionId: payload.sessionId,
      role: payload.role,
      deviceId: payload.deviceId,
    };

    // Convert string expiry to seconds for jwt.sign
    const expiresInSeconds = this.parseExpiryToSeconds(config.jwt.accessExpiresIn);

    return jwt.sign(jwtPayload, config.jwt.accessSecret, {
      expiresIn: expiresInSeconds,
      issuer: 'rideflow',
      audience: 'rideflow-api',
    });
  }

  /**
   * Generate refresh token (long-lived)
   */
  generateRefreshToken(payload: TokenPayloadInput): string {
    const jwtPayload = {
      userId: payload.userId,
      sessionId: payload.sessionId,
      role: payload.role,
      deviceId: payload.deviceId,
      type: 'refresh',
    };

    // Convert string expiry to seconds for jwt.sign
    const expiresInSeconds = this.parseExpiryToSeconds(config.jwt.refreshExpiresIn);

    return jwt.sign(jwtPayload, config.jwt.refreshSecret, {
      expiresIn: expiresInSeconds,
      issuer: 'rideflow',
      audience: 'rideflow-api',
    });
  }

  /**
   * Verify access token
   */
  async verifyAccessToken(token: string): Promise<JWTPayload> {
    try {
      const decoded = jwt.verify(token, config.jwt.accessSecret, {
        issuer: 'rideflow',
        audience: 'rideflow-api',
      }) as JwtPayload & JWTPayload;

      return {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
        role: decoded.role,
        deviceId: decoded.deviceId,
        iat: decoded.iat!,
        exp: decoded.exp!,
      };
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AuthenticationError('Token expired');
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new AuthenticationError('Invalid token');
      }
      throw error;
    }
  }

  /**
   * Verify refresh token
   */
  async verifyRefreshToken(token: string): Promise<JWTPayload> {
    try {
      const decoded = jwt.verify(token, config.jwt.refreshSecret, {
        issuer: 'rideflow',
        audience: 'rideflow-api',
      }) as JwtPayload & JWTPayload & { type?: string };

      // Ensure it's a refresh token
      if (decoded.type !== 'refresh') {
        throw new AuthenticationError('Invalid refresh token');
      }

      return {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
        role: decoded.role,
        deviceId: decoded.deviceId,
        iat: decoded.iat!,
        exp: decoded.exp!,
      };
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AuthenticationError('Refresh token expired');
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new AuthenticationError('Invalid refresh token');
      }
      throw error;
    }
  }

  /**
   * Decode token without verification (for inspection)
   */
  decodeToken(token: string): JWTPayload | null {
    try {
      const decoded = jwt.decode(token) as JWTPayload | null;
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Get refresh token TTL in seconds
   */
  getRefreshTokenTTL(): number {
    return this.parseExpiryToSeconds(config.jwt.refreshExpiresIn);
  }

  /**
   * Parse expiry string to seconds
   */
  private parseExpiryToSeconds(expiry: string): number {
    const match = expiry.match(/^(\d+)([smhd])$/);
    if (!match) {
      return 900; // Default 15 minutes
    }

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 60 * 60;
      case 'd':
        return value * 24 * 60 * 60;
      default:
        return 900;
    }
  }
}

export const tokenService = new TokenService();
export default tokenService;
