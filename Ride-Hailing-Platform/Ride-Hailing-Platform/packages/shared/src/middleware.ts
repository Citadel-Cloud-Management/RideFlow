import { Request, Response, NextFunction, RequestHandler } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pinoHttp } from 'pino-http';
import { Logger } from 'pino';
import { StatusCodes } from 'http-status-codes';
import { AppError, formatErrorResponse, isOperationalError } from './errors';

// Extend Express Request to include custom properties
declare global {
  namespace Express {
    interface Request {
      requestId: string;
      userId?: string;
      startTime: number;
    }
  }
}

/**
 * Request ID middleware - adds unique ID to each request
 */
export function requestIdMiddleware(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.requestId = (req.headers['x-request-id'] as string) || uuidv4();
    req.startTime = Date.now();
    next();
  };
}

/**
 * Create HTTP logging middleware
 */
export function createHttpLogger(logger: Logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.requestId || uuidv4(),
    customLogLevel: (_req, res, err) => {
      if (res.statusCode >= 500 || err) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customSuccessMessage: (req, res) => {
      return `${req.method} ${req.url} ${res.statusCode}`;
    },
    customErrorMessage: (_req, res) => {
      return `Request failed with status ${res.statusCode}`;
    },
    customProps: (req) => ({
      requestId: req.requestId,
      userId: req.userId,
    }),
  });
}

/**
 * Error handling middleware
 */
export function errorHandler(logger: Logger) {
  return (err: Error, req: Request, res: Response, _next: NextFunction) => {
    const requestId = req.requestId || 'unknown';

    if (err instanceof AppError) {
      // Operational errors - expected
      logger.warn(
        {
          requestId,
          error: {
            code: err.code,
            message: err.message,
            statusCode: err.statusCode,
            details: err.details,
          },
        },
        'Operational error occurred'
      );

      return res.status(err.statusCode).json(formatErrorResponse(err));
    }

    // Programming errors - unexpected
    logger.error(
      {
        requestId,
        error: {
          name: err.name,
          message: err.message,
          stack: err.stack,
        },
      },
      'Unexpected error occurred'
    );

    // Don't leak internal errors to clients
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        requestId,
      },
    });
  };
}

/**
 * Not found handler for unknown routes
 */
export function notFoundHandler(): RequestHandler {
  return (req: Request, res: Response) => {
    res.status(StatusCodes.NOT_FOUND).json({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
      },
    });
  };
}

/**
 * Request timeout middleware
 */
export function timeoutMiddleware(timeoutMs: number = 30000): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const timeout = setTimeout(() => {
      if (!res.headersSent) {
        res.status(StatusCodes.GATEWAY_TIMEOUT).json({
          error: {
            code: 'TIMEOUT',
            message: 'Request timeout',
          },
        });
      }
    }, timeoutMs);

    res.on('finish', () => clearTimeout(timeout));
    res.on('close', () => clearTimeout(timeout));

    next();
  };
}

/**
 * Security headers middleware
 */
export function securityHeaders(): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.removeHeader('X-Powered-By');
    next();
  };
}

/**
 * Response time header middleware
 */
export function responseTimeMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      const duration = Date.now() - req.startTime;
      res.setHeader('X-Response-Time', `${duration}ms`);
    });
    next();
  };
}
