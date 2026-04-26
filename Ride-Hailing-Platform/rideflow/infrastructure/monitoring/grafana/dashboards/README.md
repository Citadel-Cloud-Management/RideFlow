# RideFlow Grafana Dashboards

This directory contains comprehensive Grafana dashboards for monitoring the RideFlow platform.

## Dashboard Overview

### Service-Specific Dashboards

#### 1. API Gateway Dashboard (`api-gateway.json`)
**UID:** `api-gateway-monitoring`

Monitors the API Gateway service performance and health.

**Panels:**
- Request Rate (requests/second)
- Response Time (P50, P95, P99 percentiles)
- Error Rate (overall percentage)
- Active Connections (current count)
- Error Rate by Status Code (4xx, 5xx breakdown)
- Rate Limiting Hits (by endpoint)
- Upstream Service Latency (P95 by service)
- WebSocket Connections (active and rate)

**Key Alerts:**
- High P99 Latency (> 500ms)
- High Error Rate (> 5%)

---

#### 2. Auth Service Dashboard (`auth-service.json`)
**UID:** `auth-service-monitoring`

Monitors authentication, authorization, and user management.

**Panels:**
- Login Attempts (Success/Failure rates)
- Registration Rate (new users per minute)
- OAuth Login by Provider (Google, Facebook, etc.)
- Token Refresh Rate
- OTP Requests and Verifications
- Failed Authentication by IP (top 10)
- Failed Authentication by User (top 10)
- Active Sessions Count
- Authentication Response Time

**Key Alerts:**
- High Failed Login Rate (> 20/min - possible brute force)
- OTP verification issues

---

#### 3. Ride Service Dashboard (`ride-service.json`)
**UID:** `ride-service-monitoring`

Monitors core ride functionality and lifecycle.

**Panels:**
- Active Rides (current count)
- Rides Created per Minute
- Ride Status Distribution (pie chart)
- Average Ride Duration
- Ride Cancellation Rate (by rider/driver)
- Rides by Vehicle Type (bar gauge)
- Real-time Ride Map (geomap visualization)
- Ride Completion Rate

**Key Alerts:**
- Low Ride Completion Rate (< 70%)
- High Cancellation Rate (> 15%)

---

#### 4. Payment Service Dashboard (`payment-service.json`)
**UID:** `payment-service-monitoring`

Monitors payment processing and financial transactions.

**Panels:**
- Payment Success Rate (percentage)
- Payment Volume ($ per hour/day)
- Average Transaction Amount
- Payment Count by Provider (Stripe, PayPal, etc.)
- Payment Method Distribution (pie chart)
- Failed Payments by Reason (top 10 table)
- Refund Rate (count and percentage)
- Payment Processing Time (P50, P75, P95, P99)
- Total Transactions Count

**Key Alerts:**
- Low Payment Success Rate (< 95%)
- High Refund Rate (> 5%)

---

#### 5. Matching Service Dashboard (`matching-service.json`)
**UID:** `matching-service-monitoring`

Monitors rider-driver matching algorithm performance.

**Panels:**
- Match Requests per Minute
- Average Matching Time
- Match Success Rate
- Driver Availability by Zone (heatmap and bar gauge)
- Match Score Distribution (P50, P75, P95)
- Radius Expansion Rate
- Failed Matches (count and reasons)
- Matching Time Distribution

**Key Alerts:**
- High Matching Time (> 60 seconds)
- Low Match Success Rate (< 80%)

---

### Business Metrics Dashboard (`business-metrics.json`)
**UID:** `business-metrics-monitoring`

High-level business KPIs and metrics.

**Panels:**
- Total Active Users (riders + drivers)
- Active Riders Count
- Active Drivers Count
- Daily Rides Completed
- Gross Revenue (24h)
- Net Revenue (24h, after refunds and payouts)
- Average Wait Time
- Revenue Trend (7-day chart)
- Daily Rides Trend
- Driver Utilization Rate
- Customer Satisfaction (average rating)
- New User Signups (24h)
- User Churn Rate (7-day)
- Rating Distribution (pie chart)
- User Growth Trend (30-day)

**Refresh:** 1 minute
**Default Time Range:** 7 days

---

### Infrastructure Dashboard (`infrastructure.json`)
**UID:** `infrastructure-monitoring`

System health and infrastructure metrics.

**Panels:**
- CPU Usage by Service (percentage)
- Memory Usage by Service (GB)
- Total Pods Running
- Pod Restarts (1 hour count)
- Database Connections (total and by service)
- Redis Memory Usage (MB)
- Kafka Consumer Lag (by consumer group and topic)
- Disk I/O by Pod (read/write MB/s)
- Network Traffic (RX/TX MB/s)
- Error Rate by Service (table)
- Pod Restart Heatmap
- Node Count
- Redis Hit Rate
- Database Query Duration (P95, P99)

