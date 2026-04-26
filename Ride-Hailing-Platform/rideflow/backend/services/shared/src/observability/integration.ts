import { initOpenTelemetry } from './otel';
import { observabilityMiddleware, requestIdMiddleware } from './expressMiddleware';
import { Express } from 'express';

interface IntegrationConfig {
  serviceName: string;
  serviceVersion: string;
}

export function setupObservability(app: Express, config: IntegrationConfig): void {
  // Initialize OpenTelemetry
  initOpenTelemetry({
    serviceName: config.serviceName,
    serviceVersion: config.serviceVersion,
    environment: process.env.NODE_ENV || 'development',
    otlpEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
    enabled: process.env.OTEL_ENABLED === 'true',
  });

  // Add middleware
  app.use(requestIdMiddleware);
  app.use(observabilityMiddleware(config.serviceName));

  console.log(`Observability configured for ${config.serviceName}`);
}

// Export all observability utilities
export * from './otel';
export * from './metrics';
export * from './expressMiddleware';
