/**
 * OpenTelemetry Distributed Tracing Configuration for RideFlow Platform
 *
 * IMPORTANT: This file must be imported at the very top of your application,
 * before any other imports, to ensure proper instrumentation.
 *
 * Usage:
 * ```typescript
 * import { initTracing } from '@rideflow/tracing';
 * initTracing({ serviceName: 'my-service' });
 * // ... rest of your imports
 * ```
 */

import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-grpc';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';
import {
  SEMRESATTRS_SERVICE_NAME,
  SEMRESATTRS_SERVICE_VERSION,
  SEMRESATTRS_DEPLOYMENT_ENVIRONMENT,
} from '@opentelemetry/semantic-conventions';
import { SpanStatusCode, trace, context, Span, SpanKind } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';

// Custom semantic attribute keys for RideFlow domain
export const RIDEFLOW_ATTRIBUTES = {
  RIDE_ID: 'rideflow.ride.id',
  USER_ID: 'rideflow.user.id',
  DRIVER_ID: 'rideflow.driver.id',
  TRIP_STATUS: 'rideflow.trip.status',
  VEHICLE_TYPE: 'rideflow.vehicle.type',
  PAYMENT_ID: 'rideflow.payment.id',
  PAYMENT_STATUS: 'rideflow.payment.status',
  REQUEST_ID: 'rideflow.request.id',
  SESSION_ID: 'rideflow.session.id',
  CORRELATION_ID: 'rideflow.correlation.id',
} as const;

export interface TracingConfig {
  serviceName: string;
  serviceVersion?: string;
  environment?: string;
  jaegerEndpoint?: string;
  enableMetrics?: boolean;
  enableLogging?: boolean;
  samplingRatio?: number;
  additionalInstrumentations?: any[];
}

let sdk: NodeSDK | null = null;

/**
 * Initialize OpenTelemetry tracing
 *
 * @param config - Tracing configuration options
 */
export function initTracing(config: TracingConfig): void {
  const {
    serviceName,
    serviceVersion = '1.0.0',
    environment = process.env.NODE_ENV || 'development',
    jaegerEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4317',
    enableMetrics = true,
    enableLogging = environment !== 'production',
    samplingRatio = environment === 'production' ? 0.1 : 1.0,
    additionalInstrumentations = [],
  } = config;

  // Enable diagnostic logging in non-production environments
  if (enableLogging) {
    diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO);
  }

  // Create resource with service information
  const resource = new Resource({
    [SEMRESATTRS_SERVICE_NAME]: serviceName,
    [SEMRESATTRS_SERVICE_VERSION]: serviceVersion,
    [SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]: environment,
  });

  // Configure OTLP trace exporter for Jaeger
  const traceExporter = new OTLPTraceExporter({
    url: jaegerEndpoint,
  });

  // Configure metric reader if metrics are enabled
  const metricReader = enableMetrics
    ? new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
          url: jaegerEndpoint,
        }),
        exportIntervalMillis: 60000, // Export every minute
      })
    : undefined;

  // Initialize the SDK with auto-instrumentations
  sdk = new NodeSDK({
    resource,
    traceExporter,
    // Use type assertion to resolve PeriodicExportingMetricReader compatibility with MetricReader
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    metricReader: metricReader as any,
    textMapPropagator: new W3CTraceContextPropagator(),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Express instrumentation configuration
        '@opentelemetry/instrumentation-express': {
          enabled: true,
        },
        // HTTP instrumentation configuration
        '@opentelemetry/instrumentation-http': {
          enabled: true,
          ignoreIncomingRequestHook: (request) => {
            // Ignore health check endpoints
            const url = request.url || '';
            return url === '/health' || url === '/ready' || url === '/metrics';
          },
        },
        // Redis instrumentation configuration
        '@opentelemetry/instrumentation-redis-4': {
          enabled: true,
        },
        '@opentelemetry/instrumentation-ioredis': {
          enabled: true,
        },
        // PostgreSQL instrumentation configuration
        '@opentelemetry/instrumentation-pg': {
          enabled: true,
          enhancedDatabaseReporting: true,
        },
        // MongoDB instrumentation configuration
        '@opentelemetry/instrumentation-mongodb': {
          enabled: true,
          enhancedDatabaseReporting: true,
        },
        // gRPC instrumentation
        '@opentelemetry/instrumentation-grpc': {
          enabled: true,
        },
        // DNS instrumentation (disable to reduce noise)
        '@opentelemetry/instrumentation-dns': {
          enabled: false,
        },
        // FS instrumentation (disable to reduce noise)
        '@opentelemetry/instrumentation-fs': {
          enabled: false,
        },
      }),
      ...additionalInstrumentations,
    ],
  });

  // Start the SDK
  sdk.start();

  // Graceful shutdown
  const shutdown = async () => {
    try {
      await sdk?.shutdown();
      console.log('Tracing SDK shut down successfully');
    } catch (error) {
      console.error('Error shutting down tracing SDK:', error);
    }
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  console.log(`OpenTelemetry tracing initialized for service: ${serviceName}`);
}

