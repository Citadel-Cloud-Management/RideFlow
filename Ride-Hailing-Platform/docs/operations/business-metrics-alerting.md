# Business Metrics Alerting

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-04 |
| Owner | Platform Engineering + Product Team |
| Review Cycle | Monthly |
| Classification | Internal |

---

## Overview

This document defines business-level alerts that detect issues impacting user experience and revenue, even when technical metrics appear normal. Business metrics complement technical monitoring to provide full observability.

---

## Key Business Metrics

### Ride Metrics

| Metric | Description | Normal Range | Alert Threshold |
|--------|-------------|--------------|-----------------|
| Ride Requests/min | New ride requests | 50-500 (varies by time) | < 50% of baseline |
| Ride Completion Rate | % of rides completed | 92-98% | < 88% |
| Driver Match Rate | % of requests matched | 85-95% | < 80% |
| Average Match Time | Time to find driver | 30-90 seconds | > 180 seconds |
| Cancellation Rate | % of cancelled rides | 5-12% | > 18% |
| No-Driver Rate | % with no driver found | 2-8% | > 15% |

### Payment Metrics

| Metric | Description | Normal Range | Alert Threshold |
|--------|-------------|--------------|-----------------|
| Payment Success Rate | % of successful payments | 98-99.5% | < 96% |
| Payment Processing Time | End-to-end payment time | 1-3 seconds | > 8 seconds |
| Refund Rate | % of rides refunded | 1-3% | > 5% |
| Revenue per Hour | Hourly transaction volume | $5K-50K (varies) | < 50% of baseline |
| Failed Payment Rate | % of payment failures | 0.5-2% | > 4% |

### User Engagement Metrics

| Metric | Description | Normal Range | Alert Threshold |
|--------|-------------|--------------|-----------------|
| Daily Active Users | Unique users/day | Varies | < 70% of baseline |
| App Opens/User | Average sessions | 2-4 | < 1.5 |
| New User Signups | Daily registrations | Varies | < 50% of baseline |
| User Churn (7-day) | Users not returning | 15-25% | > 35% |

### Driver Metrics

| Metric | Description | Normal Range | Alert Threshold |
|--------|-------------|--------------|-----------------|
| Active Drivers | Drivers accepting rides | Varies by time | < 60% of baseline |
| Driver Utilization | % time with passenger | 40-65% | < 30% |
| Driver Earnings/Hour | Average driver pay | $15-35 | < $12 |
| Driver Acceptance Rate | % of offers accepted | 70-90% | < 60% |
| Driver Churn (7-day) | Drivers not active | 10-20% | > 30% |

---

## Alert Definitions

### Prometheus Alert Rules

