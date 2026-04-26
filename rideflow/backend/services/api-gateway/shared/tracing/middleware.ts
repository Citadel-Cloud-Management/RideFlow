/**
 * Express Middleware for OpenTelemetry Trace Context Propagation
 *
 * This middleware ensures trace context is properly propagated
 * across service boundaries and adds RideFlow-specific attributes.
 */

import { Request, Response, NextFunction } from 'express';
import { trace, context, propagation, SpanStatusCode } from '@opentelemetry/api';
import {
  RIDEFLOW_ATTRIBUTES,
  addRideFlowAttributes,
  getCurrentTraceId,
  getCurrentSpanId,
} from './index';

// Extend Express Request type to include tracing properties only
// Note: The user property is defined in src/middleware/auth.ts with JWTPayload type
declare global {
  namespace Express {
    interface Request {
      traceId?: string;
      spanId?: string;
    }
  }
}

/**
 * Middleware to propagate trace context and add custom headers
 */
export function traceContextMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Extract trace context from incoming headers
    const activeContext = propagation.extract(context.active(), req.headers);

    context.with(activeContext, () => {
      const span = trace.getActiveSpan();

      if (span) {
        // Add request metadata to span
        span.setAttribute('http.request.id', req.headers['x-request-id'] as string || '');
        span.setAttribute('http.user_agent', req.headers['user-agent'] || '');
        span.setAttribute('http.client_ip', req.ip || req.socket.remoteAddress || '');

        // Store trace IDs on request for downstream use
        req.traceId = getCurrentTraceId();
        req.spanId = getCurrentSpanId();

        // Add trace headers to response for client-side correlation
        if (req.traceId) {
          res.setHeader('X-Trace-Id', req.traceId);
        }
        if (req.spanId) {
          res.setHeader('X-Span-Id', req.spanId);
        }
      }

      // Continue with next middleware
      next();
    });
  };
}

/**
 * Middleware to add user context to traces
 * Should be used after authentication middleware
 */
export function userContextMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.user) {
      // Use type assertion to access properties that may exist on the user object
      const user = req.user as { userId?: string; sessionId?: string };
      addRideFlowAttributes({
        userId: user.userId,
        sessionId: user.sessionId,
      });
    }
    next();
  };
}

/**
 * Middleware to add ride context to traces
 * Extracts ride-related IDs from request params/body
 */
export function rideContextMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rideId = req.params.rideId || req.body?.rideId;
    const driverId = req.params.driverId || req.body?.driverId;

    if (rideId || driverId) {
      addRideFlowAttributes({
        rideId,
        driverId,
      });
    }
    next();
  };
}

/**
 * Error handling middleware that records errors on spans
 */
export function traceErrorMiddleware() {
  return (error: Error, req: Request, res: Response, next: NextFunction): void => {
    const span = trace.getActiveSpan();

    if (span) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error.message,
      });
      span.recordException(error);

      // Add error details as attributes
      span.setAttribute('error.type', error.name);
      span.setAttribute('error.message', error.message);
      if (error.stack) {
        span.setAttribute('error.stack', error.stack.substring(0, 1000)); // Limit stack trace length
      }
    }

    next(error);
  };
}

/**
 * Create headers for propagating trace context to downstream services
 */
export function getTraceHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  propagation.inject(context.active(), headers);
  return headers;
}

/**
 * Helper to inject trace context into outgoing HTTP requests
 */
export function injectTraceContext(headers: Record<string, string>): Record<string, string> {
  const enrichedHeaders = { ...headers };
  propagation.inject(context.active(), enrichedHeaders);

  // Add trace ID as custom header for easier debugging
  const traceId = getCurrentTraceId();
  if (traceId) {
    enrichedHeaders['X-Trace-Id'] = traceId;
  }

  return enrichedHeaders;
}

/**
 * Middleware for logging with trace context
 */
export function createTracedLogger(logger: any) {
  return {
    info: (message: string, meta?: object) => {
      logger.info(message, {
        ...meta,
        traceId: getCurrentTraceId(),
        spanId: getCurrentSpanId(),
      });
    },
    error: (message: string, error?: Error, meta?: object) => {
      logger.error(message, {
        ...meta,
        traceId: getCurrentTraceId(),
        spanId: getCurrentSpanId(),
        error: error ? { message: error.message, stack: error.stack } : undefined,
      });
    },
    warn: (message: string, meta?: object) => {
      logger.warn(message, {
        ...meta,
        traceId: getCurrentTraceId(),
        spanId: getCurrentSpanId(),
      });
    },
    debug: (message: string, meta?: object) => {
      logger.debug(message, {
        ...meta,
        traceId: getCurrentTraceId(),
        spanId: getCurrentSpanId(),
      });
    },
  };
}
