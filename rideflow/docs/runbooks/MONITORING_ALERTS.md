# Monitoring and Alerting Guide

## Table of Contents
- [Overview](#overview)
- [Dashboard Overview](#dashboard-overview)
- [Alert Definitions](#alert-definitions)
- [Alert Response Procedures](#alert-response-procedures)
- [Metrics and KPIs](#metrics-and-kpis)
- [Log Management](#log-management)
- [Performance Monitoring](#performance-monitoring)
- [Troubleshooting Guide](#troubleshooting-guide)

## Overview

RideFlow uses a comprehensive monitoring stack to ensure system reliability and performance:

- **Prometheus:** Metrics collection and alerting
- **Grafana:** Visualization and dashboards
- **Loki:** Log aggregation
- **Jaeger:** Distributed tracing
- **AlertManager:** Alert routing and management

### Access URLs

| Service | Production | Staging |
|---------|-----------|---------|
| Grafana | https://grafana.rideflow.com | https://grafana-staging.rideflow.com |
| Prometheus | https://prometheus.rideflow.com | https://prometheus-staging.rideflow.com |
| AlertManager | https://alerts.rideflow.com | https://alerts-staging.rideflow.com |
| Jaeger | https://jaeger.rideflow.com | https://jaeger-staging.rideflow.com |
| Kibana (Logs) | https://logs.rideflow.com | https://logs-staging.rideflow.com |

### Authentication

```bash
# Access via kubectl port-forward (if direct access unavailable)
kubectl port-forward -n monitoring svc/grafana 3000:80
kubectl port-forward -n monitoring svc/prometheus 9090:9090
kubectl port-forward -n monitoring svc/alertmanager 9093:9093

# Browser: http://localhost:3000 (Grafana)
# Default credentials: admin/[password from secret]
```

## Dashboard Overview

### Primary Dashboards

#### 1. System Overview Dashboard
**URL:** https://grafana.rideflow.com/d/system-overview
**Purpose:** High-level system health at a glance

**Key Metrics:**
- Overall request rate (req/s)
- Overall error rate (%)
- Average response time (ms)
- Active users
- Active rides
- Service availability (%)

**Use Case:** First dashboard to check during incidents

```bash
# Quick CLI check
kubectl top pods -n rideflow-production
kubectl get pods -n rideflow-production | grep -v Running
```

#### 2. Service Health Dashboard
**URL:** https://grafana.rideflow.com/d/service-health
**Purpose:** Individual service metrics

**Panels per Service:**
- Request rate
- Error rate
- Response time (p50, p95, p99)
- CPU usage
- Memory usage
- Pod count and status

**Services Monitored:**
- API Gateway
- Auth Service
- User Service
- Driver Service
- Ride Service
- Payment Service
- Matching Service
- Notification Service
- Pricing Service
- Loyalty Service
- Safety Service
- Subscription Service
- Negotiation Service
- Admin Service
- AI Service

#### 3. Database Dashboard
**URL:** https://grafana.rideflow.com/d/database
**Purpose:** Database performance monitoring

**PostgreSQL Metrics:**
- Active connections
- Connection pool utilization
- Query rate
- Slow query count
- Transaction rate
- Cache hit ratio
- Replication lag
- Disk usage
- Lock contention

**MongoDB Metrics:**
- Operations per second
- Replication lag
- Collection scan rate
- Memory usage
- Connection count

**Redis Metrics:**
- Operations per second
- Memory usage
- Eviction rate
- Cache hit ratio
- Keyspace stats

```bash
# Quick database health check
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -c "SELECT count(*) as connections FROM pg_stat_activity;"

kubectl exec redis-0 -n rideflow-production -- \
  redis-cli INFO stats | grep -E "keyspace_hits|keyspace_misses"
```

#### 4. Infrastructure Dashboard
**URL:** https://grafana.rideflow.com/d/infrastructure
**Purpose:** Kubernetes cluster health

**Metrics:**
- Node CPU usage
- Node memory usage
- Node disk usage
- Pod count per node
- Network traffic
- PVC usage
- Ingress traffic
- LoadBalancer metrics

#### 5. Business Metrics Dashboard
**URL:** https://grafana.rideflow.com/d/business-metrics
**Purpose:** Business KPI tracking

**Metrics:**
- Total rides (daily/hourly)
- Active users
- Active drivers
- Revenue (hourly/daily)
- Ride completion rate
- Average ride time
- Average wait time
- Payment success rate
- User registration rate
- Driver availability

#### 6. API Endpoints Dashboard
**URL:** https://grafana.rideflow.com/d/api-endpoints
**Purpose:** Per-endpoint performance

**Metrics per Endpoint:**
- Request count
- Error rate
- Response time percentiles
- 4xx/5xx error distribution
- Most called endpoints
- Slowest endpoints

```bash
# Check API endpoint metrics via Prometheus
kubectl port-forward -n monitoring svc/prometheus 9090:9090

# Query: Top 10 slowest endpoints
http_request_duration_seconds_bucket{job="api-gateway"}
```

#### 7. Alerting Dashboard
**URL:** https://grafana.rideflow.com/d/alerts
**Purpose:** Alert status overview

**Displays:**
- Active alerts
- Alert history
- Alert frequency
- Silenced alerts
- Alert response time

### Custom Dashboards

#### Creating Custom Dashboard
```bash
# Export existing dashboard
curl -H "Authorization: Bearer $GRAFANA_API_KEY" \
  https://grafana.rideflow.com/api/dashboards/uid/system-overview > dashboard.json

# Modify dashboard.json

# Import modified dashboard
curl -X POST -H "Authorization: Bearer $GRAFANA_API_KEY" \
  -H "Content-Type: application/json" \
  -d @dashboard.json \
  https://grafana.rideflow.com/api/dashboards/db
```

## Alert Definitions

### Critical Alerts (P1)

#### High Error Rate
**Alert Name:** HighErrorRate
**Severity:** P1 - Critical
**Threshold:** Error rate > 5% for 5 minutes
**Impact:** Users experiencing failures

**Prometheus Rule:**
```yaml
- alert: HighErrorRate
  expr: |
    (
      sum(rate(http_requests_total{status=~"5.."}[5m]))
      /
      sum(rate(http_requests_total[5m]))
    ) > 0.05
  for: 5m
  labels:
    severity: critical
    priority: P1
  annotations:
    summary: "High error rate detected"
    description: "Error rate is {{ $value | humanizePercentage }} for {{ $labels.service }}"
```

**Response Actions:**
1. Check service logs for errors
2. Check recent deployments
3. Check database connectivity
4. Check external dependencies
5. Consider rollback if recent deployment

```bash
# Investigation commands
kubectl logs -l app={{ service }} -n rideflow-production --tail=100 | grep ERROR
kubectl rollout history deployment/{{ service }} -n rideflow-production
```

#### Service Down
**Alert Name:** ServiceDown
**Severity:** P1 - Critical
**Threshold:** No healthy pods for 2 minutes
**Impact:** Service completely unavailable

**Prometheus Rule:**
```yaml
- alert: ServiceDown
  expr: |
    kube_deployment_status_replicas_available == 0
  for: 2m
  labels:
    severity: critical
    priority: P1
  annotations:
    summary: "Service {{ $labels.deployment }} is completely down"
    description: "No healthy pods available for {{ $labels.deployment }}"
```

**Response Actions:**
1. Check pod status
2. Check pod events
3. Check node resources
4. Restart deployment if needed
5. Scale up if resource issue

```bash
# Quick response
kubectl get pods -l app={{ service }} -n rideflow-production
kubectl describe pod {{ pod-name }} -n rideflow-production
kubectl rollout restart deployment/{{ service }} -n rideflow-production
```

#### Database Connection Pool Exhausted
**Alert Name:** DatabasePoolExhausted
**Severity:** P1 - Critical
**Threshold:** > 95% pool utilization for 3 minutes
**Impact:** Services cannot connect to database

**Prometheus Rule:**
```yaml
- alert: DatabasePoolExhausted
  expr: |
    (
      pg_stat_database_numbackends / pg_settings_max_connections
    ) > 0.95
  for: 3m
  labels:
    severity: critical
    priority: P1
  annotations:
    summary: "Database connection pool nearly exhausted"
    description: "{{ $value | humanizePercentage }} of database connections in use"
```

**Response Actions:**
1. Check active connections
2. Kill idle connections
3. Check for connection leaks
4. Increase pool size if needed
5. Restart problematic services

```bash
# Check connections
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -c "SELECT application_name, count(*) FROM pg_stat_activity GROUP BY application_name;"

# Kill idle connections
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle' AND state_change < now() - interval '10 minutes';"
```

### High Priority Alerts (P2)

#### High Response Time
**Alert Name:** HighResponseTime
**Severity:** P2 - High
**Threshold:** p95 response time > 2 seconds for 10 minutes
**Impact:** Degraded user experience

**Prometheus Rule:**
```yaml
- alert: HighResponseTime
  expr: |
    histogram_quantile(0.95,
      sum(rate(http_request_duration_seconds_bucket[5m])) by (le, service)
    ) > 2
  for: 10m
  labels:
    severity: high
    priority: P2
  annotations:
    summary: "High response time for {{ $labels.service }}"
    description: "p95 response time is {{ $value }}s"
```

**Response Actions:**
1. Check service CPU/memory
2. Check database slow queries
3. Check cache hit rate
4. Check for N+1 queries
5. Scale up if needed

```bash
# Investigation
kubectl top pods -l app={{ service }} -n rideflow-production
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "SELECT * FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 10;"
```

#### Pod Restart Loop
**Alert Name:** PodRestartLoop
**Severity:** P2 - High
**Threshold:** Pod restarted > 5 times in 30 minutes
**Impact:** Service instability

**Prometheus Rule:**
```yaml
- alert: PodRestartLoop
  expr: |
    rate(kube_pod_container_status_restarts_total[30m]) > 5
  for: 5m
  labels:
    severity: high
    priority: P2
  annotations:
    summary: "Pod {{ $labels.pod }} is in restart loop"
    description: "Pod has restarted {{ $value }} times in 30 minutes"
```

**Response Actions:**
1. Check pod logs
2. Check pod events
3. Check resource limits
4. Check application errors
5. Check health check configuration

```bash
# Investigation
kubectl describe pod {{ pod-name }} -n rideflow-production
kubectl logs {{ pod-name }} -n rideflow-production --previous
kubectl get pod {{ pod-name }} -n rideflow-production -o yaml | grep -A 10 "resources:"
```

#### Payment Processing Failure
**Alert Name:** PaymentProcessingFailure
**Severity:** P2 - High
**Threshold:** Payment failure rate > 10% for 5 minutes
**Impact:** Revenue loss

**Prometheus Rule:**
```yaml
- alert: PaymentProcessingFailure
  expr: |
    (
      sum(rate(payment_transactions_total{status="failed"}[5m]))
      /
      sum(rate(payment_transactions_total[5m]))
    ) > 0.10
  for: 5m
  labels:
    severity: high
    priority: P2
  annotations:
    summary: "High payment failure rate"
    description: "{{ $value | humanizePercentage }} of payments are failing"
```

**Response Actions:**
1. Check payment service logs
2. Check payment gateway status
3. Check database connectivity
4. Verify payment gateway credentials
5. Contact payment provider if needed

### Medium Priority Alerts (P3)

#### High Memory Usage
**Alert Name:** HighMemoryUsage
**Severity:** P3 - Medium
**Threshold:** Memory usage > 80% for 15 minutes
**Impact:** Potential OOM kills

**Prometheus Rule:**
```yaml
- alert: HighMemoryUsage
  expr: |
    (
      container_memory_usage_bytes / container_spec_memory_limit_bytes
    ) > 0.80
  for: 15m
  labels:
    severity: medium
    priority: P3
  annotations:
    summary: "High memory usage for {{ $labels.pod }}"
    description: "Memory usage is {{ $value | humanizePercentage }}"
```

**Response Actions:**
1. Check for memory leaks
2. Check pod memory limits
3. Scale up if sustained high usage
4. Consider increasing memory limits
5. Restart pod if memory leak suspected

#### Redis Cache Low Hit Rate
**Alert Name:** RedisCacheLowHitRate
**Severity:** P3 - Medium
**Threshold:** Cache hit rate < 80% for 30 minutes
**Impact:** Increased database load

**Prometheus Rule:**
```yaml
- alert: RedisCacheLowHitRate
  expr: |
    (
      rate(redis_keyspace_hits_total[5m])
      /
      (rate(redis_keyspace_hits_total[5m]) + rate(redis_keyspace_misses_total[5m]))
    ) < 0.80
  for: 30m
  labels:
    severity: medium
    priority: P3
  annotations:
    summary: "Redis cache hit rate is low"
    description: "Cache hit rate is {{ $value | humanizePercentage }}"
```

**Response Actions:**
1. Review cache strategy
2. Check cache TTL settings
3. Verify cache warming
4. Check for cache key conflicts
5. Consider increasing Redis memory

#### Disk Space Low
**Alert Name:** DiskSpaceLow
**Severity:** P3 - Medium
**Threshold:** Disk usage > 80% for 10 minutes
**Impact:** Potential disk full

**Prometheus Rule:**
```yaml
- alert: DiskSpaceLow
  expr: |
    (
      node_filesystem_avail_bytes / node_filesystem_size_bytes
    ) < 0.20
  for: 10m
  labels:
    severity: medium
    priority: P3
  annotations:
    summary: "Disk space low on {{ $labels.instance }}"
    description: "Only {{ $value | humanizePercentage }} disk space remaining"
```

**Response Actions:**
1. Check disk usage by directory
2. Clean up old logs
3. Clean up old backups
4. Increase volume size if needed
5. Check for disk space leaks

```bash
# Check disk usage
kubectl exec {{ pod-name }} -n rideflow-production -- df -h
kubectl exec {{ pod-name }} -n rideflow-production -- du -sh /var/log/* | sort -h
```

### Low Priority Alerts (P4)

#### Certificate Expiring Soon
**Alert Name:** CertificateExpiringSoon
**Severity:** P4 - Low
**Threshold:** Certificate expires in < 30 days
**Impact:** Potential future outage

**Prometheus Rule:**
```yaml
- alert: CertificateExpiringSoon
  expr: |
    (probe_ssl_earliest_cert_expiry - time()) / 86400 < 30
  for: 1h
  labels:
    severity: low
    priority: P4
  annotations:
    summary: "SSL certificate expiring soon"
    description: "Certificate expires in {{ $value }} days"
```

**Response Actions:**
1. Renew certificate
2. Update certificate in Kubernetes secret
3. Restart ingress controller
4. Verify new certificate

## Alert Response Procedures

### Alert Triage Process

```mermaid
graph TD
    A[Alert Received] --> B{Check Severity}
    B -->|P1 Critical| C[Page On-Call Immediately]
    B -->|P2 High| D[Notify Team Chat]
    B -->|P3 Medium| E[Create Ticket]
    B -->|P4 Low| F[Add to Backlog]
    C --> G[Start Incident Response]
    D --> H[Investigate Within 15 min]
    E --> I[Investigate Within 1 hour]
    F --> J[Review in Next Sprint]
```

### Response Time SLAs

| Priority | Acknowledgment | Investigation Start | Resolution Target |
|----------|---------------|---------------------|-------------------|
| P1 | 5 minutes | Immediate | 1 hour |
| P2 | 15 minutes | 15 minutes | 4 hours |
| P3 | 1 hour | 1 hour | 24 hours |
| P4 | 4 hours | 4 hours | 1 week |

### Alert Investigation Checklist

**For Every Alert:**
- [ ] Acknowledge alert in AlertManager
- [ ] Check alert description and runbook
- [ ] Verify alert is not false positive
- [ ] Check related metrics and dashboards
- [ ] Review recent changes (deployments, config)
- [ ] Check service logs
- [ ] Check infrastructure status
- [ ] Document findings
- [ ] Take action to resolve
- [ ] Verify resolution
- [ ] Update incident if applicable

### Silencing Alerts

```bash
# Silence alert for maintenance window
amtool silence add alertname="HighErrorRate" \
  --duration=2h \
  --comment="Planned maintenance" \
  --author="$USER"

# List active silences
amtool silence query

# Expire silence early
amtool silence expire <silence-id>
```

### False Positive Handling

1. **Document:** Record why it's a false positive
2. **Adjust Threshold:** If alert is too sensitive
3. **Add Context:** Include more labels/filters
4. **Update Runbook:** Help future responders
5. **Track:** Keep metrics on false positive rate

## Metrics and KPIs

### Service Level Indicators (SLIs)

#### Availability
```promql
# Uptime percentage
sum(up{job="api-gateway"}) / count(up{job="api-gateway"}) * 100
```

**Target:** 99.9% (43.8 minutes downtime/month)

#### Latency
```promql
# p95 response time
histogram_quantile(0.95,
  sum(rate(http_request_duration_seconds_bucket[5m])) by (le)
)
```

**Target:** < 500ms for p95

#### Error Rate
```promql
# Error percentage
sum(rate(http_requests_total{status=~"5.."}[5m]))
/
sum(rate(http_requests_total[5m]))
* 100
```

**Target:** < 1%

#### Throughput
```promql
# Requests per second
sum(rate(http_requests_total[5m]))
```

**Target:** Handle 10,000 req/s

### Business KPIs

#### Ride Success Rate
```promql
# Percentage of successfully completed rides
sum(rate(rides_completed_total[5m]))
/
sum(rate(rides_requested_total[5m]))
* 100
```

**Target:** > 95%

#### Average Wait Time
```promql
# Average time from ride request to driver match
avg(ride_wait_time_seconds)
```

**Target:** < 5 minutes

#### Payment Success Rate
```promql
# Percentage of successful payments
sum(rate(payment_transactions_total{status="success"}[5m]))
/
sum(rate(payment_transactions_total[5m]))
* 100
```

**Target:** > 99%

### Custom Metrics

#### Exporting Custom Metrics

```javascript
// Node.js service example
const prometheus = require('prom-client');

// Counter
const ridesCounter = new prometheus.Counter({
  name: 'rides_total',
  help: 'Total number of rides',
  labelNames: ['status', 'vehicle_type']
});

// Histogram
const rideWaitTime = new prometheus.Histogram({
  name: 'ride_wait_time_seconds',
  help: 'Time from ride request to match',
  buckets: [30, 60, 120, 300, 600, 1800]
});

// Usage
ridesCounter.inc({ status: 'completed', vehicle_type: 'sedan' });
rideWaitTime.observe(45);

// Expose metrics endpoint
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', prometheus.register.contentType);
  res.end(await prometheus.register.metrics());
});
```

## Log Management

### Log Levels

- **ERROR:** Production issues requiring immediate attention
- **WARN:** Potential issues or degraded performance
- **INFO:** Normal application flow
- **DEBUG:** Detailed debugging (staging/dev only)

### Centralized Logging

```bash
# View logs from all pods
kubectl logs -l app=api-gateway -n rideflow-production --tail=100

# Follow logs in real-time
kubectl logs -f -l app=api-gateway -n rideflow-production

# Search logs using stern (multi-pod)
stern -n rideflow-production api-gateway --since 1h | grep ERROR

# Query Loki for logs
logcli query '{namespace="rideflow-production",app="api-gateway"}' --since=1h --limit=100
```

### Log Query Examples

```bash
# Find errors in last hour
logcli query '{namespace="rideflow-production"} |= "ERROR"' --since=1h

# Find slow database queries
logcli query '{namespace="rideflow-production"} |= "slow query"' --since=30m

# Find failed payments
logcli query '{app="payment-service"} |= "transaction failed"' --since=1h

# Find authentication failures
logcli query '{app="auth-service"} |~ "authentication.*failed"' --since=1h
```

### Log Retention

- **Real-time Logs:** 7 days in Loki
- **Historical Logs:** 90 days in S3/Cloud Storage
- **Archived Logs:** 1 year compressed

## Performance Monitoring

### Key Performance Indicators

#### API Performance
```bash
# Check API response times
kubectl exec -n monitoring prometheus-0 -- \
  promtool query instant \
  'histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, endpoint))'
```

#### Database Performance
```bash
# Check slow queries
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -d rideflow -c "
    SELECT calls, mean_exec_time, query
    FROM pg_stat_statements
    WHERE mean_exec_time > 1000
    ORDER BY mean_exec_time DESC
    LIMIT 10;
  "
```

#### Cache Performance
```bash
# Check Redis hit rate
kubectl exec redis-0 -n rideflow-production -- \
  redis-cli INFO stats | grep keyspace
```

### Distributed Tracing

```bash
# Access Jaeger UI
kubectl port-forward -n tracing svc/jaeger-query 16686:16686

# Search for slow traces
# Jaeger UI: http://localhost:16686
# Service: api-gateway
# Operation: POST /api/rides
# Min Duration: 2s

# Analyze trace to find bottleneck
# Look for:
# - Long-running spans
# - High number of database calls
# - External API latency
```

## Troubleshooting Guide

### Common Issues

#### High CPU Usage
```bash
# Identify CPU-intensive pods
kubectl top pods -n rideflow-production --sort-by=cpu

# Check pod CPU limits
kubectl describe pod {{ pod-name }} -n rideflow-production | grep -A 5 "Limits:"

# Solution: Scale up or optimize code
kubectl scale deployment/{{ service }} --replicas=5 -n rideflow-production
```

#### Memory Leaks
```bash
# Monitor memory over time
watch kubectl top pod {{ pod-name }} -n rideflow-production

# Check for memory leak pattern (continuous growth)
# Get heap dump (Node.js)
kubectl exec {{ pod-name }} -n rideflow-production -- node --expose-gc --inspect=0.0.0.0:9229 app.js

# Solution: Restart pod, investigate code
kubectl delete pod {{ pod-name }} -n rideflow-production
```

#### Network Issues
```bash
# Test connectivity between pods
kubectl run -it --rm debug --image=curlimages/curl --restart=Never -n rideflow-production -- \
  curl http://api-gateway:3000/health

# Check network policies
kubectl get networkpolicies -n rideflow-production

# Check service endpoints
kubectl get endpoints -n rideflow-production

# Solution: Fix network policy, check DNS
```

#### Database Connection Issues
```bash
# Check database connectivity
kubectl exec {{ pod-name }} -n rideflow-production -- \
  nc -zv postgres 5432

# Check connection count
kubectl exec postgres-0 -n rideflow-production -- \
  psql -U postgres -c "SELECT count(*) FROM pg_stat_activity;"

# Solution: Increase connection pool, kill idle connections
```

### Monitoring Tools Quick Reference

```bash
# Check all monitoring stack
kubectl get all -n monitoring

# Restart Prometheus
kubectl rollout restart statefulset/prometheus -n monitoring

# Restart Grafana
kubectl rollout restart deployment/grafana -n monitoring

# Check AlertManager status
kubectl exec -it alertmanager-0 -n monitoring -- \
  amtool alert

# Reload Prometheus config
kubectl exec prometheus-0 -n monitoring -- \
  curl -X POST http://localhost:9090/-/reload
```

## Best Practices

1. **Monitor What Matters:** Focus on user-impacting metrics
2. **Set Realistic Thresholds:** Avoid alert fatigue
3. **Document Runbooks:** Every alert should have response steps
4. **Test Alerts:** Regularly test alert firing and response
5. **Review Regularly:** Update thresholds based on actual behavior
6. **Use SLOs:** Define and track Service Level Objectives
7. **Correlate Metrics:** Use multiple signals for accurate diagnosis
8. **Automate Responses:** Auto-remediate when possible
9. **Learn from Incidents:** Update monitoring based on incidents
10. **Keep Dashboards Simple:** One glance should tell the story

---

**Document Version:** 1.0
**Last Updated:** 2025-12-02
**Next Review:** 2026-03-02
**Owner:** DevOps Team / SRE Team
