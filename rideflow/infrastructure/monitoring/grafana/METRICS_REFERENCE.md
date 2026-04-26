# Prometheus Metrics Reference

This document lists all Prometheus metrics used in the RideFlow Grafana dashboards. Ensure these metrics are being exported by your services.

## HTTP/API Metrics

### General HTTP Metrics
```promql
# Total HTTP requests
http_requests_total{service, namespace, status, method, endpoint}

# HTTP request duration (histogram)
http_request_duration_seconds_bucket{service, namespace, le}
http_request_duration_seconds_sum{service, namespace}
http_request_duration_seconds_count{service, namespace}
```

## Service-Specific Metrics

### API Gateway Metrics
```promql
# Active connections
active_connections{service="api-gateway", namespace}

# Rate limiting
rate_limit_hits_total{service="api-gateway", namespace, endpoint}

# Upstream service latency
upstream_request_duration_seconds_bucket{service="api-gateway", namespace, upstream_service, le}

# WebSocket connections
websocket_connections_active{service="api-gateway", namespace}
websocket_connections_total{service="api-gateway", namespace}
```

### Auth Service Metrics
```promql
# Login attempts
auth_login_attempts_total{service="auth-service", namespace, status}

# Registrations
auth_registrations_total{service="auth-service", namespace, user_type}

# OAuth logins
auth_oauth_login_total{service="auth-service", namespace, provider}

# Token operations
auth_token_refresh_total{service="auth-service", namespace}

# OTP operations
auth_otp_requests_total{service="auth-service", namespace}
auth_otp_verifications_total{service="auth-service", namespace, status}

# Active sessions
auth_active_sessions{service="auth-service", namespace}

# Authentication request duration
auth_request_duration_seconds_bucket{service="auth-service", namespace, le}
```

### Ride Service Metrics
```promql
# Active rides
ride_active_total{service="ride-service", namespace}

# Ride lifecycle
ride_created_total{service="ride-service", namespace, vehicle_type}
ride_completed_total{service="ride-service", namespace}
ride_cancelled_total{service="ride-service", namespace, cancelled_by}

# Ride status
ride_status_count{service="ride-service", namespace, status}

# Ride duration
ride_duration_seconds{service="ride-service", namespace}

# Ride ratings
ride_rating{service="ride-service", namespace}
ride_rating_count{service="ride-service", namespace, rating}

# Ride location (for mapping)
ride_location{service="ride-service", namespace, status, latitude, longitude}

# Ride request duration
ride_request_duration_seconds_bucket{service="ride-service", namespace, le}
```

### Payment Service Metrics
```promql
# Payment transactions
payment_transactions_total{service="payment-service", namespace, status, provider, payment_method}

# Payment amounts
payment_amount_total{service="payment-service", namespace}

# Payment failures
payment_transactions_total{service="payment-service", namespace, status="failure", failure_reason}

# Refunds
payment_refunds_total{service="payment-service", namespace}
payment_refunds_amount_total{service="payment-service", namespace}

# Payment processing duration
payment_processing_duration_seconds_bucket{service="payment-service", namespace, le}
```

### Matching Service Metrics
```promql
# Match requests
matching_requests_total{service="matching-service", namespace, status}

# Matching duration
matching_duration_seconds{service="matching-service", namespace}
matching_duration_seconds_bucket{service="matching-service", namespace, le}

# Driver availability
driver_availability{service="matching-service", namespace, zone, status}

# Match score
match_score{service="matching-service", namespace}
match_score_bucket{service="matching-service", namespace, le}

# Radius expansions
matching_radius_expansions_total{service="matching-service", namespace}

# Match failures
matching_requests_total{service="matching-service", namespace, status="failure", failure_reason}
```

## Business Metrics

### User Metrics
```promql
# Active users
active_users_total{namespace, user_type}

# Inactive users (for churn calculation)
inactive_users_total{namespace}
```

### Driver Metrics
```promql
# Driver on ride
driver_on_ride_total{namespace}

# Driver payouts
driver_payouts_total{namespace}
```

## Infrastructure Metrics

### Kubernetes Metrics
```promql
# Container CPU
container_cpu_usage_seconds_total{namespace, pod}

# Container memory
container_memory_working_set_bytes{namespace, pod}

# Pod status
kube_pod_status_phase{namespace, phase}

# Pod restarts
kube_pod_container_status_restarts_total{namespace, pod}

# Node info
kube_node_info

# Container filesystem
container_fs_reads_bytes_total{namespace, pod}
container_fs_writes_bytes_total{namespace, pod}

# Container network
container_network_receive_bytes_total{namespace, pod}
container_network_transmit_bytes_total{namespace, pod}
```

### Database Metrics (PostgreSQL)
```promql
# Active connections
pg_stat_database_numbackends{namespace, datname}

# Query duration
pg_stat_statements_mean_exec_time_bucket{namespace, le}
```

### Redis Metrics
```promql
# Memory usage
redis_memory_used_bytes{namespace}

# Key operations
redis_keyspace_hits_total{namespace}
redis_keyspace_misses_total{namespace}
```

### Kafka Metrics
```promql
# Consumer lag
kafka_consumergroup_lag{namespace, consumergroup, topic}
```

### Alert Metrics
```promql
# Active alerts
ALERTS{namespace, alertstate, alertname}
```

## Metric Label Conventions

### Common Labels
- `namespace`: Kubernetes namespace (e.g., "production", "staging")
- `service`: Service name (e.g., "api-gateway", "auth-service")
- `pod`: Pod name
- `status`: Operation status (e.g., "success", "failure")

