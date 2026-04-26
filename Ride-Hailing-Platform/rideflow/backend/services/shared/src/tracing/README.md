# RideFlow Distributed Tracing Library

This library provides distributed tracing capabilities for RideFlow microservices using OpenTelemetry and Jaeger.

## Quick Start

### 1. Initialize Tracing

Add to your service's entry point (e.g., `index.ts` or `server.ts`):

```typescript
import { initTracing } from '@rideflow/shared/tracing';

// Initialize tracing BEFORE any other imports
initTracing({
  serviceName: 'ride-service',
  serviceVersion: process.env.SERVICE_VERSION || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
  jaegerEndpoint: process.env.JAEGER_ENDPOINT,
  enabled: process.env.TRACING_ENABLED === 'true',
});

// Now import and start your application
import { app } from './app';
app.listen(3000);
```

### 2. Add Environment Variables

```bash
TRACING_ENABLED=true
JAEGER_ENDPOINT=http://jaeger-collector:4318/v1/traces
SERVICE_VERSION=1.0.0
```

### 3. Use Decorators for Automatic Tracing

```typescript
import { Trace, addSpanAttributes, addSpanEvent } from '@rideflow/shared/tracing';

class RideService {
  @Trace('ride.create')
  async createRide(userId: string, pickup: Location, dropoff: Location) {
    // Add custom attributes
    addSpanAttributes({
      'ride.user_id': userId,
      'ride.type': 'standard',
    });

    // Your business logic
    const ride = await this.rideRepository.create({...});

    // Add events
    addSpanEvent('ride.created', {
      'ride.id': ride.id,
    });

    return ride;
  }
}
```

### 4. Add Express Middleware

```typescript
import { tracingMiddleware } from '@rideflow/shared/tracing';
import express from 'express';

const app = express();
app.use(tracingMiddleware('ride-service'));
```

## API Reference

### initTracing(config)

Initializes OpenTelemetry tracing for the service.

**Parameters:**
- `config.serviceName` (string): Name of the service
- `config.serviceVersion` (string): Version of the service
- `config.environment` (string): Environment (development, staging, production)
- `config.jaegerEndpoint` (string, optional): Jaeger collector endpoint
- `config.enabled` (boolean, optional): Enable/disable tracing

### @Trace(operationName?)

Decorator for automatic method tracing.

**Parameters:**
- `operationName` (string, optional): Custom operation name (defaults to `ClassName.methodName`)

### startSpan(name, fn)

Manually create a traced span.

**Parameters:**
- `name` (string): Span name
- `fn` (function): Async function to execute within the span

**Example:**
```typescript
const result = await startSpan('database.batch-insert', async (span) => {
  span.setAttribute('batch.size', items.length);
  return await db.batchInsert(items);
});
```

### addSpanAttributes(attributes)

Add attributes to the current active span.

**Parameters:**
- `attributes` (object): Key-value pairs to add as attributes

### addSpanEvent(name, attributes?)

Add an event to the current active span.

**Parameters:**
- `name` (string): Event name
- `attributes` (object, optional): Key-value pairs for the event

### tracingMiddleware(serviceName)

Express middleware for enhancing HTTP spans.

**Parameters:**
- `serviceName` (string): Name of the service

## Examples

See the `examples/` directory for complete integration examples:
- `ride-service-integration.ts` - Complete ride service example

## Features

- **Automatic Instrumentation**: HTTP, Express, PostgreSQL, Redis, MongoDB
- **Manual Instrumentation**: Decorators and functional API
- **Trace Context Propagation**: W3C Trace Context standard
- **Error Recording**: Automatic error capture and recording
- **Flexible Configuration**: Environment-based configuration
- **Zero Dependencies**: No impact when tracing is disabled

## Documentation

For detailed documentation, see:
- [Distributed Tracing Guide](../../../../docs/DISTRIBUTED_TRACING.md)
- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
