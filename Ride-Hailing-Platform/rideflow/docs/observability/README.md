# RideFlow Observability Documentation

Complete observability solution for RideFlow microservices using OpenTelemetry.

## Overview

RideFlow's observability stack provides comprehensive monitoring, tracing, and metrics collection across all services.

**Stack Components:**
- OpenTelemetry SDK & Collector
- Jaeger (Distributed Tracing)
- Prometheus (Metrics)
- Grafana (Visualization)
- AlertManager (Alerting)

## Documentation

### Quick Links

- [Setup Guide](../OBSERVABILITY_SETUP.md) - Get started quickly
- [OpenTelemetry Guide](../OPENTELEMETRY.md) - Comprehensive reference
- [Architecture Overview](#architecture)
- [Integration Examples](#integration-examples)

## Architecture

```
┌─────────────────┐
│   RideFlow      │
│   Services      │
│                 │
│  - Ride         │
│  - Matching     │
│  - Payment      │
│  - Notification │
│  - Auth         │
└────────┬────────┘
         │ OTLP
         │
         v
┌────────────────┐
│ OTel Collector │
│  - Process     │
│  - Filter      │
│  - Export      │
└────┬───────────┘
     │
     ├──────────┬──────────┐
     v          v          v
┌────────┐ ┌────────┐ ┌────────┐
│ Jaeger │ │Prometh-│ │ Logs   │
│        │ │ eus    │ │        │
└────────┘ └────────┘ └────────┘
     │          │          │
     └──────────┴──────────┘
              │
              v
        ┌──────────┐
        │ Grafana  │
        └──────────┘
```

## Features

### Automatic Instrumentation

Out-of-the-box tracing for:
- HTTP requests and responses
- Express.js middleware and routes
- PostgreSQL database queries
- Redis/IORedis operations
- MongoDB operations
- Kafka messages
- gRPC calls

### Business Metrics

Track key business metrics:
- Active rides and drivers
- Ride creation, completion, cancellation rates
- Driver matching duration
- Payment amounts and failures
- Service-level KPIs

### Performance Metrics

Monitor system performance:
- Request rate and latency (P50, P95, P99)
- Error rates by service and endpoint
- Database query performance
- Cache hit/miss ratios
- External API call latency

### Error Tracking

Comprehensive error monitoring:
- Total error counts by type
- Authentication failures
- Payment processing errors
- Driver matching failures
- Service-specific error rates

## Integration Examples

### Basic Service Integration

```typescript
import express from 'express';
import { setupObservability } from '@rideflow/shared/observability';

const app = express();

// Initialize observability FIRST
setupObservability(app, {
  serviceName: 'ride-service',
  serviceVersion: '1.0.0',
});

// Your routes here
app.get('/rides', async (req, res) => {
  const rides = await getRides();
  res.json(rides);
});

app.listen(3000);
```

### Recording Business Metrics

```typescript
import { recordRideCreated, recordPayment } from '@rideflow/shared/observability';

// When a ride is created
recordRideCreated('sedan');

// When payment is processed
recordPayment(25.50, 'stripe', true);
```

### Custom Spans

```typescript
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('matching-service');

async function matchDriver(request) {
  const span = tracer.startSpan('matchDriver', {
    attributes: {
      'ride.id': request.rideId,
      'vehicle.type': request.vehicleType,
    },
  });

  try {
    const driver = await findDriver(request);
    span.setAttribute('driver.id', driver.id);
    span.setStatus({ code: SpanStatusCode.OK });
    return driver;
  } catch (error) {
    span.recordException(error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    throw error;
  } finally {
    span.end();
  }
}
```

## Quick Start

### 1. Local Development

```bash
# Start observability stack
docker-compose -f docker-compose.observability.yml up -d

# Install dependencies in services
cd backend/services/shared
npm install && npm run build

# Configure your service
export OTEL_ENABLED=true
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

### 2. Access UIs

- **Grafana**: http://localhost:3000 (admin/admin)
- **Jaeger**: http://localhost:16686
- **Prometheus**: http://localhost:9090
- **AlertManager**: http://localhost:9093

### 3. Verify Data

```bash
# Check traces in Jaeger
open http://localhost:16686

# Query metrics in Prometheus
curl 'http://localhost:9090/api/v1/query?query=rideflow_rides_active'

# View dashboards in Grafana
open http://localhost:3000/dashboards
```

## Available Metrics

### Business Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `rideflow_rides_created` | Counter | Total rides created |
| `rideflow_rides_completed` | Counter | Total rides completed |
| `rideflow_rides_cancelled` | Counter | Total rides cancelled |
| `rideflow_rides_active` | UpDownCounter | Currently active rides |
| `rideflow_drivers_active` | UpDownCounter | Currently active drivers |
| `rideflow_matching_duration` | Histogram | Driver matching time (ms) |
| `rideflow_payment_amount` | Histogram | Payment amounts (USD) |

### Performance Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `rideflow_http_request_duration` | Histogram | HTTP request latency (ms) |
| `rideflow_db_query_duration` | Histogram | Database query latency (ms) |
| `rideflow_cache_hits` | Counter | Cache hit count |
| `rideflow_cache_misses` | Counter | Cache miss count |
| `rideflow_external_api_duration` | Histogram | External API latency (ms) |

### Error Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `rideflow_errors_total` | Counter | Total error count |
| `rideflow_auth_failures` | Counter | Authentication failures |
| `rideflow_payment_failures` | Counter | Payment failures |
| `rideflow_matching_failures` | Counter | Matching failures |

## Dashboards

### Pre-built Dashboards

1. **RideFlow Overview** - High-level service health
   - Active rides and drivers
   - Request rates by service
   - Error rates
   - Response time percentiles

2. **Service Performance** - Deep dive into performance
   - P50, P95, P99 latencies
   - Request throughput
   - Database query performance
   - Cache efficiency

3. **Business Metrics** - Business KPIs
   - Ride lifecycle metrics
   - Driver availability
   - Payment success rates
   - Matching performance

## Alerts

### Critical Alerts

- Service down
- High error rate (>5%)
- Payment provider failure
- Low driver availability (<10)

### Warning Alerts

- High API response time (>1s)
- Slow database queries (>500ms)
- High authentication failure rate
- Low cache hit ratio (<50%)

## Best Practices

1. **Initialize Early**: Set up observability before other middleware
2. **Use Semantic Attributes**: Follow OpenTelemetry naming conventions
3. **Avoid High Cardinality**: Don't use unique IDs in metric labels
4. **Sample in Production**: Use 10% sampling for high-traffic services
5. **Monitor Resource Usage**: Watch collector CPU and memory
6. **Test Alerts**: Regularly verify alert routing
7. **Document Custom Metrics**: Maintain a metrics catalog

## Troubleshooting

### Common Issues

**No traces appearing:**
- Verify OTEL_ENABLED=true
- Check collector endpoint configuration
- Review collector logs

**High memory usage:**
- Reduce batch sizes
- Increase export frequency
- Enable trace sampling

**Metrics not showing:**
- Confirm Prometheus is scraping collector
- Check metric name prefixes (rideflow_*)
- Verify exporter configuration

See [Troubleshooting Guide](../OPENTELEMETRY.md#troubleshooting) for more details.

## File Structure

```
rideflow/
├── backend/services/shared/
│   ├── src/observability/
│   │   ├── otel.ts                    # OTel SDK initialization
│   │   ├── metrics.ts                 # Custom metrics definitions
│   │   ├── expressMiddleware.ts       # Express integration
│   │   ├── integration.ts             # Main export
│   │   └── index.ts
│   ├── examples/
│   │   ├── ride-service-integration.ts
│   │   ├── matching-service-integration.ts
│   │   └── payment-service-integration.ts
│   └── package.json
├── infrastructure/
│   ├── otel/
│   │   └── collector-config.yaml
│   ├── prometheus/
│   │   ├── prometheus.yml
│   │   └── alerts/
│   │       └── rideflow.yml
│   ├── grafana/
│   │   ├── provisioning/
│   │   └── dashboards/
│   ├── alertmanager/
│   │   └── config.yml
│   └── kubernetes/base/monitoring/
│       └── otel-collector.yaml
├── docs/
│   ├── OPENTELEMETRY.md
│   ├── OBSERVABILITY_SETUP.md
│   └── observability/
│       └── README.md                  # This file
└── docker-compose.observability.yml
```

## Resources

- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
- [Prometheus Best Practices](https://prometheus.io/docs/practices/)
- [Grafana Tutorials](https://grafana.com/tutorials/)

## Support

- **Documentation**: See linked guides above
- **Team Slack**: `#rideflow-observability`
- **Email**: `devops@rideflow.com`
- **Examples**: `backend/services/shared/examples/`

## Next Steps

1. [Set up the observability stack](../OBSERVABILITY_SETUP.md)
2. [Integrate with your first service](../OPENTELEMETRY.md#installation-and-setup)
3. [Create custom metrics](../OPENTELEMETRY.md#custom-metrics-guide)
4. [Build dashboards](../OPENTELEMETRY.md#dashboard-integration)
5. [Configure alerts](../OBSERVABILITY_SETUP.md#alerts)
