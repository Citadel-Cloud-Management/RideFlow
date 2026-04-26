/**
 * Tracing middleware for API Gateway
 * Provides trace context propagation and error tracking
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

// Extend Request type for trace context
interface TracedRequest extends Request {
  traceId?: string;
  spanId?: string;
}

/**
 * Middleware to extract and propagate trace context from headers
 */
export function traceContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const tracedReq = req as TracedRequest;
  const traceId = (req.headers['x-trace-id'] as string) || generateTraceId();
  const spanId = generateSpanId();

  tracedReq.traceId = traceId;
  tracedReq.spanId = spanId;

  // Propagate trace ID in response headers
  res.setHeader('x-trace-id', traceId);

  next();
}

/**
 * Middleware to add user context to trace
 */
export function userContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  // User context is added to headers for downstream services
  const user = (req as any).user;
  if (user?.id) {
    res.setHeader('x-user-id', user.id);
  }
  next();
}

/**
 * Middleware to handle and record trace errors
 */
export function traceErrorMiddleware(err: Error, req: Request, res: Response, next: NextFunction): void {
  const tracedReq = req as TracedRequest;
  // Log error with trace context
  console.error('Request error', {
    traceId: tracedReq.traceId,
    error: err.message,
    stack: err.stack,
  });
  next(err);
}

/**
 * Get trace headers for propagation to downstream services
 */
export function getTraceHeaders(req: Request): Record<string, string> {
  const tracedReq = req as TracedRequest;
  const headers: Record<string, string> = {};

  if (tracedReq.traceId) {
    headers['x-trace-id'] = tracedReq.traceId;
  }
  if (tracedReq.spanId) {
    headers['x-span-id'] = tracedReq.spanId;
    headers['traceparent'] = `00-${tracedReq.traceId || generateTraceId()}-${tracedReq.spanId}-01`;
  }

  return headers;
}

/**
 * Get current trace ID from request
 */
export function getCurrentTraceId(req?: Request): string | undefined {
  if (req) {
    return (req as TracedRequest).traceId;
  }
  return undefined;
}

// Helper functions
function generateTraceId(): string {
  return crypto.randomBytes(16).toString('hex');
}

function generateSpanId(): string {
  return crypto.randomBytes(8).toString('hex');
}
