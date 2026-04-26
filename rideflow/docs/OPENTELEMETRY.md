# OpenTelemetry Observability for RideFlow

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Installation and Setup](#installation-and-setup)
3. [Custom Metrics Guide](#custom-metrics-guide)
4. [Tracing Best Practices](#tracing-best-practices)
5. [Dashboard Integration](#dashboard-integration)
6. [Troubleshooting](#troubleshooting)
7. [Performance Considerations](#performance-considerations)

## Architecture Overview

### Components

RideFlow's observability stack consists of:

- **OpenTelemetry SDK**: Core instrumentation library
- **OTel Collector**: Centralized telemetry processor
- **Jaeger**: Distributed tracing backend
- **Prometheus**: Metrics storage and querying
- **Grafana**: Visualization and dashboards

### Data Flow

```
┌─────────────┐
│  Services   │
│  (Node.js)  │
└──────┬──────┘
       │ OTLP (HTTP/gRPC)
       │
       v
┌──────────────────┐
│  OTel Collector  │
│  - Processing    │
│  - Batching      │
│  - Filtering     │
└────────┬─────────┘
         │
    ┌────┴────┐
    v         v
┌────────┐ ┌────────────┐
│ Jaeger │ │ Prometheus │
└────────┘ └────────────┘
    │           │
    └─────┬─────┘
          v
    ┌──────────┐
    │ Grafana  │
    └──────────┘
```

### Instrumentation Hierarchy

1. **Auto-instrumentation**: Automatic tracing for HTTP, Express, databases
2. **Custom metrics**: Business-specific measurements
3. **Manual spans**: Critical path instrumentation
4. **Context propagation**: Distributed tracing across services

## Installation and Setup

### Prerequisites

```bash
# Install dependencies
cd backend/services/shared
npm install
```

### Service Integration

#### Step 1: Import Observability Module

```typescript
// src/index.ts or src/app.ts
import { setupObservability } from '@rideflow/shared/observability';
import express from 'express';

const app = express();

// Initialize observability BEFORE other middleware
setupObservability(app, {
  serviceName: 'ride-service',
  serviceVersion: '1.0.0',
});
```

#### Step 2: Configure Environment Variables

Create `.env` file:

```bash
# Enable OpenTelemetry
OTEL_ENABLED=true

# Collector endpoint (default: http://otel-collector:4318)
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318

# Service metadata
NODE_ENV=production
SERVICE_NAME=ride-service
SERVICE_VERSION=1.0.0
```

#### Step 3: Update Docker Compose

```yaml
services:
  ride-service:
    environment:
      - OTEL_ENABLED=true
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
    depends_on:
      - otel-collector
```

### Kubernetes Deployment

Apply the OTel Collector:

```bash
kubectl apply -f infrastructure/kubernetes/base/monitoring/otel-collector.yaml
```

Update service deployments:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ride-service
spec:
  template:
    spec:
      containers:
      - name: ride-service
        env:
        - name: OTEL_ENABLED
          value: "true"
        - name: OTEL_EXPORTER_OTLP_ENDPOINT
          value: "http://otel-collector.observability.svc:4318"
```

## Custom Metrics Guide

### Available Metrics

#### Business Metrics

```typescript
import {
  recordRideCreated,
  recordRideCompleted,
  recordMatchingDuration,
  recordPayment,
  recordDriverStatus,
} from '@rideflow/shared/observability';

// Example: Record new ride
recordRideCreated('sedan');

// Example: Complete a ride
recordRideCompleted('sedan', 1800000); // 30 minutes

// Example: Track driver matching
const startTime = Date.now();
const matched = await matchDriver(rideRequest);
recordMatchingDuration(Date.now() - startTime, matched !== null);

// Example: Record payment
recordPayment(25.50, 'stripe', true);

// Example: Driver goes online/offline
recordDriverStatus(true); // online
```

#### Performance Metrics

```typescript
import { performanceMetrics } from '@rideflow/shared/observability';

// Cache performance
performanceMetrics.cacheHits.add(1, { cache_type: 'redis' });
performanceMetrics.cacheMisses.add(1, { cache_type: 'redis' });

// Database queries
const dbStart = Date.now();
const result = await db.query('SELECT * FROM rides');
performanceMetrics.dbQueryDuration.record(Date.now() - dbStart, {
  query_type: 'select',
  table: 'rides',
});

// External API calls
performanceMetrics.externalApiCalls.add(1, {
  api: 'google-maps',
  endpoint: '/directions',
});
```

#### Error Metrics

```typescript
import { errorMetrics } from '@rideflow/shared/observability';

// Authentication failures
errorMetrics.authFailures.add(1, {
  method: 'jwt',
  reason: 'expired',
});

// Payment failures
errorMetrics.paymentFailures.add(1, {
  provider: 'stripe',
  error_code: 'insufficient_funds',
});
```

### Creating Custom Metrics

```typescript
import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('custom-metrics');

// Counter: Monotonically increasing
const requestCounter = meter.createCounter('custom.requests', {
  description: 'Custom request counter',
});
requestCounter.add(1, { endpoint: '/api/custom' });

// Histogram: Statistical distribution
const responseTime = meter.createHistogram('custom.response_time', {
  description: 'Response time distribution',
  unit: 'ms',
});
responseTime.record(150, { endpoint: '/api/custom' });

// UpDownCounter: Can increase or decrease
const queueSize = meter.createUpDownCounter('custom.queue_size', {
  description: 'Current queue size',
});
queueSize.add(1); // Item added
queueSize.add(-1); // Item removed
```

## Tracing Best Practices

### Manual Span Creation

```typescript
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('service-name');

async function processRide(rideId: string) {
  const span = tracer.startSpan('processRide', {
    attributes: {
      'ride.id': rideId,
      'operation': 'process',
    },
  });

  try {
    // Your logic here
    const result = await performOperation(rideId);

    span.setStatus({ code: SpanStatusCode.OK });
    span.setAttribute('result.status', result.status);

    return result;
  } catch (error) {
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    span.recordException(error);
    throw error;
  } finally {
    span.end();
  }
}
```

### Nested Spans

```typescript
async function matchDriver(rideRequest: RideRequest) {
  const parentSpan = tracer.startSpan('matchDriver');

  const ctx = trace.setSpan(context.active(), parentSpan);

  try {
    // Child span 1: Find available drivers
    const drivers = await context.with(ctx, async () => {
      const findSpan = tracer.startSpan('findAvailableDrivers');
      try {
        const result = await findDrivers(rideRequest.location);
        findSpan.setAttribute('drivers.count', result.length);
        return result;
      } finally {
        findSpan.end();
      }
    });

    // Child span 2: Calculate scores
    const scored = await context.with(ctx, async () => {
      const scoreSpan = tracer.startSpan('scoreDrivers');
      try {
        return await scoreDrivers(drivers, rideRequest);
      } finally {
        scoreSpan.end();
      }
    });

    // Child span 3: Select best driver
    const selected = await context.with(ctx, async () => {
      const selectSpan = tracer.startSpan('selectBestDriver');
      try {
        return await selectDriver(scored);
      } finally {
        selectSpan.end();
      }
    });

    parentSpan.setStatus({ code: SpanStatusCode.OK });
    return selected;
  } catch (error) {
    parentSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    throw error;
  } finally {
    parentSpan.end();
  }
}
```

### Context Propagation

```typescript
import { propagation, context } from '@opentelemetry/api';
import axios from 'axios';

async function callDownstreamService(data: any) {
  const headers: Record<string, string> = {};

  // Inject trace context into headers
  propagation.inject(context.active(), headers);

  const response = await axios.post('http://downstream-service/api', data, {
    headers,
  });

  return response.data;
}
```

### Span Attributes Best Practices

```typescript
// Good: Meaningful, searchable attributes
span.setAttribute('user.id', userId);
span.setAttribute('ride.vehicle_type', 'sedan');
span.setAttribute('payment.provider', 'stripe');
span.setAttribute('driver.rating', 4.8);

// Bad: High cardinality attributes (avoid)
// span.setAttribute('timestamp', Date.now()); // Too unique
// span.setAttribute('full_request_body', JSON.stringify(body)); // Too large
```

## Dashboard Integration

### Grafana Setup

1. **Add Prometheus Data Source**

```yaml
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    url: http://prometheus.observability.svc:9090
    isDefault: true
```

2. **Add Jaeger Data Source**

```yaml
  - name: Jaeger
    type: jaeger
    url: http://jaeger-query.observability.svc:16686
```

### Sample Dashboard Queries

#### Business Metrics Dashboard

```promql
# Active rides over time
rideflow_rides_active

# Ride completion rate
rate(rideflow_rides_completed[5m]) / rate(rideflow_rides_created[5m])

# Average matching duration
rate(rideflow_matching_duration_sum[5m]) / rate(rideflow_matching_duration_count[5m])

# Payment success rate
1 - (rate(rideflow_payment_failures[5m]) / rate(rideflow_payment_amount_count[5m]))
```

#### Performance Dashboard

```promql
# P95 response time by endpoint
histogram_quantile(0.95,
  rate(rideflow_http_request_duration_bucket[5m])
)

# Request rate by service
sum by (service) (rate(rideflow_http_request_duration_count[5m]))

# Cache hit ratio
sum(rate(rideflow_cache_hits[5m])) /
(sum(rate(rideflow_cache_hits[5m])) + sum(rate(rideflow_cache_misses[5m])))

# Database query latency
histogram_quantile(0.99,
  rate(rideflow_db_query_duration_bucket[5m])
)
```

#### Error Dashboard

```promql
# Error rate by service
sum by (service) (rate(rideflow_errors_total[5m]))

# Error rate by type
sum by (error_type) (rate(rideflow_errors_total[5m]))

# Auth failure rate
rate(rideflow_auth_failures[5m])

# Payment failure rate
rate(rideflow_payment_failures[5m])
```

### Alert Rules

```yaml
groups:
  - name: rideflow-alerts
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: |
          rate(rideflow_errors_total[5m]) > 0.1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High error rate detected"

      - alert: SlowMatchingDuration
        expr: |
          histogram_quantile(0.95,
            rate(rideflow_matching_duration_bucket[5m])
          ) > 30000
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "Driver matching taking too long"

      - alert: LowDriverAvailability
        expr: |
          rideflow_drivers_active < 10
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "Low number of active drivers"
```

## Troubleshooting

### Common Issues

#### 1. No Traces Appearing

**Check collector connectivity:**

```bash
# Test OTLP endpoint
curl -X POST http://otel-collector:4318/v1/traces \
  -H "Content-Type: application/json" \
  -d '{"resourceSpans":[]}'

# Check collector logs
kubectl logs -n observability deployment/otel-collector
```

**Verify service configuration:**

```typescript
// Ensure OTEL_ENABLED is true
console.log('OTEL_ENABLED:', process.env.OTEL_ENABLED);
console.log('OTEL_ENDPOINT:', process.env.OTEL_EXPORTER_OTLP_ENDPOINT);
```

#### 2. High Memory Usage

**Adjust batch processor settings:**

```typescript
spanProcessor: new BatchSpanProcessor(traceExporter, {
  maxQueueSize: 1024,        // Reduce from 2048
  maxExportBatchSize: 256,   // Reduce from 512
  scheduledDelayMillis: 10000, // Increase from 5000
}),
```

#### 3. Missing Metrics

**Check metric reader configuration:**

```typescript
metricReader: new PeriodicExportingMetricReader({
  exporter: metricExporter,
  exportIntervalMillis: 60000, // Increase interval
}),
```

#### 4. Context Not Propagating

**Ensure propagators are configured:**

```typescript
import { CompositePropagator, W3CTraceContextPropagator, W3CBaggagePropagator } from '@opentelemetry/core';

textMapPropagator: new CompositePropagator({
  propagators: [
    new W3CTraceContextPropagator(),
    new W3CBaggagePropagator(),
  ],
}),
```

### Debug Logging

Enable debug logging:

```bash
export OTEL_LOG_LEVEL=debug
```

```typescript
import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';

// Enable debug logging
diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG);
```

## Performance Considerations

### Sampling Strategy

For high-traffic services, implement sampling:

```typescript
import { TraceIdRatioBasedSampler } from '@opentelemetry/sdk-trace-base';

const sdk = new NodeSDK({
  // ... other config
  sampler: new TraceIdRatioBasedSampler(0.1), // Sample 10% of traces
});
```

### Resource Limits

**Collector resources:**

```yaml
resources:
  requests:
    cpu: 200m
    memory: 256Mi
  limits:
    cpu: 1000m
    memory: 1Gi
```

**Memory limiter processor:**

```yaml
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 1024      # Hard limit
    spike_limit_mib: 256 # Spike allowance
```

### Metric Cardinality

**Avoid high cardinality labels:**

```typescript
// Bad: Unique values per request
businessMetrics.ridesCreated.add(1, {
  ride_id: rideId,           // BAD: Unique per ride
  timestamp: Date.now(),      // BAD: Always unique
});

// Good: Low cardinality
businessMetrics.ridesCreated.add(1, {
  vehicle_type: 'sedan',     // Good: Limited values
  city: 'san-francisco',     // Good: Limited values
});
```

### Batching Configuration

Optimize for throughput vs latency:

```typescript
// Low latency (more frequent exports)
spanProcessor: new BatchSpanProcessor(traceExporter, {
  scheduledDelayMillis: 1000,  // Export every 1s
  maxExportBatchSize: 128,
}),

// High throughput (less frequent exports)
spanProcessor: new BatchSpanProcessor(traceExporter, {
  scheduledDelayMillis: 10000, // Export every 10s
  maxExportBatchSize: 512,
}),
```

### Ignored Paths

Reduce noise from health checks:

```typescript
'@opentelemetry/instrumentation-http': {
  ignoreIncomingPaths: [
    '/health',
    '/ready',
    '/live',
    '/metrics',
    '/favicon.ico',
  ],
},
```

### Best Practices Summary

1. **Always initialize OpenTelemetry before application code**
2. **Use semantic conventions for attribute names**
3. **Keep span durations short (< 1 minute)**
4. **Limit attribute cardinality**
5. **Use sampling in production**
6. **Configure appropriate batch sizes**
7. **Monitor collector resource usage**
8. **Set up alerts for critical metrics**
9. **Use structured logging with trace context**
10. **Test observability in staging environment**

## Additional Resources

- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Semantic Conventions](https://opentelemetry.io/docs/reference/specification/trace/semantic_conventions/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
- [Prometheus Best Practices](https://prometheus.io/docs/practices/)
- [Grafana Dashboards](https://grafana.com/docs/grafana/latest/)

## Support

For issues or questions:
- Internal Slack: `#rideflow-observability`
- Email: `devops@rideflow.com`
- Documentation: `docs/observability/`