```yaml
# business-alerts.yaml
groups:
  - name: business-metrics
    rules:
      # ============================================
      # RIDE METRICS
      # ============================================

      - alert: RideRequestsDropped
        expr: |
          (
            sum(rate(ride_requests_total[10m])) /
            sum(rate(ride_requests_total[10m] offset 1w))
          ) < 0.5
        for: 15m
        labels:
          severity: warning
          team: product
          category: business
        annotations:
          summary: "Ride requests dropped significantly"
          description: "Ride requests are {{ $value | humanizePercentage }} of last week's level"
          runbook_url: "https://docs.rideflow.io/runbooks/low-ride-requests"

      - alert: LowRideCompletionRate
        expr: |
          (
            sum(rate(rides_completed_total[1h])) /
            sum(rate(ride_requests_total[1h]))
          ) < 0.88
        for: 30m
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "Ride completion rate below threshold"
          description: "Only {{ $value | humanizePercentage }} of rides are completing"

      - alert: HighAverageMatchTime
        expr: |
          histogram_quantile(0.95,
            sum(rate(driver_match_duration_seconds_bucket[15m])) by (le)
          ) > 180
        for: 15m
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "Driver matching taking too long"
          description: "P95 match time is {{ $value | humanizeDuration }}"

      - alert: HighCancellationRate
        expr: |
          (
            sum(rate(rides_cancelled_total[1h])) /
            sum(rate(ride_requests_total[1h]))
          ) > 0.18
        for: 30m
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "High ride cancellation rate"
          description: "Cancellation rate is {{ $value | humanizePercentage }}"

      - alert: NoDriverAvailability
        expr: |
          (
            sum(rate(ride_no_driver_total[30m])) /
            sum(rate(ride_requests_total[30m]))
          ) > 0.15
        for: 15m
        labels:
          severity: critical
          team: operations
          category: business
        annotations:
          summary: "High rate of rides with no driver available"
          description: "{{ $value | humanizePercentage }} of ride requests have no driver"

      # ============================================
      # PAYMENT METRICS
      # ============================================

      - alert: LowPaymentSuccessRate
        expr: |
          (
            sum(rate(payments_successful_total[15m])) /
            sum(rate(payments_attempted_total[15m]))
          ) < 0.96
        for: 10m
        labels:
          severity: critical
          team: payments
          category: business
        annotations:
          summary: "Payment success rate dropped"
          description: "Payment success rate is {{ $value | humanizePercentage }}"

      - alert: HighRefundRate
        expr: |
          (
            sum(rate(refunds_total[1h])) /
            sum(rate(rides_completed_total[1h]))
          ) > 0.05
        for: 30m
        labels:
          severity: warning
          team: support
          category: business
        annotations:
          summary: "Unusual refund rate"
          description: "Refund rate is {{ $value | humanizePercentage }}"

      - alert: RevenueDropped
        expr: |
          (
            sum(increase(payment_amount_total[1h])) /
            sum(increase(payment_amount_total[1h] offset 1w))
          ) < 0.5
        for: 1h
        labels:
          severity: warning
          team: finance
          category: business
        annotations:
          summary: "Revenue significantly below last week"
          description: "Current hour revenue is {{ $value | humanizePercentage }} of last week"

      # ============================================
      # USER METRICS
      # ============================================

      - alert: DAUDropped
        expr: |
          (
            count(count by (user_id) (user_activity_total offset 24h)) /
            count(count by (user_id) (user_activity_total offset 8d))
          ) < 0.7
        for: 2h
        labels:
          severity: warning
          team: product
          category: business
        annotations:
          summary: "Daily Active Users dropped"
          description: "DAU is {{ $value | humanizePercentage }} of last week"

      - alert: NewSignupsDropped
        expr: |
          (
            sum(increase(user_signups_total[24h])) /
            sum(increase(user_signups_total[24h] offset 7d))
          ) < 0.5
        for: 4h
        labels:
          severity: warning
          team: marketing
          category: business
        annotations:
          summary: "New user signups significantly down"
          description: "Signups are {{ $value | humanizePercentage }} of last week"

      # ============================================
      # DRIVER METRICS
      # ============================================

      - alert: LowDriverAvailability
        expr: |
          (
            sum(drivers_available_total) /
            sum(drivers_available_total offset 1w)
          ) < 0.6
        for: 30m
        labels:
          severity: critical
          team: operations
          category: business
        annotations:
          summary: "Low driver availability"
          description: "Available drivers are {{ $value | humanizePercentage }} of last week"

      - alert: LowDriverAcceptanceRate
        expr: |
          (
            sum(rate(ride_offers_accepted_total[30m])) /
            sum(rate(ride_offers_sent_total[30m]))
          ) < 0.6
        for: 30m
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "Drivers not accepting rides"
          description: "Driver acceptance rate is {{ $value | humanizePercentage }}"

      - alert: LowDriverEarnings
        expr: |
          (
            sum(rate(driver_earnings_total[1h])) /
            count(driver_status{status="active"})
          ) < 12
        for: 1h
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "Driver earnings per hour are low"
          description: "Average driver earning ${{ $value | printf \"%.2f\" }}/hour"
```

---

## Time-of-Day Baseline Alerts

Business metrics vary significantly by time of day and day of week. Use dynamic baselines for more accurate alerting.

### Dynamic Baseline Configuration

