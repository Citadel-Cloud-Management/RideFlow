# Third-Party Dependency Failure Procedures

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-04 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Overview

This document provides procedures for handling outages of critical third-party services. Each section covers detection, impact assessment, mitigation, and communication.

---

## Dependency Inventory

### Critical Dependencies (P1 - Immediate Impact)

| Service | Provider | Purpose | Status Page | Fallback |
|---------|----------|---------|-------------|----------|
| Payment Processing | Stripe | Primary payments | https://status.stripe.com | PayPal, Flutterwave |
| Payment Processing | PayPal | Secondary payments | https://www.paypalstatus.com | Stripe, Flutterwave |
| Payment Processing | Flutterwave | Africa payments | https://status.flutterwave.com | PayPal |
| Maps & Routing | Google Maps | Routing, geocoding | https://status.cloud.google.com | Mapbox (partial) |
| Cloud Infrastructure | AWS | Compute, storage | https://health.aws.amazon.com | DR region |

### High Dependencies (P2 - Degraded Experience)

| Service | Provider | Purpose | Status Page | Fallback |
|---------|----------|---------|-------------|----------|
| Push Notifications | Firebase/FCM | Mobile notifications | https://status.firebase.google.com | SMS |
| Push Notifications | APNs | iOS notifications | https://developer.apple.com/system-status | SMS |
| SMS Gateway | Twilio | SMS notifications | https://status.twilio.com | Backup provider |
| Email | SendGrid | Transactional email | https://status.sendgrid.com | Amazon SES |
| CDN | CloudFront | Static assets | https://health.aws.amazon.com | Direct origin |

### Medium Dependencies (P3 - Feature Degradation)

| Service | Provider | Purpose | Fallback |
|---------|----------|---------|----------|
| Address Validation | Google Places | Address autocomplete | Manual entry |
| Analytics | Mixpanel | User analytics | Buffer locally |
| Error Tracking | Sentry | Error monitoring | Local logs |
| Feature Flags | LaunchDarkly | Feature toggles | Default values |

---

## Stripe Outage Procedures

### Detection

```yaml
alerts:
  - name: StripeAPIError
    condition: stripe_api_errors_total > 10 in 5 minutes
    severity: critical

  - name: StripeLatencyHigh
    condition: stripe_api_latency_p95 > 5000ms for 5 minutes
    severity: warning

  - name: StripeStatusPage
    source: https://status.stripe.com
    check_interval: 1 minute
```

### Impact Assessment

| Affected Features | User Impact |
|-------------------|-------------|
| Ride payments | Cannot complete rides |
| Driver payouts | Delayed earnings |
| Subscription billing | Cannot renew |
| Refunds | Cannot process |

### Immediate Actions

```bash
# Step 1: Confirm Stripe outage
curl -sf https://api.stripe.com/v1/balance \
  -u "$STRIPE_SECRET_KEY:" || echo "Stripe API unreachable"

# Step 2: Check Stripe status page
curl -s https://status.stripe.com/api/v2/status.json | jq '.status.indicator'

# Step 3: Enable fallback payment processor
kubectl set env deployment/payment-service \
  PAYMENT_PROVIDER_FAILOVER=enabled \
  FALLBACK_PROVIDER=paypal \
  -n rideflow

# Step 4: Notify users of payment issues
./scripts/send-customer-notification.sh \
  --template="payment-degraded" \
  --channel="in-app"
```

### Fallback Configuration

```typescript
// payment-service/src/config/failover.ts
export const paymentFailoverConfig = {
  stripe: {
    primary: true,
    healthCheckEndpoint: 'https://api.stripe.com/v1/balance',
    healthCheckInterval: 30000,
    maxConsecutiveFailures: 3,
    fallbackProviders: ['paypal', 'flutterwave']
  },
  paypal: {
    primary: false,
    supportedRegions: ['US', 'EU', 'UK'],
    features: ['charge', 'refund'],  // No subscriptions
  },
  flutterwave: {
    primary: false,
    supportedRegions: ['NG', 'GH', 'KE', 'ZA'],
    features: ['charge', 'refund', 'payout']
  }
};
```

### Queue Management During Outage

