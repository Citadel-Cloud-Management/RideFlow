import jwt from 'jsonwebtoken';
import { TokenService } from '../services/tokenService';

// Mock environment variables
const JWT_SECRET = 'test-jwt-secret-key-for-testing';
const JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-for-testing';

describe('TokenService', () => {
  let tokenService: TokenService;

  beforeEach(() => {
    tokenService = new TokenService();
    process.env.JWT_SECRET = JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = JWT_REFRESH_SECRET;
    process.env.JWT_ACCESS_EXPIRY = '15m';
    process.env.JWT_REFRESH_EXPIRY = '7d';
  });

  describe('generateAccessToken', () => {
    it('should generate a valid access token', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      const token = tokenService.generateAccessToken(payload);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT format
    });

    it('should include correct payload in token', () => {
      const payload = {
        userId: 'user-456',
        email: 'driver@example.com',
        role: 'driver',
      };

      const token = tokenService.generateAccessToken(payload);
      const decoded = jwt.verify(token, JWT_SECRET) as any;

      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.email).toBe(payload.email);
      expect(decoded.role).toBe(payload.role);
    });

    it('should set correct expiry time', () => {
      const payload = {
        userId: 'user-789',
        email: 'admin@example.com',
        role: 'admin',
      };

      const token = tokenService.generateAccessToken(payload);
      const decoded = jwt.verify(token, JWT_SECRET) as any;

      expect(decoded.exp).toBeDefined();
      expect(decoded.iat).toBeDefined();
      // Token should expire in the future
      expect(decoded.exp).toBeGreaterThan(decoded.iat);
    });
  });

  describe('generateRefreshToken', () => {
    it('should generate a valid refresh token', () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-abc',
      };

      const token = tokenService.generateRefreshToken(payload);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3);
    });

    it('should include correct payload in refresh token', () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-xyz',
      };

      const token = tokenService.generateRefreshToken(payload);
      const decoded = jwt.verify(token, JWT_REFRESH_SECRET) as any;

      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.sessionId).toBe(payload.sessionId);
    });
  });

  describe('generateTokenPair', () => {
    it('should generate both access and refresh tokens', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
        sessionId: 'session-123',
      };

      const tokens = tokenService.generateTokenPair(payload);

      expect(tokens.accessToken).toBeDefined();
      expect(tokens.refreshToken).toBeDefined();
      expect(tokens.accessToken).not.toBe(tokens.refreshToken);
    });

    it('should return tokens with correct expiry info', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
        sessionId: 'session-123',
      };

      const tokens = tokenService.generateTokenPair(payload);

      expect(tokens.expiresIn).toBeDefined();
      expect(typeof tokens.expiresIn).toBe('number');
    });
  });

  describe('verifyAccessToken', () => {
    it('should verify a valid access token', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      const token = tokenService.generateAccessToken(payload);
      const result = tokenService.verifyAccessToken(token);

      expect(result.valid).toBe(true);
      expect(result.payload?.userId).toBe(payload.userId);
    });

    it('should reject an invalid access token', () => {
      const result = tokenService.verifyAccessToken('invalid-token');

      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject an expired access token', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      // Create an already expired token
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '-1s' });
      const result = tokenService.verifyAccessToken(token);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should reject a token signed with wrong secret', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      const token = jwt.sign(payload, 'wrong-secret', { expiresIn: '15m' });
      const result = tokenService.verifyAccessToken(token);

      expect(result.valid).toBe(false);
    });
  });

  describe('verifyRefreshToken', () => {
    it('should verify a valid refresh token', () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-abc',
      };

      const token = tokenService.generateRefreshToken(payload);
      const result = tokenService.verifyRefreshToken(token);

      expect(result.valid).toBe(true);
      expect(result.payload?.userId).toBe(payload.userId);
      expect(result.payload?.sessionId).toBe(payload.sessionId);
    });

    it('should reject an invalid refresh token', () => {
      const result = tokenService.verifyRefreshToken('invalid-token');

      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject an expired refresh token', () => {
      const payload = {
        userId: 'user-123',
        sessionId: 'session-abc',
      };

      const token = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '-1s' });
      const result = tokenService.verifyRefreshToken(token);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('expired');
    });
  });

  describe('decodeToken', () => {
    it('should decode a token without verification', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      const token = tokenService.generateAccessToken(payload);
      const decoded = tokenService.decodeToken(token);

      expect(decoded).toBeDefined();
      expect(decoded?.userId).toBe(payload.userId);
    });

    it('should return null for invalid token format', () => {
      const decoded = tokenService.decodeToken('not-a-valid-jwt');

      expect(decoded).toBeNull();
    });
  });
});