```yaml
# Time-of-day aware alerting
groups:
  - name: business-metrics-dynamic
    rules:
      - alert: RideRequestsBelowBaseline
        expr: |
          (
            sum(rate(ride_requests_total[10m])) /
            avg_over_time(
              sum(rate(ride_requests_total[10m]))[7d:10m]
              @ end()
            )
          ) < 0.5
        for: 20m
        labels:
          severity: warning
          team: product
          category: business
        annotations:
          summary: "Ride requests below expected baseline"
          description: "Current requests are {{ $value | humanizePercentage }} of typical for this time"
```

### Baseline Metrics Recording Rules

```yaml
# recording-rules.yaml
groups:
  - name: business-baselines
    interval: 10m
    rules:
      # Hourly baseline for ride requests (same hour last week)
      - record: ride_requests:baseline_hourly
        expr: |
          avg_over_time(
            sum(rate(ride_requests_total[10m]))[7d:1h]
          )

      # Daily baseline for revenue
      - record: revenue:baseline_daily
        expr: |
          avg_over_time(
            sum(increase(payment_amount_total[1d]))[28d:1d]
          )

      # Driver availability baseline (same hour, same day of week)
      - record: drivers_available:baseline_hourly
        expr: |
          avg_over_time(
            sum(drivers_available_total)[7d:1h]
          )
```

---

## Geographic and Segment Alerts

### Region-Specific Alerts

```yaml
groups:
  - name: business-metrics-regional
    rules:
      - alert: RegionRidesDrop
        expr: |
          (
            sum by (region) (rate(ride_requests_total[30m])) /
            sum by (region) (rate(ride_requests_total[30m] offset 1d))
          ) < 0.3
        for: 30m
        labels:
          severity: warning
          team: operations
          category: business
        annotations:
          summary: "Rides dropped in {{ $labels.region }}"
          description: "{{ $labels.region }} at {{ $value | humanizePercentage }} of yesterday"

      - alert: RegionNoDrivers
        expr: |
          sum by (region) (drivers_available_total) < 5
        for: 15m
        labels:
          severity: critical
          team: operations
          category: business
        annotations:
          summary: "No drivers in {{ $labels.region }}"
          description: "Only {{ $value }} drivers available in {{ $labels.region }}"
```

### User Segment Alerts

```yaml
groups:
  - name: business-metrics-segments
    rules:
      - alert: PremiumUsersChurning
        expr: |
          (
            count(user_last_ride_timestamp{tier="premium"} < (time() - 604800)) /
            count(user_last_ride_timestamp{tier="premium"})
          ) > 0.2
        for: 24h
        labels:
          severity: warning
          team: product
          category: business
        annotations:
          summary: "Premium users not returning"
          description: "{{ $value | humanizePercentage }} of premium users inactive for 7 days"

      - alert: CorporateAccountIssue
        expr: |
          (
            sum by (corporate_account) (rate(ride_requests_total{user_type="corporate"}[1h])) /
            sum by (corporate_account) (rate(ride_requests_total{user_type="corporate"}[1h] offset 1d))
          ) < 0.3
        for: 2h
        labels:
          severity: warning
          team: sales
          category: business
        annotations:
          summary: "Corporate account {{ $labels.corporate_account }} usage dropped"
```

---

## Notification Routing

### Alert Routing by Team

```yaml
# alertmanager-config.yaml
route:
  receiver: 'default'
  routes:
    # Business critical - page
    - match:
        category: business
        severity: critical
      receiver: 'pagerduty-business'

    # Business warnings - Slack only
    - match:
        category: business
        severity: warning
      receiver: 'slack-business'

    # Team-specific routing
    - match:
        team: operations
      receiver: 'slack-operations'

    - match:
        team: payments
      receiver: 'pagerduty-payments'

    - match:
        team: product
      receiver: 'slack-product'

receivers:
  - name: 'pagerduty-business'
    pagerduty_configs:
      - service_key: '${PAGERDUTY_BUSINESS_KEY}'
        severity: critical

  - name: 'slack-business'
    slack_configs:
      - channel: '#business-alerts'
        title: 'Business Alert: {{ .CommonAnnotations.summary }}'
        text: '{{ .CommonAnnotations.description }}'

  - name: 'slack-operations'
    slack_configs:
      - channel: '#operations-alerts'

  - name: 'slack-product'
    slack_configs:
      - channel: '#product-alerts'

  - name: 'pagerduty-payments'
    pagerduty_configs:
      - service_key: '${PAGERDUTY_PAYMENTS_KEY}'
```

