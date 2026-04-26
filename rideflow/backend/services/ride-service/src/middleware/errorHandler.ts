import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';
import { config } from '../config/index';

// ===========================================
// CUSTOM ERROR CLASS
// ===========================================
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    details?: any,
    isOperational: boolean = true
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

// ===========================================
// ERROR TYPES
// ===========================================
export class NotFoundError extends AppError {
  constructor(resource: string = 'Resource') {
    super(`${resource} not found`, 404);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized') {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden') {
    super(message, 403);
  }
}

export class ValidationError extends AppError {
  constructor(message: string = 'Validation failed', details?: any) {
    super(message, 400, details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = 'Conflict') {
    super(message, 409);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message: string = 'Too many requests') {
    super(message, 429);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message: string = 'Service temporarily unavailable') {
    super(message, 503);
  }
}

// ===========================================
// ERROR HANDLER MIDDLEWARE
// ===========================================
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Default error values
  let statusCode = 500;
  let message = 'Internal server error';
  let details: any = undefined;
  let isOperational = false;

  // Handle AppError instances
  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;
    isOperational = err.isOperational;
  }

  // Handle Axios errors (from service calls)
  if (err.name === 'AxiosError') {
    const axiosError = err as any;
    statusCode = axiosError.response?.status || 503;
    message = axiosError.response?.data?.message || 'External service error';
    isOperational = true;
  }

  // Handle Prisma errors
  if (err.name === 'PrismaClientKnownRequestError') {
    const prismaError = err as any;
    switch (prismaError.code) {
      case 'P2002':
        statusCode = 409;
        message = 'A record with this value already exists';
        break;
      case 'P2025':
        statusCode = 404;
        message = 'Record not found';
        break;
      default:
        statusCode = 400;
        message = 'Database error';
    }
    isOperational = true;
  }

  // Handle MongoDB errors
  if (err.name === 'MongoServerError') {
    const mongoError = err as any;
    if (mongoError.code === 11000) {
      statusCode = 409;
      message = 'Duplicate key error';
    }
    isOperational = true;
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token';
    isOperational = true;
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expired';
    isOperational = true;
  }

  // Log error
  if (isOperational) {
    logger.warn({
      err: {
        message: err.message,
        statusCode,
        stack: config.env === 'development' ? err.stack : undefined,
      },
      request: {
        method: req.method,
        url: req.url,
        params: req.params,
        query: req.query,
        userId: req.user?.id,
      },
    }, 'Operational error');
  } else {
    logger.error({
      err: {
        message: err.message,
        name: err.name,
        stack: err.stack,
      },
      request: {
        method: req.method,
        url: req.url,
        params: req.params,
        query: req.query,
        body: req.body,
        userId: req.user?.id,
      },
    }, 'Unexpected error');
  }

  // Send response
  const response: any = {
    success: false,
    error: {
      message,
      statusCode,
    },
  };

  // Include details in development or for validation errors
  if (details && (config.env === 'development' || statusCode === 400)) {
    response.error.details = details;
  }

  // Include stack trace in development
  if (config.env === 'development' && !isOperational) {
    response.error.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

// ===========================================
// NOT FOUND HANDLER
// ===========================================
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      message: `Route ${req.method} ${req.url} not found`,
      statusCode: 404,
    },
  });
}

// ===========================================
// ASYNC HANDLER WRAPPER
// ===========================================
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
