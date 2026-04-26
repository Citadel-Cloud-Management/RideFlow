import type { Request, Response, NextFunction, ErrorRequestHandler } from 'express';
import { AppError, errorCodes } from '../errors/AppError.js';
import { createError, formatError } from '../errors/errorUtils.js';

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/**
 * Global error handling middleware
 * Should be registered last in the middleware chain
 */
export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Convert to AppError
  const error = createError(err, req.requestId);

  // Log error (non-operational errors should be investigated)
  const logError = formatError(error);
  if (error.isOperational) {
    console.warn('Operational error:', logError);
  } else {
    console.error('Unexpected error:', logError);
  }

  // Determine response based on environment
  const isDevelopment = process.env.NODE_ENV === 'development';

  // Build response
  const response: Record<string, unknown> = {
    success: false,
    error: {
      message: error.isOperational ? error.message : 'Internal server error',
      code: error.code,
      ...(error.requestId && { requestId: error.requestId }),
      ...(error.details && { details: error.details }),
      ...(isDevelopment && !error.isOperational && { stack: error.stack }),
    },
  };

  res.status(error.statusCode).json(response);
};

/**
 * 404 Not Found handler
 * Should be registered after all routes
 */
export const notFoundHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const error = new AppError(
    `Route not found: ${req.method} ${req.originalUrl}`,
    404,
    errorCodes.NOT_FOUND,
    { requestId: req.requestId }
  );
  next(error);
};
