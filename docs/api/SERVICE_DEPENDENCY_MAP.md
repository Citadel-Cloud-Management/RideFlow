# RideFlow Service Dependency Map

**Generated:** January 4, 2026
**Audit Phase:** Phase 0 - Inventory

---

## Overview

This document maps all service dependencies including databases, message queues, caches, external APIs, and inter-service communication patterns.

---

## Service Dependency Diagram

```
                                    ┌─────────────────┐
                                    │   CloudFront    │
                                    │   (CDN/WAF)     │
                                    └────────┬────────┘
                                             │
                                    ┌────────▼────────┐
                                    │   API Gateway   │
                                    │   (Load Balancer)│
                                    └────────┬────────┘
                                             │
        ┌────────────────────────────────────┼────────────────────────────────────┐
        │                                    │                                    │
        ▼                                    ▼                                    ▼
┌───────────────┐                   ┌───────────────┐                   ┌───────────────┐
│  auth-service │                   │  ride-service │                   │ payment-service│
└───────┬───────┘                   └───────┬───────┘                   └───────┬───────┘
        │                                   │                                   │
        ▼                                   ▼                                   ▼
┌───────────────┐                   ┌───────────────┐                   ┌───────────────┐
│  PostgreSQL   │                   │   MongoDB     │                   │  PostgreSQL   │
│    Redis      │                   │  PostgreSQL   │                   │    Redis      │
│    Twilio     │                   │    Redis      │                   │   Stripe      │
│    OAuth      │                   │    Kafka      │                   │   PayPal      │
└───────────────┘                   └───────────────┘                   │  Flutterwave  │
                                                                        │   Paystack    │
                                                                        └───────────────┘
```

---

## Detailed Service Dependencies

### 1. API-GATEWAY

**Purpose:** Request routing, rate limiting, authentication

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Rate limiting, session cache |
| Service | auth-service | Token validation |
| Service | All backend services | Request proxying |

**Outbound Connections:**
```yaml
redis:
  host: ${REDIS_HOST}
  port: 6379
  purpose: Rate limiting storage

services:
  - auth-service:3000
  - user-service:3001
  - driver-service:3002
  - ride-service:3003
  - payment-service:3004
  - notification-service:3005
  - matching-service:3006
  - pricing-service:3007
```

---

### 2. AUTH-SERVICE

**Purpose:** Authentication, authorization, session management

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | User credentials, sessions |
| Cache | Redis | Session storage, OTP cache |
| External API | Twilio | SMS OTP delivery |
| External API | SendGrid | Email delivery |
| External API | Google OAuth | Social login |
| External API | Apple OAuth | Social login |
| External API | Facebook OAuth | Social login |

**Environment Variables:**
```yaml
DATABASE_URL: postgresql://...
REDIS_URL: redis://...
TWILIO_ACCOUNT_SID: ${secret}
TWILIO_AUTH_TOKEN: ${secret}
SENDGRID_API_KEY: ${secret}
GOOGLE_CLIENT_ID: ${secret}
GOOGLE_CLIENT_SECRET: ${secret}
APPLE_CLIENT_ID: ${secret}
APPLE_TEAM_ID: ${secret}
JWT_SECRET: ${secret}
JWT_REFRESH_SECRET: ${secret}
```

**Data Flow:**
```
User → API Gateway → auth-service → PostgreSQL (credentials)
                                  → Redis (sessions)
                                  → Twilio (OTP)
                                  → OAuth providers
```

---

### 3. USER-SERVICE

**Purpose:** User profile management, preferences

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | User data, profiles |
| Cache | Redis | Profile cache |
| Storage | AWS S3 | Avatar images |
| Service | auth-service | Token validation |

**Environment Variables:**
```yaml
DATABASE_URL: postgresql://...
REDIS_URL: redis://...
AWS_S3_BUCKET: rideflow-uploads
AWS_REGION: us-east-1
AWS_ACCESS_KEY_ID: ${secret}
AWS_SECRET_ACCESS_KEY: ${secret}
```

---

### 4. DRIVER-SERVICE

**Purpose:** Driver profiles, status, location tracking

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Driver data, vehicles |
| Cache | Redis | Location cache, status |
| Message Queue | Kafka | Location events |
| Service | auth-service | Token validation |
| Service | matching-service | Driver availability |

**Kafka Topics:**
```yaml
producer:
  - driver-location-updates
  - driver-status-changes
consumer:
  - ride-assignments
```

---

### 5. RIDE-SERVICE

**Purpose:** Ride lifecycle management

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Ride transactions |
| Database | MongoDB | Ride history, analytics |
| Cache | Redis | Active ride state |
| Message Queue | Kafka | Ride events |
| Real-time | Socket.io | Live updates |
| Service | driver-service | Driver info |
| Service | payment-service | Payment processing |
| Service | pricing-service | Fare calculation |
| Service | matching-service | Driver matching |

