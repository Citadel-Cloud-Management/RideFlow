# OpenTelemetry Implementation Checklist

Use this checklist to ensure complete observability implementation across all RideFlow services.

## Infrastructure Setup

### Local Development

- [ ] Create observability network
  ```bash
  docker network create rideflow-network
  ```

- [ ] Start observability stack
  ```bash
  docker-compose -f docker-compose.observability.yml up -d
  ```

- [ ] Verify all services are running
  - [ ] OTel Collector (ports 4317, 4318)
  - [ ] Jaeger (port 16686)
  - [ ] Prometheus (port 9090)
  - [ ] Grafana (port 3000)
  - [ ] AlertManager (port 9093)

- [ ] Access and configure Grafana
  - [ ] Login with admin/admin
  - [ ] Verify Prometheus datasource
  - [ ] Verify Jaeger datasource
  - [ ] Import RideFlow dashboards

### Kubernetes Deployment

- [ ] Create observability namespace
  ```bash
  kubectl create namespace observability
  ```

- [ ] Deploy OTel Collector
  ```bash
  kubectl apply -f infrastructure/kubernetes/base/monitoring/otel-collector.yaml
  ```

- [ ] Verify collector deployment
  ```bash
  kubectl get pods -n observability
  kubectl get svc -n observability
  ```

- [ ] Deploy Jaeger (if not using external)
  ```bash
  kubectl apply -f infrastructure/kubernetes/base/monitoring/jaeger.yaml
  ```

- [ ] Configure Prometheus scraping

- [ ] Set up Grafana in cluster

## Shared Package Setup

- [ ] Navigate to shared services directory
  ```bash
  cd backend/services/shared
  ```

- [ ] Install dependencies
  ```bash
  npm install
  ```

- [ ] Build the package
  ```bash
  npm run build
  ```

- [ ] Run tests
  ```bash
  npm test
  ```

- [ ] Verify all exports
  - [ ] `setupObservability` function
  - [ ] Metric recording functions
  - [ ] Middleware exports
  - [ ] TypeScript types

## Service Integration

For each service (Ride, Matching, Payment, Notification, Auth):

### 1. Install Dependencies

- [ ] Update package.json to include `@rideflow/shared`
- [ ] Run `npm install`

### 2. Environment Configuration

- [ ] Add environment variables:
  ```bash
  OTEL_ENABLED=true
  OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
  SERVICE_NAME=<service-name>
  SERVICE_VERSION=1.0.0
  ```

- [ ] Update Docker Compose service configuration
- [ ] Update Kubernetes deployment manifest

### 3. Code Integration

- [ ] Import observability module
  ```typescript
  import { setupObservability } from '@rideflow/shared/observability';
  ```

- [ ] Initialize BEFORE other middleware
  ```typescript
  setupObservability(app, {
    serviceName: 'service-name',
    serviceVersion: '1.0.0',
  });
  ```

- [ ] Add business metric recording
  - [ ] Ride creation/completion
  - [ ] Payment processing
  - [ ] Driver matching
  - [ ] Authentication events

- [ ] Add custom spans for critical operations
  - [ ] Database queries
  - [ ] External API calls
  - [ ] Business logic operations

### 4. Testing

- [ ] Start service locally
- [ ] Verify traces in Jaeger
  - [ ] Check service appears in dropdown
  - [ ] View sample traces
  - [ ] Verify span attributes

- [ ] Verify metrics in Prometheus
  - [ ] Query: `rideflow_http_request_duration_count`
  - [ ] Check service-specific metrics
  - [ ] Verify labels are correct

- [ ] Check Grafana dashboards
  - [ ] Service appears in overview
  - [ ] Metrics are flowing
  - [ ] Graphs are updating

## Service-Specific Implementation

### Ride Service

- [ ] Record ride lifecycle events
  ```typescript
  recordRideCreated(vehicleType)
  recordRideCompleted(vehicleType, duration)
  ```

- [ ] Track active rides
- [ ] Monitor ride cancellations
- [ ] Add spans for:
  - [ ] Ride creation
  - [ ] Status updates
  - [ ] Location updates

### Matching Service

- [ ] Record matching duration
  ```typescript
  recordMatchingDuration(duration, success)
  ```

- [ ] Track driver availability
  ```typescript
  recordDriverStatus(online)
  ```

- [ ] Add spans for:
  - [ ] Finding available drivers
  - [ ] Scoring drivers
  - [ ] Selecting best match
  - [ ] Notifying driver

- [ ] Monitor cache performance
  ```typescript
  performanceMetrics.cacheHits.add(1)
  performanceMetrics.cacheMisses.add(1)
  ```

### Payment Service

- [ ] Record payment transactions
  ```typescript
  recordPayment(amount, provider, success)
  ```

- [ ] Track payment failures
- [ ] Add spans for:
  - [ ] Payment validation
  - [ ] External provider calls
  - [ ] Transaction recording
  - [ ] Refund processing

- [ ] Monitor external API performance
  ```typescript
  performanceMetrics.externalApiCalls.add(1)
  performanceMetrics.externalApiDuration.record(duration)
  ```

### Notification Service

- [ ] Add spans for:
  - [ ] SMS sending
  - [ ] Email sending
  - [ ] Push notifications
  - [ ] WebSocket events

- [ ] Track notification delivery rates
- [ ] Monitor external service latency

### Auth Service

- [ ] Record authentication attempts
  ```typescript
  errorMetrics.authFailures.add(1)
  ```