```bash
# Pause payment processing queue
kubectl exec -n rideflow deploy/queue-processor -- \
  ./pause-queue.sh payment-processing

# Check pending payments
kubectl exec -n rideflow deploy/payment-service -- \
  curl -s localhost:8080/admin/pending-payments | jq '.count'

# Resume when Stripe recovers
kubectl exec -n rideflow deploy/queue-processor -- \
  ./resume-queue.sh payment-processing

# Process backlog
kubectl exec -n rideflow deploy/payment-service -- \
  ./process-backlog.sh --batch-size=100 --delay=1000
```

### Communication

```markdown
## Customer Notification Template

**Subject**: Payment Processing Temporarily Delayed

We're experiencing temporary delays with payment processing. Your ride has been completed successfully, and your payment will be processed shortly.

- Your ride receipt will be sent once payment is confirmed
- No action is required on your part
- This typically resolves within 30 minutes

We apologize for any inconvenience.
```

---

## Google Maps Outage Procedures

### Detection

```yaml
alerts:
  - name: GoogleMapsAPIError
    condition: google_maps_errors_total > 50 in 5 minutes
    severity: critical

  - name: GoogleMapsQuotaExceeded
    condition: google_maps_quota_remaining < 1000
    severity: warning

  - name: GeocodingLatencyHigh
    condition: geocoding_latency_p95 > 2000ms for 5 minutes
    severity: warning
```

### Impact Assessment

| Affected Features | User Impact |
|-------------------|-------------|
| Address search | Cannot search addresses |
| Route calculation | Cannot show ETA/route |
| Driver navigation | Degraded navigation |
| Fare estimation | Cannot show price |
| Live tracking | Map not loading |

### Immediate Actions

```bash
# Step 1: Confirm Google Maps outage
curl -sf "https://maps.googleapis.com/maps/api/geocode/json?address=test&key=$GOOGLE_MAPS_KEY" \
  | jq '.status' || echo "Google Maps API unreachable"

# Step 2: Check GCP status
curl -s https://status.cloud.google.com/incidents.json | \
  jq '.[] | select(.service_name == "Google Maps Platform")'

# Step 3: Enable cached routes and offline mode
kubectl set env deployment/maps-service \
  MAPS_CACHE_MODE=aggressive \
  MAPS_OFFLINE_ENABLED=true \
  -n rideflow

# Step 4: Switch to fallback geocoding (if configured)
kubectl set env deployment/maps-service \
  GEOCODING_PROVIDER=mapbox \
  -n rideflow
```

### Fallback Strategy

```typescript
// maps-service/src/fallback/routing.ts
export async function getRouteWithFallback(
  origin: LatLng,
  destination: LatLng
): Promise<Route> {
  // Try Google Maps first
  try {
    return await googleMapsClient.getRoute(origin, destination);
  } catch (error) {
    metrics.increment('maps_fallback_triggered', { provider: 'google' });

    // Fallback 1: Check route cache
    const cachedRoute = await routeCache.get(origin, destination);
    if (cachedRoute) {
      metrics.increment('maps_cache_hit');
      return { ...cachedRoute, source: 'cache' };
    }

    // Fallback 2: Mapbox
    try {
      return await mapboxClient.getRoute(origin, destination);
    } catch {
      // Fallback 3: Straight-line estimation
      const distance = haversineDistance(origin, destination);
      const estimatedDuration = distance / AVERAGE_SPEED;
      return {
        distance,
        duration: estimatedDuration,
        polyline: null,
        source: 'estimated'
      };
    }
  }
}
```

### User Experience During Outage

```typescript
// Handle degraded maps in mobile app
if (route.source === 'estimated') {
  showBanner({
    message: 'Map data temporarily unavailable. Estimated fare shown.',
    type: 'warning'
  });

  // Hide map, show text-based UI
  setMapVisibility(false);
  showTextDirections(true);
}
```

---

## AWS Outage Procedures

### Detection

```yaml
alerts:
  - name: AWSHealthEvent
    source: aws.health
    severity: critical

  - name: EKSNodeNotReady
    condition: kube_node_status_condition{condition="Ready",status="false"} > 0
    severity: critical

  - name: RDSConnectionFailure
    condition: rds_connections_failed_total > 10 in 1 minute
    severity: critical
```

### Regional Outage Response