**Kafka Topics:**
```yaml
producer:
  - ride-requests
  - ride-completed
  - ride-cancelled
consumer:
  - driver-accepted
  - payment-confirmed
```

---

### 6. PAYMENT-SERVICE

**Purpose:** Payment processing, subscriptions, wallet

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Transactions, wallet |
| Cache | Redis | Idempotency keys |
| Message Queue | Kafka | Payment events |
| External API | Stripe | Card payments (Global) |
| External API | PayPal | PayPal payments |
| External API | Flutterwave | Africa payments |
| External API | Paystack | Nigeria/Ghana payments |
| External API | Braintree | Additional gateway |
| External API | Apple IAP | iOS subscriptions |
| External API | Google Play | Android subscriptions |

**Webhook Endpoints:**
```yaml
webhooks:
  stripe: /api/webhooks/stripe
  paypal: /api/webhooks/paypal
  flutterwave: /api/webhooks/flutterwave
  paystack: /api/webhooks/paystack
  apple: /api/webhooks/apple
  google: /api/webhooks/google
```

**Environment Variables:**
```yaml
STRIPE_SECRET_KEY: ${secret}
STRIPE_WEBHOOK_SECRET: ${secret}
PAYPAL_CLIENT_ID: ${secret}
PAYPAL_CLIENT_SECRET: ${secret}
FLUTTERWAVE_SECRET_KEY: ${secret}
FLUTTERWAVE_ENCRYPTION_KEY: ${secret}
PAYSTACK_SECRET_KEY: ${secret}
BRAINTREE_MERCHANT_ID: ${secret}
```

---

### 7. NOTIFICATION-SERVICE

**Purpose:** Multi-channel notifications

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Notification queue |
| Message Queue | Kafka | Event consumption |
| External API | Firebase FCM | Push notifications |
| External API | Twilio | SMS notifications |
| External API | Nodemailer/SES | Email notifications |

**Kafka Topics:**
```yaml
consumer:
  - ride-events
  - payment-events
  - driver-events
  - user-events
```

---

### 8. MATCHING-SERVICE

**Purpose:** Real-time driver-rider matching

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Driver locations, availability |
| Message Queue | Kafka | Location updates, ride requests |
| Library | geolib | Geospatial calculations |

**Kafka Topics:**
```yaml
consumer:
  - driver-location-updates
  - ride-requests
producer:
  - driver-matched
  - no-driver-found
```

---

### 9. PRICING-SERVICE

**Purpose:** Dynamic pricing, surge calculation

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Price cache, surge data |
| Message Queue | Kafka | Demand signals |
| Library | geolib | Distance calculations |

**Kafka Topics:**
```yaml
consumer:
  - demand-updates
  - ride-requests
producer:
  - price-calculated
```

---

### 10. MAPS-SERVICE

**Purpose:** Geocoding, routing, distance matrix

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Route cache |
| External API | Google Maps | Primary provider |
| External API | Mapbox | Alternative provider |
| External API | HERE Maps | Backup provider |
| External API | OpenStreetMap | Free fallback |

**Environment Variables:**
```yaml
GOOGLE_MAPS_API_KEY: ${secret}
MAPBOX_ACCESS_TOKEN: ${secret}
HERE_API_KEY: ${secret}
```

---

### 11. SAFETY-SERVICE

**Purpose:** Emergency features, incident reporting

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Incident records |
| Cache | Redis | Active emergencies |
| Message Queue | Kafka | Safety events |
| External API | Twilio | Emergency SMS/calls |
| Library | geolib | Geofencing |

---

### 12. LOYALTY-SERVICE

**Purpose:** Points, tiers, rewards

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Points balance |
| Message Queue | Kafka | Activity events |
| Scheduler | Cron | Tier calculations |

---

### 13. SUBSCRIPTION-SERVICE

**Purpose:** Rider/Driver subscriptions

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Subscription cache |
| Message Queue | Kafka | Subscription events |
| External API | Stripe | Billing |

---

### 14. DRIVER-FINANCE-SERVICE

**Purpose:** Driver earnings, payouts

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Financial records |
| Cache | Redis | Balance cache |
| Message Queue | Kafka | Earning events |

---

### 15. SUSTAINABILITY-SERVICE

**Purpose:** EV support, carbon tracking

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Carbon records |
| Cache | Redis | EV station cache |
| External API | Charging networks | Station data |

---

### 16. POOLING-SERVICE

**Purpose:** Ride sharing/pooling

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Pool data |
| Cache | Redis | Active pools |
| Message Queue | Kafka | Pool events |
| Library | geolib | Route optimization |

---

### 17. NEGOTIATION-SERVICE

**Purpose:** Fare bidding (inDrive-style)

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Active negotiations |
| Real-time | Socket.io | Bid updates |
| Message Queue | Kafka | Negotiation events |

---

### 18. ANALYTICS-SERVICE

**Purpose:** Data aggregation, reporting

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Database | PostgreSQL | Aggregated data |
| Cache | Redis | Dashboard cache |
| Message Queue | Kafka | Event ingestion |