- [ ] Add spans for:
  - [ ] Token validation
  - [ ] User authentication
  - [ ] Session management
  - [ ] Permission checks

- [ ] Monitor security events

## Dashboard Configuration

- [ ] Import pre-built dashboards
  - [ ] RideFlow Overview
  - [ ] Service Performance
  - [ ] Business Metrics

- [ ] Create service-specific dashboards
  - [ ] One per microservice
  - [ ] Include key metrics
  - [ ] Add visualization panels

- [ ] Configure dashboard variables
  - [ ] Service selector
  - [ ] Time range selector
  - [ ] Environment selector

- [ ] Set up dashboard links
  - [ ] From overview to service detail
  - [ ] From metrics to traces
  - [ ] From logs to traces

## Alert Configuration

### Alert Rules

- [ ] Business alerts
  - [ ] High ride cancellation rate
  - [ ] Low driver availability
  - [ ] Slow driver matching
  - [ ] High matching failure rate

- [ ] Performance alerts
  - [ ] High API response time
  - [ ] High error rate
  - [ ] Low cache hit ratio
  - [ ] Slow database queries

- [ ] Payment alerts
  - [ ] High payment failure rate
  - [ ] Payment provider down

- [ ] Security alerts
  - [ ] High auth failure rate
  - [ ] Possible brute force attack

### Alert Routing

- [ ] Configure Slack integration
  - [ ] Create webhooks
  - [ ] Set up channels
  - [ ] Test notifications

- [ ] Configure PagerDuty (if used)
  - [ ] Set up service keys
  - [ ] Configure escalation policies
  - [ ] Test paging

- [ ] Configure email alerts
  - [ ] SMTP settings
  - [ ] Recipient lists
  - [ ] Test delivery

- [ ] Set up alert routing rules
  - [ ] Critical → PagerDuty + Slack
  - [ ] Warning → Slack
  - [ ] Team-specific → Team channels

### Alert Testing

- [ ] Test each alert rule
- [ ] Verify routing works
- [ ] Check notification delivery
- [ ] Test resolution notifications

## Performance Tuning

### Sampling

- [ ] Implement trace sampling in production
  ```typescript
  sampler: new TraceIdRatioBasedSampler(0.1) // 10%
  ```

- [ ] Configure sampling rate per service
- [ ] Monitor sampling effectiveness

### Batch Processing

- [ ] Tune batch processor settings
  ```typescript
  maxQueueSize: 2048
  maxExportBatchSize: 512
  scheduledDelayMillis: 5000
  ```

- [ ] Adjust for service load
- [ ] Monitor queue sizes

### Resource Limits

- [ ] Set collector resource limits
  ```yaml
  resources:
    limits:
      cpu: 1000m
      memory: 1Gi
  ```

- [ ] Configure memory limiter
- [ ] Monitor collector performance

### Metric Cardinality

- [ ] Review metric labels
- [ ] Remove high-cardinality labels
- [ ] Verify label values are bounded

## Documentation

- [ ] Document custom metrics
  - [ ] Metric name
  - [ ] Description
  - [ ] Labels
  - [ ] Example queries

- [ ] Document custom spans
  - [ ] Operation name
  - [ ] Attributes
  - [ ] When to use

- [ ] Create runbooks for alerts
  - [ ] What the alert means
  - [ ] How to investigate
  - [ ] Common fixes

- [ ] Update service READMEs
  - [ ] Observability section
  - [ ] Key metrics
  - [ ] Dashboard links

## Monitoring & Maintenance

### Daily

- [ ] Check dashboard overview
- [ ] Review active alerts
- [ ] Monitor error rates

### Weekly

- [ ] Review metric trends
- [ ] Check collector performance
- [ ] Verify alert effectiveness

### Monthly

- [ ] Review and update dashboards
- [ ] Optimize slow queries
- [ ] Clean up unused metrics
- [ ] Update alert thresholds

### Quarterly

- [ ] Review observability strategy
- [ ] Update documentation
- [ ] Train new team members
- [ ] Evaluate new tools/features

## Validation Checklist

Before considering observability complete:

- [ ] All services instrumented
- [ ] Traces visible in Jaeger
- [ ] Metrics in Prometheus
- [ ] Dashboards in Grafana
- [ ] Alerts configured and tested
- [ ] Documentation complete
- [ ] Team trained
- [ ] Runbooks created
- [ ] Production ready

## Common Issues Checklist

If things aren't working:

- [ ] Is OTEL_ENABLED=true?
- [ ] Is the collector endpoint correct?
- [ ] Is the collector running and healthy?
- [ ] Are network connections working?
- [ ] Are environment variables set?
- [ ] Is the shared package built?
- [ ] Are dependencies installed?
- [ ] Check collector logs
- [ ] Check service logs
- [ ] Check Prometheus targets

## Next Steps

After implementation:

1. [ ] Monitor for 1 week in staging
2. [ ] Optimize based on observations
3. [ ] Deploy to production with sampling
4. [ ] Create custom dashboards as needed
5. [ ] Iterate on alert thresholds
6. [ ] Share knowledge with team
7. [ ] Document learnings

## Resources

- Setup Guide: `docs/OBSERVABILITY_SETUP.md`
- OpenTelemetry Guide: `docs/OPENTELEMETRY.md`
- Examples: `backend/services/shared/examples/`
- Dashboards: `infrastructure/grafana/dashboards/`
- Alerts: `infrastructure/prometheus/alerts/`

## Support

If you need help:
- Slack: `#rideflow-observability`
- Email: `devops@rideflow.com`
- Docs: `docs/observability/`
