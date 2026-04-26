import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { trace, context, SpanStatusCode, Span } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';

interface TracingConfig {
  serviceName: string;
  serviceVersion: string;
  environment: string;
  jaegerEndpoint?: string;
  enabled?: boolean;
}

let sdk: NodeSDK | null = null;

export function initTracing(config: TracingConfig): void {
  if (!config.enabled) {
    console.log('Tracing disabled');
    return;
  }

  const exporter = new OTLPTraceExporter({
    url: config.jaegerEndpoint || 'http://jaeger-collector:4318/v1/traces',
  });

  sdk = new NodeSDK({
    resource: new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
      [SemanticResourceAttributes.SERVICE_VERSION]: config.serviceVersion,
      [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment,
    }),
    traceExporter: exporter,
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingPaths: ['/health', '/metrics'],
        },
        '@opentelemetry/instrumentation-express': {},
        '@opentelemetry/instrumentation-pg': {},
        '@opentelemetry/instrumentation-redis': {},
        '@opentelemetry/instrumentation-mongodb': {},
        '@opentelemetry/instrumentation-ioredis': {},
      }),
    ],
    textMapPropagator: new W3CTraceContextPropagator(),
  });

  sdk.start();
  console.log(`Tracing initialized for ${config.serviceName}`);

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk?.shutdown()
      .then(() => console.log('Tracing terminated'))
      .catch((err) => console.error('Error terminating tracing', err));
  });
}

// Get the tracer for manual instrumentation
export function getTracer(name: string = 'rideflow') {
  return trace.getTracer(name);
}

// Create a new span
export function startSpan(name: string, fn: (span: Span) => Promise<any>): Promise<any> {
  const tracer = getTracer();
  return tracer.startActiveSpan(name, async (span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  });
}

// Add attributes to current span
export function addSpanAttributes(attributes: Record<string, string | number | boolean>): void {
  const span = trace.getActiveSpan();
  if (span) {
    Object.entries(attributes).forEach(([key, value]) => {
      span.setAttribute(key, value);
    });
  }
}

// Add event to current span
export function addSpanEvent(name: string, attributes?: Record<string, string | number>): void {
  const span = trace.getActiveSpan();
  if (span) {
    span.addEvent(name, attributes);
  }
}

// Get current trace context for propagation
export function getTraceContext(): Record<string, string> {
  const headers: Record<string, string> = {};
  // Inject trace context into headers for cross-service calls
  return headers;
}

// Express middleware for tracing
export function tracingMiddleware(serviceName: string) {
  return (req: any, res: any, next: any) => {
    const span = trace.getActiveSpan();
    if (span) {
      span.setAttribute('http.route', req.route?.path || req.path);
      span.setAttribute('user.id', req.user?.id || 'anonymous');
      span.setAttribute('service.name', serviceName);
    }
    next();
  };
}
