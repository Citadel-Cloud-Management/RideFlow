# RideFlow Data Flow Documentation

## Overview

This document describes the data flow patterns within the RideFlow platform, including request flows, event flows, and data synchronization patterns.

## Core Data Flows

### 1. User Authentication Flow

```mermaid
sequenceDiagram
    participant C as Client App
    participant AG as API Gateway
    participant AS as Auth Service
    participant RD as Redis
    participant PG as PostgreSQL
    participant NS as Notification Service
    participant TW as Twilio

    C->>AG: POST /auth/login {phone}
    AG->>AS: Forward request
    AS->>PG: Check user exists
    PG-->>AS: User data
    AS->>AS: Generate OTP
    AS->>RD: Store OTP (TTL: 5min)
    AS->>NS: Send OTP request
    NS->>TW: SMS delivery
    TW-->>C: SMS with OTP

    C->>AG: POST /auth/verify {phone, otp}
    AG->>AS: Verify OTP
    AS->>RD: Get stored OTP
    RD-->>AS: OTP value
    AS->>AS: Validate OTP
    AS->>AS: Generate JWT tokens
    AS->>RD: Store refresh token
    AS-->>AG: {accessToken, refreshToken}
    AG-->>C: Authentication success
```

### 2. Ride Request Flow

```mermaid
sequenceDiagram
    participant R as Rider App
    participant AG as API Gateway
    participant RS as Ride Service
    participant PRS as Pricing Service
    participant MPS as Maps Service
    participant MS as Matching Service
    participant DS as Driver Service
    participant NS as Notification Service
    participant D as Driver App

    R->>AG: POST /rides/estimate
    AG->>PRS: Get fare estimate
    PRS->>MPS: Get distance/duration
    MPS-->>PRS: Route info
    PRS-->>AG: Fare estimate
    AG-->>R: Show estimate

    R->>AG: POST /rides/request
    AG->>RS: Create ride request
    RS->>PG: Save ride (PENDING)
    RS->>MS: Find drivers
    MS->>DS: Get available drivers
    DS->>RD: Query driver locations
    RD-->>DS: Driver locations
    DS-->>MS: Available drivers
    MS->>MS: Run matching algorithm
    MS-->>RS: Matched drivers

    loop For each matched driver
        RS->>NS: Notify driver
        NS->>D: Push notification
        NS->>D: WebSocket event
    end

    D->>AG: POST /rides/{id}/accept
    AG->>RS: Accept ride
    RS->>PG: Update ride (ACCEPTED)
    RS->>KF: Publish ride.accepted
    RS->>NS: Notify rider
    NS->>R: Push + WebSocket
    AG-->>D: Acceptance confirmed
```

### 3. Active Ride Tracking Flow

```mermaid
sequenceDiagram
    participant D as Driver App
    participant WS as WebSocket/SignalR
    participant RS as Ride Service
    participant MG as MongoDB
    participant RD as Redis
    participant KF as Kafka
    participant R as Rider App

    loop Every 3-5 seconds
        D->>WS: location.update {lat, lng}
        WS->>RS: Forward location
        RS->>MG: Store location point
        RS->>RD: Update current location
        RS->>KF: Publish location.updated
        WS->>R: Broadcast location
    end

    D->>WS: ride.status {ARRIVED_PICKUP}
    WS->>RS: Update status
    RS->>PG: Update ride status
    RS->>KF: Publish ride.status.changed
    WS->>R: Status update

    D->>WS: ride.status {TRIP_STARTED}
    WS->>RS: Start trip
    RS->>PG: Update + start time
    RS->>KF: Publish ride.started
    WS->>R: Trip started

    D->>WS: ride.status {COMPLETED}
    WS->>RS: Complete ride
    RS->>MG: Finalize route
    RS->>PRS: Calculate final fare
    RS->>PG: Update ride
    RS->>KF: Publish ride.completed
    WS->>R: Trip completed
```

### 4. Payment Processing Flow

```mermaid
sequenceDiagram
    participant R as Rider App
    participant AG as API Gateway
    participant RS as Ride Service
    participant PS as Payment Service
    participant PG as PostgreSQL
    participant KF as Kafka
    participant PAY as Paystack/Stripe
    participant NS as Notification Service
    participant DFS as Driver Finance

    RS->>KF: ride.completed
    KF->>PS: Consume event

    PS->>PG: Get rider payment method
    PS->>PAY: Charge card
    PAY-->>PS: Payment result

    alt Payment Success
        PS->>PG: Record transaction
        PS->>KF: payment.success
        PS->>NS: Payment confirmation
        NS->>R: Receipt notification
        PS->>DFS: Record driver earning
        DFS->>PG: Update driver balance
    else Payment Failed
        PS->>PG: Record failed attempt
        PS->>KF: payment.failed
        PS->>NS: Payment failure alert
        NS->>R: Retry payment prompt
    end
```

### 5. Driver Matching Algorithm Flow

