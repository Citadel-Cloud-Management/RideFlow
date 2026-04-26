import { ZodError } from 'zod';
import { AppError, errorCodes, type ErrorCode } from './AppError.js';

/**
 * Check if an error is an AppError instance
 */
export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Create an AppError from various error types
 */
export function createError(
  error: unknown,
  requestId?: string
): AppError {
  // Already an AppError
  if (isAppError(error)) {
    if (requestId && !error.requestId) {
      return new AppError(error.message, error.statusCode, error.code, {
        isOperational: error.isOperational,
        details: error.details,
        requestId,
        cause: error.cause instanceof Error ? error.cause : undefined,
      });
    }
    return error;
  }

  // Zod validation error
  if (error instanceof ZodError) {
    const details: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const path = issue.path.join('.');
      if (!details[path]) {
        details[path] = [];
      }
      details[path].push(issue.message);
    }
    return new AppError('Validation failed', 400, errorCodes.VALIDATION_ERROR, {
      details: { fields: details },
      requestId,
    });
  }

  // Standard Error
  if (error instanceof Error) {
    // Check for known error types
    if (error.name === 'TokenExpiredError') {
      return new AppError('Token expired', 401, errorCodes.TOKEN_EXPIRED, {
        requestId,
      });
    }
    if (error.name === 'JsonWebTokenError') {
      return new AppError('Invalid token', 401, errorCodes.INVALID_TOKEN, {
        requestId,
      });
    }

    return new AppError(
      error.message || 'An unexpected error occurred',
      500,
      errorCodes.INTERNAL_ERROR,
      {
        isOperational: false,
        requestId,
        cause: error,
      }
    );
  }

  // Unknown error type
  return new AppError(
    'An unexpected error occurred',
    500,
    errorCodes.INTERNAL_ERROR,
    {
      isOperational: false,
      requestId,
    }
  );
}

/**
 * Format error for logging
 */
export function formatError(error: AppError): Record<string, unknown> {
  return {
    name: error.name,
    message: error.message,
    code: error.code,
    statusCode: error.statusCode,
    isOperational: error.isOperational,
    timestamp: error.timestamp.toISOString(),
    requestId: error.requestId,
    details: error.details,
    stack: error.stack,
    cause: error.cause instanceof Error ? {
      name: error.cause.name,
      message: error.cause.message,
      stack: error.cause.stack,
    } : undefined,
  };
}

/**
 * Error code to HTTP status code mapping
 */
export const errorCodeToStatus: Record<ErrorCode, number> = {
  // Auth errors
  [errorCodes.UNAUTHORIZED]: 401,
  [errorCodes.INVALID_TOKEN]: 401,
  [errorCodes.TOKEN_EXPIRED]: 401,
  [errorCodes.FORBIDDEN]: 403,
  [errorCodes.INVALID_CREDENTIALS]: 401,
  [errorCodes.SESSION_EXPIRED]: 401,

  // Validation errors
  [errorCodes.VALIDATION_ERROR]: 400,
  [errorCodes.INVALID_INPUT]: 400,
  [errorCodes.MISSING_REQUIRED_FIELD]: 400,
  [errorCodes.INVALID_FORMAT]: 400,

  // Resource errors
  [errorCodes.NOT_FOUND]: 404,
  [errorCodes.ALREADY_EXISTS]: 409,
  [errorCodes.CONFLICT]: 409,
  [errorCodes.RESOURCE_LOCKED]: 423,

  // Ride errors
  [errorCodes.RIDE_NOT_FOUND]: 404,
  [errorCodes.RIDE_ALREADY_ACTIVE]: 409,
  [errorCodes.RIDE_CANNOT_CANCEL]: 400,
  [errorCodes.RIDE_STATUS_INVALID]: 400,
  [errorCodes.NO_DRIVERS_AVAILABLE]: 503,
  [errorCodes.DRIVER_NOT_ASSIGNED]: 400,

  // Driver errors
  [errorCodes.DRIVER_NOT_FOUND]: 404,
  [errorCodes.DRIVER_OFFLINE]: 400,
  [errorCodes.DRIVER_BUSY]: 409,
  [errorCodes.DRIVER_NOT_VERIFIED]: 403,
  [errorCodes.DRIVER_SUSPENDED]: 403,

  // Payment errors
  [errorCodes.PAYMENT_FAILED]: 402,
  [errorCodes.INSUFFICIENT_FUNDS]: 402,
  [errorCodes.INVALID_PAYMENT_METHOD]: 400,
  [errorCodes.REFUND_FAILED]: 500,
  [errorCodes.TRANSACTION_NOT_FOUND]: 404,

  // Rate limiting
  [errorCodes.RATE_LIMIT_EXCEEDED]: 429,
  [errorCodes.TOO_MANY_REQUESTS]: 429,

  // External services
  [errorCodes.SERVICE_UNAVAILABLE]: 503,
  [errorCodes.EXTERNAL_API_ERROR]: 502,
  [errorCodes.TIMEOUT]: 504,

  // System errors
  [errorCodes.INTERNAL_ERROR]: 500,
  [errorCodes.DATABASE_ERROR]: 500,
  [errorCodes.CACHE_ERROR]: 500,
  [errorCodes.MESSAGING_ERROR]: 500,
};
