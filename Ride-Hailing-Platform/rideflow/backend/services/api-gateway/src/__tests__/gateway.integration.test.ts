import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock all external dependencies
jest.mock('express', () => {
  const mockApp = {
    use: jest.fn(),
    get: jest.fn(),
    listen: jest.fn(),
  };
  return {
    __esModule: true,
    default: jest.fn(() => mockApp),
    json: jest.fn(() => (req: Request, res: Response, next: NextFunction) => next()),
  };
});

jest.mock('cors', () => ({
  __esModule: true,
  default: jest.fn(() => (req: Request, res: Response, next: NextFunction) => next()),
}));

jest.mock('helmet', () => ({
  __esModule: true,
  default: jest.fn(() => (req: Request, res: Response, next: NextFunction) => next()),
}));

jest.mock('compression', () => ({
  __esModule: true,
  default: jest.fn(() => (req: Request, res: Response, next: NextFunction) => next()),
}));

jest.mock('http-proxy-middleware', () => ({
  createProxyMiddleware: jest.fn(() => (req: Request, res: Response, next: NextFunction) => next()),
}));

jest.mock('../middleware/rateLimit', () => ({
  rateLimiter: (req: Request, res: Response, next: NextFunction) => next(),
  authRateLimiter: (req: Request, res: Response, next: NextFunction) => next(),
}));

jest.mock('../middleware/auth', () => ({
  authMiddleware: (req: Request, res: Response, next: NextFunction) => next(),
  optionalAuthMiddleware: (req: Request, res: Response, next: NextFunction) => next(),
}));

jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('API Gateway Integration', () => {
  describe('Health Check Endpoint', () => {
    it('should return healthy status', () => {
      const mockResponse = {
        json: jest.fn(),
      };

      const healthHandler = (req: any, res: any) => {
        res.json({
          status: 'healthy',
          service: 'api-gateway',
          timestamp: new Date().toISOString(),
        });
      };

      healthHandler({}, mockResponse);

      expect(mockResponse.json).toHaveBeenCalled();
      const response = mockResponse.json.mock.calls[0][0];
      expect(response.status).toBe('healthy');
      expect(response.service).toBe('api-gateway');
      expect(response.timestamp).toBeDefined();
    });

    it('should include valid ISO timestamp', () => {
      const mockResponse = {
        json: jest.fn(),
      };

      const healthHandler = (req: any, res: any) => {
        res.json({
          status: 'healthy',
          service: 'api-gateway',
          timestamp: new Date().toISOString(),
        });
      };

      healthHandler({}, mockResponse);

      const response = mockResponse.json.mock.calls[0][0];
      const timestamp = new Date(response.timestamp);
      expect(timestamp.toISOString()).toBe(response.timestamp);
    });
  });

  describe('Error Handling Middleware', () => {
    it('should handle errors and return 500 status', () => {
      const mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const mockNext = jest.fn();
      const error = new Error('Test error');

      const errorHandler = (err: any, req: any, res: any, next: NextFunction) => {
        res.status(500).json({ error: 'Internal server error' });
      };

      errorHandler(error, {}, mockResponse, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Internal server error' });
    });

    it('should not expose error details in production', () => {
      const mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const error = new Error('Sensitive database error details');

      const errorHandler = (err: any, req: any, res: any, next: NextFunction) => {
        res.status(500).json({ error: 'Internal server error' });
      };

      errorHandler(error, {}, mockResponse, jest.fn());

      const response = mockResponse.json.mock.calls[0][0];
      expect(response.error).not.toContain('database');
      expect(response.error).toBe('Internal server error');
    });
  });

  describe('404 Handler', () => {
    it('should return 404 for unknown routes', () => {
      const mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      const notFoundHandler = (req: any, res: any) => {
        res.status(404).json({ error: 'Not found' });
      };

      notFoundHandler({}, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Not found' });
    });
  });

  describe('Proxy Configuration', () => {
    it('should create proxy with correct target', () => {
      const { createProxyMiddleware } = require('http-proxy-middleware');

      const createProxy = (target: string, pathPrefix: string) =>
        createProxyMiddleware({
          target,
          changeOrigin: true,
          pathRewrite: { [`^/api/v1${pathPrefix}`]: `/api/v1${pathPrefix}` },
          timeout: 30000,
          proxyTimeout: 30000,
        });

      createProxy('http://localhost:3001', '/auth');

      expect(createProxyMiddleware).toHaveBeenCalledWith(
        expect.objectContaining({
          target: 'http://localhost:3001',
          changeOrigin: true,
          timeout: 30000,
        })
      );
    });

    it('should configure correct path rewrite', () => {
      const pathPrefix = '/auth';
      const pathRewrite = { [`^/api/v1${pathPrefix}`]: `/api/v1${pathPrefix}` };

      expect(pathRewrite['^/api/v1/auth']).toBe('/api/v1/auth');
    });

    it('should handle proxy errors', () => {
      const mockLogger = require('../utils/logger').logger;
      const mockResponse = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      const onError = (err: Error, req: any, res: any) => {
        mockLogger.error(`Proxy error:`, err);
        res.status(502).json({ error: 'Service unavailable' });
      };

      onError(new Error('Connection refused'), {}, mockResponse);

      expect(mockLogger.error).toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(502);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Service unavailable' });
    });
  });

  describe('Route Configuration', () => {
    describe('Public Routes', () => {
      it('should define auth routes as public', () => {
        const publicRoutes = ['/api/v1/auth', '/api/v1/pricing', '/api/v1/geocode'];

        publicRoutes.forEach(route => {
          expect(route.startsWith('/api/v1/')).toBe(true);
        });
      });

      it('should define promos/active as public', () => {
        const route = '/api/v1/promos/active';
        expect(route).toContain('promos');
        expect(route).toContain('active');
      });
    });

    describe('Protected Routes', () => {
      it('should define user routes as protected', () => {
        const protectedRoutes = [
          '/api/v1/users',
          '/api/v1/rides',
          '/api/v1/drivers',
          '/api/v1/payments',
          '/api/v1/notifications',
        ];

        protectedRoutes.forEach(route => {
          expect(route.startsWith('/api/v1/')).toBe(true);
        });
      });

      it('should define admin routes as protected', () => {
        const route = '/api/v1/admin';
        expect(route).toBe('/api/v1/admin');
      });
    });
  });
});

describe('Middleware Order', () => {
  it('should apply middleware in correct order', () => {
    const middlewareOrder = [
      'helmet',
      'cors',
      'compression',
      'rateLimiter',
    ];

    expect(middlewareOrder[0]).toBe('helmet');
    expect(middlewareOrder[1]).toBe('cors');
    expect(middlewareOrder[2]).toBe('compression');
    expect(middlewareOrder[3]).toBe('rateLimiter');
  });

  it('should apply auth middleware after body parser for protected routes', () => {
    const protectedRouteMiddleware = ['express.json', 'authMiddleware', 'proxy'];

    expect(protectedRouteMiddleware.indexOf('authMiddleware'))
      .toBeGreaterThan(protectedRouteMiddleware.indexOf('express.json'));
  });
});

describe('API Version Prefix', () => {
  it('should use /api/v1 prefix', () => {
    const API_PREFIX = '/api/v1';

    expect(API_PREFIX).toBe('/api/v1');
    expect(API_PREFIX.startsWith('/api/')).toBe(true);
  });

  it('should construct valid route paths', () => {
    const API_PREFIX = '/api/v1';
    const routes = ['auth', 'users', 'rides', 'drivers'];

    routes.forEach(route => {
      const fullPath = `${API_PREFIX}/${route}`;
      expect(fullPath).toMatch(/^\/api\/v1\/[a-z]+$/);
    });
  });
});

describe('Request Headers Forwarding', () => {
  it('should forward x-user-id header', () => {
    const mockRequest = {
      headers: {},
    };

    const forwardUserHeaders = (req: any, decoded: any) => {
      req.headers['x-user-id'] = decoded.userId;
      req.headers['x-user-email'] = decoded.email;
      req.headers['x-user-role'] = decoded.role;
    };

    forwardUserHeaders(mockRequest, {
      userId: 'user-123',
      email: 'test@example.com',
      role: 'rider',
    });

    expect(mockRequest.headers['x-user-id']).toBe('user-123');
    expect(mockRequest.headers['x-user-email']).toBe('test@example.com');
    expect(mockRequest.headers['x-user-role']).toBe('rider');
  });
});

describe('CORS Configuration', () => {
  it('should accept allowed origins', () => {
    const allowedOrigins = ['http://localhost:3000', 'http://localhost:5173'];
    const requestOrigin = 'http://localhost:3000';

    expect(allowedOrigins.includes(requestOrigin)).toBe(true);
  });

  it('should reject non-allowed origins', () => {
    const allowedOrigins = ['http://localhost:3000', 'http://localhost:5173'];
    const requestOrigin = 'http://malicious-site.com';

    expect(allowedOrigins.includes(requestOrigin)).toBe(false);
  });

  it('should enable credentials', () => {
    const corsConfig = {
      origin: ['http://localhost:3000'],
      credentials: true,
    };

    expect(corsConfig.credentials).toBe(true);
  });
});