```mermaid
sequenceDiagram
    participant RS as Ride Service
    participant MS as Matching Service
    participant RD as Redis
    participant DS as Driver Service
    participant MPS as Maps Service
    participant AIS as AI Service

    RS->>MS: Find drivers {pickup, rideType}
    MS->>RD: Get drivers in radius
    RD-->>MS: Driver locations (GeoSet)

    loop For each nearby driver
        MS->>DS: Get driver status
        DS-->>MS: Status + rating
        MS->>MPS: Calculate ETA
        MPS-->>MS: Distance + duration
    end

    MS->>AIS: Get demand prediction
    AIS-->>MS: Surge factor

    MS->>MS: Score drivers
    Note over MS: Score = (1/ETA) * rating * availability

    MS->>MS: Sort by score
    MS-->>RS: Top N drivers
```

### 6. Surge Pricing Flow

```mermaid
flowchart TB
    subgraph "Data Collection"
        A[Active Ride Requests] --> D[Demand Calculator]
        B[Available Drivers] --> S[Supply Calculator]
        C[Historical Patterns] --> P[Pattern Analyzer]
    end

    subgraph "Surge Calculation"
        D --> R[Demand/Supply Ratio]
        S --> R
        P --> M[ML Prediction]
        R --> SC[Surge Calculator]
        M --> SC
    end

    subgraph "Price Application"
        SC --> |surge_multiplier| PR[Pricing Service]
        PR --> |base_fare * surge| FP[Final Price]
    end

    subgraph "Monitoring"
        SC --> |surge.updated| KF[Kafka]
        KF --> AD[Admin Dashboard]
        KF --> AN[Analytics]
    end
```

### 7. Loyalty Points Flow

```mermaid
sequenceDiagram
    participant KF as Kafka
    participant LS as Loyalty Service
    participant PG as PostgreSQL
    participant RD as Redis
    participant NS as Notification Service
    participant R as Rider App

    KF->>LS: ride.completed {riderId, fare}
    LS->>PG: Get rider tier
    LS->>LS: Calculate points
    Note over LS: points = fare * pointsPerDollar * tierMultiplier

    LS->>PG: Add points to balance
    LS->>PG: Check tier upgrade

    alt Tier Upgrade
        LS->>PG: Update tier
        LS->>KF: tier.upgraded
        LS->>NS: Tier upgrade notification
        NS->>R: Congratulations message
    end

    LS->>RD: Update cached points
    LS->>KF: points.earned
```

### 8. Real-time Location Broadcast

```mermaid
flowchart LR
    subgraph "Driver"
        D[Driver App] -->|GPS| WS1[WebSocket]
    end

    subgraph "Server"
        WS1 --> RS[Ride Service]
        RS --> RD[(Redis)]
        RS --> MG[(MongoDB)]
        RS --> SR[SignalR Hub]
    end

    subgraph "Subscribers"
        SR --> WS2[Rider WebSocket]
        SR --> WS3[Admin WebSocket]
        SR --> WS4[Safety Monitor]
    end

    subgraph "Clients"
        WS2 --> R[Rider App]
        WS3 --> A[Admin Dashboard]
        WS4 --> SS[Safety Service]
    end
```

### 9. Emergency SOS Flow

```mermaid
sequenceDiagram
    participant C as Client App
    participant WS as WebSocket
    participant SS as Safety Service
    participant RS as Ride Service
    participant NS as Notification Service
    participant PG as PostgreSQL
    participant AD as Admin Dashboard

    C->>WS: SOS triggered
    WS->>SS: Emergency alert
    SS->>PG: Get ride details
    SS->>PG: Get emergency contacts
    SS->>RS: Get current location
    RS-->>SS: Live location

    par Parallel Notifications
        SS->>NS: Alert emergency contacts
        SS->>NS: Alert safety team
        SS->>AD: Real-time alert
    end

    SS->>PG: Log incident
    SS->>SS: Start recording

    loop Until resolved
        SS->>RS: Track location
        RS-->>SS: Location updates
        SS->>PG: Log location
        SS->>AD: Update dashboard
    end
```

### 10. Subscription Billing Flow

```mermaid
sequenceDiagram
    participant SC as Scheduler
    participant SBS as Subscription Service
    participant PS as Payment Service
    participant STR as Stripe
    participant PG as PostgreSQL
    participant NS as Notification Service
    participant U as User

    SC->>SBS: Daily billing check
    SBS->>PG: Get due subscriptions

    loop For each due subscription
        SBS->>PS: Process payment
        PS->>STR: Charge subscription
        STR-->>PS: Result

        alt Success
            PS->>PG: Record payment
            SBS->>PG: Extend subscription
            SBS->>NS: Renewal confirmation
            NS->>U: Email receipt
        else Failed
            PS->>PG: Record failure
            SBS->>PG: Mark for retry
            SBS->>NS: Payment failed
            NS->>U: Update payment prompt
        end
    end
```

## Event-Driven Data Flows

### Kafka Topics and Consumers

