import { Request, Response, NextFunction } from 'express';
import { trace, context, SpanStatusCode } from '@opentelemetry/api';
import { performanceMetrics, errorMetrics } from './metrics';

export function observabilityMiddleware(serviceName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    const tracer = trace.getTracer(serviceName);

    // Get or create span
    const span = trace.getActiveSpan();

    // Add custom attributes
    if (span) {
      span.setAttribute('http.route', req.route?.path || req.path);
      span.setAttribute('service.name', serviceName);

      if (req.user) {
        span.setAttribute('user.id', req.user.id);
        span.setAttribute('user.role', req.user.role);
      }
    }

    // Track response
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const labels = {
        method: req.method,
        route: req.route?.path || req.path,
        status_code: String(res.statusCode),
        service: serviceName,
      };

      // Record request duration
      performanceMetrics.requestDuration.record(duration, labels);

      // Record errors
      if (res.statusCode >= 400) {
        errorMetrics.errors.add(1, {
          ...labels,
          error_type: res.statusCode >= 500 ? 'server' : 'client',
        });
      }

      // Update span status
      if (span) {
        if (res.statusCode >= 400) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: `HTTP ${res.statusCode}`,
          });
        } else {
          span.setStatus({ code: SpanStatusCode.OK });
        }
      }
    });

    next();
  };
}

// Request ID middleware
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const requestId = req.headers['x-request-id'] || generateRequestId();
  req.headers['x-request-id'] = requestId as string;
  res.setHeader('x-request-id', requestId);

  const span = trace.getActiveSpan();
  if (span) {
    span.setAttribute('request.id', requestId as string);
  }

  next();
}

function generateRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}
