import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { config } from '../config';

/**
 * Custom Error Classes
 */

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly correlationId?: string;

  constructor(
    message: string,
    statusCode: number = 500,
    isOperational: boolean = true,
    correlationId?: string
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.correlationId = correlationId;

    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ProxyError extends AppError {
  public readonly target: string;

  constructor(message: string, target: string, correlationId?: string) {
    super(message, 502, true, correlationId);
    this.target = target;
    this.name = 'ProxyError';

    Object.setPrototypeOf(this, ProxyError.prototype);
  }
}

export class TimeoutError extends AppError {
  public readonly timeout: number;

  constructor(message: string, timeout: number, correlationId?: string) {
    super(message, 504, true, correlationId);
    this.timeout = timeout;
    this.name = 'TimeoutError';

    Object.setPrototypeOf(this, TimeoutError.prototype);
  }
}

export class ServiceUnavailableError extends AppError {
  public readonly service: string;
  public readonly retryAfter?: number;

  constructor(message: string, service: string, retryAfter?: number, correlationId?: string) {
    super(message, 503, true, correlationId);
    this.service = service;
    this.retryAfter = retryAfter;
    this.name = 'ServiceUnavailableError';

    Object.setPrototypeOf(this, ServiceUnavailableError.prototype);
  }
}

export class CircuitBreakerOpenError extends AppError {
  public readonly service: string;

  constructor(message: string, service: string, correlationId?: string) {
    super(message, 503, true, correlationId);
    this.service = service;
    this.name = 'CircuitBreakerOpenError';

    Object.setPrototypeOf(this, CircuitBreakerOpenError.prototype);
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfter: number;

  constructor(message: string, retryAfter: number, correlationId?: string) {
    super(message, 429, true, correlationId);
    this.retryAfter = retryAfter;
    this.name = 'RateLimitError';

    Object.setPrototypeOf(this, RateLimitError.prototype);
  }
}

/**
 * Error Response Interface
 */
interface ErrorResponse {
  error: {
    message: string;
    statusCode: number;
    correlationId?: string;
    timestamp: string;
    path?: string;
    stack?: string;
    details?: any;
  };
}

/**
 * Format error response based on environment
 */
const formatErrorResponse = (
  err: AppError | Error,
  req: Request,
  correlationId: string
): ErrorResponse => {
  const isDevelopment = config.nodeEnv === 'development';
  const isAppError = err instanceof AppError;

  const response: ErrorResponse = {
    error: {
      message: err.message || 'An unexpected error occurred',
      statusCode: isAppError ? err.statusCode : 500,
      correlationId,
      timestamp: new Date().toISOString(),
      path: req.path,
    },
  };

  // Add stack trace in development
  if (isDevelopment) {
    response.error.stack = err.stack;
  }

  // Add additional error details for specific error types
  if (err instanceof ProxyError) {
    response.error.details = {
      target: err.target,
      type: 'proxy_error',
    };
  } else if (err instanceof TimeoutError) {
    response.error.details = {
      timeout: err.timeout,
      type: 'timeout_error',
    };
  } else if (err instanceof ServiceUnavailableError) {
    response.error.details = {
      service: err.service,
      retryAfter: err.retryAfter,
      type: 'service_unavailable',
    };
  } else if (err instanceof CircuitBreakerOpenError) {
    response.error.details = {
      service: err.service,
      type: 'circuit_breaker_open',
    };
  } else if (err instanceof RateLimitError) {
    response.error.details = {
      retryAfter: err.retryAfter,
      type: 'rate_limit_exceeded',
    };
  }

  // In production, sanitize error messages for non-operational errors
  if (!isDevelopment && (!isAppError || !isAppError)) {
    response.error.message = 'An unexpected error occurred';
    delete response.error.stack;
  }

  return response;
};

/**
 * Log error with context
 */
const logError = (err: Error, req: Request, correlationId: string) => {
  const errorContext = {
    correlationId,
    method: req.method,
    path: req.path,
    query: req.query,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    userId: (req as any).user?.userId,
    statusCode: err instanceof AppError ? err.statusCode : 500,
  };

  // Log operational errors at warn level, programming errors at error level
  if (err instanceof AppError && err.isOperational) {
    logger.warn('Operational error occurred', {
      error: {
        name: err.name,
        message: err.message,
        stack: err.stack,
      },
      ...errorContext,
    });
  } else {
    logger.error('Unexpected error occurred', {
      error: {
        name: err.name,
        message: err.message,
        stack: err.stack,
      },
      ...errorContext,
    });
  }
};

/**
 * Global error handler middleware
 * This should be the last middleware in the chain
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Get correlation ID from request
  const correlationId = (req as any).correlationId || 'unknown';

  // Log the error
  logError(err, req, correlationId);

  // Format and send error response
  const errorResponse = formatErrorResponse(err, req, correlationId);
  const statusCode = errorResponse.error.statusCode;

  // Set Retry-After header for rate limit and service unavailable errors
  if (err instanceof RateLimitError) {
    res.set('Retry-After', String(err.retryAfter));
  } else if (err instanceof ServiceUnavailableError && err.retryAfter) {
    res.set('Retry-After', String(err.retryAfter));
  }

  // Send error response
  res.status(statusCode).json(errorResponse);
};

/**
 * Async error wrapper
 * Wraps async route handlers to catch errors and pass them to error handler
 */
export const asyncHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * Not found handler
 * Handles requests to undefined routes
 */
export const notFoundHandler = (req: Request, res: Response, next: NextFunction): void => {
  const correlationId = (req as any).correlationId || 'unknown';
  const error = new AppError(
    `Route ${req.method} ${req.path} not found`,
    404,
    true,
    correlationId
  );
  next(error);
};
