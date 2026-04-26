# Distributed Tracing Implementation Checklist

This checklist helps you integrate distributed tracing into RideFlow microservices.

## Prerequisites

- [x] Jaeger deployment configured
- [x] OpenTelemetry libraries available in shared package
- [x] Documentation created

## Service Integration Steps

### For Each Microservice:

#### 1. Environment Configuration

Add to service's `.env` or deployment configuration:

```bash
TRACING_ENABLED=true
JAEGER_ENDPOINT=http://jaeger-collector:4318/v1/traces
SERVICE_VERSION=1.0.0
```

#### 2. Update Dockerfile (if needed)

Ensure shared package is included:

```dockerfile
# Copy shared dependencies
COPY backend/services/shared ./shared
RUN cd shared && npm install && npm run build
```

#### 3. Initialize Tracing

In service entry point (`index.ts` or `server.ts`):

```typescript
import { initTracing } from '@rideflow/shared/tracing';

// Initialize FIRST, before any other imports
initTracing({
  serviceName: 'your-service-name',
  serviceVersion: process.env.SERVICE_VERSION || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
  jaegerEndpoint: process.env.JAEGER_ENDPOINT,
  enabled: process.env.TRACING_ENABLED === 'true',
});

// Then import your application
import { app } from './app';
```

#### 4. Add Express Middleware

In your Express app setup:

```typescript
import { tracingMiddleware } from '@rideflow/shared/tracing';

app.use(tracingMiddleware('your-service-name'));
```

#### 5. Add Service-Specific Tracing

Decorate important methods:

```typescript
import { Trace, addSpanAttributes, addSpanEvent } from '@rideflow/shared/tracing';

class YourService {
  @Trace('operation.name')
  async importantOperation(param: string) {
    addSpanAttributes({
      'param.value': param,
      'operation.type': 'critical',
    });

    // Business logic
    const result = await this.doWork(param);

    addSpanEvent('operation.completed', {
      'result.count': result.length,
    });

    return result;
  }
}
```

#### 6. Test Locally

```bash
# Start services with Docker Compose
docker-compose up -d

# Trigger some requests
curl http://localhost:PORT/your-endpoint

# View traces in Jaeger UI
open http://localhost:16686
```

#### 7. Deploy to Kubernetes

```bash
# Ensure Jaeger is deployed
kubectl apply -f infrastructure/kubernetes/base/monitoring/jaeger.yaml

# Deploy your service with tracing enabled
kubectl apply -f infrastructure/kubernetes/base/deployments/your-service.yaml

# Check logs
kubectl logs -n default deployment/your-service | grep "Tracing initialized"
```

## Service Checklist

Track integration status for each service:

### Core Services

- [ ] **auth-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

- [ ] **user-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

- [ ] **ride-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

- [ ] **driver-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

- [ ] **payment-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

- [ ] **notification-service**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] Middleware added
  - [ ] Critical methods decorated
  - [ ] Tested locally
  - [ ] Deployed and verified

### Supporting Services

- [ ] **matching-service**
- [ ] **pricing-service**
- [ ] **maps-service**
- [ ] **analytics-service**
- [ ] **loyalty-service**
- [ ] **safety-service**
- [ ] **pooling-service**
- [ ] **sustainability-service**
- [ ] **driver-finance-service**
- [ ] **admin-service**
- [ ] **subscription-service**
- [ ] **negotiation-service**
- [ ] **ai-service**

### API Gateway

- [ ] **api-gateway**
  - [ ] Environment variables configured
  - [ ] Tracing initialized
  - [ ] All routes traced
  - [ ] Tested locally
  - [ ] Deployed and verified

## Verification Steps

### 1. Local Development

```bash
# Start all services
docker-compose up -d

# Wait for Jaeger to be healthy
docker ps | grep jaeger

# Access Jaeger UI
open http://localhost:16686

# Generate some traffic
./scripts/generate-test-traffic.sh

# Search for traces in Jaeger UI
# - Select your service from dropdown
# - Click "Find Traces"
# - Verify traces appear
```

### 2. Kubernetes Production

```bash
# Check Jaeger is running
kubectl get pods -n observability

# Check service logs for tracing initialization
kubectl logs -n default deployment/ride-service | grep "Tracing"

# Port forward Jaeger UI
kubectl port-forward -n observability svc/jaeger-query 16686:16686

# Access UI
open http://localhost:16686
```

### 3. Trace Quality Checks

For each service, verify:

- [x] **Traces appear in Jaeger UI**
- [x] **Service name is correct**
- [x] **Spans have meaningful names** (e.g., `ride.create`, not `function1`)
- [x] **Attributes are relevant** (user_id, ride_id, etc.)
- [x] **No sensitive data in attributes** (passwords, tokens, PII)
- [x] **Errors are recorded** (test error scenarios)
- [x] **Cross-service traces work** (traces span multiple services)
- [x] **Performance is acceptable** (< 5% overhead)

## Common Issues

### Issue: No traces appearing

**Solutions:**
1. Check `TRACING_ENABLED=true` is set
2. Verify Jaeger endpoint is reachable
3. Check service logs for errors
4. Ensure tracing is initialized before app starts

### Issue: Incomplete traces

**Solutions:**
1. Verify all services are instrumented
2. Check async operations are awaited
3. Ensure trace context propagation
4. Review service mesh configuration

### Issue: High memory usage

**Solutions:**
1. Reduce sampling rate
2. Limit span attributes
3. Adjust batch settings
4. Disable unnecessary auto-instrumentation

## Next Steps

After implementation:

1. **Monitor Performance**
   - Track CPU and memory usage
   - Measure latency impact
   - Adjust sampling if needed

2. **Create Dashboards**
   - Service dependency map
   - Latency percentiles
   - Error rate by service

3. **Set Up Alerts**
   - High error rate in traces
   - Abnormal latency spikes
   - Missing trace data

4. **Train Team**
   - Share best practices
   - Review common patterns
   - Demonstrate debugging workflows

## Resources

- [Distributed Tracing Guide](./DISTRIBUTED_TRACING.md)
- [Tracing Library README](../backend/services/shared/src/tracing/README.md)
- [Example Integration](../backend/services/shared/src/tracing/examples/ride-service-integration.ts)
- [OpenTelemetry Docs](https://opentelemetry.io/docs/)
- [Jaeger Docs](https://www.jaegertracing.io/docs/)

## Sign-off

| Service | Developer | Date | Status |
|---------|-----------|------|--------|
| auth-service | | | |
| user-service | | | |
| ride-service | | | |
| driver-service | | | |
| payment-service | | | |
| notification-service | | | |
| api-gateway | | | |