---

### 19. ADMIN-SERVICE

**Purpose:** Platform administration

| Dependency Type | Dependency | Purpose |
|-----------------|------------|---------|
| Cache | Redis | Admin session |
| Service | All services | Data aggregation |

---

## AWS Infrastructure Dependencies

### Compute
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| EKS Cluster | All services | Container orchestration |
| Lambda | Async processing | Serverless functions |

### Networking
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| API Gateway | api-gateway | HTTP/WebSocket routing |
| ALB | All services | Load balancing |
| CloudFront | web-app | CDN, WAF |
| VPC | All | Network isolation |

### Data
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| RDS PostgreSQL | auth, user, driver, ride, payment, safety, finance, sustainability, pooling, analytics | Primary database |
| DocumentDB | ride-service | Document storage |
| ElastiCache Redis | All services | Caching, sessions |
| S3 | user-service, admin | File storage |

### Messaging
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| MSK (Kafka) | driver, ride, payment, notification, matching, pricing, safety, loyalty, subscription, finance, pooling, negotiation, analytics | Event streaming |
| SQS | Async jobs | Job queues |
| SNS | Notifications | Pub/sub |
| EventBridge | Scheduled tasks | Event routing |

### Security
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| Secrets Manager | All services | Secret storage |
| KMS | All services | Encryption keys |
| Cognito | auth-service | User pool (optional) |
| WAF | API Gateway, CloudFront | Web firewall |

### Observability
| Resource | Services Using | Purpose |
|----------|---------------|---------|
| CloudWatch Logs | All services | Logging |
| CloudWatch Metrics | All services | Metrics |
| X-Ray | All services | Tracing |
| CloudWatch Alarms | All services | Alerting |

---

## External API Dependencies Summary

| Provider | Services | Purpose | Criticality |
|----------|----------|---------|-------------|
| Twilio | auth, notification, safety | SMS/Voice | High |
| SendGrid | auth, notification | Email | High |
| Firebase FCM | notification | Push notifications | High |
| Stripe | payment, subscription | Payments (Global) | Critical |
| PayPal | payment | Payments | High |
| Flutterwave | payment | Payments (Africa) | High |
| Paystack | payment | Payments (Nigeria) | High |
| Google Maps | maps | Geocoding/Routing | Critical |
| Mapbox | maps | Maps (backup) | Medium |
| Google OAuth | auth | Social login | Medium |
| Apple OAuth | auth | Social login | Medium |
| Facebook OAuth | auth | Social login | Medium |

---

## Inter-Service Communication

### Synchronous (HTTP/gRPC)
```
api-gateway → auth-service (token validation)
ride-service → payment-service (charge rider)
ride-service → pricing-service (calculate fare)
ride-service → driver-service (driver info)
admin-service → all services (data aggregation)
```

### Asynchronous (Kafka)
```
driver-service → matching-service (location updates)
ride-service → notification-service (ride events)
payment-service → notification-service (payment events)
ride-service → analytics-service (ride metrics)
payment-service → driver-finance-service (earnings)
```

### Real-time (WebSocket/Socket.io)
```
api-gateway ↔ ride-service (ride updates)
api-gateway ↔ negotiation-service (bid updates)
api-gateway ↔ matching-service (driver location)
```

---

## Database Schema Locations

| Service | Schema Location |
|---------|-----------------|
| auth-service | `rideflow/backend/services/auth-service/prisma/schema.prisma` |
| user-service | `rideflow/backend/services/user-service/prisma/schema.prisma` |
| driver-service | `rideflow/backend/services/driver-service/prisma/schema.prisma` |
| ride-service | `rideflow/backend/services/ride-service/prisma/schema.prisma` |
| payment-service | `rideflow/backend/services/payment-service/prisma/schema.prisma` |
| safety-service | `rideflow/backend/services/safety-service/prisma/schema.prisma` |
| driver-finance-service | `rideflow/backend/services/driver-finance-service/prisma/schema.prisma` |
| sustainability-service | `rideflow/backend/services/sustainability-service/prisma/schema.prisma` |
| pooling-service | `rideflow/backend/services/pooling-service/prisma/schema.prisma` |
| analytics-service | `rideflow/backend/services/analytics-service/prisma/schema.prisma` |

---

## Critical Path Dependencies

### Ride Flow (Critical Path)
```
1. auth-service (authentication)
2. ride-service (ride creation)
3. pricing-service (fare calculation)
4. matching-service (driver matching)
5. driver-service (driver assignment)
6. payment-service (payment capture)
7. notification-service (updates)
```

### Payment Flow (Critical Path)
```
1. auth-service (authentication)
2. payment-service (payment initiation)
3. External gateway (Stripe/PayPal/etc.)
4. Webhook handler (confirmation)
5. notification-service (receipt)
```

---

*Document generated as part of RideFlow SaaS Audit - Phase 0*
