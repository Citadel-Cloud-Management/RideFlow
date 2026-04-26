# Distributed Tracing with Jaeger and OpenTelemetry

## Table of Contents
- [Overview](#overview)
- [Architecture](#architecture)
- [Jaeger Deployment](#jaeger-deployment)
- [OpenTelemetry Setup](#opentelemetry-setup)
- [Instrumentation Guide](#instrumentation-guide)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)
- [Performance Impact](#performance-impact)

## Overview

RideFlow implements distributed tracing using **Jaeger** as the tracing backend and **OpenTelemetry** as the instrumentation library. This allows us to track requests as they flow through our microservices architecture, helping with:

- **Performance Analysis**: Identify slow operations and bottlenecks
- **Debugging**: Trace the path of requests across services
- **Dependency Mapping**: Visualize service dependencies
- **Error Tracking**: Track errors across service boundaries
- **Latency Monitoring**: Measure end-to-end request latency

## Architecture

### Components

1. **OpenTelemetry SDK**: Instruments application code and collects traces
2. **OTLP Exporter**: Sends trace data to Jaeger using the OTLP protocol
3. **Jaeger Collector**: Receives and processes trace data
4. **Jaeger Storage**: Stores traces (Badger for local, Elasticsearch for production)
5. **Jaeger Query & UI**: Provides query API and web interface for viewing traces

### Trace Context Propagation

RideFlow uses the W3C Trace Context standard for propagating trace context across service boundaries:

```
traceparent: 00-{trace-id}-{parent-span-id}-{flags}
tracestate: vendor1=value1,vendor2=value2
```

## Jaeger Deployment

### Local Development (Docker Compose)

The Jaeger all-in-one container includes all components in a single deployment:

```yaml
jaeger:
  image: jaegertracing/all-in-one:1.52
  ports:
    - "16686:16686"   # Jaeger UI
    - "4317:4317"     # OTLP gRPC
    - "4318:4318"     # OTLP HTTP
    - "14268:14268"   # HTTP collector
```

Access Jaeger UI at: http://localhost:16686

### Kubernetes Production Deployment

For production, Jaeger is deployed in the `observability` namespace with Elasticsearch backend:

```bash
kubectl apply -f infrastructure/kubernetes/base/monitoring/jaeger.yaml
```

Access Jaeger UI at: https://jaeger.rideflow.com

### Storage Backend

#### Local Development: Badger
- Embedded key-value database
- No external dependencies
- Data persists in Docker volumes

#### Production: Elasticsearch
- Scalable and searchable
- Long-term trace retention
- Advanced querying capabilities

## OpenTelemetry Setup

### Installation

Add OpenTelemetry dependencies to your service:

```bash
npm install --save \
  @opentelemetry/api \
  @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/resources \
  @opentelemetry/semantic-conventions
```

### Service Initialization

Initialize tracing at service startup (before any other code):

```typescript
import { initTracing } from '@rideflow/shared/tracing';

// Initialize tracing FIRST
initTracing({
  serviceName: 'ride-service',
  serviceVersion: process.env.SERVICE_VERSION || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
  jaegerEndpoint: process.env.JAEGER_ENDPOINT || 'http://jaeger-collector:4318/v1/traces',
  enabled: process.env.TRACING_ENABLED === 'true',
});

// Then start your application
import express from 'express';
const app = express();
// ... rest of application setup
```

### Environment Variables

Add these to your service configuration:

```bash
TRACING_ENABLED=true
JAEGER_ENDPOINT=http://jaeger-collector:4318/v1/traces
SERVICE_VERSION=1.0.0
```

## Instrumentation Guide

### Automatic Instrumentation

OpenTelemetry automatically instruments common libraries:

- **HTTP/HTTPS**: Incoming and outgoing HTTP requests
- **Express**: Route handlers and middleware
- **PostgreSQL**: Database queries
- **Redis**: Cache operations
- **MongoDB**: Database operations
- **IORedis**: Advanced Redis operations

No additional code required for these!

### Manual Instrumentation with Decorators

Use the `@Trace` decorator for automatic method tracing:

```typescript
import { Trace, addSpanAttributes, addSpanEvent } from '@rideflow/shared/tracing';

class RideService {
  @Trace('ride.create')
  async createRide(userId: string, pickup: Location, dropoff: Location) {
    // Add custom attributes
    addSpanAttributes({
      'ride.user_id': userId,
      'ride.pickup.lat': pickup.lat,
      'ride.pickup.lng': pickup.lng,
      'ride.dropoff.lat': dropoff.lat,
      'ride.dropoff.lng': dropoff.lng,
    });

    // Your business logic
    const ride = await this.rideRepository.create({...});

    // Add events
    addSpanEvent('ride.created', {
      'ride.id': ride.id,
      'ride.status': ride.status,
    });

    return ride;
  }

  @Trace('ride.findDriver')
  async findDriver(rideId: string) {
    // This span is automatically a child of the active span
    const drivers = await this.driverService.findNearby(...);

    addSpanAttributes({
      'drivers.found': drivers.length,
    });

    return drivers;
  }
}
```

### Manual Instrumentation with startSpan

For more control, use the `startSpan` function:

```typescript
import { startSpan, addSpanAttributes } from '@rideflow/shared/tracing';

async function complexOperation() {
  return startSpan('operation.complex', async (span) => {
    span.setAttribute('operation.type', 'batch');
    span.setAttribute('operation.size', 100);

    try {
      const result = await doSomething();

      span.addEvent('operation.phase1.complete', {
        'items.processed': result.count,
      });

      const final = await doMore(result);
      return final;
    } catch (error) {
      // Error is automatically recorded
      throw error;
    }
  });
}
```

### Express Middleware

Add tracing middleware to enhance HTTP spans:

```typescript
import { tracingMiddleware } from '@rideflow/shared/tracing';
import express from 'express';

const app = express();

// Add after route parsing but before route handlers
app.use(tracingMiddleware('ride-service'));

app.get('/rides/:id', async (req, res) => {
  // The span will have user.id and http.route attributes
  const ride = await rideService.getRide(req.params.id);
  res.json(ride);
});
```

### Cross-Service Tracing

Trace context is automatically propagated for:
- HTTP requests (using `fetch`, `axios`, `request`, etc.)
- Message queues (RabbitMQ, Kafka)
- gRPC calls

No manual intervention required!

## Best Practices

### 1. Naming Conventions

Use consistent span naming:
- **Format**: `{resource}.{operation}`
- **Examples**:
  - `ride.create`
  - `payment.process`
  - `driver.findNearby`
  - `notification.send`

### 2. Attribute Guidelines

**DO:**
- Use semantic conventions from OpenTelemetry
- Add business-relevant attributes
- Include resource identifiers (user_id, ride_id, etc.)
- Use dot notation: `user.id`, `payment.amount`

**DON'T:**
- Log sensitive data (passwords, tokens, PII)
- Add high-cardinality values (timestamps, UUIDs as keys)
- Include large payloads

### 3. Sampling Strategy

For high-traffic services, implement sampling:

```typescript
import { TraceIdRatioBasedSampler } from '@opentelemetry/sdk-trace-base';

// Sample 10% of traces
const sampler = new TraceIdRatioBasedSampler(0.1);
```

### 4. Error Handling

Always record errors in spans:

```typescript
@Trace('operation.risky')
async riskyOperation() {
  try {
    return await this.doSomething();
  } catch (error) {
    // Error is automatically recorded by decorator
    // Add additional context
    addSpanAttributes({
      'error.recovered': false,
      'error.category': 'database',
    });
    throw error;
  }
}
```

### 5. Span Attributes vs Events

**Use Attributes for:**
- Static metadata
- Resource identifiers
- Configuration values
- Status indicators

**Use Events for:**
- Timeline markers
- State transitions
- Significant occurrences
- Debug checkpoints

## Troubleshooting

### Traces Not Appearing in Jaeger

1. **Check service is sending traces:**
   ```bash
   # Look for initialization message
   docker logs rideflow-ride-service | grep "Tracing initialized"
   ```

2. **Verify Jaeger collector is reachable:**
   ```bash
   # From service container
   wget -O- http://jaeger-collector:4318/v1/traces
   ```

3. **Check environment variables:**
   ```bash
   docker exec rideflow-ride-service env | grep TRACING
   ```

4. **Review Jaeger collector logs:**
   ```bash
   docker logs rideflow-jaeger
   ```

### High Memory Usage

1. **Reduce sampling rate:**
   ```typescript
   // Sample 1% instead of 100%
   const sampler = new TraceIdRatioBasedSampler(0.01);
   ```

2. **Limit span attributes:**
   - Remove verbose attributes
   - Reduce attribute value sizes
   - Avoid high-cardinality attributes

3. **Adjust batch settings:**
   ```typescript
   import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';

   const processor = new BatchSpanProcessor(exporter, {
     maxQueueSize: 100,
     maxExportBatchSize: 10,
     scheduledDelayMillis: 500,
   });
   ```

### Incomplete Traces

1. **Check async operations are awaited**
2. **Ensure trace context propagation**
3. **Verify all services are instrumented**
4. **Review service mesh configuration** (if using Istio)

### Performance Issues

See [Performance Impact](#performance-impact) section.

## Performance Impact

### Overhead Analysis

| Component | CPU Overhead | Memory Overhead | Latency Impact |
|-----------|--------------|-----------------|----------------|
| Auto-instrumentation | 1-3% | 20-50 MB | <1ms |
| Manual spans | <1% | 10-20 MB | <0.1ms |
| Batch export | <1% | 5-10 MB | Async (no impact) |
| **Total** | **2-5%** | **35-80 MB** | **<2ms** |

### Optimization Strategies

#### 1. Sampling

Reduce trace volume while maintaining visibility:

```typescript
// Head-based sampling (at trace creation)
const sampler = new TraceIdRatioBasedSampler(0.1); // 10%

// Always sample errors
const sampler = new AlwaysOnSampler(); // Custom logic needed
```

#### 2. Attribute Limits

Limit attribute count and size:

```typescript
import { TraceParams } from '@opentelemetry/sdk-trace-base';

const traceParams: TraceParams = {
  maxAttributes: 32,
  maxLinkAttributes: 32,
  maxEventAttributes: 32,
};
```

#### 3. Batch Configuration

Optimize export batching:

```typescript
const processor = new BatchSpanProcessor(exporter, {
  maxQueueSize: 2048,
  maxExportBatchSize: 512,
  scheduledDelayMillis: 5000, // Longer delay = less frequent exports
});
```

#### 4. Selective Instrumentation

Disable unnecessary auto-instrumentation:

```typescript
getNodeAutoInstrumentations({
  '@opentelemetry/instrumentation-http': {},
  '@opentelemetry/instrumentation-express': {},
  '@opentelemetry/instrumentation-pg': {},
  // Disable others
  '@opentelemetry/instrumentation-dns': { enabled: false },
  '@opentelemetry/instrumentation-net': { enabled: false },
});
```

### Monitoring Tracing Performance

Track OpenTelemetry metrics:

```typescript
import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('tracing-metrics');
const spansCreated = meter.createCounter('spans.created');
const spansExported = meter.createCounter('spans.exported');
const exportDuration = meter.createHistogram('export.duration');
```

## References

- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry Semantic Conventions](https://opentelemetry.io/docs/reference/specification/trace/semantic_conventions/)

## Support

For issues or questions:
- Check the [Troubleshooting](#troubleshooting) section
- Review Jaeger UI for trace details
- Check service logs for errors
- Contact the platform team in #rideflow-platform
