# Monitoring Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.0 |
| Last Updated | 2024-12-29 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Table of Contents

1. [Grafana Dashboard Access](#grafana-dashboard-access)
2. [External Synthetic Monitoring](#external-synthetic-monitoring)
3. [Key Metrics to Watch](#key-metrics-to-watch)
4. [Alert Configuration](#alert-configuration)
5. [Log Analysis in Azure Log Analytics](#log-analysis-in-azure-log-analytics)
6. [Custom Queries and Reports](#custom-queries-and-reports)
7. [Monitoring Best Practices](#monitoring-best-practices)

---

## Grafana Dashboard Access

### Access URLs

| Environment | URL | Authentication |
|-------------|-----|----------------|
| Production | https://grafana.rideflow.internal | Azure AD SSO |
| Staging | https://grafana-staging.rideflow.internal | Azure AD SSO |
| Development | https://grafana-dev.rideflow.internal | Azure AD SSO |

### Key Dashboards

| Dashboard | Purpose | URL Path |
|-----------|---------|----------|
| Platform Overview | High-level system health | `/d/platform-overview` |
| Service Health | Individual service metrics | `/d/service-health` |
| API Gateway | Request rates, latency, errors | `/d/api-gateway` |
| Database Performance | PostgreSQL metrics | `/d/database-performance` |
| Redis Performance | Cache hit rates, memory | `/d/redis-performance` |
| Kubernetes Cluster | Node and pod metrics | `/d/kubernetes-cluster` |
| Ride Metrics | Business metrics for rides | `/d/ride-metrics` |
| Payment Metrics | Payment processing health | `/d/payment-metrics` |
| SLO Dashboard | Service Level Objectives | `/d/slo-dashboard` |
| On-Call Dashboard | Alerts and incidents | `/d/on-call-dashboard` |

### Dashboard Access by Role

| Role | Dashboard Access |
|------|------------------|
| On-Call Engineer | All dashboards |
| Developer | Service dashboards, Platform overview |
| Product Manager | Business metrics, SLO dashboard |
| Executive | SLO dashboard, Platform overview |

### Setting Up Grafana Access

```bash
# 1. Navigate to https://grafana.rideflow.internal
# 2. Click "Sign in with Azure AD"
# 3. Complete SSO authentication
# 4. Request additional permissions if needed via IT ticket

# Verify access:
# - Platform Overview dashboard loads
# - Can see metrics from last 24 hours
# - Can create personal dashboards
```

### Creating Custom Dashboards

```
1. Click "+ Create" -> "Dashboard"
2. Click "Add visualization"
3. Select data source (Prometheus, Azure Monitor, etc.)
4. Build your query
5. Save dashboard
6. Set folder and permissions
```

---

## External Synthetic Monitoring

> **CRITICAL**: External synthetic monitoring validates service availability from outside our infrastructure. This catches issues that internal monitoring might miss (DNS, CDN, certificates, external routing).

### Overview

External synthetic monitoring runs automated tests from multiple global locations to validate:
- Service availability and response times
- SSL certificate validity
- DNS resolution
- Critical user flows (login, ride request, payment)
- API endpoint functionality

### AWS CloudWatch Synthetics Configuration

#### Heartbeat Canary (Basic Uptime)

```javascript
// heartbeat-canary.js
const synthetics = require('Synthetics');
const log = require('SyntheticsLogger');

const apiCanary = async function () {
  const urls = [
    'https://api.rideflow.io/health',
    'https://api.rideflow.io/api/v1/version',
    'https://app.rideflow.io',
    'https://admin.rideflow.io'
  ];

  for (const url of urls) {
    log.info(`Testing: ${url}`);

    const response = await synthetics.executeHttpStep(
      `Check ${url}`,
      {
        hostname: new URL(url).hostname,
        path: new URL(url).pathname,
        port: 443,
        protocol: 'https:',
        method: 'GET',
        headers: {
          'User-Agent': 'RideFlow-Synthetic-Monitor/1.0'
        }
      },
      { includeResponseBody: true }
    );

    if (response.statusCode !== 200) {
      throw new Error(`${url} returned status ${response.statusCode}`);
    }

    log.info(`${url}: OK (${response.statusCode})`);
  }
};

exports.handler = async () => {
  return await apiCanary();
};
```

#### API Flow Canary (Critical Path Testing)

```javascript
// api-flow-canary.js
const synthetics = require('Synthetics');
const log = require('SyntheticsLogger');

const apiFlowCanary = async function () {
  const baseUrl = 'https://api.rideflow.io';

  // Step 1: Health check
  log.info('Step 1: Health check');
  await synthetics.executeHttpStep('Health Check', {
    hostname: 'api.rideflow.io',
    path: '/health',
    port: 443,
    protocol: 'https:',
    method: 'GET'
  });

  // Step 2: Get public configuration
  log.info('Step 2: Public config');
  const configResponse = await synthetics.executeHttpStep('Public Config', {
    hostname: 'api.rideflow.io',
    path: '/api/v1/config/public',
    port: 443,
    protocol: 'https:',
    method: 'GET'
  }, { includeResponseBody: true });

  const config = JSON.parse(configResponse.body);
  if (!config.version) {
    throw new Error('Config missing version field');
  }

  // Step 3: Test authentication endpoint (should return 401 without token)
  log.info('Step 3: Auth endpoint');
  const authResponse = await synthetics.executeHttpStep('Auth Endpoint', {
    hostname: 'api.rideflow.io',
    path: '/api/v1/auth/me',
    port: 443,
    protocol: 'https:',
    method: 'GET'
  }, { continueOnHttpStepFailure: true });

  if (authResponse.statusCode !== 401) {
    throw new Error(`Auth endpoint should return 401, got ${authResponse.statusCode}`);
  }

  // Step 4: Test pricing endpoint
  log.info('Step 4: Pricing estimate');
  const pricingResponse = await synthetics.executeHttpStep('Pricing Estimate', {
    hostname: 'api.rideflow.io',
    path: '/api/v1/pricing/estimate',
    port: 443,
    protocol: 'https:',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      pickup: { lat: 6.5244, lng: 3.3792 },  // Lagos
      dropoff: { lat: 6.4281, lng: 3.4219 }
    })
  }, { includeResponseBody: true, continueOnHttpStepFailure: true });

  // 401 is expected without auth, but endpoint should be reachable
  if (pricingResponse.statusCode >= 500) {
    throw new Error(`Pricing endpoint error: ${pricingResponse.statusCode}`);
  }

  log.info('All API flow checks passed');
};

exports.handler = async () => {
  return await apiFlowCanary();
};
```

### Terraform Configuration for Synthetics

```hcl
# infrastructure/terraform/modules/monitoring/synthetics.tf

# Heartbeat canary - runs every 5 minutes from multiple regions
resource "aws_synthetics_canary" "heartbeat" {
  name                 = "rideflow-heartbeat"
  artifact_s3_location = "s3://${aws_s3_bucket.synthetics.id}/heartbeat/"
  execution_role_arn   = aws_iam_role.synthetics.arn
  handler              = "heartbeat-canary.handler"
  zip_file             = data.archive_file.heartbeat_canary.output_path
  runtime_version      = "syn-nodejs-puppeteer-6.0"
  start_canary         = true

  schedule {
    expression = "rate(5 minutes)"
  }

  run_config {
    timeout_in_seconds = 60
    memory_in_mb       = 960
    active_tracing     = true
  }

  vpc_config {
    # Run from outside VPC for true external monitoring
  }

  tags = {
    Name        = "rideflow-heartbeat"
    Environment = var.environment
    Team        = "platform"
  }
}

# API flow canary - runs every 15 minutes
resource "aws_synthetics_canary" "api_flow" {
  name                 = "rideflow-api-flow"
  artifact_s3_location = "s3://${aws_s3_bucket.synthetics.id}/api-flow/"
  execution_role_arn   = aws_iam_role.synthetics.arn
  handler              = "api-flow-canary.handler"
  zip_file             = data.archive_file.api_flow_canary.output_path
  runtime_version      = "syn-nodejs-puppeteer-6.0"
  start_canary         = true

  schedule {
    expression = "rate(15 minutes)"
  }

  run_config {
    timeout_in_seconds = 120
    memory_in_mb       = 960
    active_tracing     = true
  }

  tags = {
    Name        = "rideflow-api-flow"
    Environment = var.environment
    Team        = "platform"
  }
}

# CloudWatch alarms for synthetic failures
resource "aws_cloudwatch_metric_alarm" "heartbeat_failure" {
  alarm_name          = "rideflow-heartbeat-failure"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "SuccessPercent"
  namespace           = "CloudWatchSynthetics"
  period              = 300
  statistic           = "Average"
  threshold           = 100
  alarm_description   = "Heartbeat synthetic monitor failing"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    CanaryName = aws_synthetics_canary.heartbeat.name
  }

  tags = {
    Severity = "critical"
    Team     = "platform"
  }
}
```

### Multi-Region Synthetic Checks

For true global availability monitoring, configure checks from multiple regions:

| Region | Canary | Frequency | Checks |
|--------|--------|-----------|--------|
| us-east-1 | heartbeat-use1 | 5 min | Health, App, Admin |
| eu-west-1 | heartbeat-euw1 | 5 min | Health, App |
| ap-south-1 | heartbeat-aps1 | 5 min | Health, App |
| af-south-1 | heartbeat-afs1 | 5 min | Health, App |

```bash
# Deploy synthetics to multiple regions
for REGION in us-east-1 eu-west-1 ap-south-1 af-south-1; do
  aws synthetics create-canary \
    --name "rideflow-heartbeat-${REGION:0:4}" \
    --artifact-s3-location "s3://rideflow-synthetics-${REGION}/canaries/" \
    --execution-role-arn "$SYNTHETICS_ROLE_ARN" \
    --schedule "Expression='rate(5 minutes)'" \
    --runtime-version "syn-nodejs-puppeteer-6.0" \
    --code "S3Bucket=rideflow-synthetics-${REGION},S3Key=heartbeat-canary.zip" \
    --region "$REGION"
done
```

### SSL Certificate Monitoring

```javascript
// ssl-canary.js
const synthetics = require('Synthetics');
const log = require('SyntheticsLogger');
const https = require('https');

const sslCanary = async function () {
  const domains = [
    'api.rideflow.io',
    'app.rideflow.io',
    'admin.rideflow.io'
  ];

  const WARN_DAYS = 30;  // Warn if expiring within 30 days
  const CRITICAL_DAYS = 7;  // Critical if expiring within 7 days

  for (const domain of domains) {
    log.info(`Checking SSL for: ${domain}`);

    const cert = await new Promise((resolve, reject) => {
      const req = https.request({
        hostname: domain,
        port: 443,
        method: 'GET',
        agent: new https.Agent({ maxCachedSessions: 0 })
      }, (res) => {
        resolve(res.socket.getPeerCertificate());
      });
      req.on('error', reject);
      req.end();
    });

    const expiryDate = new Date(cert.valid_to);
    const daysUntilExpiry = Math.floor((expiryDate - new Date()) / (1000 * 60 * 60 * 24));

    log.info(`${domain}: Expires in ${daysUntilExpiry} days (${cert.valid_to})`);

    if (daysUntilExpiry < CRITICAL_DAYS) {
      throw new Error(`CRITICAL: ${domain} SSL cert expires in ${daysUntilExpiry} days!`);
    }

    if (daysUntilExpiry < WARN_DAYS) {
      log.warn(`WARNING: ${domain} SSL cert expires in ${daysUntilExpiry} days`);
      // Metric for alerting
      synthetics.addExecutionMetric('CertExpiryDays', daysUntilExpiry, 'None', [domain]);
    }
  }

  log.info('All SSL certificates valid');
};

exports.handler = async () => {
  return await sslCanary();
};
```

### External Monitoring Dashboard

Add these panels to Grafana for synthetic monitoring visibility:

```json
{
  "title": "External Synthetic Monitoring",
  "panels": [
    {
      "title": "Availability by Endpoint",
      "type": "stat",
      "targets": [{
        "expr": "avg by (CanaryName) (aws_synthetics_canary_success_percent)",
        "legendFormat": "{{CanaryName}}"
      }]
    },
    {
      "title": "Response Time Trend",
      "type": "timeseries",
      "targets": [{
        "expr": "aws_synthetics_canary_duration_average",
        "legendFormat": "{{CanaryName}}"
      }]
    },
    {
      "title": "Failures by Region",
      "type": "table",
      "targets": [{
        "expr": "sum by (Region) (aws_synthetics_canary_failed)",
        "legendFormat": "{{Region}}"
      }]
    },
    {
      "title": "SSL Certificate Expiry",
      "type": "gauge",
      "targets": [{
        "expr": "min(ssl_cert_expiry_days)",
        "legendFormat": "Days until expiry"
      }],
      "thresholds": {
        "mode": "absolute",
        "steps": [
          {"color": "red", "value": 0},
          {"color": "yellow", "value": 14},
          {"color": "green", "value": 30}
        ]
      }
    }
  ]
}
```

### Alert Configuration for Synthetics

```yaml
# PagerDuty integration for synthetic failures
receivers:
  - name: 'synthetic-critical'
    pagerduty_configs:
      - service_key: 'RIDEFLOW_PD_SERVICE_KEY'
        severity: critical
        description: 'External synthetic monitor failure'
        details:
          canary: '{{ $labels.CanaryName }}'
          region: '{{ $labels.Region }}'
          runbook: 'https://docs.rideflow.io/runbooks/synthetic-failure'

# Alert rules
groups:
  - name: synthetic-monitoring
    rules:
      - alert: SyntheticHeartbeatFailing
        expr: aws_synthetics_canary_success_percent{CanaryName=~"rideflow-heartbeat.*"} < 100
        for: 10m
        labels:
          severity: critical
          team: platform
        annotations:
          summary: "External heartbeat monitor failing"
          description: "{{ $labels.CanaryName }} success rate is {{ $value }}%"

      - alert: SyntheticHighLatency
        expr: aws_synthetics_canary_duration_average > 5000
        for: 15m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "External synthetic monitor showing high latency"
          description: "{{ $labels.CanaryName }} average duration is {{ $value }}ms"

      - alert: SSLCertExpiringSoon
        expr: ssl_cert_expiry_days < 14
        for: 1h
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "SSL certificate expiring soon"
          description: "Certificate for {{ $labels.domain }} expires in {{ $value }} days"
```

### Troubleshooting Synthetic Failures

```bash
# View recent canary runs
aws synthetics get-canary-runs \
  --name rideflow-heartbeat \
  --max-results 10 \
  --query "CanaryRuns[].{Time:Timeline.Started,Status:Status.State,Duration:Timeline.Duration}"

# Get detailed failure logs
ARTIFACT_S3=$(aws synthetics get-canary \
  --name rideflow-heartbeat \
  --query "Canary.ArtifactS3Location" --output text)

aws s3 ls "$ARTIFACT_S3" --recursive | tail -5

# Download and review failure artifacts
aws s3 cp "${ARTIFACT_S3}latest/" /tmp/synthetic-artifacts/ --recursive
cat /tmp/synthetic-artifacts/logs/*.txt

# Manual endpoint check from external network
curl -w "@curl-format.txt" -o /dev/null -s https://api.rideflow.io/health
# curl-format.txt:
# time_namelookup: %{time_namelookup}s\n
# time_connect: %{time_connect}s\n
# time_appconnect: %{time_appconnect}s\n
# time_starttransfer: %{time_starttransfer}s\n
# time_total: %{time_total}s\n
```

---

## Key Metrics to Watch

### Golden Signals

| Signal | What to Watch | Healthy Range |
|--------|---------------|---------------|
| **Latency** | Request duration | P50 < 100ms, P95 < 300ms, P99 < 500ms |
| **Traffic** | Requests per second | Varies by time of day |
| **Errors** | Error rate | < 0.1% (SLO: 99.9%) |
| **Saturation** | Resource utilization | CPU < 70%, Memory < 80% |

### Service-Level Metrics

#### API Gateway

```promql
# Request rate
sum(rate(http_requests_total{service="api-gateway"}[5m]))

# Error rate
sum(rate(http_requests_total{service="api-gateway",status=~"5.."}[5m])) /
sum(rate(http_requests_total{service="api-gateway"}[5m]))

# P95 Latency
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket{service="api-gateway"}[5m])) by (le))

# Active connections
sum(nginx_connections_active{service="api-gateway"})
```

**Alert Thresholds**:
- Error rate > 0.1% for 5 min -> Warning
- Error rate > 1% for 2 min -> Critical
- P95 latency > 500ms for 5 min -> Warning
- P95 latency > 1s for 2 min -> Critical

#### Ride Service

```promql
# Active rides
sum(rides_active_total)

# Ride request rate
sum(rate(ride_requests_total[5m]))

# Ride completion rate
sum(rate(ride_completed_total[5m])) / sum(rate(ride_requests_total[5m]))

# Average match time
histogram_quantile(0.95, sum(rate(ride_match_duration_seconds_bucket[5m])) by (le))

# Cancellation rate
sum(rate(ride_cancelled_total[5m])) / sum(rate(ride_requests_total[5m]))
```

**Alert Thresholds**:
- Match time P95 > 60s -> Warning
- Match time P95 > 120s -> Critical
- Cancellation rate > 10% -> Warning

#### Payment Service

```promql
# Transaction rate
sum(rate(payment_transactions_total[5m]))

# Transaction success rate
sum(rate(payment_transactions_total{status="success"}[5m])) /
sum(rate(payment_transactions_total[5m]))

# Payment latency
histogram_quantile(0.95, sum(rate(payment_duration_seconds_bucket[5m])) by (le))

# Failed payments by reason
sum by (reason) (rate(payment_failed_total[5m]))
```

**Alert Thresholds**:
- Success rate < 99% for 5 min -> Critical
- Latency P95 > 5s -> Warning
- Failed payments > 10/min -> Warning

#### Database (PostgreSQL)

```promql
# Connection count
pg_stat_activity_count{datname="rideflow_core"}

# Connection utilization
pg_stat_activity_count / pg_settings_max_connections

# Transaction rate
rate(pg_stat_database_xact_commit{datname="rideflow_core"}[5m])

# Cache hit ratio
pg_stat_database_blks_hit / (pg_stat_database_blks_hit + pg_stat_database_blks_read)

# Replication lag (seconds)
pg_replication_lag_seconds

# Deadlocks
rate(pg_stat_database_deadlocks[5m])
```

**Alert Thresholds**:
- Connection utilization > 80% -> Warning
- Connection utilization > 90% -> Critical
- Cache hit ratio < 95% -> Warning
- Replication lag > 30s -> Warning
- Replication lag > 60s -> Critical
- Any deadlocks -> Warning

#### Redis

```promql
# Memory usage
redis_memory_used_bytes / redis_memory_max_bytes

# Cache hit rate
rate(redis_keyspace_hits_total[5m]) /
(rate(redis_keyspace_hits_total[5m]) + rate(redis_keyspace_misses_total[5m]))

# Connected clients
redis_connected_clients

# Commands per second
rate(redis_commands_processed_total[5m])

# Evictions
rate(redis_evicted_keys_total[5m])
```

**Alert Thresholds**:
- Memory usage > 80% -> Warning
- Memory usage > 90% -> Critical
- Cache hit rate < 90% -> Warning
- Evictions > 0 sustained -> Warning

#### Kubernetes Cluster

```promql
# Node CPU usage
100 - (avg by (node) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)

# Node memory usage
(node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / node_memory_MemTotal_bytes

# Pod restart count
sum by (pod) (increase(kube_pod_container_status_restarts_total[1h]))

# Pending pods
sum(kube_pod_status_phase{phase="Pending"})

# PVC usage
kubelet_volume_stats_used_bytes / kubelet_volume_stats_capacity_bytes
```

**Alert Thresholds**:
- Node CPU > 80% for 10 min -> Warning
- Node memory > 85% -> Warning
- Pod restarts > 5 in 1 hour -> Warning
- Any pending pods > 5 min -> Warning
- PVC usage > 80% -> Warning

### Business Metrics Dashboard

```promql
# Rides per hour
sum(increase(ride_completed_total[1h]))

# Revenue per hour
sum(increase(payment_amount_total[1h]))

# Active drivers
sum(driver_status{status="available"})

# Active users
sum(user_active_sessions)

# Average trip duration
histogram_quantile(0.5, sum(rate(ride_duration_seconds_bucket[1h])) by (le))

# Geographic distribution
sum by (city) (rides_active_total)
```

---

## Alert Configuration

### Alert Severity Levels

| Level | Response | Example |
|-------|----------|---------|
| Critical (P1) | Page immediately | Service down, error rate > 5% |
| High (P2) | Page during hours, notify after | Error rate > 1%, latency spike |
| Warning | Slack notification | Resource approaching threshold |
| Info | Dashboard only | Informational metrics |

### Alert Rules Configuration

#### Prometheus Alert Rules

```yaml
# alerting-rules.yaml
groups:
  - name: service-health
    interval: 30s
    rules:
      - alert: HighErrorRate
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m])) by (service) /
          sum(rate(http_requests_total[5m])) by (service) > 0.01
        for: 5m
        labels:
          severity: critical
          team: platform
        annotations:
          summary: "High error rate on {{ $labels.service }}"
          description: "Error rate is {{ printf \"%.2f\" $value }}% on {{ $labels.service }}"
          runbook_url: "https://docs.rideflow.io/runbooks/high-error-rate"

      - alert: HighLatency
        expr: |
          histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, service)) > 0.5
        for: 5m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "High latency on {{ $labels.service }}"
          description: "P95 latency is {{ printf \"%.2f\" $value }}s on {{ $labels.service }}"

      - alert: ServiceDown
        expr: up{job=~".*-service"} == 0
        for: 1m
        labels:
          severity: critical
          team: platform
        annotations:
          summary: "Service {{ $labels.job }} is down"
          description: "{{ $labels.job }} has been unreachable for more than 1 minute"

  - name: database-health
    rules:
      - alert: DatabaseConnectionsHigh
        expr: pg_stat_activity_count / pg_settings_max_connections > 0.8
        for: 5m
        labels:
          severity: warning
          team: dba
        annotations:
          summary: "Database connections approaching limit"
          description: "{{ printf \"%.0f\" $value }}% of max connections in use"

      - alert: DatabaseReplicationLag
        expr: pg_replication_lag_seconds > 60
        for: 5m
        labels:
          severity: critical
          team: dba
        annotations:
          summary: "Database replication lag critical"
          description: "Replication lag is {{ printf \"%.0f\" $value }} seconds"

  - name: kubernetes-health
    rules:
      - alert: PodCrashLooping
        expr: increase(kube_pod_container_status_restarts_total[1h]) > 5
        for: 5m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "Pod {{ $labels.pod }} is crash looping"
          description: "{{ $labels.pod }} has restarted {{ printf \"%.0f\" $value }} times in the last hour"

      - alert: PodNotReady
        expr: kube_pod_status_ready{condition="true"} == 0
        for: 5m
        labels:
          severity: warning
          team: platform
        annotations:
          summary: "Pod {{ $labels.pod }} is not ready"
          description: "{{ $labels.pod }} has been not ready for more than 5 minutes"
```

### PagerDuty Integration

```yaml
# alertmanager-config.yaml
global:
  pagerduty_url: 'https://events.pagerduty.com/v2/enqueue'

route:
  receiver: 'default'
  group_by: ['alertname', 'service']
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - match:
        severity: critical
      receiver: 'pagerduty-critical'
      continue: true
    - match:
        severity: warning
      receiver: 'slack-warnings'

receivers:
  - name: 'default'
    slack_configs:
      - channel: '#platform-alerts'
        send_resolved: true

  - name: 'pagerduty-critical'
    pagerduty_configs:
      - service_key: 'RIDEFLOW_PD_SERVICE_KEY'
        severity: critical
        description: '{{ .CommonAnnotations.summary }}'
        details:
          firing: '{{ .Alerts.Firing | len }}'
          resolved: '{{ .Alerts.Resolved | len }}'

  - name: 'slack-warnings'
    slack_configs:
      - channel: '#platform-alerts'
        title: '{{ .Status | toUpper }}: {{ .CommonAnnotations.summary }}'
        text: '{{ .CommonAnnotations.description }}'
        send_resolved: true
```

### Creating Custom Alerts in Grafana

```
1. Navigate to Alerting -> Alert rules
2. Click "New alert rule"
3. Configure:
   - Rule name: [Descriptive name]
   - Folder: [Team folder]
   - Evaluation group: [Appropriate group]
   - Query: [PromQL or data source query]
   - Condition: [When to fire]
   - Annotations: Summary, Description, Runbook URL
   - Labels: severity, team
4. Configure notifications:
   - Select contact point (PagerDuty, Slack, etc.)
5. Save rule
```

---

## Log Analysis in Azure Log Analytics

### Access Azure Log Analytics

```
1. Navigate to Azure Portal (portal.azure.com)
2. Search for "Log Analytics workspaces"
3. Select "rideflow-prod-logs" workspace
4. Click "Logs" to open query editor
```

### Common KQL Queries

#### Application Errors

```kusto
// All errors in last hour
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "error" or LogEntry contains "Error" or LogEntry contains "ERROR"
| project TimeGenerated, ContainerName, LogEntry
| order by TimeGenerated desc
| take 100

// Errors by service
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "error"
| summarize ErrorCount = count() by ContainerName
| order by ErrorCount desc

// Specific error pattern
ContainerLog
| where TimeGenerated > ago(4h)
| where LogEntry contains "connection refused" or LogEntry contains "timeout"
| project TimeGenerated, ContainerName, LogEntry
| order by TimeGenerated desc
```

#### Request Analysis

```kusto
// Slow requests (> 1s)
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "duration"
| parse LogEntry with * "duration=" duration:real *
| where duration > 1000
| project TimeGenerated, ContainerName, duration, LogEntry
| order by duration desc
| take 50

// Request rate by endpoint
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "HTTP"
| parse LogEntry with * "method=" method " path=" path " status=" status:int *
| summarize RequestCount = count() by path, bin(TimeGenerated, 5m)
| order by TimeGenerated desc

// 5xx errors by endpoint
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "HTTP"
| parse LogEntry with * "status=" status:int *
| where status >= 500
| summarize ErrorCount = count() by bin(TimeGenerated, 5m)
| render timechart
```

#### Database Queries

```kusto
// Slow database queries
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.DBFORPOSTGRESQL"
| where Category == "QueryStoreRuntimeStatistics"
| where duration_ms > 1000
| project TimeGenerated, query_sql_text, duration_ms, calls
| order by duration_ms desc
| take 50

// Connection attempts
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.DBFORPOSTGRESQL"
| where Category == "PostgreSQLLogs"
| where Message contains "connection"
| summarize ConnectionCount = count() by bin(TimeGenerated, 5m)
| render timechart

// Failed queries
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.DBFORPOSTGRESQL"
| where Category == "PostgreSQLLogs"
| where Message contains "ERROR"
| project TimeGenerated, Message
| order by TimeGenerated desc
```

#### Kubernetes Events

```kusto
// Pod events
KubeEvents
| where TimeGenerated > ago(1h)
| where Namespace == "rideflow"
| where Reason in ("Failed", "Killing", "BackOff", "FailedScheduling")
| project TimeGenerated, Name, Namespace, Reason, Message
| order by TimeGenerated desc

// Node pressure events
KubeEvents
| where TimeGenerated > ago(4h)
| where Reason contains "Pressure" or Reason contains "Evict"
| project TimeGenerated, Name, Reason, Message
| order by TimeGenerated desc

// Deployment events
KubeEvents
| where TimeGenerated > ago(24h)
| where Reason in ("Scheduled", "Pulled", "Created", "Started")
| where ObjectKind == "Pod"
| summarize EventCount = count() by Reason, bin(TimeGenerated, 1h)
| render columnchart
```

#### Security Analysis

```kusto
// Failed authentication attempts
ContainerLog
| where TimeGenerated > ago(24h)
| where LogEntry contains "authentication failed" or LogEntry contains "invalid token"
| summarize FailedAttempts = count() by bin(TimeGenerated, 1h)
| render timechart

// Unusual API patterns
ContainerLog
| where TimeGenerated > ago(1h)
| where ContainerName == "api-gateway"
| parse LogEntry with * "ip=" client_ip " " *
| summarize RequestCount = count() by client_ip
| where RequestCount > 1000
| order by RequestCount desc

// Potential SQL injection attempts
ContainerLog
| where TimeGenerated > ago(24h)
| where LogEntry contains "SELECT" or LogEntry contains "INSERT" or LogEntry contains "DELETE"
| where LogEntry matches regex @"('|--|;|/\*)"
| project TimeGenerated, ContainerName, LogEntry
```

### Creating Log Alerts

```
1. In Log Analytics, run your query
2. Click "New alert rule"
3. Configure:
   - Scope: Log Analytics workspace
   - Condition: Based on query results
   - Threshold: Number of results or metric value
   - Evaluation: Frequency and time window
4. Configure actions:
   - Action group (email, SMS, webhook, etc.)
5. Configure details:
   - Alert rule name
   - Severity
   - Resource group
6. Review and create
```

### Saved Queries Library

```kusto
// Save these as favorites in Log Analytics

// === ERRORS ===
// Error Summary Dashboard
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "error" or LogEntry contains "Error"
| summarize
    TotalErrors = count(),
    UniqueErrors = dcount(LogEntry)
    by ContainerName, bin(TimeGenerated, 5m)
| order by TotalErrors desc

// === PERFORMANCE ===
// Latency Percentiles
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "duration"
| parse LogEntry with * "duration=" duration:real *
| summarize
    P50 = percentile(duration, 50),
    P95 = percentile(duration, 95),
    P99 = percentile(duration, 99)
    by ContainerName, bin(TimeGenerated, 5m)

// === AVAILABILITY ===
// Service Availability
ContainerLog
| where TimeGenerated > ago(24h)
| where LogEntry contains "health check"
| parse LogEntry with * "status=" status *
| summarize
    HealthyChecks = countif(status == "healthy"),
    UnhealthyChecks = countif(status != "healthy")
    by ContainerName, bin(TimeGenerated, 1h)
| extend AvailabilityPercent = (HealthyChecks * 100.0) / (HealthyChecks + UnhealthyChecks)
```

---

## Custom Queries and Reports

### Daily Health Report Query

```kusto
// Run daily to generate health report
let StartTime = ago(24h);
let EndTime = now();

// Error summary
let ErrorSummary = ContainerLog
| where TimeGenerated between (StartTime .. EndTime)
| where LogEntry contains "error"
| summarize ErrorCount = count() by ContainerName;

// Request volume
let RequestVolume = ContainerLog
| where TimeGenerated between (StartTime .. EndTime)
| where LogEntry contains "HTTP"
| summarize RequestCount = count() by ContainerName;

// Availability
let Availability = ContainerLog
| where TimeGenerated between (StartTime .. EndTime)
| where LogEntry contains "health"
| parse LogEntry with * "status=" status *
| summarize
    Healthy = countif(status == "healthy"),
    Total = count()
    by ContainerName
| extend Availability = round((Healthy * 100.0) / Total, 2);

// Combine results
ErrorSummary
| join kind=leftouter (RequestVolume) on ContainerName
| join kind=leftouter (Availability) on ContainerName
| project
    Service = ContainerName,
    Errors = ErrorCount,
    Requests = RequestCount,
    ErrorRate = round((ErrorCount * 100.0) / RequestCount, 4),
    Availability
| order by Errors desc
```

### Weekly Trend Report

```kusto
// Weekly trends for key metrics
let WeeksBack = 4;

ContainerLog
| where TimeGenerated > ago(WeeksBack * 7d)
| where LogEntry contains "HTTP"
| parse LogEntry with * "status=" status:int *
| summarize
    TotalRequests = count(),
    Errors = countif(status >= 500),
    ErrorRate = round(countif(status >= 500) * 100.0 / count(), 4)
    by Week = startofweek(TimeGenerated)
| order by Week asc
| render columnchart
```

### Capacity Planning Query

```kusto
// Resource utilization trends for capacity planning
Perf
| where TimeGenerated > ago(30d)
| where ObjectName == "Container" or ObjectName == "K8SNode"
| where CounterName in ("cpuUsageNanoCores", "memoryWorkingSetBytes")
| summarize
    AvgValue = avg(CounterValue),
    MaxValue = max(CounterValue),
    P95Value = percentile(CounterValue, 95)
    by Computer, CounterName, bin(TimeGenerated, 1d)
| order by TimeGenerated asc
```

---

## Monitoring Best Practices

### Dashboard Design Guidelines

1. **Hierarchy**: Start with overview, drill down to details
2. **Golden Signals First**: Latency, Traffic, Errors, Saturation at top
3. **Time Ranges**: Default to last 1 hour, allow 24h and 7d views
4. **Thresholds**: Show red/yellow/green based on SLO thresholds
5. **Annotations**: Show deployments, incidents on graphs
6. **Mobile-Friendly**: Critical dashboards should work on mobile

### Alert Fatigue Prevention

1. **Tune thresholds**: Review and adjust based on false positives
2. **Group related alerts**: Don't page for each symptom
3. **Add context**: Include relevant info in alert
4. **Set appropriate severity**: Not everything is critical
5. **Review weekly**: Disable or fix noisy alerts

### Incident Metrics

Track these metrics about your monitoring:

| Metric | Target | What it Measures |
|--------|--------|------------------|
| MTTD (Mean Time to Detect) | < 5 min | How fast we notice issues |
| Alert Accuracy | > 95% | Percentage of true positives |
| Alert Coverage | > 95% | Issues caught by monitoring |
| Dashboard Usage | Daily | Are dashboards being used? |

### Regular Review Checklist

**Weekly**:
- [ ] Review alert accuracy (false positives)
- [ ] Check for missing coverage
- [ ] Review on-call feedback

**Monthly**:
- [ ] Update SLO thresholds if needed
- [ ] Add monitoring for new services
- [ ] Clean up unused dashboards
- [ ] Review query performance

**Quarterly**:
- [ ] Full monitoring audit
- [ ] Update runbook links
- [ ] Review and update alert definitions
- [ ] Capacity planning review

---

## Quick Reference

### Useful URLs

| Resource | URL |
|----------|-----|
| Grafana | https://grafana.rideflow.internal |
| Azure Portal | https://portal.azure.com |
| PagerDuty | https://rideflow.pagerduty.com |
| Status Page | https://status.rideflow.io |

### Emergency Contacts

| Team | Email | Phone | Slack |
|------|-------|-------|-------|
| Primary On-Call | oncall@rideflow.io | +1-888-743-3356 | #oncall |
| NOC | noc@rideflow.io | +1-888-743-3357 | #oncall |
| Platform Team | platform@rideflow.io | - | #platform-alerts |
| Security Team | security@rideflow.io | - | #security-alerts |
| Database Team | dba@rideflow.io | - | #platform-alerts |
| Incident Commander | incident-commander@rideflow.io | - | #incidents |

### Common PromQL Patterns

```promql
# Rate of increase
rate(metric_name[5m])

# Sum by label
sum by (service) (metric_name)

# Percentage
(a / b) * 100

# Percentile
histogram_quantile(0.95, sum(rate(histogram_bucket[5m])) by (le))

# Increase over time
increase(counter[1h])

# Average over time
avg_over_time(gauge[1h])
```

### Common KQL Patterns

```kusto
# Time filter
| where TimeGenerated > ago(1h)

# Parse structured data
| parse LogEntry with * "key=" value " " *

# Aggregate
| summarize count() by field, bin(TimeGenerated, 5m)

# Render chart
| render timechart
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Comprehensive update with queries and alerts |