### Service-Specific Labels
- `provider`: External service provider (e.g., "stripe", "google", "facebook")
- `payment_method`: Payment method type (e.g., "credit_card", "paypal")
- `vehicle_type`: Type of vehicle (e.g., "sedan", "suv", "bike")
- `cancelled_by`: Who cancelled (e.g., "rider", "driver", "system")
- `user_type`: User type (e.g., "rider", "driver")
- `zone`: Geographic zone identifier
- `failure_reason`: Reason for failure

## Metric Types

### Counter
Metrics ending in `_total` are counters and always increase. Use `rate()` or `increase()` functions:
```promql
rate(http_requests_total[5m])
increase(payment_transactions_total[1h])
```

### Gauge
Metrics representing current values (e.g., `active_connections`, `ride_active_total`):
```promql
sum(active_connections)
```

### Histogram
Metrics with `_bucket`, `_sum`, `_count` suffixes. Use `histogram_quantile()`:
```promql
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))
```

## Recording Rules

Consider creating recording rules for frequently used queries:

```yaml
groups:
  - name: rideflow_aggregations
    interval: 30s
    rules:
      # HTTP availability
      - record: job:http_requests:availability:5m
        expr: |
          sum(rate(http_requests_total{status!~"5.."}[5m])) by (service, namespace)
          /
          sum(rate(http_requests_total[5m])) by (service, namespace)

      # HTTP error rate
      - record: job:http_requests:error_rate:5m
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m])) by (service, namespace)
          /
          sum(rate(http_requests_total[5m])) by (service, namespace)

      # P95 latency
      - record: job:http_request_duration:p95:5m
        expr: |
          histogram_quantile(0.95,
            sum(rate(http_request_duration_seconds_bucket[5m])) by (le, service, namespace)
          )

      # P99 latency
      - record: job:http_request_duration:p99:5m
        expr: |
          histogram_quantile(0.99,
            sum(rate(http_request_duration_seconds_bucket[5m])) by (le, service, namespace)
          )
```

## Implementation Checklist

Ensure each service exports the following minimum metrics:

### All Services
- [ ] `http_requests_total` (counter with status, method, endpoint labels)
- [ ] `http_request_duration_seconds` (histogram with le label)

### Auth Service
- [ ] `auth_login_attempts_total`
- [ ] `auth_registrations_total`
- [ ] `auth_active_sessions`
- [ ] `auth_token_refresh_total`

### Ride Service
- [ ] `ride_created_total`
- [ ] `ride_completed_total`
- [ ] `ride_cancelled_total`
- [ ] `ride_active_total`
- [ ] `ride_duration_seconds`

### Payment Service
- [ ] `payment_transactions_total`
- [ ] `payment_amount_total`
- [ ] `payment_refunds_total`
- [ ] `payment_processing_duration_seconds`

### Matching Service
- [ ] `matching_requests_total`
- [ ] `matching_duration_seconds`
- [ ] `driver_availability`
- [ ] `match_score`

## Prometheus Client Libraries

Use official Prometheus client libraries to instrument your services:

- **Node.js**: `prom-client`
- **Python**: `prometheus_client`
- **Go**: `prometheus/client_golang`
- **Java**: `io.prometheus:simpleclient`

## Example: Instrumenting a Service (Node.js)

```javascript
const client = require('prom-client');

// Create metrics
const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['service', 'namespace', 'status', 'method', 'endpoint']
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['service', 'namespace'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
});

// Middleware to track metrics
app.use((req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;

    httpRequestsTotal.inc({
      service: 'api-gateway',
      namespace: process.env.NAMESPACE,
      status: res.statusCode,
      method: req.method,
      endpoint: req.route?.path || 'unknown'
    });

    httpRequestDuration.observe({
      service: 'api-gateway',
      namespace: process.env.NAMESPACE
    }, duration);
  });

  next();
});

// Expose metrics endpoint
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});
```

## Best Practices

1. **Use Consistent Naming**: Follow Prometheus naming conventions
   - Use base units (seconds, bytes, not milliseconds or megabytes)
   - Suffix with unit (`_seconds`, `_bytes`, `_total`)

2. **Use Histograms for Latency**: Not summaries, for better aggregation

3. **Use Appropriate Buckets**: Choose histogram buckets based on expected values
   ```
   Latency: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
   Size: [100, 1000, 10000, 100000, 1000000, 10000000]
   ```

4. **Limit Cardinality**: Don't use high-cardinality values (IDs, emails) as labels

5. **Use Recording Rules**: Pre-compute expensive queries

6. **Add Help Text**: Always include descriptive help text for metrics

## Troubleshooting

### Metric Not Found
1. Check if the service is exporting the metric
2. Verify Prometheus is scraping the service
3. Check metric name spelling and labels

### High Cardinality Warning
1. Review labels - avoid user IDs, session IDs
2. Use bounded label values (status codes, not arbitrary strings)
3. Consider aggregating at application level

### Slow Queries
1. Use recording rules for complex calculations
2. Reduce time ranges where possible
3. Use appropriate step intervals
4. Consider downsampling for long-term storage

## Additional Resources

- [Prometheus Documentation](https://prometheus.io/docs/)
- [Prometheus Best Practices](https://prometheus.io/docs/practices/naming/)
- [Grafana Documentation](https://grafana.com/docs/)
- [PromQL Tutorial](https://prometheus.io/docs/prometheus/latest/querying/basics/)