```bash
#!/bin/bash
# scripts/aws-regional-failover.sh

AFFECTED_REGION="${1:-us-east-1}"
DR_REGION="${2:-us-west-2}"

echo "AWS Regional Outage Response"
echo "============================"
echo "Affected Region: $AFFECTED_REGION"
echo "DR Region: $DR_REGION"
echo ""

# Step 1: Verify DR region is healthy
echo "Verifying DR region health..."
aws sts get-caller-identity --region "$DR_REGION" || {
  echo "ERROR: DR region also affected"
  exit 1
}

# Step 2: Check EKS cluster in DR
kubectl --context "rideflow-aks-$DR_REGION" get nodes

# Step 3: Initiate traffic failover (see disaster-recovery.md)
echo "Initiating traffic failover..."
./scripts/dr-failover.sh "$DR_REGION"

# Step 4: Scale up DR workloads
kubectl --context "rideflow-aks-$DR_REGION" \
  scale deployment --all -n rideflow --replicas=5

# Step 5: Update status page
./scripts/update-status-page.sh \
  --component="API" \
  --status="degraded_performance" \
  --message="Failover to DR region in progress"
```

### Service-Specific AWS Failures

#### RDS Outage

```bash
# Check RDS status
aws rds describe-db-instances \
  --db-instance-identifier rideflow-db-prod \
  --query 'DBInstances[0].DBInstanceStatus'

# Failover to read replica (if Multi-AZ)
aws rds failover-db-cluster \
  --db-cluster-identifier rideflow-db-cluster

# If complete outage, switch to DR database
# See database-runbook.md for full procedure
```

#### ElastiCache Outage

```bash
# Check Redis status
aws elasticache describe-cache-clusters \
  --cache-cluster-id rideflow-redis \
  --show-cache-node-info

# Enable local caching fallback
kubectl set env deployment/api-gateway \
  REDIS_FALLBACK=local_cache \
  LOCAL_CACHE_SIZE=1000 \
  -n rideflow

# Restart affected services
kubectl rollout restart deployment/api-gateway -n rideflow
```

#### S3 Outage

```bash
# Check S3 status
aws s3 ls s3://rideflow-assets/ --max-items 1

# Enable CDN-only mode (serve from CloudFront cache)
kubectl set env deployment/file-service \
  S3_WRITE_ENABLED=false \
  CDN_FALLBACK=true \
  -n rideflow

# Queue uploads for later
kubectl set env deployment/file-service \
  UPLOAD_QUEUE_MODE=enabled \
  -n rideflow
```

---

## Push Notification Outage (FCM/APNs)

### Detection

```yaml
alerts:
  - name: FCMDeliveryFailure
    condition: fcm_delivery_failures > 100 in 5 minutes
    severity: warning

  - name: APNsConnectionFailed
    condition: apns_connection_errors > 10 in 5 minutes
    severity: warning
```

### Fallback to SMS

```bash
# Enable SMS fallback for critical notifications
kubectl set env deployment/notification-service \
  PUSH_FALLBACK_SMS=true \
  SMS_FALLBACK_CATEGORIES=ride_accepted,ride_started,payment_received \
  -n rideflow

# Check SMS provider status
curl -sf https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID.json \
  -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN" | jq '.status'
```

### Notification Priority During Outage

| Priority | Category | Fallback |
|----------|----------|----------|
| Critical | Ride accepted, Driver arrived | SMS + In-app |
| High | Payment received, Trip started | In-app only |
| Medium | Promotions, Updates | Queue for later |
| Low | Marketing | Drop |

```typescript
// notification-service/src/fallback/handler.ts
async function handlePushFallback(notification: Notification): Promise<void> {
  if (notification.priority === 'critical') {
    // Always send SMS for critical
    await sendSMS(notification.userId, notification.message);
    await createInAppNotification(notification);
  } else if (notification.priority === 'high') {
    // In-app only
    await createInAppNotification(notification);
  } else {
    // Queue for later delivery
    await notificationQueue.add(notification, { delay: 3600000 }); // 1 hour
  }
}
```

---

## Twilio (SMS) Outage Procedures

### Detection

```yaml
alerts:
  - name: TwilioAPIError
    condition: twilio_api_errors > 20 in 5 minutes
    severity: warning

  - name: SMSDeliveryRateLow
    condition: sms_delivery_rate < 0.9 for 15 minutes
    severity: warning
```

### Backup SMS Provider

