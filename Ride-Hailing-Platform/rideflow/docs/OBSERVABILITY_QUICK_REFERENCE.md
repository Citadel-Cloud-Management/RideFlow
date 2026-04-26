# OpenTelemetry Quick Reference

## Quick Start Commands

```bash
# Start observability stack
docker-compose -f docker-compose.observability.yml up -d

# Stop observability stack
docker-compose -f docker-compose.observability.yml down

# View logs
docker-compose -f docker-compose.observability.yml logs -f otel-collector
```

## Access URLs

| Service | URL | Credentials |
|---------|-----|-------------|
| Grafana | http://localhost:3000 | admin/admin |
| Jaeger | http://localhost:16686 | None |
| Prometheus | http://localhost:9090 | None |
| AlertManager | http://localhost:9093 | None |
| OTel Collector Health | http://localhost:13133 | None |

## Environment Variables

```bash
# Required
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318

# Service identification
SERVICE_NAME=my-service
SERVICE_VERSION=1.0.0
NODE_ENV=production
```

## Basic Integration

```typescript
// 1. Import
import { setupObservability } from '@rideflow/shared/observability';

// 2. Initialize (BEFORE other middleware)
setupObservability(app, {
  serviceName: 'my-service',
  serviceVersion: '1.0.0',
});
```

## Recording Metrics

```typescript
// Import helpers
import {
  recordRideCreated,
  recordRideCompleted,
  recordMatchingDuration,
  recordPayment,
  recordDriverStatus,
} from '@rideflow/shared/observability';

// Use in your code
recordRideCreated('sedan');
recordRideCompleted('sedan', 1800000);
recordMatchingDuration(1500, true);
recordPayment(25.50, 'stripe', true);
recordDriverStatus(true);
```

## Custom Spans

```typescript
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('my-service');

async function myOperation() {
  const span = tracer.startSpan('myOperation');

  try {
    // Your code
    span.setAttribute('key', 'value');
    span.setStatus({ code: SpanStatusCode.OK });
  } catch (error) {
    span.recordException(error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message
    });
    throw error;
  } finally {
    span.end();
  }
}
```

## Performance Metrics

```typescript
import { performanceMetrics } from '@rideflow/shared/observability';

// Cache performance
performanceMetrics.cacheHits.add(1, { cache_type: 'redis' });
performanceMetrics.cacheMisses.add(1, { cache_type: 'redis' });

// Database queries
performanceMetrics.dbQueryDuration.record(150, {
  query_type: 'select',
  table: 'rides',
});

// External API calls
performanceMetrics.externalApiCalls.add(1, {
  api: 'google-maps',
  endpoint: '/directions',
});
```

## Error Metrics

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

## Prometheus Queries

```promql
# Request rate
sum(rate(rideflow_http_request_duration_count[5m])) by (service)

# Error rate
sum(rate(rideflow_errors_total[5m])) by (service)

# P95 latency
histogram_quantile(0.95,
  sum(rate(rideflow_http_request_duration_bucket[5m])) by (le, service)
)

# Active rides
rideflow_rides_active

# Active drivers
rideflow_drivers_active

# Cache hit ratio
sum(rate(rideflow_cache_hits[5m])) /
(sum(rate(rideflow_cache_hits[5m])) + sum(rate(rideflow_cache_misses[5m])))
```

## Kubernetes Commands

```bash
# Deploy collector
kubectl apply -f infrastructure/kubernetes/base/monitoring/otel-collector.yaml

# Check status
kubectl get pods -n observability

# View logs
kubectl logs -n observability deployment/otel-collector -f

# Port forward Grafana
kubectl port-forward -n observability svc/grafana 3000:3000

# Port forward Jaeger
kubectl port-forward -n observability svc/jaeger-query 16686:16686
```

## Verification Steps

```bash
# 1. Check collector health
curl http://localhost:13133

# 2. Query metrics
curl 'http://localhost:9090/api/v1/query?query=rideflow_rides_active'

# 3. Send test trace (from service)
# Make HTTP request to your service, then:
curl http://localhost:16686/api/traces?service=my-service
```

## Common Issues

| Issue | Solution |
|-------|----------|
| No traces | Check OTEL_ENABLED=true and endpoint |
| No metrics | Verify Prometheus is scraping collector |
| High memory | Reduce batch size or enable sampling |
| Collector down | Check logs: `docker logs rideflow-otel-collector` |

## File Locations

| Component | Location |
|-----------|----------|
| Observability code | `backend/services/shared/src/observability/` |
| Examples | `backend/services/shared/examples/` |
| Collector config | `infrastructure/otel/collector-config.yaml` |
| K8s manifests | `infrastructure/kubernetes/base/monitoring/` |
| Prometheus config | `infrastructure/prometheus/prometheus.yml` |
| Alert rules | `infrastructure/prometheus/alerts/rideflow.yml` |
| Grafana dashboards | `infrastructure/grafana/dashboards/` |
| Documentation | `docs/OPENTELEMETRY.md` |

## Metric Labels Best Practices

```typescript
// Good: Low cardinality
span.setAttribute('vehicle.type', 'sedan');
span.setAttribute('payment.provider', 'stripe');
span.setAttribute('user.role', 'driver');

// Bad: High cardinality (avoid)
// span.setAttribute('ride.id', 'unique-id-123');
// span.setAttribute('timestamp', Date.now());
// span.setAttribute('user.email', 'user@example.com');
```

## Sampling Configuration

```typescript
import { TraceIdRatioBasedSampler } from '@opentelemetry/sdk-trace-base';

// In production, sample 10% of traces
const sdk = new NodeSDK({
  // ... other config
  sampler: new TraceIdRatioBasedSampler(0.1),
});
```

## Alert Thresholds

| Alert | Threshold | Duration |
|-------|-----------|----------|
| High error rate | >5% | 5 minutes |
| Slow API | P95 >1s | 10 minutes |
| Low drivers | <10 | 5 minutes |
| Payment failures | >5% | 5 minutes |
| High cancellation | >30% | 10 minutes |

## Dashboard Panels

| Panel | Query |
|-------|-------|
| Request rate | `sum(rate(rideflow_http_request_duration_count[5m]))` |
| Error rate | `sum(rate(rideflow_errors_total[5m]))` |
| P95 latency | `histogram_quantile(0.95, rate(..._bucket[5m]))` |
| Active rides | `rideflow_rides_active` |
| Cache hit ratio | `cache_hits / (cache_hits + cache_misses)` |

## Support

- **Documentation**: `docs/OPENTELEMETRY.md`
- **Setup Guide**: `docs/OBSERVABILITY_SETUP.md`
- **Checklist**: `docs/OBSERVABILITY_CHECKLIST.md`
- **Slack**: `#rideflow-observability`
- **Email**: `devops@rideflow.com`

## Next Steps

1. Start observability stack
2. Install dependencies in service
3. Add environment variables
4. Initialize observability
5. Record custom metrics
6. Create custom spans
7. Verify in Jaeger/Prometheus
8. Create dashboards
9. Configure alerts
10. Monitor and optimize
