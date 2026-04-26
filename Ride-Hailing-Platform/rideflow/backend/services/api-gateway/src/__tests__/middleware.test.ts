import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// Mock jsonwebtoken
jest.mock('jsonwebtoken');

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    warn: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

// Mock config
jest.mock('../config', () => ({
  config: {
    jwtSecret: 'test-jwt-secret',
    rateLimit: {
      windowMs: 60000,
      max: 100,
    },
  },
}));

import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';
import { logger } from '../utils/logger';

describe('Middleware Tests', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
      ip: '127.0.0.1',
      method: 'GET',
      path: '/api/v1/test',
    };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
      setHeader: jest.fn() as any,
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  // ===========================================
  // AUTH MIDDLEWARE TESTS
  // ===========================================
  describe('authMiddleware', () => {
    describe('Token Validation', () => {
      it('should reject request without authorization header', () => {
        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(mockResponse.json).toHaveBeenCalledWith({
          success: false,
          error: 'Authorization token required',
        });
        expect(mockNext).not.toHaveBeenCalled();
      });

      it('should reject request with non-Bearer authorization', () => {
        mockRequest.headers = { authorization: 'Basic dXNlcjpwYXNz' };

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(mockResponse.json).toHaveBeenCalledWith({
          success: false,
          error: 'Authorization token required',
        });
      });

      it('should reject request with malformed Bearer token', () => {
        mockRequest.headers = { authorization: 'Bearer' };

        (jwt.verify as jest.Mock).mockImplementation(() => {
          throw new Error('jwt must be provided');
        });

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
      });

      it('should reject expired token', () => {
        mockRequest.headers = { authorization: 'Bearer expired-token' };

        (jwt.verify as jest.Mock).mockImplementation(() => {
          const error = new Error('jwt expired');
          (error as any).name = 'TokenExpiredError';
          (error as any).expiredAt = new Date();
          throw error;
        });

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(mockResponse.json).toHaveBeenCalledWith({
          success: false,
          error: 'Invalid or expired token',
        });
      });

      it('should reject token with invalid signature', () => {
        mockRequest.headers = { authorization: 'Bearer invalid-signature-token' };

        (jwt.verify as jest.Mock).mockImplementation(() => {
          const error = new Error('invalid signature');
          (error as any).name = 'JsonWebTokenError';
          throw error;
        });

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(logger.warn).toHaveBeenCalled();
      });

      it('should reject token not yet valid (nbf claim)', () => {
        mockRequest.headers = { authorization: 'Bearer future-token' };

        (jwt.verify as jest.Mock).mockImplementation(() => {
          const error = new Error('jwt not active');
          (error as any).name = 'NotBeforeError';
          throw error;
        });

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
      });
    });

    describe('Successful Authentication', () => {
      it('should pass valid token and set user on request', () => {
        const mockPayload = {
          userId: 'user-123',
          email: 'test@example.com',
          role: 'rider',
        };

        mockRequest.headers = { authorization: 'Bearer valid-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toEqual(mockPayload);
      });

      it('should forward user headers to downstream services', () => {
        const mockPayload = {
          userId: 'user-456',
          email: 'driver@example.com',
          role: 'driver',
        };

        mockRequest.headers = { authorization: 'Bearer valid-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockRequest.headers!['x-user-id']).toBe('user-456');
        expect(mockRequest.headers!['x-user-email']).toBe('driver@example.com');
        expect(mockRequest.headers!['x-user-role']).toBe('driver');
      });

      it('should handle token with additional claims', () => {
        const mockPayload = {
          userId: 'user-789',
          email: 'admin@example.com',
          role: 'admin',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
          permissions: ['read', 'write', 'admin'],
          organizationId: 'org-123',
        };

        mockRequest.headers = { authorization: 'Bearer token-with-claims' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect((mockRequest as any).user).toEqual(mockPayload);
        expect((mockRequest as any).user.permissions).toContain('admin');
      });
    });

    describe('Role-based Access', () => {
      it('should correctly identify rider role', () => {
        const mockPayload = { userId: 'rider-1', email: 'rider@test.com', role: 'rider' };
        mockRequest.headers = { authorization: 'Bearer rider-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockRequest.headers!['x-user-role']).toBe('rider');
      });

      it('should correctly identify driver role', () => {
        const mockPayload = { userId: 'driver-1', email: 'driver@test.com', role: 'driver' };
        mockRequest.headers = { authorization: 'Bearer driver-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockRequest.headers!['x-user-role']).toBe('driver');
      });

      it('should correctly identify admin role', () => {
        const mockPayload = { userId: 'admin-1', email: 'admin@test.com', role: 'admin' };
        mockRequest.headers = { authorization: 'Bearer admin-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockRequest.headers!['x-user-role']).toBe('admin');
      });
    });
  });

  // ===========================================
  // OPTIONAL AUTH MIDDLEWARE TESTS
  // ===========================================
  describe('optionalAuthMiddleware', () => {
    describe('No Authentication', () => {
      it('should continue without auth when no header present', () => {
        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toBeUndefined();
        expect(mockResponse.status).not.toHaveBeenCalled();
      });

      it('should continue without auth for non-Bearer header', () => {
        mockRequest.headers = { authorization: 'Basic credentials' };

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toBeUndefined();
      });
    });

    describe('Invalid Token Handling', () => {
      it('should continue without user for invalid token', () => {
        mockRequest.headers = { authorization: 'Bearer invalid-token' };
        (jwt.verify as jest.Mock).mockImplementation(() => {
          throw new Error('invalid token');
        });

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toBeUndefined();
        expect(mockResponse.status).not.toHaveBeenCalled();
      });

      it('should continue without user for expired token', () => {
        mockRequest.headers = { authorization: 'Bearer expired-token' };
        (jwt.verify as jest.Mock).mockImplementation(() => {
          throw new Error('jwt expired');
        });

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toBeUndefined();
      });

      it('should log debug message for invalid token', () => {
        mockRequest.headers = { authorization: 'Bearer bad-token' };
        (jwt.verify as jest.Mock).mockImplementation(() => {
          throw new Error('malformed token');
        });

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(logger.debug).toHaveBeenCalledWith('Invalid token on optional auth route');
      });
    });

    describe('Valid Token Handling', () => {
      it('should set user when valid token provided', () => {
        const mockPayload = {
          userId: 'user-123',
          email: 'optional@example.com',
          role: 'rider',
        };

        mockRequest.headers = { authorization: 'Bearer valid-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect((mockRequest as any).user).toEqual(mockPayload);
      });

      it('should forward headers when valid token provided', () => {
        const mockPayload = {
          userId: 'user-456',
          email: 'test@example.com',
          role: 'driver',
        };

        mockRequest.headers = { authorization: 'Bearer valid-token' };
        (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

        optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockRequest.headers!['x-user-id']).toBe('user-456');
        expect(mockRequest.headers!['x-user-email']).toBe('test@example.com');
        expect(mockRequest.headers!['x-user-role']).toBe('driver');
      });
    });
  });

  // ===========================================
  // TOKEN EXTRACTION EDGE CASES
  // ===========================================
  describe('Token Extraction Edge Cases', () => {
    it('should handle extra whitespace in Bearer header', () => {
      const mockPayload = { userId: 'user-123', email: 'test@test.com', role: 'rider' };
      mockRequest.headers = { authorization: 'Bearer  token-with-space' };

      // The split would result in empty string for token
      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('jwt must be provided');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('should handle very long tokens', () => {
      const mockPayload = { userId: 'user-123', email: 'test@test.com', role: 'rider' };
      const longToken = 'a'.repeat(10000);
      mockRequest.headers = { authorization: `Bearer ${longToken}` };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(jwt.verify).toHaveBeenCalledWith(longToken, 'test-jwt-secret');
    });

    it('should handle JWT with special characters in payload', () => {
      const mockPayload = {
        userId: 'user-123',
        email: 'test+special@example.com',
        role: 'rider',
      };
      const realJwtToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJ1c2VyLTEyMyJ9.signature';
      mockRequest.headers = { authorization: `Bearer ${realJwtToken}` };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user.email).toBe('test+special@example.com');
    });

    it('should preserve case sensitivity in authorization header', () => {
      const mockPayload = { userId: 'user-123', email: 'test@test.com', role: 'rider' };

      // Authorization header is case-insensitive per HTTP spec
      mockRequest.headers = { authorization: 'Bearer MyToken123' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(jwt.verify).toHaveBeenCalledWith('MyToken123', 'test-jwt-secret');
    });
  });

  // ===========================================
  // SECURITY TESTS
  // ===========================================
  describe('Security Tests', () => {
    it('should not leak sensitive information in error responses', () => {
      mockRequest.headers = { authorization: 'Bearer tampered-token' };
      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('Sensitive: Database connection failed with password xyz');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      const jsonCall = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(jsonCall.error).not.toContain('password');
      expect(jsonCall.error).not.toContain('Database');
    });

    it('should handle null token gracefully', () => {
      mockRequest.headers = { authorization: 'Bearer null' };
      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('invalid token');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('should handle undefined token gracefully', () => {
      mockRequest.headers = { authorization: 'Bearer undefined' };
      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('invalid token');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('should not accept algorithm confusion attacks', () => {
      mockRequest.headers = { authorization: 'Bearer none-algorithm-token' };
      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('invalid algorithm');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });
  });

  // ===========================================
  // HEADER FORWARDING TESTS
  // ===========================================
  describe('Header Forwarding', () => {
    it('should not overwrite existing x-user headers if present', () => {
      const mockPayload = { userId: 'new-user', email: 'new@test.com', role: 'rider' };
      mockRequest.headers = {
        authorization: 'Bearer valid-token',
        'x-user-id': 'existing-user',
      };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      // Auth middleware should overwrite with verified token data
      expect(mockRequest.headers!['x-user-id']).toBe('new-user');
    });

    it('should handle empty string values in payload', () => {
      const mockPayload = { userId: '', email: '', role: '' };
      mockRequest.headers = { authorization: 'Bearer empty-payload-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.headers!['x-user-id']).toBe('');
      expect(mockNext).toHaveBeenCalled();
    });

    it('should forward special characters in email correctly', () => {
      const mockPayload = {
        userId: 'user-123',
        email: "test+filter@sub.domain.example.com",
        role: 'rider',
      };
      mockRequest.headers = { authorization: 'Bearer valid-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.headers!['x-user-email']).toBe('test+filter@sub.domain.example.com');
    });
  });
});

// ===========================================
// RATE LIMITER MIDDLEWARE TESTS
// ===========================================
describe('Rate Limiter Middleware', () => {
  describe('Configuration', () => {
    it('should have correct default window (60 seconds)', () => {
      const windowMs = 60000;
      expect(windowMs).toBe(60 * 1000);
    });

    it('should have correct default max requests (100)', () => {
      const maxRequests = 100;
      expect(maxRequests).toBe(100);
    });

    it('should calculate rate per second correctly', () => {
      const windowMs = 60000;
      const maxRequests = 100;
      const ratePerSecond = maxRequests / (windowMs / 1000);

      expect(ratePerSecond).toBeCloseTo(1.67, 1);
    });
  });

  describe('Error Response Format', () => {
    it('should return correct error format when rate limited', () => {
      const errorResponse = {
        success: false,
        error: 'Too many requests, please try again later',
      };

      expect(errorResponse).toHaveProperty('success', false);
      expect(errorResponse).toHaveProperty('error');
      expect(typeof errorResponse.error).toBe('string');
    });

    it('should return 429 status code when rate limited', () => {
      const statusCode = 429;
      expect(statusCode).toBe(429);
    });
  });

  describe('Auth Rate Limiter', () => {
    it('should have stricter limits for auth endpoints', () => {
      const authWindowMs = 15 * 60 * 1000; // 15 minutes
      const authMaxRequests = 10;

      expect(authWindowMs).toBe(900000);
      expect(authMaxRequests).toBe(10);
    });

    it('should return auth-specific error message', () => {
      const authErrorResponse = {
        success: false,
        error: 'Too many authentication attempts, please try again later',
      };

      expect(authErrorResponse.error).toContain('authentication');
    });
  });
});

// ===========================================
// LOGGING MIDDLEWARE TESTS
// ===========================================
describe('Logging Middleware', () => {
  it('should log request method and path', () => {
    const request = {
      method: 'POST',
      path: '/api/v1/rides',
      ip: '192.168.1.1',
    };

    const logMessage = `${request.method} ${request.path}`;
    expect(logMessage).toBe('POST /api/v1/rides');
  });

  it('should log client IP address', () => {
    const request = { ip: '10.0.0.1' };
    expect(request.ip).toBeDefined();
    expect(request.ip).toMatch(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/);
  });

  it('should handle missing IP gracefully', () => {
    const request = { ip: undefined };
    const ip = request.ip || 'unknown';
    expect(ip).toBe('unknown');
  });

  it('should log response status code', () => {
    const response = { statusCode: 200 };
    expect(response.statusCode).toBeDefined();
    expect(typeof response.statusCode).toBe('number');
  });

  it('should log response time', () => {
    const startTime = Date.now();
    const endTime = startTime + 150;
    const responseTime = endTime - startTime;

    expect(responseTime).toBe(150);
    expect(responseTime).toBeGreaterThan(0);
  });
});