---

## Business Dashboard

### Grafana Dashboard Configuration

```json
{
  "dashboard": {
    "title": "Business Metrics",
    "tags": ["business", "product"],
    "panels": [
      {
        "title": "Ride Requests (vs last week)",
        "type": "timeseries",
        "gridPos": {"x": 0, "y": 0, "w": 12, "h": 8},
        "targets": [
          {
            "expr": "sum(rate(ride_requests_total[5m]))",
            "legendFormat": "Current"
          },
          {
            "expr": "sum(rate(ride_requests_total[5m] offset 1w))",
            "legendFormat": "Last Week"
          }
        ]
      },
      {
        "title": "Ride Completion Rate",
        "type": "gauge",
        "gridPos": {"x": 12, "y": 0, "w": 6, "h": 8},
        "targets": [{
          "expr": "sum(rate(rides_completed_total[1h])) / sum(rate(ride_requests_total[1h])) * 100"
        }],
        "thresholds": {
          "steps": [
            {"color": "red", "value": 85},
            {"color": "yellow", "value": 90},
            {"color": "green", "value": 95}
          ]
        }
      },
      {
        "title": "Average Match Time",
        "type": "gauge",
        "gridPos": {"x": 18, "y": 0, "w": 6, "h": 8},
        "targets": [{
          "expr": "histogram_quantile(0.5, sum(rate(driver_match_duration_seconds_bucket[15m])) by (le))"
        }],
        "unit": "s",
        "thresholds": {
          "steps": [
            {"color": "green", "value": 0},
            {"color": "yellow", "value": 60},
            {"color": "red", "value": 120}
          ]
        }
      },
      {
        "title": "Hourly Revenue",
        "type": "timeseries",
        "gridPos": {"x": 0, "y": 8, "w": 12, "h": 8},
        "targets": [{
          "expr": "sum(increase(payment_amount_total[1h]))",
          "legendFormat": "Revenue"
        }],
        "unit": "currencyUSD"
      },
      {
        "title": "Payment Success Rate",
        "type": "gauge",
        "gridPos": {"x": 12, "y": 8, "w": 6, "h": 8},
        "targets": [{
          "expr": "sum(rate(payments_successful_total[15m])) / sum(rate(payments_attempted_total[15m])) * 100"
        }],
        "thresholds": {
          "steps": [
            {"color": "red", "value": 95},
            {"color": "yellow", "value": 98},
            {"color": "green", "value": 99}
          ]
        }
      },
      {
        "title": "Available Drivers",
        "type": "stat",
        "gridPos": {"x": 18, "y": 8, "w": 6, "h": 8},
        "targets": [{
          "expr": "sum(drivers_available_total)"
        }]
      },
      {
        "title": "Active Rides",
        "type": "stat",
        "gridPos": {"x": 0, "y": 16, "w": 6, "h": 4},
        "targets": [{
          "expr": "sum(rides_in_progress_total)"
        }]
      },
      {
        "title": "Cancellation Rate",
        "type": "stat",
        "gridPos": {"x": 6, "y": 16, "w": 6, "h": 4},
        "targets": [{
          "expr": "sum(rate(rides_cancelled_total[1h])) / sum(rate(ride_requests_total[1h])) * 100"
        }],
        "unit": "percent"
      }
    ]
  }
}
```

---

## Runbook Links

| Alert | Runbook |
|-------|---------|
| RideRequestsDropped | [Low Ride Requests](./runbooks/low-ride-requests.md) |
| LowRideCompletionRate | [Ride Completion Issues](./runbooks/ride-completion.md) |
| HighAverageMatchTime | [Matching Delays](./runbooks/matching-delays.md) |
| LowPaymentSuccessRate | [Payment Failures](./runbooks/payment-failures.md) |
| NoDriverAvailability | [Driver Shortage](./runbooks/driver-shortage.md) |
| RevenueDropped | [Revenue Investigation](./runbooks/revenue-investigation.md) |

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-04 | Platform + Product Team | Initial business metrics alerting |
