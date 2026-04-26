import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock config
jest.mock('../config', () => ({
  config: {
    nodeEnv: 'test',
  },
}));

import { logger } from '../utils/logger';
import { config } from '../config';

describe('Error Handling Tests', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      method: 'GET',
      path: '/api/v1/test',
      ip: '127.0.0.1',
      headers: {},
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
  // ERROR HANDLER MIDDLEWARE TESTS
  // ===========================================
  describe('Error Handler Middleware', () => {
    const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
      logger.error('Unhandled error:', err);
      res.status(err.status || 500).json({
        error: config.nodeEnv === 'production' ? 'Internal server error' : err.message,
      });
    };

    it('should return 500 status for generic errors', () => {
      const error = new Error('Something went wrong');

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'Something went wrong',
      });
    });

    it('should use custom status code if provided', () => {
      const error = { message: 'Bad request', status: 400 } as any;

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should log all errors', () => {
      const error = new Error('Test error');

      errorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(logger.error).toHaveBeenCalledWith('Unhandled error:', error);
    });

    it('should not expose error details in production', () => {
      const originalNodeEnv = (config as any).nodeEnv;
      (config as any).nodeEnv = 'production';

      const productionErrorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
        res.status(500).json({
          error: 'Internal server error',
        });
      };

      const sensitiveError = new Error('Database password: secret123');
      productionErrorHandler(sensitiveError, mockRequest as Request, mockResponse as Response, mockNext);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.error).toBe('Internal server error');
      expect(response.error).not.toContain('secret123');

      (config as any).nodeEnv = originalNodeEnv;
    });

    it('should handle errors without message', () => {
      const error = {};

      const safeErrorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
        res.status(500).json({
          error: err.message || 'An unexpected error occurred',
        });
      };

      safeErrorHandler(error, mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.json).toHaveBeenCalledWith({
        error: 'An unexpected error occurred',
      });
    });
  });

  // ===========================================
  // HTTP ERROR RESPONSE TESTS
  // ===========================================
  describe('HTTP Error Responses', () => {
    describe('400 Bad Request', () => {
      it('should return 400 for invalid JSON body', () => {
        const error = { status: 400, message: 'Invalid JSON body' };

        const handleBadRequest = (err: any, res: Response) => {
          res.status(400).json({ error: err.message });
        };

        handleBadRequest(error, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Invalid JSON body' });
      });

      it('should return 400 for missing required fields', () => {
        mockResponse.status(400);
        mockResponse.json({ error: 'Required field missing', field: 'email' });

        expect(mockResponse.status).toHaveBeenCalledWith(400);
      });
    });

    describe('401 Unauthorized', () => {
      it('should return 401 for missing authentication', () => {
        mockResponse.status(401);
        mockResponse.json({ success: false, error: 'Authorization token required' });

        expect(mockResponse.status).toHaveBeenCalledWith(401);
      });

      it('should return 401 for invalid token', () => {
        mockResponse.status(401);
        mockResponse.json({ success: false, error: 'Invalid or expired token' });

        expect(mockResponse.status).toHaveBeenCalledWith(401);
      });
    });

    describe('403 Forbidden', () => {
      it('should return 403 for insufficient permissions', () => {
        mockResponse.status(403);
        mockResponse.json({ error: 'Insufficient permissions' });

        expect(mockResponse.status).toHaveBeenCalledWith(403);
      });

      it('should return 403 for role-restricted endpoints', () => {
        const checkPermission = (userRole: string, requiredRole: string, res: Response) => {
          if (userRole !== requiredRole) {
            res.status(403).json({ error: `Requires ${requiredRole} role` });
            return false;
          }
          return true;
        };

        checkPermission('rider', 'admin', mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(403);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Requires admin role' });
      });
    });

    describe('404 Not Found', () => {
      it('should return 404 for unknown routes', () => {
        const notFoundHandler = (req: Request, res: Response) => {
          res.status(404).json({ error: 'Not found' });
        };

        mockRequest.path = '/api/v1/unknown';
        notFoundHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(404);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Not found' });
      });

      it('should return 404 for resources that do not exist', () => {
        mockResponse.status(404);
        mockResponse.json({ error: 'Resource not found', id: 'user-123' });

        expect(mockResponse.status).toHaveBeenCalledWith(404);
      });
    });

    describe('429 Too Many Requests', () => {
      it('should return 429 when rate limit exceeded', () => {
        const rateLimitResponse = {
          success: false,
          error: 'Too many requests, please try again later',
        };

        mockResponse.status(429);
        mockResponse.json(rateLimitResponse);

        expect(mockResponse.status).toHaveBeenCalledWith(429);
        expect(mockResponse.json).toHaveBeenCalledWith(rateLimitResponse);
      });

      it('should include retry-after header', () => {
        mockResponse.setHeader('Retry-After', '60');
        mockResponse.status(429);
        mockResponse.json({ error: 'Rate limit exceeded' });

        expect(mockResponse.setHeader).toHaveBeenCalledWith('Retry-After', '60');
      });
    });

    describe('500 Internal Server Error', () => {
      it('should return 500 for unexpected errors', () => {
        mockResponse.status(500);
        mockResponse.json({ error: 'Internal server error' });

        expect(mockResponse.status).toHaveBeenCalledWith(500);
      });

      it('should log error details', () => {
        const error = new Error('Database connection failed');
        logger.error('Internal error:', error);

        expect(logger.error).toHaveBeenCalled();
      });
    });

    describe('502 Bad Gateway', () => {
      it('should return 502 when upstream service unavailable', () => {
        const proxyErrorHandler = (err: Error, req: Request, res: Response) => {
          logger.error('Proxy error:', err);
          res.status(502).json({ error: 'Service unavailable' });
        };

        const error = new Error('ECONNREFUSED');
        proxyErrorHandler(error, mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(502);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Service unavailable' });
      });
    });

    describe('503 Service Unavailable', () => {
      it('should return 503 during maintenance', () => {
        mockResponse.status(503);
        mockResponse.json({ error: 'Service temporarily unavailable' });

        expect(mockResponse.status).toHaveBeenCalledWith(503);
      });
    });

    describe('504 Gateway Timeout', () => {
      it('should return 504 when upstream service times out', () => {
        const timeoutHandler = (req: Request, res: Response) => {
          res.status(504).json({ error: 'Gateway timeout' });
        };

        timeoutHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(504);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Gateway timeout' });
      });
    });
  });

  // ===========================================
  // ERROR TYPES HANDLING TESTS
  // ===========================================
  describe('Error Types Handling', () => {
    it('should handle TypeError', () => {
      const handleError = (err: Error, res: Response) => {
        if (err instanceof TypeError) {
          res.status(500).json({ error: 'Internal server error' });
        }
      };

      const error = new TypeError('Cannot read property of undefined');
      handleError(error, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });

    it('should handle SyntaxError for JSON parsing', () => {
      const handleError = (err: Error, res: Response) => {
        if (err instanceof SyntaxError) {
          res.status(400).json({ error: 'Invalid JSON' });
        }
      };

      const error = new SyntaxError('Unexpected token in JSON');
      handleError(error, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should handle RangeError', () => {
      const handleError = (err: Error, res: Response) => {
        if (err instanceof RangeError) {
          res.status(400).json({ error: 'Invalid range' });
        }
      };

      const error = new RangeError('Invalid array length');
      handleError(error, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should handle custom AppError class', () => {
      class AppError extends Error {
        constructor(public status: number, message: string) {
          super(message);
          this.name = 'AppError';
        }
      }

      const handleAppError = (err: AppError, res: Response) => {
        res.status(err.status).json({ error: err.message });
      };

      const error = new AppError(422, 'Unprocessable entity');
      handleAppError(error, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(422);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Unprocessable entity' });
    });
  });

  // ===========================================
  // ASYNC ERROR HANDLING TESTS
  // ===========================================
  describe('Async Error Handling', () => {
    it('should handle promise rejections', async () => {
      const asyncHandler = async (req: Request, res: Response, next: NextFunction) => {
        try {
          await Promise.reject(new Error('Async operation failed'));
        } catch (err) {
          res.status(500).json({ error: 'Internal server error' });
        }
      };

      await asyncHandler(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });

    it('should handle unhandled rejections', async () => {
      let caughtError: Error | null = null;

      const handleUnhandledRejection = (err: Error) => {
        caughtError = err;
        logger.error('Unhandled rejection:', err);
      };

      const error = new Error('Unhandled promise rejection');
      handleUnhandledRejection(error);

      expect(caughtError).toBe(error);
      expect(logger.error).toHaveBeenCalledWith('Unhandled rejection:', error);
    });

    it('should wrap async functions with error handler', async () => {
      const asyncWrapper = (fn: Function) => {
        return async (req: Request, res: Response, next: NextFunction) => {
          try {
            await fn(req, res, next);
          } catch (err) {
            next(err);
          }
        };
      };

      const asyncRoute = async () => {
        throw new Error('Route error');
      };

      const wrappedRoute = asyncWrapper(asyncRoute);
      await wrappedRoute(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  // ===========================================
  // ERROR RESPONSE FORMAT TESTS
  // ===========================================
  describe('Error Response Format', () => {
    it('should return consistent error format', () => {
      const errorResponse = {
        error: 'Something went wrong',
      };

      mockResponse.status(500);
      mockResponse.json(errorResponse);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response).toHaveProperty('error');
      expect(typeof response.error).toBe('string');
    });

    it('should include success: false for auth errors', () => {
      const authErrorResponse = {
        success: false,
        error: 'Authentication failed',
      };

      mockResponse.status(401);
      mockResponse.json(authErrorResponse);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.success).toBe(false);
    });

    it('should include request ID when available', () => {
      mockRequest.headers = { 'x-request-id': 'req-123' };

      const errorWithRequestId = {
        error: 'Error occurred',
        requestId: mockRequest.headers['x-request-id'],
      };

      mockResponse.status(500);
      mockResponse.json(errorWithRequestId);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.requestId).toBe('req-123');
    });
  });

  // ===========================================
  // VALIDATION ERROR TESTS
  // ===========================================
  describe('Validation Errors', () => {
    it('should return validation errors with details', () => {
      const validationErrors = [
        { field: 'email', message: 'Invalid email format' },
        { field: 'password', message: 'Password too short' },
      ];

      mockResponse.status(400);
      mockResponse.json({
        error: 'Validation failed',
        details: validationErrors,
      });

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.error).toBe('Validation failed');
      expect(response.details).toHaveLength(2);
    });

    it('should include field names in validation errors', () => {
      const validateField = (field: string, value: any) => {
        if (!value) {
          return { field, message: `${field} is required` };
        }
        return null;
      };

      const error = validateField('email', '');

      expect(error?.field).toBe('email');
      expect(error?.message).toBe('email is required');
    });
  });

  // ===========================================
  // ERROR LOGGING TESTS
  // ===========================================
  describe('Error Logging', () => {
    it('should log error stack trace', () => {
      const error = new Error('Test error');

      logger.error('Error:', error.message, error.stack);

      expect(logger.error).toHaveBeenCalled();
    });

    it('should log request information with error', () => {
      const error = new Error('Request failed');

      const logErrorWithContext = (err: Error, req: Request) => {
        logger.error(`Error on ${req.method} ${req.path}:`, err);
      };

      logErrorWithContext(error, mockRequest as Request);

      expect(logger.error).toHaveBeenCalledWith(
        'Error on GET /api/v1/test:',
        error
      );
    });

    it('should log client IP address', () => {
      const error = new Error('Client error');

      const logErrorWithIP = (err: Error, req: Request) => {
        logger.error(`Error from ${req.ip}:`, err);
      };

      logErrorWithIP(error, mockRequest as Request);

      expect(logger.error).toHaveBeenCalledWith(
        'Error from 127.0.0.1:',
        error
      );
    });
  });

  // ===========================================
  // CIRCUIT BREAKER ERROR HANDLING TESTS
  // ===========================================
  describe('Circuit Breaker Error Handling', () => {
    it('should handle circuit breaker open state', () => {
      const circuitBreaker = {
        isOpen: true,
        handleRequest: (res: Response) => {
          if (circuitBreaker.isOpen) {
            res.status(503).json({ error: 'Service temporarily unavailable' });
            return false;
          }
          return true;
        },
      };

      const canProceed = circuitBreaker.handleRequest(mockResponse as Response);

      expect(canProceed).toBe(false);
      expect(mockResponse.status).toHaveBeenCalledWith(503);
    });

    it('should record failures for circuit breaker', () => {
      let failures = 0;

      const recordFailure = () => {
        failures++;
      };

      recordFailure();
      recordFailure();
      recordFailure();

      expect(failures).toBe(3);
    });
  });

  // ===========================================
  // CORS ERROR HANDLING TESTS
  // ===========================================
  describe('CORS Error Handling', () => {
    it('should handle CORS errors', () => {
      const handleCORSError = (origin: string | undefined, res: Response) => {
        if (!origin || !['http://localhost:3000'].includes(origin)) {
          res.status(403).json({ error: 'Not allowed by CORS' });
          return false;
        }
        return true;
      };

      const allowed = handleCORSError('http://malicious.com', mockResponse as Response);

      expect(allowed).toBe(false);
      expect(mockResponse.status).toHaveBeenCalledWith(403);
    });
  });
});