```mermaid
flowchart TB
    subgraph "Producers"
        RS[Ride Service]
        PS[Payment Service]
        AS[Auth Service]
        DS[Driver Service]
    end

    subgraph "Kafka Topics"
        RT[ride.events]
        PT[payment.events]
        AT[auth.events]
        DT[driver.events]
        LT[location.events]
    end

    subgraph "Consumers"
        NS[Notification Service]
        LS[Loyalty Service]
        ANS[Analytics Service]
        AIS[AI Service]
        SUS[Sustainability Service]
    end

    RS --> RT & LT
    PS --> PT
    AS --> AT
    DS --> DT

    RT --> NS & LS & ANS & AIS & SUS
    PT --> NS & LS & ANS & DFS
    AT --> ANS
    DT --> MS & ANS
    LT --> SS & ANS
```

### Event Types and Payloads

| Event | Topic | Payload |
|-------|-------|---------|
| `ride.requested` | ride.events | `{rideId, riderId, pickup, dropoff, timestamp}` |
| `ride.accepted` | ride.events | `{rideId, driverId, eta, timestamp}` |
| `ride.started` | ride.events | `{rideId, startTime, startLocation}` |
| `ride.completed` | ride.events | `{rideId, endTime, distance, duration, fare}` |
| `ride.cancelled` | ride.events | `{rideId, cancelledBy, reason, fee}` |
| `payment.success` | payment.events | `{paymentId, rideId, amount, method}` |
| `payment.failed` | payment.events | `{paymentId, rideId, error, retryable}` |
| `driver.online` | driver.events | `{driverId, location, vehicleType}` |
| `driver.offline` | driver.events | `{driverId, timestamp}` |
| `location.updated` | location.events | `{rideId, driverId, lat, lng, timestamp}` |

## Data Storage Patterns

### PostgreSQL Data Distribution

```mermaid
graph TB
    subgraph "Auth Domain"
        U[users]
        C[credentials]
        S[sessions]
        O[oauth_accounts]
    end

    subgraph "Ride Domain"
        R[rides]
        RH[ride_history]
        RT[ride_routes]
    end

    subgraph "Payment Domain"
        P[payments]
        T[transactions]
        PM[payment_methods]
        RF[refunds]
    end

    subgraph "Driver Domain"
        D[drivers]
        V[vehicles]
        DC[documents]
        DE[driver_earnings]
    end

    subgraph "Engagement Domain"
        L[loyalty_points]
        LT[loyalty_tiers]
        SB[subscriptions]
        PR[promos]
    end
```

### Redis Data Structures

| Key Pattern | Type | Purpose | TTL |
|-------------|------|---------|-----|
| `session:{userId}` | Hash | User session data | 24h |
| `otp:{phone}` | String | OTP codes | 5m |
| `driver:location:{driverId}` | GeoHash | Driver coordinates | - |
| `ride:state:{rideId}` | Hash | Active ride state | 1h |
| `rate_limit:{ip}` | Counter | API rate limiting | 1m |
| `cache:user:{userId}` | Hash | User profile cache | 1h |
| `cache:pricing:{zone}` | Hash | Pricing cache | 5m |
| `surge:{zone}` | String | Surge multiplier | 1m |

### MongoDB Collections

| Collection | Purpose | Indexes |
|------------|---------|---------|
| `ride_locations` | GPS tracking points | `rideId`, `timestamp`, `2dsphere` |
| `ride_routes` | Complete ride routes | `rideId`, `driverId` |
| `driver_tracks` | Driver movement history | `driverId`, `timestamp` |
| `heat_maps` | Demand visualization | `zone`, `timestamp` |

## Data Synchronization

### Cross-Service Data Consistency

```mermaid
flowchart LR
    subgraph "Write Path"
        W[Write Request] --> S[Service]
        S --> DB[(Database)]
        S --> E[Event Published]
    end

    subgraph "Event Bus"
        E --> KF[Kafka]
    end

    subgraph "Read Path"
        KF --> C1[Consumer 1]
        KF --> C2[Consumer 2]
        C1 --> CC1[(Cache/View)]
        C2 --> CC2[(Cache/View)]
    end
```

### Eventual Consistency Pattern

1. **Primary Write**: Service writes to its database
2. **Event Publish**: Service publishes event to Kafka
3. **Event Consume**: Dependent services consume event
4. **Local Update**: Services update their local caches/views
5. **Retry Mechanism**: Failed updates are retried with exponential backoff

## API Data Flow

### Request/Response Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant FD as Front Door
    participant AG as API Gateway
    participant S as Service
    participant DB as Database

    C->>FD: HTTPS Request
    FD->>FD: WAF Check
    FD->>AG: Forward Request
    AG->>AG: Rate Limit Check
    AG->>AG: Auth Validation
    AG->>S: Route to Service
    S->>DB: Query/Write
    DB-->>S: Result
    S-->>AG: Response
    AG-->>FD: Response
    FD-->>C: HTTPS Response
```

## Related Documentation

- [Architecture Overview](./ARCHITECTURE.md)
- [Service Dependencies](./SERVICE_DEPENDENCIES.md)
- [Environment Variables](../guides/ENVIRONMENT_VARIABLES.md)
