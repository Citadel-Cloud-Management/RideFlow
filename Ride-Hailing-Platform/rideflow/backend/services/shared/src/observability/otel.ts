import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { CompositePropagator, W3CBaggagePropagator } from '@opentelemetry/core';

interface OTelConfig {
  serviceName: string;
  serviceVersion: string;
  environment: string;
  otlpEndpoint?: string;
  metricsInterval?: number;
  enabled?: boolean;
}

let sdk: NodeSDK | null = null;

export function initOpenTelemetry(config: OTelConfig): void {
  if (!config.enabled || sdk) {
    return;
  }

  const otlpEndpoint = config.otlpEndpoint || 'http://otel-collector:4318';

  // Trace exporter
  const traceExporter = new OTLPTraceExporter({
    url: `${otlpEndpoint}/v1/traces`,
  });

  // Metric exporter
  const metricExporter = new OTLPMetricExporter({
    url: `${otlpEndpoint}/v1/metrics`,
  });

  const resource = new Resource({
    [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
    [SemanticResourceAttributes.SERVICE_VERSION]: config.serviceVersion,
    [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment,
    [SemanticResourceAttributes.SERVICE_NAMESPACE]: 'rideflow',
  });

  sdk = new NodeSDK({
    resource,
    traceExporter,
    metricReader: new PeriodicExportingMetricReader({
      exporter: metricExporter,
      exportIntervalMillis: config.metricsInterval || 30000,
    }),
    spanProcessor: new BatchSpanProcessor(traceExporter, {
      maxQueueSize: 2048,
      maxExportBatchSize: 512,
      scheduledDelayMillis: 5000,
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingPaths: ['/health', '/ready', '/live', '/metrics'],
          requestHook: (span, request) => {
            span.setAttribute('http.request_id', request.headers['x-request-id'] || '');
          },
        },
        '@opentelemetry/instrumentation-express': {
          ignoreLayers: ['router', 'cors', 'helmet'],
        },
        '@opentelemetry/instrumentation-pg': {
          enhancedDatabaseReporting: true,
        },
        '@opentelemetry/instrumentation-redis': {
          dbStatementSerializer: (cmdName, cmdArgs) => {
            return `${cmdName} ${cmdArgs.slice(0, 2).join(' ')}`;
          },
        },
        '@opentelemetry/instrumentation-mongodb': {
          enhancedDatabaseReporting: true,
        },
        '@opentelemetry/instrumentation-ioredis': {},
        '@opentelemetry/instrumentation-kafkajs': {},
        '@opentelemetry/instrumentation-grpc': {},
      }),
    ],
    textMapPropagator: new CompositePropagator({
      propagators: [
        new W3CTraceContextPropagator(),
        new W3CBaggagePropagator(),
      ],
    }),
  });

  sdk.start();
  console.log(`OpenTelemetry initialized for ${config.serviceName}`);

  // Graceful shutdown
  const shutdown = async () => {
    try {
      await sdk?.shutdown();
      console.log('OpenTelemetry shut down successfully');
    } catch (err) {
      console.error('Error shutting down OpenTelemetry:', err);
    }
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

export { sdk };