```bash
# Switch to backup SMS provider (e.g., MessageBird, Vonage)
kubectl set env deployment/notification-service \
  SMS_PROVIDER=messagebird \
  MESSAGEBIRD_API_KEY="$MESSAGEBIRD_KEY" \
  -n rideflow

# Restart service
kubectl rollout restart deployment/notification-service -n rideflow

# Verify new provider
kubectl exec -n rideflow deploy/notification-service -- \
  ./test-sms.sh +1234567890 "Test message"
```

---

## Dependency Health Dashboard

### Prometheus Queries

```promql
# Overall third-party health
sum by (provider) (up{job=~".*-health"})

# Error rate by provider
sum by (provider) (rate(external_api_errors_total[5m])) /
sum by (provider) (rate(external_api_requests_total[5m]))

# Latency by provider
histogram_quantile(0.95, sum by (le, provider) (rate(external_api_duration_bucket[5m])))

# Dependency availability (30 day)
avg_over_time(up{job=~"stripe|google-maps|aws"}[30d]) * 100
```

### Grafana Dashboard

```json
{
  "title": "Third-Party Dependencies",
  "panels": [
    {
      "title": "Provider Status",
      "type": "stat",
      "targets": [{
        "expr": "up{job=~\"stripe-health|google-maps-health|aws-health\"}"
      }],
      "mappings": [
        {"value": 1, "text": "UP", "color": "green"},
        {"value": 0, "text": "DOWN", "color": "red"}
      ]
    },
    {
      "title": "Error Rate by Provider",
      "type": "timeseries",
      "targets": [{
        "expr": "sum by (provider) (rate(external_api_errors_total[5m])) / sum by (provider) (rate(external_api_requests_total[5m])) * 100",
        "legendFormat": "{{provider}}"
      }]
    },
    {
      "title": "P95 Latency by Provider",
      "type": "timeseries",
      "targets": [{
        "expr": "histogram_quantile(0.95, sum by (le, provider) (rate(external_api_duration_bucket[5m])))",
        "legendFormat": "{{provider}}"
      }]
    }
  ]
}
```

---

## Communication Templates

### Internal Notification

```markdown
**DEPENDENCY ALERT: [Provider] Outage**

**Status**: [Confirmed/Investigating]
**Start Time**: [YYYY-MM-DD HH:MM UTC]
**Affected Services**: [List]
**Customer Impact**: [Description]

**Current Actions**:
- [Action 1]
- [Action 2]

**Next Update**: [Time]

cc: @platform-oncall @engineering-leads
```

### Customer Communication

```markdown
**Service Update**

We're currently experiencing [brief description].

**What this means for you**:
- [Impact 1]
- [Impact 2]

**What we're doing**:
- Our team is actively working to resolve this
- We've activated backup systems

**Next update**: We'll provide another update in [30 minutes / 1 hour]

We apologize for any inconvenience.
```

### Post-Incident Summary

```markdown
**Dependency Incident Summary**

**Provider**: [Name]
**Duration**: [Start] - [End] ([Duration])
**Impact**: [Description]

**Timeline**:
- [Time]: Issue detected
- [Time]: Failover activated
- [Time]: Provider confirmed outage
- [Time]: Service restored

**Metrics**:
- Affected requests: [Number]
- Error rate during incident: [%]
- Customer complaints: [Number]

**Follow-up Actions**:
- [ ] Review failover effectiveness
- [ ] Update runbook if needed
- [ ] Consider additional redundancy
```

---

## Regular Testing Schedule

| Test | Frequency | Owner | Procedure |
|------|-----------|-------|-----------|
| Payment failover | Monthly | Platform | Disable Stripe, verify PayPal works |
| Maps fallback | Monthly | Platform | Rate limit Google, verify Mapbox |
| SMS failover | Quarterly | Platform | Block Twilio, verify backup |
| Full dependency chaos | Quarterly | Platform | Random dependency failure |

```bash
# Monthly payment failover test
./scripts/test-payment-failover.sh --provider=stripe --duration=5m

# Maps fallback test
./scripts/test-maps-fallback.sh --block-google --verify-mapbox

# SMS provider switch test
./scripts/test-sms-failover.sh --primary=twilio --backup=messagebird
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-04 | Platform Team | Initial third-party dependency procedures |
