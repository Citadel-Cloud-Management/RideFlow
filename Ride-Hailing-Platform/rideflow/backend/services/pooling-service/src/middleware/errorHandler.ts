import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

/**
 * Base error class for pooling service
 */
export class PoolingError extends Error {
  public statusCode: number;
  public code: string;
  public details?: any;

  constructor(message: string, statusCode: number = 500, code: string = 'POOLING_ERROR', details?: any) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

/**
 * Pool request not found error
 */
export class PoolRequestNotFoundError extends PoolingError {
  constructor(requestId: string) {
    super(
      `Pool request with ID ${requestId} not found`,
      404,
      'POOL_REQUEST_NOT_FOUND',
      { requestId }
    );
  }
}

/**
 * Pool ride not found error
 */
export class PoolRideNotFoundError extends PoolingError {
  constructor(poolRideId: string) {
    super(
      `Pool ride with ID ${poolRideId} not found`,
      404,
      'POOL_RIDE_NOT_FOUND',
      { poolRideId }
    );
  }
}

/**
 * Pool full error
 */
export class PoolFullError extends PoolingError {
  constructor(poolRideId: string, maxPassengers: number) {
    super(
      `Pool ride ${poolRideId} is full (max ${maxPassengers} passengers)`,
      400,
      'POOL_FULL',
      { poolRideId, maxPassengers }
    );
  }
}

/**
 * No compatible pools found error
 */
export class NoCompatiblePoolsError extends PoolingError {
  constructor(requestId: string) {
    super(
      'No compatible pool rides found for your request',
      404,
      'NO_COMPATIBLE_POOLS',
      { requestId }
    );
  }
}

/**
 * Incompatible route error
 */
export class IncompatibleRouteError extends PoolingError {
  constructor(reason: string, details?: any) {
    super(
      `Route is not compatible: ${reason}`,
      400,
      'INCOMPATIBLE_ROUTE',
      details
    );
  }
}

/**
 * Detour too long error
 */
export class DetourTooLongError extends PoolingError {
  constructor(detourPercentage: number, maxDetourPercentage: number) {
    super(
      `Detour would be ${detourPercentage.toFixed(1)}% but max allowed is ${maxDetourPercentage}%`,
      400,
      'DETOUR_TOO_LONG',
      { detourPercentage, maxDetourPercentage }
    );
  }
}

/**
 * Invalid pool status error
 */
export class InvalidPoolStatusError extends PoolingError {
  constructor(currentStatus: string, requiredStatus: string | string[]) {
    const required = Array.isArray(requiredStatus) ? requiredStatus.join(' or ') : requiredStatus;
    super(
      `Pool ride status is '${currentStatus}' but must be '${required}' for this operation`,
      400,
      'INVALID_POOL_STATUS',
      { currentStatus, requiredStatus }
    );
  }
}

/**
 * Passenger not found error
 */
export class PassengerNotFoundError extends PoolingError {
  constructor(passengerId: string) {
    super(
      `Passenger with ID ${passengerId} not found`,
      404,
      'PASSENGER_NOT_FOUND',
      { passengerId }
    );
  }
}

/**
 * Invalid passenger status error
 */
export class InvalidPassengerStatusError extends PoolingError {
  constructor(currentStatus: string, requiredStatus: string) {
    super(
      `Passenger status is '${currentStatus}' but must be '${requiredStatus}' for this operation`,
      400,
      'INVALID_PASSENGER_STATUS',
      { currentStatus, requiredStatus }
    );
  }
}

/**
 * Request expired error
 */
export class RequestExpiredError extends PoolingError {
  constructor(requestId: string, expiresAt: Date) {
    super(
      `Pool request ${requestId} expired at ${expiresAt.toISOString()}`,
      400,
      'REQUEST_EXPIRED',
      { requestId, expiresAt }
    );
  }
}

/**
 * Fare exceeds maximum error
 */
export class FareExceedsMaximumError extends PoolingError {
  constructor(fare: number, maxAcceptableFare: number) {
    super(
      `Estimated fare of ${fare} exceeds maximum acceptable fare of ${maxAcceptableFare}`,
      400,
      'FARE_EXCEEDS_MAXIMUM',
      { fare, maxAcceptableFare }
    );
  }
}

/**
 * Distance too far error
 */
export class DistanceTooFarError extends PoolingError {
  constructor(distance: number, maxDistance: number) {
    super(
      `Distance of ${distance}m exceeds maximum of ${maxDistance}m`,
      400,
      'DISTANCE_TOO_FAR',
      { distance, maxDistance }
    );
  }
}

/**
 * Validation error
 */
export class ValidationError extends PoolingError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

/**
 * Database error
 */
export class DatabaseError extends PoolingError {
  constructor(message: string, originalError?: any) {
    super(
      `Database operation failed: ${message}`,
      500,
      'DATABASE_ERROR',
      { originalError: originalError?.message }
    );
  }
}

/**
 * External service error
 */
export class ExternalServiceError extends PoolingError {
  constructor(service: string, message: string) {
    super(
      `External service error (${service}): ${message}`,
      503,
      'EXTERNAL_SERVICE_ERROR',
      { service }
    );
  }
}

/**
 * Error response interface
 */
interface ErrorResponse {
  success: false;
  error: string;
  code: string;
  message: string;
  details?: any;
  stack?: string;
}

/**
 * Global error handler middleware
 * Catches all errors and formats them consistently
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Log error for debugging
  console.error('Error occurred:', {
    name: err.name,
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    const response: ErrorResponse = {
      success: false,
      error: 'Validation Error',
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.errors.map((e: { path: (string | number)[]; message: string; code: string }) => ({
        path: e.path.join('.'),
        message: e.message,
        code: e.code,
      })),
    };
    res.status(400).json(response);
    return;
  }

  // Handle custom pooling errors
  if (err instanceof PoolingError) {
    const response: ErrorResponse = {
      success: false,
      error: err.name,
      code: err.code,
      message: err.message,
      details: err.details,
    };

    // Include stack trace in development
    if (process.env.NODE_ENV === 'development') {
      response.stack = err.stack;
    }

    res.status(err.statusCode).json(response);
    return;
  }

  // Handle Prisma errors
  if (err.name === 'PrismaClientKnownRequestError') {
    const prismaError = err as any;
    let message = 'Database operation failed';
    let statusCode = 500;

    // Handle specific Prisma error codes
    switch (prismaError.code) {
      case 'P2002':
        message = 'A record with this data already exists';
        statusCode = 409;
        break;
      case 'P2025':
        message = 'Record not found';
        statusCode = 404;
        break;
      case 'P2003':
        message = 'Foreign key constraint failed';
        statusCode = 400;
        break;
    }

    const response: ErrorResponse = {
      success: false,
      error: 'Database Error',
      code: 'DATABASE_ERROR',
      message,
      details: {
        code: prismaError.code,
        meta: prismaError.meta,
      },
    };

    res.status(statusCode).json(response);
    return;
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    const response: ErrorResponse = {
      success: false,
      error: 'Authentication Error',
      code: 'AUTH_ERROR',
      message: err.message,
    };

    res.status(401).json(response);
    return;
  }

  // Handle generic errors
  const response: ErrorResponse = {
    success: false,
    error: err.name || 'Internal Server Error',
    code: 'INTERNAL_ERROR',
    message: err.message || 'An unexpected error occurred',
  };

  // Include stack trace in development
  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(500).json(response);
};

/**
 * Async handler wrapper
 * Wraps async route handlers to catch errors
 */
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * Not found handler
 * Handles requests to undefined routes
 */
export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    success: false,
    error: 'Not Found',
    code: 'ROUTE_NOT_FOUND',
    message: `Route ${req.method} ${req.path} not found`,
  });
};
