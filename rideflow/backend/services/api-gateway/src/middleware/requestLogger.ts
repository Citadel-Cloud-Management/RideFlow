import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

/**
 * Sensitive fields to exclude from logging
 */
const SENSITIVE_FIELDS = [
  'password',
  'token',
  'authorization',
  'cookie',
  'secret',
  'apikey',
  'api_key',
  'access_token',
  'refresh_token',
  'credit_card',
  'cvv',
  'ssn',
];

/**
 * Sanitize object by removing sensitive data
 */
const sanitizeObject = (obj: any): any => {
  if (!obj || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }

  const sanitized: any = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();

    // Check if field is sensitive
    const isSensitive = SENSITIVE_FIELDS.some((field) =>
      lowerKey.includes(field)
    );

    if (isSensitive) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object') {
      sanitized[key] = sanitizeObject(value);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
};

/**
 * Extract request metadata for logging
 */
const getRequestMetadata = (req: Request) => {
  return {
    method: req.method,
    path: req.path,
    query: sanitizeObject(req.query),
    ip: req.ip || req.socket.remoteAddress,
    userAgent: req.get('user-agent'),
    referer: req.get('referer'),
    userId: (req as any).user?.userId,
    role: (req as any).user?.role,
  };
};

/**
 * Extract request headers (sanitized)
 */
const getRequestHeaders = (req: Request) => {
  const headers = { ...req.headers };

  // Sanitize authorization header
  if (headers.authorization) {
    headers.authorization = '[REDACTED]';
  }

  // Sanitize cookie header
  if (headers.cookie) {
    headers.cookie = '[REDACTED]';
  }

  return headers;
};

/**
 * Extract request body (sanitized)
 */
const getRequestBody = (req: Request) => {
  if (!req.body || Object.keys(req.body).length === 0) {
    return undefined;
  }
  return sanitizeObject(req.body);
};

/**
 * Request logger middleware
 * Logs incoming requests and outgoing responses
 * Generates and propagates correlation IDs
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();

  // Generate or extract correlation ID
  const correlationId =
    (req.get('x-correlation-id') as string) ||
    (req.get('x-request-id') as string) ||
    uuidv4();

  // Attach correlation ID to request object
  (req as any).correlationId = correlationId;

  // Set correlation ID in response headers
  res.set('X-Correlation-ID', correlationId);

  // Log incoming request
  logger.info('Incoming request', {
    correlationId,
    ...getRequestMetadata(req),
    headers: getRequestHeaders(req),
    body: getRequestBody(req),
  });

  // Capture the original end function
  const originalEnd = res.end;
  let responseBody: any;

  // Override res.json to capture response body
  const originalJson = res.json.bind(res);
  res.json = function (body: any) {
    responseBody = body;
    return originalJson(body);
  };

  // Override res.end to log after response is sent
  res.end = function (chunk?: any, encoding?: any, callback?: any): Response {
    // Calculate response time
    const duration = Date.now() - startTime;

    // Determine log level based on status code
    const statusCode = res.statusCode;
    let logLevel: 'info' | 'warn' | 'error' = 'info';

    if (statusCode >= 500) {
      logLevel = 'error';
    } else if (statusCode >= 400) {
      logLevel = 'warn';
    }

    // Prepare response metadata
    const responseMetadata = {
      correlationId,
      ...getRequestMetadata(req),
      statusCode,
      duration,
      contentLength: res.get('content-length'),
    };

    // Log response
    logger[logLevel]('Outgoing response', {
      ...responseMetadata,
      responseBody: responseBody ? sanitizeObject(responseBody) : undefined,
    });

    // Performance warning for slow requests
    if (duration > 5000) {
      logger.warn('Slow request detected', {
        correlationId,
        path: req.path,
        method: req.method,
        duration,
        threshold: 5000,
      });
    }

    // Call original end function
    return originalEnd.call(this, chunk, encoding, callback) as Response;
  };

  next();
};

/**
 * Correlation ID middleware
 * Simpler version that only handles correlation ID
 */
export const correlationIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const correlationId =
    (req.get('x-correlation-id') as string) ||
    (req.get('x-request-id') as string) ||
    uuidv4();

  (req as any).correlationId = correlationId;
  res.set('X-Correlation-ID', correlationId);

  next();
};

/**
 * Performance timing middleware
 * Adds Server-Timing header with performance metrics
 */
export const performanceTimingMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const startTime = process.hrtime.bigint();

  // Capture original end
  const originalEnd = res.end;

  res.end = function (chunk?: any, encoding?: any, callback?: any): Response {
    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1_000_000; // Convert to milliseconds

    // Add Server-Timing header
    res.set('Server-Timing', `total;dur=${duration.toFixed(2)}`);

    return originalEnd.call(this, chunk, encoding, callback) as Response;
  };

  next();
};
