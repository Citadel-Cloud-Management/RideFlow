# RideFlow Service Dependencies

## Overview

This document describes the interactions and dependencies between RideFlow microservices. Understanding these relationships is crucial for debugging, deployment planning, and system maintenance.

## Service Dependency Matrix

```mermaid
graph TB
    subgraph "Entry Point"
        AG[API Gateway<br/>:3000]
    end

    subgraph "Authentication & Users"
        AS[Auth Service<br/>:3001]
        US[User Service<br/>:3002]
        DS[Driver Service<br/>:3003]
    end

    subgraph "Ride Lifecycle"
        RS[Ride Service<br/>:3010]
        MS[Matching Service<br/>:3007]
        PRS[Pricing Service<br/>:3005]
        MPS[Maps Service<br/>:3013]
    end

    subgraph "Payments & Finance"
        PS[Payment Service<br/>:3006]
        DFS[Driver Finance<br/>:3018]
        SBS[Subscription<br/>:3008]
    end

    subgraph "Engagement"
        LS[Loyalty Service<br/>:3012]
        NGS[Negotiation<br/>:3009]
        PLS[Pooling Service<br/>:3017]
    end

    subgraph "Platform Services"
        NS[Notification<br/>:3004]
        SS[Safety Service<br/>:3014]
        AIS[AI Service<br/>:3015]
        ADS[Admin Service<br/>:3016]
        SUS[Sustainability<br/>:3019]
        ANS[Analytics<br/>:8000]
    end

    AG --> AS
    AG --> US & DS & RS & PS & LS & SS & SBS & NGS & PLS & ADS & AIS & MPS

    RS --> MS & PRS & PS & NS & MPS
    MS --> DS & MPS
    PS --> NS & DFS
    DS --> NS & MS
    LS --> PS
    SS --> NS
    SBS --> PS
    AIS --> RS & MS & PRS
    SUS --> RS
    ANS --> RS & PS & DS
```

## Detailed Service Dependencies

### API Gateway (Port 3000)

**Role**: Central entry point for all client requests

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| Auth Service | Token validation, user authentication | HTTP/REST |
| All Services | Request routing | HTTP/REST |
| Redis | Rate limiting, caching | TCP |

**Inbound Dependencies**:
- All client applications (Mobile, Web)

---

### Auth Service (Port 3001)

**Role**: Authentication, authorization, and identity management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | User credentials storage | TCP |
| Redis | Session management, OTP storage | TCP |
| Kafka | Auth events publishing | TCP |
| Notification Service | OTP delivery | HTTP/REST |

**Inbound Dependencies**:
- API Gateway (token validation)
- All services (token verification)

**External Dependencies**:
- Google OAuth
- Apple Sign In
- Facebook OAuth
- Twilio (SMS OTP)

---

### User Service (Port 3002)

**Role**: User profile and preference management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | User data storage | TCP |
| Redis | Profile caching | TCP |
| AWS S3 / Local Storage | Profile images | HTTP/S3 API |

**Inbound Dependencies**:
- API Gateway
- Ride Service (rider information)
- Notification Service (user contacts)

---

### Driver Service (Port 3003)

**Role**: Driver profile, documents, and status management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Driver data storage | TCP |
| Redis | Driver location caching | TCP |
| Kafka | Driver status events | TCP |
| Matching Service | Driver availability | HTTP/REST |
| Notification Service | Driver alerts | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Matching Service (driver queries)
- Ride Service (driver assignment)
- Admin Service (verification)

---

### Notification Service (Port 3004)

**Role**: Multi-channel notification delivery

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| Redis | Message queuing | TCP |
| Kafka | Event consumption | TCP |
| Firebase | Push notifications | HTTP |
| Twilio | SMS delivery | HTTP |
| SendGrid/SMTP | Email delivery | HTTP/SMTP |

**Inbound Dependencies**:
- Auth Service (OTP delivery)
- Ride Service (ride updates)
- Payment Service (payment confirmations)
- Safety Service (emergency alerts)
- Matching Service (ride requests)

---

### Pricing Service (Port 3005)

**Role**: Dynamic pricing and fare calculation

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| Redis | Price caching, surge data | TCP |
| Kafka | Pricing events | TCP |
| Maps Service | Distance/duration | HTTP/REST |

