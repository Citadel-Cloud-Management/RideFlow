/**
 * CSRF Protection Middleware Tests
 * Tests for CSRF token generation and validation
 */

import { jest } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';
import {
  generateCsrfToken,
  csrfProtection,
  csrfTokenEndpoint,
} from '../middleware/csrf';

describe('CSRF Protection Middleware', () => {
  describe('generateCsrfToken', () => {
    it('should generate a token with correct length', () => {
      const token = generateCsrfToken();

      // 32 bytes = 64 hex characters
      expect(token).toHaveLength(64);
    });

    it('should generate unique tokens', () => {
      const token1 = generateCsrfToken();
      const token2 = generateCsrfToken();

      expect(token1).not.toBe(token2);
    });

    it('should generate valid hex strings', () => {
      const token = generateCsrfToken();

      expect(token).toMatch(/^[0-9a-f]+$/i);
    });
  });

  describe('csrfProtection middleware', () => {
    let mockRequest: Partial<Request>;
    let mockResponse: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
      mockRequest = {
        method: 'POST',
        path: '/api/v1/users/profile',
        headers: {},
        cookies: {},
        get: jest.fn((header: string) => mockRequest.headers?.[header.toLowerCase()] as string),
      };
      mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      };
      mockNext = jest.fn();
    });

    describe('Excluded Methods', () => {
      it('should skip CSRF check for GET requests', () => {
        mockRequest.method = 'GET';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect(mockResponse.status).not.toHaveBeenCalled();
      });

      it('should skip CSRF check for HEAD requests', () => {
        mockRequest.method = 'HEAD';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should skip CSRF check for OPTIONS requests', () => {
        mockRequest.method = 'OPTIONS';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should check CSRF for POST requests', () => {
        mockRequest.method = 'POST';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });

      it('should check CSRF for PUT requests', () => {
        mockRequest.method = 'PUT';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });

      it('should check CSRF for DELETE requests', () => {
        mockRequest.method = 'DELETE';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });
    });

    describe('Excluded Paths', () => {
      it('should skip CSRF check for login endpoint', () => {
        mockRequest.path = '/api/v1/auth/login';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should skip CSRF check for register endpoint', () => {
        mockRequest.path = '/api/v1/auth/register';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should skip CSRF check for webhook endpoints', () => {
        mockRequest.path = '/api/webhooks/stripe';
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should allow custom excluded paths', () => {
        mockRequest.path = '/api/custom/public';
        const middleware = csrfProtection({
          excludePaths: ['/api/custom/public'],
        });

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });
    });

    describe('Bearer Token Bypass', () => {
      it('should skip CSRF check for requests with Bearer token', () => {
        mockRequest.headers = { authorization: 'Bearer jwt-token-here' };
        mockRequest.get = jest.fn((header: string) => {
          if (header.toLowerCase() === 'authorization') return 'Bearer jwt-token-here';
          return undefined;
        });
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should not skip for non-Bearer auth headers', () => {
        mockRequest.headers = { authorization: 'Basic abc123' };
        mockRequest.get = jest.fn((header: string) => {
          if (header.toLowerCase() === 'authorization') return 'Basic abc123';
          return undefined;
        });
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });
    });

    describe('Token Validation', () => {
      it('should reject request when CSRF token is missing from header', () => {
        const token = 'valid-token';
        mockRequest.cookies = { 'csrf-token': token };
        mockRequest.headers = {};
        mockRequest.get = jest.fn(() => undefined);
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'CSRF token missing',
          code: 'CSRF_TOKEN_MISSING',
        });
      });

      it('should reject request when CSRF token is missing from cookie', () => {
        const token = 'valid-token';
        mockRequest.headers = { 'x-csrf-token': token };
        mockRequest.cookies = {};
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'CSRF token missing',
          code: 'CSRF_TOKEN_MISSING',
        });
      });

      it('should reject request when tokens do not match', () => {
        mockRequest.headers = { 'x-csrf-token': 'header-token' };
        mockRequest.cookies = { 'csrf-token': 'cookie-token' };
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({
          error: 'CSRF token invalid',
          code: 'CSRF_TOKEN_INVALID',
        });
      });

      it('should allow request when tokens match', () => {
        const token = 'matching-token';
        mockRequest.headers = { 'x-csrf-token': token };
        mockRequest.cookies = { 'csrf-token': token };
        const middleware = csrfProtection();

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
        expect(mockResponse.status).not.toHaveBeenCalled();
      });
    });

    describe('Custom Options', () => {
      it('should allow custom excluded methods', () => {
        mockRequest.method = 'PATCH';
        const middleware = csrfProtection({
          excludeMethods: ['GET', 'HEAD', 'OPTIONS', 'PATCH'],
        });

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockNext).toHaveBeenCalled();
      });

      it('should apply to methods not in exclude list', () => {
        mockRequest.method = 'POST';
        const middleware = csrfProtection({
          excludeMethods: ['GET'],
        });

        middleware(mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });
    });
  });

  describe('csrfTokenEndpoint', () => {
    let mockRequest: Partial<Request>;
    let mockResponse: Partial<Response>;

    beforeEach(() => {
      mockRequest = {};
      mockResponse = {
        cookie: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      };
    });

    it('should generate and return a CSRF token', () => {
      csrfTokenEndpoint(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          csrfToken: expect.any(String),
        })
      );
    });

    it('should set the CSRF token in a cookie', () => {
      csrfTokenEndpoint(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'csrf-token',
        expect.any(String),
        expect.objectContaining({
          httpOnly: true,
          sameSite: 'strict',
          maxAge: 24 * 60 * 60 * 1000,
        })
      );
    });

    it('should set secure cookie in production', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      csrfTokenEndpoint(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'csrf-token',
        expect.any(String),
        expect.objectContaining({
          secure: true,
        })
      );

      process.env.NODE_ENV = originalEnv;
    });

    it('should not set secure cookie in development', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      csrfTokenEndpoint(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.cookie).toHaveBeenCalledWith(
        'csrf-token',
        expect.any(String),
        expect.objectContaining({
          secure: false,
        })
      );

      process.env.NODE_ENV = originalEnv;
    });

    it('should return token that matches cookie', () => {
      let cookieToken: string | undefined;
      let jsonToken: string | undefined;

      mockResponse.cookie = jest.fn().mockImplementation((name: string, value: string) => {
        if (name === 'csrf-token') cookieToken = value;
        return mockResponse;
      });

      mockResponse.json = jest.fn().mockImplementation((data: { csrfToken: string }) => {
        jsonToken = data.csrfToken;
        return mockResponse;
      });

      csrfTokenEndpoint(mockRequest as Request, mockResponse as Response);

      expect(cookieToken).toBe(jsonToken);
    });
  });
});
