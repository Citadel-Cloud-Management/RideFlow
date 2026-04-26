# RideFlow Observability Setup Guide

This guide walks through setting up the complete observability stack for RideFlow.

## Quick Start

### 1. Start Observability Stack

```bash
# Create network if it doesn't exist
docker network create rideflow-network

# Start observability services
docker-compose -f docker-compose.observability.yml up -d

# Verify all services are running
docker-compose -f docker-compose.observability.yml ps
```

### 2. Configure Environment Variables

```bash
# Copy example environment file
cp .env.observability.example .env.observability

# Edit the file with your configuration
vim .env.observability
```

### 3. Install Dependencies in Services

```bash
# Navigate to shared services
cd backend/services/shared

# Install dependencies
npm install

# Build the package
npm run build
```

### 4. Integrate with Your Services

Add to each service's `index.ts` or `app.ts`:

```typescript
import { setupObservability } from '@rideflow/shared/observability';

// Initialize at the very start, before any other middleware
setupObservability(app, {
  serviceName: 'your-service-name',
  serviceVersion: '1.0.0',
});
```

## Access Points

Once running, access the following UIs:

- **Grafana**: http://localhost:3000 (admin/admin)
- **Jaeger**: http://localhost:16686
- **Prometheus**: http://localhost:9090
- **AlertManager**: http://localhost:9093
- **OTel Collector Health**: http://localhost:13133

## Verification

### 1. Check OTel Collector

```bash
# Check collector is receiving data
curl http://localhost:13133

# View collector metrics
curl http://localhost:8888/metrics
```

### 2. Verify Traces in Jaeger

1. Open http://localhost:16686
2. Select a service from the dropdown
3. Click "Find Traces"
4. You should see traces appearing

### 3. Verify Metrics in Prometheus

1. Open http://localhost:9090
2. Go to Graph
3. Enter query: `rideflow_http_request_duration_count`
4. Click Execute

### 4. View Dashboards in Grafana

1. Open http://localhost:3000
2. Login with admin/admin
3. Navigate to Dashboards
4. Open "RideFlow - Overview"

## Kubernetes Deployment

### 1. Create Observability Namespace

```bash
kubectl create namespace observability
```

### 2. Deploy OTel Collector

```bash
kubectl apply -f infrastructure/kubernetes/base/monitoring/otel-collector.yaml
```

### 3. Verify Deployment

```bash
# Check pods
kubectl get pods -n observability

# Check services
kubectl get svc -n observability

# View collector logs
kubectl logs -n observability deployment/otel-collector -f
```

### 4. Update Service Deployments

Add environment variables to your service deployments:

```yaml
env:
  - name: OTEL_ENABLED
    value: "true"
  - name: OTEL_EXPORTER_OTLP_ENDPOINT
    value: "http://otel-collector.observability.svc:4318"
  - name: SERVICE_NAME
    valueFrom:
      fieldRef:
        fieldPath: metadata.labels['app']
```

## Configuration Details

### Service-Specific Configuration

Each service should set these environment variables:

```bash
# Required
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318

# Service identification
SERVICE_NAME=ride-service
SERVICE_VERSION=1.0.0
NODE_ENV=production

# Optional tuning
OTEL_METRICS_EXPORT_INTERVAL=30000
OTEL_TRACE_SAMPLE_RATE=0.1  # Sample 10% in production
```

### Collector Configuration

The collector config is at `infrastructure/otel/collector-config.yaml`.

Key settings:

- **Receivers**: OTLP (gRPC and HTTP)
- **Processors**: Batch, memory limiter, resource detection
- **Exporters**: Jaeger (traces), Prometheus (metrics)

### Prometheus Configuration

Config file: `infrastructure/prometheus/prometheus.yml`

- Scrapes OTel Collector metrics endpoint
- Scrapes service metrics (if exposed)
- Loads alert rules from `infrastructure/prometheus/alerts/`

## Custom Metrics

### Recording Business Metrics

```typescript
import {
  recordRideCreated,
  recordRideCompleted,
  recordMatchingDuration,
  recordPayment,
} from '@rideflow/shared/observability';

// In your service code
recordRideCreated('sedan');
recordMatchingDuration(1200, true);
recordPayment(25.50, 'stripe', true);
```

### Creating Custom Metrics

```typescript
import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('my-custom-metrics');

const myCounter = meter.createCounter('custom.operations', {
  description: 'Custom operation counter',
});

myCounter.add(1, { operation_type: 'special' });
```

## Tracing

### Automatic Instrumentation

The following are automatically instrumented:

- HTTP requests/responses
- Express routes
- PostgreSQL queries
- Redis operations
- MongoDB operations
- Kafka messages
- gRPC calls

### Manual Spans

For custom instrumentation:

```typescript
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('my-service');

async function criticalOperation() {
  const span = tracer.startSpan('criticalOperation');

  try {
    // Your code
    span.setStatus({ code: SpanStatusCode.OK });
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

## Dashboards

### Pre-built Dashboards

Located in `infrastructure/grafana/dashboards/`:

- `rideflow-overview.json` - High-level service metrics

### Creating Custom Dashboards

1. Open Grafana UI
2. Create new dashboard
3. Add panels with Prometheus queries
4. Export JSON
5. Save to `infrastructure/grafana/dashboards/`

### Example Queries

**Request rate:**
```promql
sum(rate(rideflow_http_request_duration_count[5m])) by (service)
```

**Error rate:**
```promql
sum(rate(rideflow_errors_total[5m])) by (service)
```

**P95 latency:**
```promql
histogram_quantile(0.95,
  sum(rate(rideflow_http_request_duration_bucket[5m])) by (le, service)
)
```

## Alerts

### Alert Rules

Alert rules are defined in `infrastructure/prometheus/alerts/rideflow.yml`.

### Testing Alerts

```bash
# Trigger a test alert
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "TestAlert",
      "severity": "warning"
    },
    "annotations": {
      "summary": "Test alert"
    }
  }]'
```

### Alert Routing

Configured in `infrastructure/alertmanager/config.yml`:

- Critical alerts → PagerDuty + Slack
- Warning alerts → Slack
- Service-specific alerts → Team channels

### Configuring Slack

1. Create Slack Webhook URL
2. Update `infrastructure/alertmanager/config.yml`:

```yaml
global:
  slack_api_url: 'https://hooks.slack.com/services/YOUR/WEBHOOK/URL'
```

## Performance Tuning

### Sampling

In production, use sampling to reduce overhead:

```typescript
import { TraceIdRatioBasedSampler } from '@opentelemetry/sdk-trace-base';

// Sample 10% of traces
sampler: new TraceIdRatioBasedSampler(0.1)
```

### Batch Processing

Tune batch processor for your needs:

```typescript
spanProcessor: new BatchSpanProcessor(traceExporter, {
  maxQueueSize: 2048,
  maxExportBatchSize: 512,
  scheduledDelayMillis: 5000,
})
```

### Resource Limits

Adjust OTel Collector resources in Kubernetes:

```yaml
resources:
  requests:
    cpu: 200m
    memory: 256Mi
  limits:
    cpu: 1000m
    memory: 1Gi
```

## Troubleshooting

### No Traces Appearing

1. Check OTEL_ENABLED is true
2. Verify collector endpoint is correct
3. Check collector logs: `docker logs rideflow-otel-collector`
4. Ensure network connectivity

### High Memory Usage

1. Reduce batch sizes
2. Increase export frequency
3. Enable sampling
4. Check for memory leaks in application

### Metrics Not Showing

1. Verify Prometheus is scraping collector
2. Check metric names (should start with `rideflow_`)
3. Ensure metrics are being exported by collector

### Collector Not Starting

1. Check config syntax: `docker logs rideflow-otel-collector`
2. Verify all referenced exporters are available
3. Check port conflicts

## Best Practices

1. **Initialize Early**: Set up observability before any other middleware
2. **Use Semantic Conventions**: Follow OpenTelemetry naming standards
3. **Avoid High Cardinality**: Don't use unique IDs as labels
4. **Sample in Production**: Use sampling to reduce overhead
5. **Set Meaningful Attributes**: Add context to spans
6. **Monitor the Monitors**: Keep an eye on collector resource usage
7. **Test Alerts**: Regularly test alert routing and notifications
8. **Document Custom Metrics**: Maintain a metrics catalog

## Maintenance

### Updating Collector

```bash
# Update image version in docker-compose.observability.yml
# Then restart
docker-compose -f docker-compose.observability.yml pull otel-collector
docker-compose -f docker-compose.observability.yml up -d otel-collector
```

### Backup Grafana Dashboards

```bash
# Export all dashboards
docker exec rideflow-grafana grafana-cli admin export-dashboard
```

### Prometheus Data Retention

Configure in `infrastructure/prometheus/prometheus.yml`:

```yaml
storage:
  tsdb:
    retention.time: 15d
    retention.size: 50GB
```

## Support

For issues or questions:
- Documentation: `docs/OPENTELEMETRY.md`
- Team Slack: `#rideflow-observability`
- Email: `devops@rideflow.com`