**Inbound Dependencies**:
- API Gateway (fare estimates)
- Ride Service (fare calculation)
- Negotiation Service (base pricing)
- AI Service (demand prediction)

---

### Payment Service (Port 3006)

**Role**: Payment processing and transaction management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Transaction records | TCP |
| Redis | Payment session cache | TCP |
| Kafka | Payment events | TCP |
| Notification Service | Payment confirmations | HTTP/REST |
| Driver Finance Service | Driver payouts | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (ride payments)
- Subscription Service (subscription payments)
- Loyalty Service (points redemption)

**External Dependencies**:
- Paystack (Payment gateway)
- Flutterwave (Payment gateway)
- Stripe (Subscriptions)

---

### Matching Service (Port 3007)

**Role**: Driver-rider matching algorithm

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| Redis | Driver locations, matching state | TCP |
| Kafka | Matching events | TCP |
| Driver Service | Driver availability | HTTP/REST |
| Maps Service | Distance calculation | HTTP/REST |

**Inbound Dependencies**:
- Ride Service (find drivers)
- Pooling Service (pool matching)
- AI Service (optimization)

---

### Subscription Service (Port 3008)

**Role**: Subscription plans and billing

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Subscription records | TCP |
| Redis | Subscription caching | TCP |
| Kafka | Subscription events | TCP |
| Payment Service | Billing | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (subscription benefits)
- Pricing Service (discount application)

**External Dependencies**:
- Stripe (Subscription billing)

---

### Negotiation Service (Port 3009)

**Role**: Fare negotiation between riders and drivers

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Negotiation records | TCP |
| Redis | Active negotiations | TCP |
| Notification Service | Negotiation updates | HTTP/REST |
| Pricing Service | Base fare reference | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (negotiated fares)

---

### Ride Service (Port 3010)

**Role**: Core ride lifecycle management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Ride records | TCP |
| MongoDB | Location tracking | TCP |
| Redis | Ride state caching | TCP |
| Kafka | Ride events | TCP |
| Matching Service | Driver matching | HTTP/REST |
| Pricing Service | Fare calculation | HTTP/REST |
| Payment Service | Payment processing | HTTP/REST |
| Notification Service | Status updates | HTTP/REST |
| Maps Service | Route information | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Loyalty Service (ride completion rewards)
- Safety Service (ride monitoring)
- Analytics Service (ride metrics)
- Sustainability Service (carbon tracking)

---

### Loyalty Service (Port 3012)

**Role**: Loyalty program, points, and rewards

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Points records | TCP |
| Redis | Points caching | TCP |
| Kafka | Loyalty events | TCP |
| Payment Service | Points redemption | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (point awards)
- Payment Service (reward application)

---

### Maps Service (Port 3013)

**Role**: Geocoding, routing, and location services

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| Redis | Geocode/route caching | TCP |

**Inbound Dependencies**:
- API Gateway
- Ride Service (routes)
- Matching Service (distances)
- Pricing Service (distance calculation)

**External Dependencies**:
- Google Maps API
- Mapbox API

---

### Safety Service (Port 3014)

**Role**: Safety features and emergency response

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Safety records | TCP |
| Redis | Emergency state | TCP |
| Kafka | Safety events | TCP |
| Notification Service | Emergency alerts | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (ride monitoring)
- Admin Service (safety reports)

**External Dependencies**:
- Checkr (Background checks)

---

### AI Service (Port 3015)

**Role**: Machine learning predictions and optimization

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Model data | TCP |
| Redis | Prediction caching | TCP |
| Kafka | Event consumption | TCP |
| Ride Service | Historical data | HTTP/REST |
| Matching Service | Optimization input | HTTP/REST |
| Pricing Service | Demand data | HTTP/REST |

**Inbound Dependencies**:
- Admin Service (AI insights)
- Pricing Service (surge prediction)
- Matching Service (optimization)

---

### Admin Service (Port 3016)

**Role**: Administrative operations and platform management

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Admin records | TCP |
| Redis | Admin session | TCP |
| Kafka | Admin events | TCP |
| All Services | Management APIs | HTTP/REST |

**Inbound Dependencies**:
- Admin Dashboard (Web)

---

### Pooling Service (Port 3017)

**Role**: Ride pooling and shared rides

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Pool records | TCP |
| Redis | Active pools | TCP |
| Matching Service | Pool matching | HTTP/REST |
| Maps Service | Route optimization | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Ride Service (pool rides)

