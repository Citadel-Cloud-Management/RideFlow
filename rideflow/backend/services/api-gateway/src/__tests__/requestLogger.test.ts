/**
 * Request Logger Middleware Tests
 * Tests for request logging, correlation IDs, and performance timing
 */

import { jest } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock uuid
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

import { logger } from '../utils/logger';
import {
  requestLogger,
  correlationIdMiddleware,
  performanceTimingMiddleware,
} from '../middleware/requestLogger';

describe('Request Logger Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;
  let originalEnd: any;

  beforeEach(() => {
    jest.clearAllMocks();

    originalEnd = jest.fn(function(this: any, chunk?: any, encoding?: any, callback?: any) {
      if (callback) callback();
      return this;
    });

    mockRequest = {
      method: 'GET',
      path: '/api/v1/users/123',
      query: { page: '1' },
      headers: {
        'user-agent': 'test-agent',
        referer: 'http://localhost:3000',
      },
      body: {},
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' } as any,
      get: jest.fn((header: string) => {
        const headers: Record<string, string> = {
          'user-agent': 'test-agent',
          'referer': 'http://localhost:3000',
          'x-correlation-id': '',
          'x-request-id': '',
        };
        return headers[header.toLowerCase()] || '';
      }),
    };

    mockResponse = {
      statusCode: 200,
      set: jest.fn(),
      get: jest.fn(),
      end: originalEnd,
      json: jest.fn().mockReturnThis(),
    };

    mockNext = jest.fn();
  });

  describe('requestLogger', () => {
    it('should generate a correlation ID if not provided', () => {
      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect((mockRequest as any).correlationId).toBe('mock-uuid-1234');
      expect(mockResponse.set).toHaveBeenCalledWith('X-Correlation-ID', 'mock-uuid-1234');
    });

    it('should use existing x-correlation-id header', () => {
      mockRequest.get = jest.fn((header: string) => {
        if (header === 'x-correlation-id') return 'existing-correlation-id';
        return '';
      });

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect((mockRequest as any).correlationId).toBe('existing-correlation-id');
    });

    it('should use x-request-id header as fallback', () => {
      mockRequest.get = jest.fn((header: string) => {
        if (header === 'x-request-id') return 'existing-request-id';
        return '';
      });

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect((mockRequest as any).correlationId).toBe('existing-request-id');
    });

    it('should log incoming request', () => {
      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          correlationId: expect.any(String),
          method: 'GET',
          path: '/api/v1/users/123',
        })
      );
    });

    it('should log outgoing response when res.end is called', () => {
      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      // Simulate response end
      mockResponse.end?.call(mockResponse);

      expect(logger.info).toHaveBeenCalledWith(
        'Outgoing response',
        expect.objectContaining({
          correlationId: expect.any(String),
          statusCode: 200,
          duration: expect.any(Number),
        })
      );
    });

    it('should log warning for 4xx responses', () => {
      mockResponse.statusCode = 404;

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);
      mockResponse.end?.call(mockResponse);

      expect(logger.warn).toHaveBeenCalledWith(
        'Outgoing response',
        expect.objectContaining({
          statusCode: 404,
        })
      );
    });

    it('should log error for 5xx responses', () => {
      mockResponse.statusCode = 500;

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);
      mockResponse.end?.call(mockResponse);

      expect(logger.error).toHaveBeenCalledWith(
        'Outgoing response',
        expect.objectContaining({
          statusCode: 500,
        })
      );
    });

    it('should call next()', () => {
      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should sanitize sensitive data from body', () => {
      mockRequest.body = {
        username: 'testuser',
        password: 'secret123',
        apiKey: 'key123',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          body: expect.objectContaining({
            username: 'testuser',
            password: '[REDACTED]',
            apiKey: '[REDACTED]',
          }),
        })
      );
    });

    it('should sanitize authorization header', () => {
      mockRequest.headers = {
        authorization: 'Bearer token123',
        'content-type': 'application/json',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          headers: expect.objectContaining({
            authorization: '[REDACTED]',
          }),
        })
      );
    });

    it('should log slow requests warning', (done) => {
      // Mock a slow request by modifying Date.now
      const originalDateNow = Date.now;
      let callCount = 0;
      Date.now = jest.fn(() => {
        callCount++;
        // Return initial time on first call, then 6 seconds later
        return callCount === 1 ? 1000000 : 1006000;
      });

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);
      mockResponse.end?.call(mockResponse);

      // Check if slow request warning was logged
      setTimeout(() => {
        expect(logger.warn).toHaveBeenCalledWith(
          'Slow request detected',
          expect.objectContaining({
            path: '/api/v1/users/123',
            threshold: 5000,
          })
        );
        Date.now = originalDateNow;
        done();
      }, 10);
    });

    it('should capture response body from res.json', () => {
      const responseData = { success: true, data: { id: 1 } };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      // Simulate json response
      mockResponse.json?.(responseData);
      mockResponse.end?.call(mockResponse);

      expect(logger.info).toHaveBeenCalledWith(
        'Outgoing response',
        expect.objectContaining({
          responseBody: expect.objectContaining({
            success: true,
          }),
        })
      );
    });

    it('should sanitize response body', () => {
      const responseData = {
        user: 'test',
        token: 'sensitive-token',
        access_token: 'access123',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);
      mockResponse.json?.(responseData);
      mockResponse.end?.call(mockResponse);

      expect(logger.info).toHaveBeenCalledWith(
        'Outgoing response',
        expect.objectContaining({
          responseBody: expect.objectContaining({
            user: 'test',
            token: '[REDACTED]',
            access_token: '[REDACTED]',
          }),
        })
      );
    });

    it('should handle empty request body', () => {
      mockRequest.body = {};

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          body: undefined,
        })
      );
    });

    it('should extract user info from request if available', () => {
      (mockRequest as any).user = {
        userId: 'user-123',
        role: 'admin',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          userId: 'user-123',
          role: 'admin',
        })
      );
    });
  });

  describe('correlationIdMiddleware', () => {
    it('should generate correlation ID if not provided', () => {
      correlationIdMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect((mockRequest as any).correlationId).toBe('mock-uuid-1234');
      expect(mockResponse.set).toHaveBeenCalledWith('X-Correlation-ID', 'mock-uuid-1234');
    });

    it('should use existing x-correlation-id header', () => {
      mockRequest.get = jest.fn((header: string) => {
        if (header === 'x-correlation-id') return 'existing-id';
        return '';
      });

      correlationIdMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect((mockRequest as any).correlationId).toBe('existing-id');
    });

    it('should call next()', () => {
      correlationIdMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('performanceTimingMiddleware', () => {
    it('should add Server-Timing header on response', () => {
      performanceTimingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      mockResponse.end?.call(mockResponse);

      expect(mockResponse.set).toHaveBeenCalledWith(
        'Server-Timing',
        expect.stringMatching(/^total;dur=[\d.]+$/)
      );
    });

    it('should call next()', () => {
      performanceTimingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should measure duration in milliseconds', () => {
      let serverTimingValue: string = '';
      mockResponse.set = jest.fn((header: string, value: string) => {
        if (header === 'Server-Timing') {
          serverTimingValue = value;
        }
        return mockResponse as Response;
      });

      performanceTimingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);
      mockResponse.end?.call(mockResponse);

      const match = serverTimingValue.match(/total;dur=([\d.]+)/);
      expect(match).not.toBeNull();
      const duration = parseFloat(match![1]);
      expect(duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Nested Object Sanitization', () => {
    it('should sanitize nested sensitive fields', () => {
      mockRequest.body = {
        user: {
          email: 'test@test.com',
          credentials: {
            password: 'secret',
            apiKey: 'key123',
          },
        },
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          body: expect.objectContaining({
            user: expect.objectContaining({
              email: 'test@test.com',
              credentials: expect.objectContaining({
                password: '[REDACTED]',
                apiKey: '[REDACTED]',
              }),
            }),
          }),
        })
      );
    });

    it('should sanitize arrays with objects', () => {
      mockRequest.body = {
        users: [
          { name: 'User1', token: 'token1' },
          { name: 'User2', token: 'token2' },
        ],
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          body: expect.objectContaining({
            users: [
              { name: 'User1', token: '[REDACTED]' },
              { name: 'User2', token: '[REDACTED]' },
            ],
          }),
        })
      );
    });

    it('should handle primitive values in body', () => {
      mockRequest.body = {
        count: 5,
        active: true,
        name: 'test',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          body: expect.objectContaining({
            count: 5,
            active: true,
            name: 'test',
          }),
        })
      );
    });
  });

  describe('Query Sanitization', () => {
    it('should sanitize sensitive query parameters', () => {
      mockRequest.query = {
        page: '1',
        apiKey: 'secret-key',
        token: 'auth-token',
      };

      requestLogger(mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.info).toHaveBeenCalledWith(
        'Incoming request',
        expect.objectContaining({
          query: expect.objectContaining({
            page: '1',
            apiKey: '[REDACTED]',
            token: '[REDACTED]',
          }),
        })
      );
    });
  });
});
