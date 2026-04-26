# SLA/SLO Documentation

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |

---

## Table of Contents

1. [Overview](#overview)
2. [Service Level Objectives (SLOs)](#service-level-objectives-slos)
3. [Service Level Agreements (SLAs)](#service-level-agreements-slas)
4. [Error Budgets](#error-budgets)
5. [Monitoring Dashboards](#monitoring-dashboards)
6. [Alerting Thresholds](#alerting-thresholds)
7. [SLO Review Process](#slo-review-process)

---

## Overview

This document defines the Service Level Objectives (SLOs) and Service Level Agreements (SLAs) for the RideFlow platform. These metrics help us measure and maintain the reliability our users expect.

### Terminology

| Term | Definition |
|------|------------|
| **SLI** (Service Level Indicator) | A quantitative measure of service health (e.g., latency, error rate) |
| **SLO** (Service Level Objective) | A target value for an SLI that we aim to achieve |
| **SLA** (Service Level Agreement) | A contract with customers specifying service guarantees and remedies |
| **Error Budget** | The amount of allowable unreliability (100% - SLO target) |

### SLO Philosophy

1. **User-Centric**: SLOs should reflect what users actually experience
2. **Measurable**: Every SLO must have a clear, automated measurement
3. **Achievable**: SLOs should be ambitious but realistic
4. **Actionable**: Breaching an SLO should trigger clear actions

---

## Service Level Objectives (SLOs)

### Platform-Wide SLOs

| SLO | Target | Measurement Window | SLI Definition |
|-----|--------|-------------------|----------------|
| Overall Availability | 99.9% | Monthly | Percentage of successful requests |
| API Latency (P50) | < 100ms | Rolling 7 days | 50th percentile response time |
| API Latency (P99) | < 500ms | Rolling 7 days | 99th percentile response time |
| Error Rate | < 0.1% | Rolling 24 hours | Percentage of 5xx responses |

### Service-Specific SLOs

#### API Gateway

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.95% | `(successful_requests / total_requests) * 100` |
| Latency P50 | < 50ms | `histogram_quantile(0.5, http_request_duration_seconds)` |
| Latency P99 | < 200ms | `histogram_quantile(0.99, http_request_duration_seconds)` |
| Error Rate | < 0.05% | `(5xx_responses / total_responses) * 100` |

**Prometheus Queries**:
```promql
# Availability
sum(rate(http_requests_total{service="api-gateway", status!~"5.."}[5m])) /
sum(rate(http_requests_total{service="api-gateway"}[5m])) * 100

# Latency P99
histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket{service="api-gateway"}[5m])) by (le))

# Error Rate
sum(rate(http_requests_total{service="api-gateway", status=~"5.."}[5m])) /
sum(rate(http_requests_total{service="api-gateway"}[5m])) * 100
```

---

#### Ride Service

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.9% | Successful ride operations / Total operations |
| Ride Request Latency | < 3s | Time from request to driver match displayed |
| Ride Completion Rate | > 95% | Completed rides / Accepted rides |
| Location Update Latency | < 2s | Time from driver location to user view |

**Key SLIs**:
```promql
# Ride Request Success Rate
sum(rate(ride_requests_total{status="success"}[5m])) /
sum(rate(ride_requests_total[5m])) * 100

# Average Match Time
histogram_quantile(0.95, sum(rate(ride_match_duration_seconds_bucket[5m])) by (le))

# Ride Completion Rate
sum(rate(rides_completed_total[24h])) /
sum(rate(rides_accepted_total[24h])) * 100
```

---

#### Payment Service

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.99% | Successful payment operations / Total operations |
| Payment Processing Latency | < 5s | Time from initiation to confirmation |
| Payment Success Rate | > 99.5% | Successful payments / Attempted payments |
| Refund Processing Time | < 24h | Time from refund request to completion |

**Key SLIs**:
```promql
# Payment Success Rate
sum(rate(payment_transactions_total{status="success"}[1h])) /
sum(rate(payment_transactions_total[1h])) * 100

# Payment Latency P95
histogram_quantile(0.95, sum(rate(payment_processing_duration_seconds_bucket[5m])) by (le))
```

---

#### Matching Service

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.9% | Successful matches / Match requests |
| Match Latency P95 | < 5s | 95th percentile time to find driver |
| Match Quality | > 90% | Accepted matches / Proposed matches |
| ETA Accuracy | +/- 2 min | Predicted ETA vs actual arrival |

**Key SLIs**:
```promql
# Match Success Rate
sum(rate(driver_matches_total{result="success"}[5m])) /
sum(rate(driver_matches_total[5m])) * 100

# Average Match Latency
histogram_quantile(0.95, sum(rate(match_latency_seconds_bucket[5m])) by (le))
```

---

#### Notification Service

| SLO | Target | Measurement |
|-----|--------|-------------|
| Delivery Rate | > 99% | Delivered notifications / Sent notifications |
| Delivery Latency P95 | < 5s | Time from trigger to delivery |
| Push Notification Success | > 98% | Successfully delivered push / Attempted push |

**Key SLIs**:
```promql
# Notification Delivery Rate
sum(rate(notifications_delivered_total[1h])) /
sum(rate(notifications_sent_total[1h])) * 100

# Delivery Latency
histogram_quantile(0.95, sum(rate(notification_delivery_duration_seconds_bucket[5m])) by (le))
```

---

#### Authentication Service

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.99% | Successful auth operations / Total operations |
| Login Latency P99 | < 500ms | Time to complete login |
| Token Validation Latency P99 | < 50ms | Time to validate JWT |
| Failed Login Rate | < 5% | Failed logins / Total login attempts |

**Key SLIs**:
```promql
# Auth Service Availability
sum(rate(auth_requests_total{status="success"}[5m])) /
sum(rate(auth_requests_total[5m])) * 100

# Login Latency
histogram_quantile(0.99, sum(rate(login_duration_seconds_bucket[5m])) by (le))
```

---

### Database SLOs

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.95% | Database up time |
| Query Latency P99 | < 100ms | 99th percentile query time |
| Connection Success Rate | > 99.9% | Successful connections / Attempted |
| Replication Lag | < 5s | Seconds behind primary |

**Key Queries**:
```promql
# Database Availability
avg_over_time(up{job="postgresql"}[30d]) * 100

# Query Latency
histogram_quantile(0.99, sum(rate(pg_stat_statements_seconds_bucket[5m])) by (le))

# Replication Lag
pg_replication_lag_seconds
```

---

### Cache SLOs

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.9% | Cache cluster uptime |
| Hit Rate | > 95% | Cache hits / Total requests |
| Latency P99 | < 10ms | 99th percentile response time |

**Key Queries**:
```promql
# Cache Hit Rate
sum(rate(redis_hits_total[5m])) /
(sum(rate(redis_hits_total[5m])) + sum(rate(redis_misses_total[5m]))) * 100

# Cache Latency
histogram_quantile(0.99, sum(rate(redis_command_duration_seconds_bucket[5m])) by (le))
```

---

## Service Level Agreements (SLAs)

### Customer-Facing SLA

**Effective Date**: [Date]
**Version**: 1.0

#### Service Availability

| Tier | Monthly Uptime | Credit |
|------|----------------|--------|
| Standard | 99.5% | 10% of monthly fee for each 0.1% below |
| Premium | 99.9% | 10% of monthly fee for each 0.1% below |
| Enterprise | 99.95% | Negotiated terms |

**Uptime Calculation**:
```
Monthly Uptime % = ((Total Minutes - Downtime Minutes) / Total Minutes) * 100
```

**Exclusions**:
- Scheduled maintenance (announced 48 hours in advance)
- Force majeure events
- Issues caused by customer actions
- Third-party service outages beyond our control

#### Performance SLA

| Metric | Standard | Premium | Enterprise |
|--------|----------|---------|------------|
| API Response Time (P95) | < 500ms | < 300ms | < 200ms |
| Ride Match Time | < 60s | < 30s | < 15s |
| Support Response (P1) | 4 hours | 1 hour | 15 minutes |

#### Data SLA

| Metric | Guarantee |
|--------|-----------|
| Data Durability | 99.999999% (8 nines) |
| RPO (Recovery Point Objective) | 1 hour |
| RTO (Recovery Time Objective) | 4 hours |
| Backup Retention | 35 days |

### Internal SLA Between Teams

| Providing Team | Consuming Team | Service | SLA |
|----------------|----------------|---------|-----|
| Platform | All Services | Kubernetes Cluster | 99.95% availability |
| Platform | All Services | Database | 99.95% availability |
| DevOps | Engineering | CI/CD Pipeline | < 30 min build time |
| Security | All | Security Scanning | < 24h for critical patches |

---

## Error Budgets

### Error Budget Calculation

```
Error Budget = 100% - SLO Target

Example for 99.9% SLO:
Error Budget = 100% - 99.9% = 0.1%

Monthly Error Budget (minutes) = Total Monthly Minutes * Error Budget %
                               = 43,200 minutes * 0.001
                               = 43.2 minutes
```

### Error Budget by Service

| Service | SLO | Monthly Error Budget | Weekly Error Budget |
|---------|-----|---------------------|---------------------|
| API Gateway | 99.95% | 21.6 minutes | 5.04 minutes |
| Ride Service | 99.9% | 43.2 minutes | 10.08 minutes |
| Payment Service | 99.99% | 4.32 minutes | 1.01 minutes |
| Matching Service | 99.9% | 43.2 minutes | 10.08 minutes |
| Auth Service | 99.99% | 4.32 minutes | 1.01 minutes |

### Error Budget Policy

```
┌─────────────────────────────────────────────────────────────┐
│                ERROR BUDGET STATUS                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  GREEN (> 50% remaining)                                    │
│  ├── Normal development velocity                            │
│  ├── New feature releases allowed                           │
│  └── Standard change process                                │
│                                                             │
│  YELLOW (25-50% remaining)                                  │
│  ├── Increased testing requirements                         │
│  ├── Feature releases require SRE approval                  │
│  └── Focus on reliability improvements                      │
│                                                             │
│  RED (< 25% remaining)                                      │
│  ├── Feature freeze                                         │
│  ├── Only critical bug fixes allowed                        │
│  ├── Daily reliability review meetings                      │
│  └── All changes require VP Engineering approval            │
│                                                             │
│  EXHAUSTED (0% remaining)                                   │
│  ├── Complete feature freeze                                │
│  ├── Mandatory reliability sprint                           │
│  ├── Post-mortem for all incidents                         │
│  └── Executive review required to resume development        │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Error Budget Tracking Dashboard

**Grafana Panel Configuration**:
```json
{
  "title": "Error Budget Remaining",
  "type": "gauge",
  "datasource": "prometheus",
  "targets": [
    {
      "expr": "((1 - (sum(rate(http_requests_total{status=~\"5..\"}[30d])) / sum(rate(http_requests_total[30d])))) - 0.999) / 0.001 * 100",
      "legendFormat": "Error Budget %"
    }
  ],
  "options": {
    "thresholds": {
      "steps": [
        {"color": "red", "value": 0},
        {"color": "yellow", "value": 25},
        {"color": "green", "value": 50}
      ]
    }
  }
}
```

---

## Monitoring Dashboards

### Dashboard Hierarchy

```
┌─────────────────────────────────────────────────────────────┐
│                  EXECUTIVE DASHBOARD                        │
│           (SLA compliance, business metrics)                │
└─────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              │               │               │
              ▼               ▼               ▼
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│  SLO Overview   │ │ Service Health  │ │ Error Budget    │
│  Dashboard      │ │ Dashboard       │ │ Dashboard       │
└─────────────────┘ └─────────────────┘ └─────────────────┘
              │               │               │
              ▼               ▼               ▼
┌─────────────────────────────────────────────────────────────┐
│              SERVICE-SPECIFIC DASHBOARDS                    │
│  (API Gateway, Ride Service, Payment, etc.)                │
└─────────────────────────────────────────────────────────────┘
```

### SLO Overview Dashboard

**URL**: `https://grafana.rideflow.internal/d/slo-overview`

**Panels**:

1. **SLO Compliance Summary**
   ```promql
   # For each service, show current compliance
   avg_over_time(slo:availability:ratio[30d]) >= 0.999
   ```

2. **Error Budget Burn Rate**
   ```promql
   # 1-hour burn rate
   1 - (sum(rate(http_requests_total{status!~"5.."}[1h])) /
        sum(rate(http_requests_total[1h])))
   ```

3. **Latency Trend**
   ```promql
   histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[1h])) by (le, service))
   ```

4. **Availability by Service**
   ```promql
   sum(rate(http_requests_total{status!~"5.."}[24h])) by (service) /
   sum(rate(http_requests_total[24h])) by (service) * 100
   ```

### Service Health Dashboard

**URL**: `https://grafana.rideflow.internal/d/service-health`

**Key Metrics**:
- Request rate by service
- Error rate by service
- Latency percentiles (P50, P95, P99)
- Saturation (CPU, memory, connections)

### Error Budget Dashboard

**URL**: `https://grafana.rideflow.internal/d/error-budget`

**Panels**:

1. **Monthly Error Budget Status**
   - Budget remaining (gauge)
   - Budget consumption rate
   - Days until exhaustion

2. **Error Budget History**
   - 12-month trend
   - Incidents that consumed budget

3. **Burn Rate Alerts**
   - Fast burn (1-hour window)
   - Slow burn (6-hour window)

---

## Alerting Thresholds

### Multi-Window, Multi-Burn-Rate Alerts

Implementing Google's approach to SLO-based alerting:

#### Fast Burn Alert (Page)

**Condition**: Consuming 2% of monthly error budget in 1 hour
**Action**: Page on-call immediately

```yaml
# Prometheus Alert Rule
groups:
- name: slo-alerts
  rules:
  - alert: SLOFastBurn
    expr: |
      (
        sum(rate(http_requests_total{status=~"5.."}[1h])) /
        sum(rate(http_requests_total[1h]))
      ) > (14.4 * 0.001)
    for: 2m
    labels:
      severity: critical
    annotations:
      summary: "Fast error budget burn detected"
      description: "Service is consuming error budget at 14.4x normal rate"
```

#### Slow Burn Alert (Ticket)

**Condition**: Consuming 5% of monthly error budget in 6 hours
**Action**: Create ticket for investigation

```yaml
- alert: SLOSlowBurn
  expr: |
    (
      sum(rate(http_requests_total{status=~"5.."}[6h])) /
      sum(rate(http_requests_total[6h]))
    ) > (6 * 0.001)
  for: 15m
  labels:
    severity: warning
  annotations:
    summary: "Slow error budget burn detected"
    description: "Service is consuming error budget at 6x normal rate"
```

### Threshold Configuration

| Alert | Burn Rate | Window | Action |
|-------|-----------|--------|--------|
| SLOCritical | 14.4x | 1 hour | Page immediately |
| SLOHigh | 6x | 6 hours | Page if persists 15min |
| SLOMedium | 3x | 1 day | Create ticket |
| SLOLow | 1x | 3 days | Review in weekly meeting |

### Alert Configuration by Service

#### API Gateway Alerts

```yaml
groups:
- name: api-gateway-slo
  rules:
  # Availability Alert
  - alert: APIGatewayAvailabilityBreach
    expr: |
      sum(rate(http_requests_total{service="api-gateway", status!~"5.."}[5m])) /
      sum(rate(http_requests_total{service="api-gateway"}[5m])) < 0.9995
    for: 5m
    labels:
      severity: critical
      service: api-gateway
    annotations:
      summary: "API Gateway availability below 99.95%"
      runbook: "https://wiki.rideflow.internal/runbooks/api-gateway"

  # Latency Alert
  - alert: APIGatewayLatencyHigh
    expr: |
      histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket{service="api-gateway"}[5m])) by (le)) > 0.2
    for: 5m
    labels:
      severity: warning
      service: api-gateway
    annotations:
      summary: "API Gateway P99 latency above 200ms"
```

#### Payment Service Alerts

```yaml
groups:
- name: payment-slo
  rules:
  # Higher sensitivity due to 99.99% SLO
  - alert: PaymentServiceAvailabilityBreach
    expr: |
      sum(rate(payment_transactions_total{status="success"}[5m])) /
      sum(rate(payment_transactions_total[5m])) < 0.9999
    for: 2m
    labels:
      severity: critical
      service: payment-service
    annotations:
      summary: "Payment service availability below 99.99%"
      runbook: "https://wiki.rideflow.internal/runbooks/payment-service"

  - alert: PaymentLatencyHigh
    expr: |
      histogram_quantile(0.95, sum(rate(payment_processing_duration_seconds_bucket[5m])) by (le)) > 5
    for: 5m
    labels:
      severity: warning
      service: payment-service
    annotations:
      summary: "Payment processing P95 latency above 5s"
```

### PagerDuty Integration

```yaml
# AlertManager Configuration
global:
  pagerduty_url: 'https://events.pagerduty.com/v2/enqueue'

receivers:
- name: 'pagerduty-critical'
  pagerduty_configs:
  - service_key: '<PAGERDUTY_SERVICE_KEY>'
    severity: critical
    description: '{{ .CommonAnnotations.summary }}'
    details:
      firing: '{{ template "pagerduty.default.instances" .Alerts.Firing }}'
      resolved: '{{ template "pagerduty.default.instances" .Alerts.Resolved }}'

route:
  group_by: ['alertname', 'service']
  receiver: 'pagerduty-critical'
  routes:
  - match:
      severity: critical
    receiver: 'pagerduty-critical'
    continue: true
  - match:
      severity: warning
    receiver: 'slack-warnings'
```

---

## SLO Review Process

### Weekly SLO Review

**Schedule**: Every Monday, 10:00 AM
**Duration**: 30 minutes
**Attendees**: SRE Team, Engineering Leads

**Agenda**:
1. Review last week's SLO performance (10 min)
2. Discuss any SLO breaches (10 min)
3. Error budget status update (5 min)
4. Action items and improvements (5 min)

**Review Template**:
```markdown
## Weekly SLO Review - [Date]

### SLO Performance Summary

| Service | SLO Target | Last Week | Status |
|---------|------------|-----------|--------|
| API Gateway | 99.95% | [X.XX%] | [GREEN/YELLOW/RED] |
| Ride Service | 99.9% | [X.XX%] | [GREEN/YELLOW/RED] |
| Payment Service | 99.99% | [X.XX%] | [GREEN/YELLOW/RED] |

### Incidents Impacting SLOs
- [Date/Time] - [Brief description] - [X minutes of impact]

### Error Budget Status
- API Gateway: [X%] remaining
- Ride Service: [X%] remaining
- Payment Service: [X%] remaining

### Action Items
- [ ] [Action item 1]
- [ ] [Action item 2]
```

### Monthly SLO Report

**Distribution**: Engineering Leadership, Product, Executives
**Due**: 5th business day of each month

**Report Contents**:
1. Executive Summary
2. SLO Compliance Matrix
3. Error Budget Trends
4. Major Incidents Analysis
5. Customer Impact Summary
6. Recommendations

### Quarterly SLO Adjustment

**Process**:
1. Analyze historical performance data
2. Review customer feedback and requirements
3. Assess team capacity and priorities
4. Propose SLO adjustments
5. Review with stakeholders
6. Update documentation and alerting

**Adjustment Criteria**:
- Consistently exceeding SLO by significant margin (>10%)
- Unable to meet SLO without major investment
- Customer requirements have changed
- New services or capabilities added

---

## Appendix: SLI/SLO Quick Reference

### Common SLI Patterns

| SLI Type | Formula | Example |
|----------|---------|---------|
| Availability | Good events / Total events | Successful requests / All requests |
| Latency | Events faster than threshold / Total | Requests < 200ms / All requests |
| Quality | Correct events / Total events | Valid responses / All responses |
| Freshness | Fresh data / All data | Updated records / Total records |

### SLO Decision Matrix

| Question | If Yes | If No |
|----------|--------|-------|
| Does it affect user experience? | Include in SLO | Consider internal SLI |
| Can we measure it accurately? | Define SLI | Improve observability first |
| Can we act on it? | Set alert threshold | Track as metric only |
| Is it within our control? | Set SLO | Track as dependency |

### Burn Rate Reference Table

| Burn Rate | Budget Consumption | Alert Level |
|-----------|-------------------|-------------|
| 1x | 100% over 30 days | Normal |
| 2x | 100% over 15 days | Low |
| 3x | 100% over 10 days | Medium |
| 6x | 100% over 5 days | High |
| 14.4x | 100% over 2 days | Critical |

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
