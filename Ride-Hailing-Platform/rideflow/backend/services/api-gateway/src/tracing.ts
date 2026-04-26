/**
 * Tracing Initialization for API Gateway
 *
 * This provides a stub for tracing initialization.
 * Full OpenTelemetry tracing should be configured via OTEL auto-instrumentation
 * at runtime using the OTEL_* environment variables.
 */

// Log tracing status
const tracingEnabled = process.env.OTEL_ENABLED !== 'false';
if (tracingEnabled) {
  console.log('Tracing: OpenTelemetry auto-instrumentation expected via environment');
} else {
  console.log('Tracing: Disabled');
}

export { };
