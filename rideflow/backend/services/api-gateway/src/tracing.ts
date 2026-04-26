/**
 * OpenTelemetry Tracing Initialization for API Gateway
 *
 * IMPORTANT: This file MUST be imported at the very top of index.ts,
 * before any other imports, to ensure proper instrumentation.
 */

import { initTracing } from '../shared/tracing';

// Initialize tracing before any other modules are loaded
initTracing({
  serviceName: 'api-gateway',
  serviceVersion: process.env.npm_package_version || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
  jaegerEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4317',
  enableMetrics: process.env.OTEL_METRICS_ENABLED !== 'false',
  enableLogging: process.env.NODE_ENV !== 'production',
  samplingRatio: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
});

export { };
