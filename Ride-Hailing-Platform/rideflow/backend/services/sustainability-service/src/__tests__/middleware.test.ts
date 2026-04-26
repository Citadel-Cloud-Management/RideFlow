/**
 * Middleware Tests for Sustainability Service
 * Tests for authentication, authorization, and error handling middleware
 */

import { jest } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';
import { ZodError, z } from 'zod';
import { Prisma } from '@prisma/client';

// Mock Prisma for error handler tests
jest.mock('@prisma/client', () => ({
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code: string;
      meta?: object;
      constructor(message: string, { code, meta }: { code: string; meta?: object }) {
        super(message);
        this.code = code;
        this.meta = meta;
        this.name = 'PrismaClientKnownRequestError';
      }
    },
  },
  UserType: {
    RIDER: 'RIDER',
    DRIVER: 'DRIVER',
  },
}));

import {
  authenticate,
  optionalAuth,
  authorize,
  serviceAuth,
  getUserFromRequest,
  AuthenticatedRequest,
} from '../middleware/auth';

import {
  errorHandler,
  notFoundHandler,
  requestLogger,
  validateFields,
  asyncHandler,
  AppError,
  NotFoundError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  InsufficientCreditsError,
} from '../middleware/errorHandler';

describe('Authentication Middleware', () => {
  let mockRequest: Partial<AuthenticatedRequest>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  describe('authenticate', () => {
    it('should authenticate with valid Bearer token', async () => {
      mockRequest.headers = {
        authorization: 'Bearer valid-token-12345',
        'x-user-id': 'user-123',
        'x-user-type': 'RIDER',
      };

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockRequest.userId).toBe('user-123');
      expect(mockRequest.userType).toBe('RIDER');
    });

    it('should authenticate with service-to-service headers', async () => {
      mockRequest.headers = {
        'x-user-id': 'user-456',
        'x-user-type': 'DRIVER',
      };

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockRequest.userId).toBe('user-456');
      expect(mockRequest.userType).toBe('DRIVER');
    });

    it('should reject request without authentication', async () => {
      mockRequest.headers = {};

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Unauthorized',
        })
      );
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should reject short Bearer tokens', async () => {
      mockRequest.headers = {
        authorization: 'Bearer short',
      };

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('should default to RIDER user type', async () => {
      mockRequest.headers = {
        'x-user-id': 'user-789',
      };

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.userType).toBe('RIDER');
    });

    it('should set user object on request', async () => {
      mockRequest.headers = {
        'x-user-id': 'user-abc',
        'x-user-type': 'DRIVER',
      };

      await authenticate(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.user).toBeDefined();
      expect(mockRequest.user?.id).toBe('user-abc');
      expect(mockRequest.user?.type).toBe('DRIVER');
    });
  });

  describe('optionalAuth', () => {
    it('should set user info when Bearer token provided', async () => {
      mockRequest.headers = {
        authorization: 'Bearer valid-token-12345',
        'x-user-id': 'user-123',
        'x-user-type': 'RIDER',
      };

      await optionalAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockRequest.userId).toBe('user-123');
    });

    it('should set user info when service headers provided', async () => {
      mockRequest.headers = {
        'x-user-id': 'user-456',
        'x-user-type': 'DRIVER',
      };

      await optionalAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockRequest.userId).toBe('user-456');
    });

    it('should proceed without user info when no auth provided', async () => {
      mockRequest.headers = {};

      await optionalAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockRequest.userId).toBeUndefined();
    });

    it('should always proceed even with errors', async () => {
      mockRequest.headers = {
        authorization: 'Invalid format',
      };

      await optionalAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('authorize', () => {
    beforeEach(() => {
      mockRequest.userId = 'user-123';
      mockRequest.userType = 'RIDER' as any;
    });

    it('should allow authorized user type', () => {
      const middleware = authorize('RIDER' as any);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should allow multiple authorized types', () => {
      const middleware = authorize('RIDER' as any, 'DRIVER' as any);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should reject unauthorized user type', () => {
      const middleware = authorize('DRIVER' as any);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Forbidden',
        })
      );
    });

    it('should reject unauthenticated request', () => {
      mockRequest.userId = undefined;
      mockRequest.userType = undefined;

      const middleware = authorize('RIDER' as any);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });
  });

  describe('serviceAuth', () => {
    const originalEnv = process.env.SERVICE_API_KEY;

    beforeEach(() => {
      process.env.SERVICE_API_KEY = 'test-service-key';
    });

    afterEach(() => {
      process.env.SERVICE_API_KEY = originalEnv;
    });

    it('should allow valid service key', () => {
      mockRequest.headers = {
        'x-service-key': 'test-service-key',
      };

      serviceAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should reject invalid service key', () => {
      mockRequest.headers = {
        'x-service-key': 'invalid-key',
      };

      serviceAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Unauthorized',
          message: 'Invalid service credentials',
        })
      );
    });

    it('should reject missing service key', () => {
      mockRequest.headers = {};

      serviceAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
    });

    it('should use default key in development', () => {
      delete process.env.SERVICE_API_KEY;
      mockRequest.headers = {
        'x-service-key': 'dev-service-key',
      };

      serviceAuth(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('getUserFromRequest', () => {
    it('should return user info when available', () => {
      mockRequest.userId = 'user-123';
      mockRequest.userType = 'RIDER' as any;

      const result = getUserFromRequest(mockRequest as Request);

      expect(result).toEqual({
        userId: 'user-123',
        userType: 'RIDER',
      });
    });

    it('should return null when user info not available', () => {
      const result = getUserFromRequest(mockRequest as Request);

      expect(result).toBeNull();
    });

    it('should return null when only userId is set', () => {
      mockRequest.userId = 'user-123';

      const result = getUserFromRequest(mockRequest as Request);

      expect(result).toBeNull();
    });
  });
});

describe('Error Handler Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    mockRequest = {
      path: '/api/test',
      method: 'GET',
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
    process.env.NODE_ENV = 'test';
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.restoreAllMocks();
  });

  describe('Custom Error Classes', () => {
    it('should create NotFoundError with correct properties', () => {
      const error = new NotFoundError('User');

      expect(error.statusCode).toBe(404);
      expect(error.message).toBe('User not found');
      expect(error.isOperational).toBe(true);
    });

    it('should create ValidationError with details', () => {
      const error = new ValidationError('Invalid input', { field: 'email' });

      expect(error.statusCode).toBe(400);
      expect(error.message).toBe('Invalid input');
      expect(error.details).toEqual({ field: 'email' });
    });

    it('should create UnauthorizedError', () => {
      const error = new UnauthorizedError('Token expired');

      expect(error.statusCode).toBe(401);
      expect(error.message).toBe('Token expired');
    });

    it('should create ForbiddenError', () => {
      const error = new ForbiddenError('Access denied');

      expect(error.statusCode).toBe(403);
      expect(error.message).toBe('Access denied');
    });

    it('should create ConflictError', () => {
      const error = new ConflictError('Resource already exists');

      expect(error.statusCode).toBe(409);
      expect(error.message).toBe('Resource already exists');
    });

    it('should create InsufficientCreditsError', () => {
      const error = new InsufficientCreditsError();

      expect(error.statusCode).toBe(400);
      expect(error.message).toBe('Insufficient green credits');
    });
  });

  describe('errorHandler', () => {
    it('should handle AppError', () => {
      const error = new AppError(400, 'Bad request');

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Bad request',
        })
      );
    });

    it('should handle ZodError', () => {
      const schema = z.object({ email: z.string().email() });
      let error: ZodError | null = null;

      try {
        schema.parse({ email: 'invalid' });
      } catch (e) {
        error = e as ZodError;
      }

      if (error) {
        errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.json).toHaveBeenCalledWith(
          expect.objectContaining({
            error: 'Validation Error',
            details: expect.any(Array),
          })
        );
      }
    });

    it('should handle Prisma unique constraint error (P2002)', () => {
      const error = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        meta: { target: ['email'] },
      });

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(409);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Conflict',
        })
      );
    });

    it('should handle Prisma not found error (P2025)', () => {
      const error = new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
      });

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Not Found',
        })
      );
    });

    it('should handle Prisma foreign key error (P2003)', () => {
      const error = new Prisma.PrismaClientKnownRequestError('Foreign key constraint', {
        code: 'P2003',
      });

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should handle unknown errors', () => {
      const error = new Error('Unknown error');

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });

    it('should hide error details in production', () => {
      process.env.NODE_ENV = 'production';
      const error = new Error('Sensitive error details');

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Internal server error',
        })
      );
      expect(mockResponse.json).not.toHaveBeenCalledWith(
        expect.objectContaining({
          stack: expect.any(String),
        })
      );
    });
  });

  describe('notFoundHandler', () => {
    it('should return 404 with route info', () => {
      mockRequest.method = 'POST';
      mockRequest.path = '/api/unknown';

      notFoundHandler(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'Not Found',
        message: 'Route POST /api/unknown not found',
      });
    });
  });

  describe('requestLogger', () => {
    it('should call next and log request', (done) => {
      const mockRes = {
        ...mockResponse,
        on: jest.fn((event, callback) => {
          if (event === 'finish') {
            setTimeout(callback, 0);
          }
        }),
        statusCode: 200,
      };

      const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      requestLogger(mockRequest as Request, mockRes as unknown as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();

      setTimeout(() => {
        expect(consoleSpy).toHaveBeenCalled();
        done();
      }, 10);
    });
  });

  describe('validateFields', () => {
    beforeEach(() => {
      mockRequest.body = {};
    });

    it('should pass when all required fields are present', () => {
      mockRequest.body = { name: 'John', email: 'john@test.com' };

      const middleware = validateFields(['name', 'email']);
      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should fail when required fields are missing', () => {
      mockRequest.body = { name: 'John' };

      const middleware = validateFields(['name', 'email']);
      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Validation Error',
          details: { missingFields: ['email'] },
        })
      );
    });

    it('should fail when fields are null', () => {
      mockRequest.body = { name: 'John', email: null };

      const middleware = validateFields(['name', 'email']);
      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should fail when fields are undefined', () => {
      mockRequest.body = { name: 'John', email: undefined };

      const middleware = validateFields(['name', 'email']);
      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });
  });

  describe('asyncHandler', () => {
    it('should call the handler and pass through result', async () => {
      const handler = jest.fn().mockResolvedValue('result');

      const wrapped = asyncHandler(handler);
      await wrapped(mockRequest as Request, mockResponse as Response, mockNext);

      expect(handler).toHaveBeenCalled();
    });

    it('should catch errors and pass to next', async () => {
      const error = new Error('Async error');
      const handler = jest.fn().mockRejectedValue(error);

      const wrapped = asyncHandler(handler);
      await wrapped(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(error);
    });
  });
});
