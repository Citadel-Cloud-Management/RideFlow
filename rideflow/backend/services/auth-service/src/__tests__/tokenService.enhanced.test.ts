/**
 * Enhanced Token Service Tests
 * Tests for issuer/audience verification and TTL
 */

import jwt from 'jsonwebtoken';
import { tokenService } from '../services/tokenService';
import { UserRole } from '../types';

describe('TokenService - Enhanced Tests', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing';
    process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-for-testing';
    process.env.JWT_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';
  });

  describe('Token Claims - Issuer and Audience', () => {
    it('should include correct issuer in access token', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const decoded = jwt.decode(token) as any;

      expect(decoded.iss).toBe('rideflow');
    });

    it('should include correct audience in access token', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const decoded = jwt.decode(token) as any;

      expect(decoded.aud).toBe('rideflow-api');
    });

    it('should reject token with invalid issuer', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = jwt.sign(payload, process.env.JWT_SECRET!, {
        expiresIn: '15m',
        issuer: 'fake-issuer',
        audience: 'rideflow-api',
      });

      await expect(tokenService.verifyAccessToken(token)).rejects.toThrow('Invalid token');
    });

    it('should reject token with invalid audience', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = jwt.sign(payload, process.env.JWT_SECRET!, {
        expiresIn: '15m',
        issuer: 'rideflow',
        audience: 'fake-audience',
      });

      await expect(tokenService.verifyAccessToken(token)).rejects.toThrow('Invalid token');
    });

    it('should verify tokens with correct issuer and audience', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const result = await tokenService.verifyAccessToken(token);

      expect(result).toBeDefined();
      expect(result.userId).toBe(payload.userId);
      expect(result.sessionId).toBe(payload.sessionId);
    });
  });

  describe('Token Tampering Detection', () => {
    it('should reject tampered token payload', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const parts = token.split('.');

      // Tamper with the payload (middle part)
      const tamperedPayload = Buffer.from(
        JSON.stringify({ userId: 'attacker-999', sessionId: 'session-123', role: UserRole.ADMIN })
      ).toString('base64url');
      const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

      await expect(tokenService.verifyAccessToken(tamperedToken)).rejects.toThrow();
    });

    it('should reject tampered token signature', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const parts = token.split('.');

      // Tamper with the signature (last part)
      const tamperedToken = `${parts[0]}.${parts[1]}.fakesignature123`;

      await expect(tokenService.verifyAccessToken(tamperedToken)).rejects.toThrow();
    });

    it('should reject completely malformed token', async () => {
      await expect(tokenService.verifyAccessToken('not.a.valid.jwt.token')).rejects.toThrow();
    });
  });

  describe('Refresh Token Type Verification', () => {
    it('should include type:refresh in refresh token', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateRefreshToken(payload);
      const decoded = jwt.decode(token) as any;

      expect(decoded.type).toBe('refresh');
    });

    it('should reject access token when refresh token is expected', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      // Generate an access token
      const accessToken = tokenService.generateAccessToken(payload);

      // Try to verify it as refresh token - should fail because it doesn't have type: 'refresh'
      await expect(tokenService.verifyRefreshToken(accessToken)).rejects.toThrow();
    });
  });

  describe('getRefreshTokenTTL', () => {
    it('should return correct TTL for 7 days', () => {
      process.env.JWT_REFRESH_EXPIRES_IN = '7d';
      const ttl = tokenService.getRefreshTokenTTL();
      expect(ttl).toBe(7 * 24 * 60 * 60); // 7 days in seconds
    });

    it('should return correct TTL for hours', () => {
      process.env.JWT_REFRESH_EXPIRES_IN = '24h';
      const ttl = tokenService.getRefreshTokenTTL();
      expect(ttl).toBe(24 * 60 * 60); // 24 hours in seconds
    });

    it('should return correct TTL for minutes', () => {
      process.env.JWT_REFRESH_EXPIRES_IN = '30m';
      const ttl = tokenService.getRefreshTokenTTL();
      expect(ttl).toBe(30 * 60); // 30 minutes in seconds
    });

    it('should return correct TTL for seconds', () => {
      process.env.JWT_REFRESH_EXPIRES_IN = '300s';
      const ttl = tokenService.getRefreshTokenTTL();
      expect(ttl).toBe(300); // 300 seconds
    });
  });

  describe('Token Expiry Edge Cases', () => {
    it('should reject token that expired 1 second ago', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = jwt.sign(payload, process.env.JWT_SECRET!, {
        expiresIn: '-1s',
        issuer: 'rideflow',
        audience: 'rideflow-api',
      });

      await expect(tokenService.verifyAccessToken(token)).rejects.toThrow('expired');
    });

    it('should accept token that expires in 1 second', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-123',
        role: UserRole.RIDER,
      };

      const token = jwt.sign(payload, process.env.JWT_SECRET!, {
        expiresIn: '1s',
        issuer: 'rideflow',
        audience: 'rideflow-api',
      });

      const result = await tokenService.verifyAccessToken(token);
      expect(result).toBeDefined();
      expect(result.userId).toBe(payload.userId);
    });
  });

  describe('Token Payload Completeness', () => {
    it('should include all required claims in token', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-456',
        role: UserRole.DRIVER,
        deviceId: 'device-789',
      };

      const tokens = await tokenService.generateTokenPair(payload);
      const decoded = jwt.decode(tokens.accessToken) as any;

      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.sessionId).toBe(payload.sessionId);
      expect(decoded.role).toBe(payload.role);
      expect(decoded.deviceId).toBe(payload.deviceId);
      expect(decoded.iat).toBeDefined();
      expect(decoded.exp).toBeDefined();
      expect(decoded.iss).toBe('rideflow');
      expect(decoded.aud).toBe('rideflow-api');
    });

    it('should handle optional deviceId', async () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-456',
        role: UserRole.RIDER,
      };

      const tokens = await tokenService.generateTokenPair(payload);
      const decoded = jwt.decode(tokens.accessToken) as any;

      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.sessionId).toBe(payload.sessionId);
      expect(decoded.role).toBe(payload.role);
      expect(decoded.deviceId).toBeUndefined();
    });
  });

  describe('Different User Roles', () => {
    it('should generate token for RIDER role', async () => {
      const payload = {
        userId: 'user-1',
        sessionId: 'session-1',
        role: UserRole.RIDER,
      };

      const token = tokenService.generateAccessToken(payload);
      const result = await tokenService.verifyAccessToken(token);

      expect(result.role).toBe(UserRole.RIDER);
    });

    it('should generate token for DRIVER role', async () => {
      const payload = {
        userId: 'user-2',
        sessionId: 'session-2',
        role: UserRole.DRIVER,
      };

      const token = tokenService.generateAccessToken(payload);
      const result = await tokenService.verifyAccessToken(token);

      expect(result.role).toBe(UserRole.DRIVER);
    });

    it('should generate token for ADMIN role', async () => {
      const payload = {
        userId: 'user-3',
        sessionId: 'session-3',
        role: UserRole.ADMIN,
      };

      const token = tokenService.generateAccessToken(payload);
      const result = await tokenService.verifyAccessToken(token);

      expect(result.role).toBe(UserRole.ADMIN);
    });
  });
});