/**
 * Get the current tracer instance
 */
export function getTracer(name?: string) {
  return trace.getTracer(name || 'rideflow-tracer');
}

/**
 * Create a new span with RideFlow-specific attributes
 */
export function createSpan(
  name: string,
  options?: {
    kind?: SpanKind;
    attributes?: Record<string, string | number | boolean>;
    rideId?: string;
    userId?: string;
    driverId?: string;
  }
): Span {
  const tracer = getTracer();
  const span = tracer.startSpan(name, {
    kind: options?.kind || SpanKind.INTERNAL,
    attributes: options?.attributes,
  });

  // Add RideFlow-specific attributes if provided
  if (options?.rideId) {
    span.setAttribute(RIDEFLOW_ATTRIBUTES.RIDE_ID, options.rideId);
  }
  if (options?.userId) {
    span.setAttribute(RIDEFLOW_ATTRIBUTES.USER_ID, options.userId);
  }
  if (options?.driverId) {
    span.setAttribute(RIDEFLOW_ATTRIBUTES.DRIVER_ID, options.driverId);
  }

  return span;
}

/**
 * Execute a function within a span context
 */
export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  options?: {
    kind?: SpanKind;
    attributes?: Record<string, string | number | boolean>;
    rideId?: string;
    userId?: string;
    driverId?: string;
  }
): Promise<T> {
  const span = createSpan(name, options);

  try {
    const result = await context.with(trace.setSpan(context.active(), span), () => fn(span));
    span.setStatus({ code: SpanStatusCode.OK });
    return result;
  } catch (error) {
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    if (error instanceof Error) {
      span.recordException(error);
    }
    throw error;
  } finally {
    span.end();
  }
}

/**
 * Add custom attributes to the current span
 */
export function addSpanAttributes(attributes: Record<string, string | number | boolean>): void {
  const currentSpan = trace.getActiveSpan();
  if (currentSpan) {
    for (const [key, value] of Object.entries(attributes)) {
      currentSpan.setAttribute(key, value);
    }
  }
}

/**
 * Add RideFlow-specific attributes to the current span
 */
export function addRideFlowAttributes(options: {
  rideId?: string;
  userId?: string;
  driverId?: string;
  tripStatus?: string;
  vehicleType?: string;
  paymentId?: string;
  paymentStatus?: string;
  requestId?: string;
  sessionId?: string;
  correlationId?: string;
}): void {
  const currentSpan = trace.getActiveSpan();
  if (!currentSpan) return;

  if (options.rideId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.RIDE_ID, options.rideId);
  if (options.userId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.USER_ID, options.userId);
  if (options.driverId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.DRIVER_ID, options.driverId);
  if (options.tripStatus) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.TRIP_STATUS, options.tripStatus);
  if (options.vehicleType) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.VEHICLE_TYPE, options.vehicleType);
  if (options.paymentId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.PAYMENT_ID, options.paymentId);
  if (options.paymentStatus) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.PAYMENT_STATUS, options.paymentStatus);
  if (options.requestId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.REQUEST_ID, options.requestId);
  if (options.sessionId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.SESSION_ID, options.sessionId);
  if (options.correlationId) currentSpan.setAttribute(RIDEFLOW_ATTRIBUTES.CORRELATION_ID, options.correlationId);
}

/**
 * Record an error on the current span
 */
export function recordError(error: Error, message?: string): void {
  const currentSpan = trace.getActiveSpan();
  if (currentSpan) {
    currentSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: message || error.message,
    });
    currentSpan.recordException(error);
  }
}

/**
 * Get the current trace ID (useful for logging)
 */
export function getCurrentTraceId(): string | undefined {
  const currentSpan = trace.getActiveSpan();
  if (currentSpan) {
    return currentSpan.spanContext().traceId;
  }
  return undefined;
}

/**
 * Get the current span ID (useful for logging)
 */
export function getCurrentSpanId(): string | undefined {
  const currentSpan = trace.getActiveSpan();
  if (currentSpan) {
    return currentSpan.spanContext().spanId;
  }
  return undefined;
}

// Re-export OpenTelemetry types for convenience
export {
  Span,
  SpanKind,
  SpanStatusCode,
  trace,
  context,
} from '@opentelemetry/api';
