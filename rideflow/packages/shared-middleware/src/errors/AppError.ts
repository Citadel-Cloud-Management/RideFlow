/**
 * Standard error codes used across all RideFlow services
 */
export const errorCodes = {
  // Authentication & Authorization (1xxx)
  UNAUTHORIZED: 'AUTH_001',
  INVALID_TOKEN: 'AUTH_002',
  TOKEN_EXPIRED: 'AUTH_003',
  FORBIDDEN: 'AUTH_004',
  INVALID_CREDENTIALS: 'AUTH_005',
  SESSION_EXPIRED: 'AUTH_006',

  // Validation (2xxx)
  VALIDATION_ERROR: 'VAL_001',
  INVALID_INPUT: 'VAL_002',
  MISSING_REQUIRED_FIELD: 'VAL_003',
  INVALID_FORMAT: 'VAL_004',

  // Resource (3xxx)
  NOT_FOUND: 'RES_001',
  ALREADY_EXISTS: 'RES_002',
  CONFLICT: 'RES_003',
  RESOURCE_LOCKED: 'RES_004',

  // Ride (4xxx)
  RIDE_NOT_FOUND: 'RIDE_001',
  RIDE_ALREADY_ACTIVE: 'RIDE_002',
  RIDE_CANNOT_CANCEL: 'RIDE_003',
  RIDE_STATUS_INVALID: 'RIDE_004',
  NO_DRIVERS_AVAILABLE: 'RIDE_005',
  DRIVER_NOT_ASSIGNED: 'RIDE_006',

  // Driver (5xxx)
  DRIVER_NOT_FOUND: 'DRIVER_001',
  DRIVER_OFFLINE: 'DRIVER_002',
  DRIVER_BUSY: 'DRIVER_003',
  DRIVER_NOT_VERIFIED: 'DRIVER_004',
  DRIVER_SUSPENDED: 'DRIVER_005',

  // Payment (6xxx)
  PAYMENT_FAILED: 'PAY_001',
  INSUFFICIENT_FUNDS: 'PAY_002',
  INVALID_PAYMENT_METHOD: 'PAY_003',
  REFUND_FAILED: 'PAY_004',
  TRANSACTION_NOT_FOUND: 'PAY_005',

  // Rate Limiting (7xxx)
  RATE_LIMIT_EXCEEDED: 'RATE_001',
  TOO_MANY_REQUESTS: 'RATE_002',

  // External Services (8xxx)
  SERVICE_UNAVAILABLE: 'EXT_001',
  EXTERNAL_API_ERROR: 'EXT_002',
  TIMEOUT: 'EXT_003',

  // System (9xxx)
  INTERNAL_ERROR: 'SYS_001',
  DATABASE_ERROR: 'SYS_002',
  CACHE_ERROR: 'SYS_003',
  MESSAGING_ERROR: 'SYS_004',
} as const;

export type ErrorCode = (typeof errorCodes)[keyof typeof errorCodes];

/**
 * Custom application error class
 * Provides consistent error handling across all services
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode | string;
  public readonly isOperational: boolean;
  public readonly details?: Record<string, unknown>;
  public readonly timestamp: Date;
  public readonly requestId?: string;

  constructor(
    message: string,
    statusCode: number = 500,
    code: ErrorCode | string = errorCodes.INTERNAL_ERROR,
    options?: {
      isOperational?: boolean;
      details?: Record<string, unknown>;
      requestId?: string;
      cause?: Error;
    }
  ) {
    super(message, { cause: options?.cause });

    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = options?.isOperational ?? true;
    this.details = options?.details;
    this.timestamp = new Date();
    this.requestId = options?.requestId;

    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }

  /**
   * Convert error to JSON for API responses
   */
  toJSON(): Record<string, unknown> {
    return {
      error: {
        message: this.message,
        code: this.code,
        statusCode: this.statusCode,
        timestamp: this.timestamp.toISOString(),
        ...(this.requestId && { requestId: this.requestId }),
        ...(this.details && { details: this.details }),
      },
    };
  }

  /**
   * Create a 400 Bad Request error
   */
  static badRequest(
    message: string,
    code: ErrorCode | string = errorCodes.VALIDATION_ERROR,
    details?: Record<string, unknown>
  ): AppError {
    return new AppError(message, 400, code, { details });
  }

  /**
   * Create a 401 Unauthorized error
   */
  static unauthorized(
    message: string = 'Unauthorized',
    code: ErrorCode | string = errorCodes.UNAUTHORIZED
  ): AppError {
    return new AppError(message, 401, code);
  }

  /**
   * Create a 403 Forbidden error
   */
  static forbidden(
    message: string = 'Access denied',
    code: ErrorCode | string = errorCodes.FORBIDDEN
  ): AppError {
    return new AppError(message, 403, code);
  }

  /**
   * Create a 404 Not Found error
   */
  static notFound(
    resource: string = 'Resource',
    code: ErrorCode | string = errorCodes.NOT_FOUND
  ): AppError {
    return new AppError(`${resource} not found`, 404, code);
  }

  /**
   * Create a 409 Conflict error
   */
  static conflict(
    message: string,
    code: ErrorCode | string = errorCodes.CONFLICT
  ): AppError {
    return new AppError(message, 409, code);
  }

  /**
   * Create a 422 Unprocessable Entity error
   */
  static unprocessable(
    message: string,
    details?: Record<string, unknown>
  ): AppError {
    return new AppError(message, 422, errorCodes.VALIDATION_ERROR, { details });
  }

  /**
   * Create a 429 Too Many Requests error
   */
  static tooManyRequests(
    message: string = 'Too many requests',
    retryAfter?: number
  ): AppError {
    return new AppError(message, 429, errorCodes.TOO_MANY_REQUESTS, {
      details: retryAfter ? { retryAfter } : undefined,
    });
  }

  /**
   * Create a 500 Internal Server error
   */
  static internal(
    message: string = 'Internal server error',
    cause?: Error
  ): AppError {
    return new AppError(message, 500, errorCodes.INTERNAL_ERROR, {
      isOperational: false,
      cause,
    });
  }

  /**
   * Create a 503 Service Unavailable error
   */
  static serviceUnavailable(
    service: string,
    cause?: Error
  ): AppError {
    return new AppError(
      `Service unavailable: ${service}`,
      503,
      errorCodes.SERVICE_UNAVAILABLE,
      { cause }
    );
  }
}
