# RideFlow Shared Services

Shared utilities and observability instrumentation for RideFlow microservices.

## Modules

### Observability

Comprehensive OpenTelemetry instrumentation including:

- Automatic instrumentation for HTTP, Express, databases, and caching
- Custom business metrics
- Performance metrics
- Error tracking
- Distributed tracing
- Context propagation

## Installation

```bash
npm install @rideflow/shared
```

## Quick Start

### Basic Setup

```typescript
import express from 'express';
import { setupObservability } from '@rideflow/shared/observability';

const app = express();

// Initialize observability BEFORE routes
setupObservability(app, {
  serviceName: 'my-service',
  serviceVersion: '1.0.0',
});

// Your routes here
app.get('/api/example', (req, res) => {
  res.json({ message: 'Hello' });
});

app.listen(3000);
```

### Environment Variables

```bash
# Enable OpenTelemetry
OTEL_ENABLED=true

# Collector endpoint
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318

# Service metadata
NODE_ENV=production
```

### Recording Custom Metrics

```typescript
import {
  recordRideCreated,
  recordPayment,
  recordMatchingDuration,
} from '@rideflow/shared/observability';

// Record business events
recordRideCreated('sedan');
recordPayment(25.50, 'stripe', true);
recordMatchingDuration(1500, true);
```

### Creating Custom Spans

```typescript
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('my-service');

async function processOrder(orderId: string) {
  const span = tracer.startSpan('processOrder', {
    attributes: { 'order.id': orderId },
  });

  try {
    // Your logic
    const result = await doWork(orderId);
    span.setStatus({ code: SpanStatusCode.OK });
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

## Available Metrics

### Business Metrics

- `rides.created` - Counter for created rides
- `rides.completed` - Counter for completed rides
- `rides.cancelled` - Counter for cancelled rides
- `matching.duration` - Histogram for driver matching time
- `payment.amount` - Histogram for payment amounts
- `drivers.active` - Up/down counter for active drivers
- `rides.active` - Up/down counter for active rides

### Performance Metrics

- `http.request.duration` - HTTP request latency
- `db.query.duration` - Database query latency
- `cache.hits` - Cache hit count
- `cache.misses` - Cache miss count
- `external.api.calls` - External API call count
- `external.api.duration` - External API call latency

### Error Metrics

- `errors.total` - Total error count
- `auth.failures` - Authentication failure count
- `payment.failures` - Payment failure count
- `matching.failures` - Matching failure count

## Examples

See the `examples/` directory for complete integration examples:

- `ride-service-integration.ts` - Basic service integration
- `matching-service-integration.ts` - Advanced tracing with nested spans
- `payment-service-integration.ts` - External API instrumentation

## Documentation

For comprehensive documentation, see [docs/OPENTELEMETRY.md](../../../docs/OPENTELEMETRY.md)

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch mode
npm run watch

# Clean
npm run clean
```

## License

MIT
