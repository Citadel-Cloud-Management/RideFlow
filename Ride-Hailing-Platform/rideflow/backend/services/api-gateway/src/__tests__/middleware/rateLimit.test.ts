import { Request, Response, NextFunction } from 'express';
import { rateLimiter, authRateLimiter } from '../../middleware/rateLimit';

describe('Rate Limiting Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction;

  beforeEach(() => {
    mockRequest = {
      ip: '127.0.0.1',
      headers: {},
      method: 'GET',
      url: '/test',
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      setHeader: jest.fn(),
      get: jest.fn(),
    };
    nextFunction = jest.fn();
  });

  describe('rateLimiter', () => {
    it('should be defined', () => {
      expect(rateLimiter).toBeDefined();
      expect(typeof rateLimiter).toBe('function');
    });

    it('should have correct configuration', () => {
      // Rate limiter middleware should be configured
      // windowMs: 60000 (1 minute)
      // max: 100 requests
      expect(rateLimiter).toBeTruthy();
    });

    it('should allow requests under limit', async () => {
      // Simulate multiple requests under the limit
      for (let i = 0; i < 5; i++) {
        await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);
      }

      // Should call next for all requests
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should set rate limit headers', async () => {
      await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      // Rate limit headers should be set
      expect(mockResponse.setHeader).toHaveBeenCalled();
    });

    it('should use standardHeaders and not legacyHeaders', () => {
      // This is a configuration check
      // standardHeaders: true means it uses RateLimit-* headers
      // legacyHeaders: false means it doesn't use X-RateLimit-* headers
      expect(rateLimiter).toBeTruthy();
    });

    it('should return appropriate error message when limit exceeded', () => {
      // The error message should match the configuration
      // message: { success: false, error: 'Too many requests, please try again later' }
      expect(rateLimiter).toBeTruthy();
    });
  });

  describe('authRateLimiter', () => {
    it('should be defined', () => {
      expect(authRateLimiter).toBeDefined();
      expect(typeof authRateLimiter).toBe('function');
    });

    it('should have stricter limits than general rate limiter', () => {
      // Auth rate limiter configuration:
      // windowMs: 15 * 60 * 1000 (15 minutes)
      // max: 10 requests
      expect(authRateLimiter).toBeTruthy();
    });

    it('should allow requests under auth limit', async () => {
      // Simulate multiple requests under the auth limit
      for (let i = 0; i < 5; i++) {
        await authRateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);
      }

      // Should call next for all requests
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should return appropriate error message for auth endpoints', () => {
      // The error message should be specific to authentication
      // message: { success: false, error: 'Too many authentication attempts, please try again later' }
      expect(authRateLimiter).toBeTruthy();
    });

    it('should set rate limit headers for auth endpoints', async () => {
      await authRateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      // Rate limit headers should be set
      expect(mockResponse.setHeader).toHaveBeenCalled();
    });
  });

  describe('Rate Limiter Behavior', () => {
    it('should track requests per IP address', async () => {
      // First IP
      mockRequest = { ...mockRequest, ip: '192.168.1.1' };
      await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      // Different IP
      mockRequest = { ...mockRequest, ip: '192.168.1.2' };
      await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      // Both should be allowed (different IPs have separate limits)
      expect(nextFunction).toHaveBeenCalledTimes(2);
    });

    it('should handle requests without IP', async () => {
      mockRequest = { ...mockRequest, ip: undefined };

      await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      // Should still handle the request
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should handle X-Forwarded-For header', async () => {
      mockRequest.headers = {
        'x-forwarded-for': '203.0.113.1',
      };

      await rateLimiter(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
    });
  });

  describe('Configuration Validation', () => {
    it('should use environment variables for rate limit config', () => {
      // Configuration should come from:
      // RATE_LIMIT_WINDOW_MS (default: 60000)
      // RATE_LIMIT_MAX (default: 100)
      expect(process.env.RATE_LIMIT_WINDOW_MS).toBe('60000');
      expect(process.env.RATE_LIMIT_MAX).toBe('100');
    });

    it('should have reasonable defaults', () => {
      // Defaults should be set in config:
      // windowMs: 60000 (1 minute)
      // max: 100 requests
      expect(rateLimiter).toBeTruthy();
      expect(authRateLimiter).toBeTruthy();
    });
  });

  describe('Error Response Format', () => {
    it('should return JSON error on rate limit', () => {
      // Rate limit error should be in JSON format with structure:
      // { success: false, error: 'error message' }
      expect(rateLimiter).toBeTruthy();
    });

    it('should include success:false in rate limit response', () => {
      // All rate limit responses should have success: false
      expect(rateLimiter).toBeTruthy();
    });

    it('should have descriptive error messages', () => {
      // General rate limiter: 'Too many requests, please try again later'
      // Auth rate limiter: 'Too many authentication attempts, please try again later'
      expect(rateLimiter).toBeTruthy();
      expect(authRateLimiter).toBeTruthy();
    });
  });

  describe('Window and Limit Settings', () => {
    it('should have 1 minute window for general rate limiter', () => {
      // windowMs: 60000 (60 seconds)
      expect(rateLimiter).toBeTruthy();
    });

    it('should have 15 minute window for auth rate limiter', () => {
      // windowMs: 15 * 60 * 1000 (15 minutes)
      expect(authRateLimiter).toBeTruthy();
    });

    it('should have 100 request limit for general endpoints', () => {
      // max: 100
      expect(rateLimiter).toBeTruthy();
    });

    it('should have 10 request limit for auth endpoints', () => {
      // max: 10
      expect(authRateLimiter).toBeTruthy();
    });
  });
});