---

### Driver Finance Service (Port 3018)

**Role**: Driver earnings and payouts

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Finance records | TCP |
| Redis | Earnings caching | TCP |
| Kafka | Finance events | TCP |

**Inbound Dependencies**:
- Payment Service (ride payments)
- Admin Service (payout management)

**External Dependencies**:
- Stripe (Payouts)
- Bank APIs

---

### Sustainability Service (Port 3019)

**Role**: Carbon tracking and green initiatives

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Carbon records | TCP |
| Redis | Metrics caching | TCP |
| Kafka | Sustainability events | TCP |
| Ride Service | Ride data | HTTP/REST |

**Inbound Dependencies**:
- API Gateway
- Loyalty Service (eco rewards)

---

### Analytics Service (Port 8000)

**Role**: Real-time analytics and reporting

**Outbound Dependencies**:
| Service | Purpose | Communication |
|---------|---------|---------------|
| PostgreSQL | Analytics data | TCP |
| Redis | Real-time metrics | TCP |
| Kafka | Event consumption | TCP |

**Inbound Dependencies**:
- Admin Service (dashboards)
- All services (metrics collection)

---

## Infrastructure Dependencies

### Shared Infrastructure Components

```mermaid
graph LR
    subgraph "All Services Depend On"
        PG[(PostgreSQL)]
        RD[(Redis)]
        KF[Kafka]
    end

    subgraph "Security"
        KV[Key Vault]
    end

    subgraph "Monitoring"
        LA[Log Analytics]
        AI[App Insights]
    end

    Services --> PG & RD & KF
    Services --> KV
    Services --> LA & AI
```

### Database Dependencies by Service

| Service | PostgreSQL | MongoDB | Redis |
|---------|------------|---------|-------|
| Auth Service | Yes | No | Yes |
| User Service | Yes | No | Yes |
| Driver Service | Yes | No | Yes |
| Ride Service | Yes | Yes | Yes |
| Payment Service | Yes | No | Yes |
| Matching Service | No | No | Yes |
| Pricing Service | No | No | Yes |
| Notification Service | No | No | Yes |
| Others | Yes | No | Yes |

## Service Communication Patterns

### Synchronous (HTTP/REST)
- Service-to-service API calls
- Critical path operations
- Request-response patterns

### Asynchronous (Kafka)
- Event broadcasting
- Non-blocking operations
- Event sourcing patterns

### Real-time (WebSocket/SignalR)
- Location updates
- Ride status changes
- Chat messages

## Failure Impact Analysis

### Critical Services (High Impact)
1. **API Gateway** - Total platform outage
2. **Auth Service** - No new logins, degraded auth
3. **Ride Service** - No new rides, active rides continue
4. **Payment Service** - Payment failures, manual reconciliation

### High Priority Services
1. **Matching Service** - No driver matching
2. **Notification Service** - Delayed notifications
3. **Driver Service** - Driver status issues

### Medium Priority Services
1. **Pricing Service** - Fallback to static pricing
2. **Maps Service** - Fallback to cached routes
3. **Loyalty Service** - Points accumulate, process later

### Lower Priority Services
1. **Analytics Service** - Delayed metrics
2. **Sustainability Service** - Delayed carbon tracking
3. **AI Service** - Fallback to basic algorithms

## Deployment Order

When deploying the entire platform, follow this order:

1. **Infrastructure Layer**
   - PostgreSQL
   - MongoDB
   - Redis
   - Kafka

2. **Core Services**
   - Auth Service
   - User Service
   - Driver Service

3. **Business Services**
   - Pricing Service
   - Maps Service
   - Matching Service
   - Notification Service

4. **Transaction Services**
   - Payment Service
   - Ride Service
   - Subscription Service

5. **Value-Add Services**
   - Loyalty Service
   - Safety Service
   - Negotiation Service
   - Pooling Service
   - AI Service
   - Sustainability Service
   - Driver Finance Service

6. **Platform Services**
   - Admin Service
   - Analytics Service

7. **Entry Point**
   - API Gateway

## Related Documentation

- [Architecture Overview](./ARCHITECTURE.md)
- [Data Flow](./DATA_FLOW.md)
- [Troubleshooting Guide](../guides/TROUBLESHOOTING.md)