**Key Alerts:**
- High Memory Usage (> 4GB per pod)
- High Pod Restart Rate (> 5 in 1 hour)
- High Kafka Consumer Lag (> 1000 messages)

---

### SLO Dashboard (`slo-dashboard.json`)
**UID:** `slo-monitoring`

Service Level Objective tracking and error budget monitoring.

**Panels:**
- Availability SLO (99.9% target)
- Latency SLO (P99 < 500ms target)
- Error Budget Remaining (30-day gauge)
- Availability Trend (7-day chart)
- Latency Trend (7-day chart)
- Error Budget Burn Rate (1h, 6h, 24h)
- SLI Compliance by Service (table)
- Availability SLO (7-day and 30-day stats)
- Latency SLO (7-day and 30-day stats)
- Alert Correlation with SLO Breaches
- SLO Summary Table

**Key Alerts:**
- Availability SLO Breach (< 99.9%)
- Latency SLO Breach (P99 > 500ms)

**Refresh:** 1 minute
**Default Time Range:** 30 days

---

## Dashboard Provisioning

The dashboards are automatically provisioned via the configuration in:
`C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/infrastructure/monitoring/grafana/provisioning/dashboards/dashboards.yaml`

### Provisioning Configuration

```yaml
apiVersion: 1
providers:
  - name: 'RideFlow Dashboards'
    orgId: 1
    folder: 'RideFlow'
    type: file
    disableDeletion: false
    editable: true
    updateIntervalSeconds: 10
    allowUiUpdates: true
    options:
      path: /etc/grafana/dashboards
```

## Template Variables

All dashboards include the following template variable:

- **namespace**: Allows filtering by Kubernetes namespace (default: production)

## Metrics Sources

All dashboards query metrics from Prometheus. Ensure the following exporters are configured:

1. **Service Metrics**: Application-level metrics from each microservice
2. **Kubernetes Metrics**: kube-state-metrics for pod, node, and cluster info
3. **Database Metrics**: PostgreSQL exporter
4. **Cache Metrics**: Redis exporter
5. **Message Queue Metrics**: Kafka exporter
6. **Infrastructure Metrics**: cAdvisor for container metrics

## Alert Rules

Each dashboard includes embedded alert rules for critical metrics. Alerts are configured to:

- Evaluate at appropriate frequencies (1-5 minutes)
- Use appropriate thresholds based on SLOs
- Include descriptive messages
- Transition to alerting state on evaluation errors

## Color Coding

Dashboards use consistent color coding:

- **Green**: Healthy/Normal
- **Yellow**: Warning/Caution
- **Orange**: Elevated concern
- **Red**: Critical/Alert
- **Blue**: Informational

## Time Ranges

Default time ranges by dashboard type:

- **Service Dashboards**: 1 hour
- **Business Metrics**: 7 days
- **Infrastructure**: 1 hour
- **SLO Dashboard**: 30 days

## Refresh Rates

- **Service Dashboards**: 30 seconds
- **Business Metrics**: 1 minute
- **Infrastructure**: 30 seconds
- **SLO Dashboard**: 1 minute

## Usage Guidelines

1. **For Incident Response**: Start with the Infrastructure dashboard to identify affected services, then drill down into specific service dashboards.

2. **For Performance Analysis**: Use the SLO dashboard to check overall health, then examine individual service dashboards for bottlenecks.

3. **For Business Insights**: Use the Business Metrics dashboard to understand user behavior, revenue trends, and platform growth.

4. **For Capacity Planning**: Monitor Infrastructure dashboard trends over time to identify scaling needs.

## Customization

All dashboards are set to `editable: true` and `allowUiUpdates: true`, allowing teams to:

- Add custom panels
- Modify queries
- Adjust thresholds
- Create dashboard variations

Changes made in the UI will persist but won't be version controlled. To make permanent changes, edit the JSON files directly.

## Dashboard Schema Version

All dashboards use schema version 38, compatible with Grafana 9.x and 10.x.

## File Structure

```
grafana/
├── dashboards/
│   ├── api-gateway.json
│   ├── auth-service.json
│   ├── ride-service.json
│   ├── payment-service.json
│   ├── matching-service.json
│   ├── business-metrics.json
│   ├── infrastructure.json
│   ├── slo-dashboard.json
│   └── README.md (this file)
└── provisioning/
    └── dashboards/
        └── dashboards.yaml
```

## Maintenance

- Review and update dashboard queries quarterly
- Adjust alert thresholds based on actual performance data
- Add new panels as monitoring needs evolve
- Archive deprecated dashboards to maintain clarity

## Support

For dashboard issues or enhancement requests, contact the Platform Engineering team.
