# ADR 003: Event-Driven Communication

## Status

Accepted

## Date

2024-01-15

## Context

With a microservices architecture (see [ADR 001](./001-microservices-architecture.md)), services need to communicate. We must decide on the communication patterns:

1. **Synchronous Only**: REST/gRPC for all communication
2. **Asynchronous Only**: Message queues/event streaming
3. **Hybrid Approach**: Synchronous for queries, asynchronous for events

Key requirements:
- Real-time ride tracking updates
- Reliable payment processing
- Loose coupling between services
- High throughput for location updates
- Fault tolerance and retry mechanisms
- Event replay capability for debugging

## Decision

We chose a **Hybrid Approach** with **Event-Driven Architecture** as the primary pattern:

### Communication Patterns

| Pattern | Technology | Use Case |
|---------|------------|----------|
| Synchronous | REST/HTTP | Request-response queries |
| Event Streaming | Apache Kafka | High-volume events |
| Message Queue | Azure Service Bus | Reliable task processing |
| Real-time | WebSocket/SignalR | Live updates to clients |

### Event Streaming Architecture

```mermaid
graph TB
    subgraph "Event Producers"
        RS[Ride Service]
        PS[Payment Service]
        DS[Driver Service]
        AS[Auth Service]
    end

    subgraph "Kafka Cluster"
        T1[ride-events]
        T2[payment-events]
        T3[driver-events]
        T4[location-events]
        T5[notification-events]
    end

    subgraph "Event Consumers"
        NS[Notification Service]
        LS[Loyalty Service]
        ANS[Analytics Service]
        AIS[AI Service]
        SS[Safety Service]
    end

    RS --> T1 & T4
    PS --> T2
    DS --> T3
    AS --> T5

    T1 --> NS & LS & ANS & AIS
    T2 --> NS & LS & ANS
    T3 --> ANS
    T4 --> SS & ANS
    T5 --> NS
```

## Rationale

### Why Event-Driven?

1. **Loose Coupling**
   - Publishers don't know about subscribers
   - Add new consumers without changing producers
   - Services evolve independently

2. **Scalability**
   - Handle millions of location updates
   - Consumer groups for parallel processing
   - Backpressure handling built-in

3. **Resilience**
   - Messages persisted until processed
   - Automatic retries on failure
   - Dead letter queues for poison messages

4. **Event Sourcing**
   - Complete audit trail of all events
   - Replay events for debugging
   - Rebuild state from event log

5. **Real-time Processing**
   - Stream processing for live analytics
   - React to events immediately
   - Complex event processing (CEP)

### Why Kafka?

| Requirement | Kafka Capability |
|-------------|------------------|
| High throughput | Millions of messages/second |
| Durability | Replicated, persistent logs |
| Ordering | Partition-based ordering |
| Replay | Consumer can seek to any offset |
| Scalability | Horizontal partition scaling |
| Ecosystem | Connect, Streams, Schema Registry |

### When to Use Synchronous

- User authentication (immediate response needed)
- Fare estimation (real-time calculation)
- Driver location queries (current state)
- Payment authorization (immediate confirmation)

### When to Use Asynchronous

- Ride completion processing
- Notification delivery
- Analytics ingestion
- Loyalty points calculation
- Background checks

## Consequences

### Positive

- **Decoupling**: Services don't directly depend on each other
- **Scalability**: Handle high-volume events efficiently
- **Resilience**: Failures don't cascade
- **Auditability**: Complete event history
- **Flexibility**: Easy to add new event consumers

### Negative

- **Complexity**: Distributed system challenges
- **Eventual Consistency**: Data may be temporarily inconsistent
- **Debugging**: Harder to trace async flows
- **Ordering**: Complex when ordering matters
- **Operations**: Kafka cluster management

## Event Design

### Event Structure

```typescript
interface DomainEvent {
  eventId: string;          // Unique event identifier
  eventType: string;        // Event type name
  aggregateId: string;      // Entity this event relates to
  aggregateType: string;    // Type of entity
  timestamp: string;        // ISO 8601 timestamp
  version: number;          // Event schema version
  correlationId: string;    // Request correlation
  causationId?: string;     // Causing event ID
  metadata: {
    userId?: string;
    source: string;
    environment: string;
  };
  payload: object;          // Event-specific data
}
```

### Event Examples

**Ride Requested Event**
```json
{
  "eventId": "evt_abc123",
  "eventType": "ride.requested",
  "aggregateId": "ride_xyz789",
  "aggregateType": "ride",
  "timestamp": "2024-01-15T10:30:00Z",
  "version": 1,
  "correlationId": "req_def456",
  "metadata": {
    "userId": "user_123",
    "source": "ride-service",
    "environment": "production"
  },
  "payload": {
    "riderId": "user_123",
    "pickupLocation": {
      "lat": 6.5244,
      "lng": 3.3792,
      "address": "123 Main St, Lagos"
    },
    "dropoffLocation": {
      "lat": 6.4281,
      "lng": 3.4219,
      "address": "456 Oak Ave, Lagos"
    },
    "rideType": "economy",
    "estimatedFare": 2500
  }
}
```

**Payment Completed Event**
```json
{
  "eventId": "evt_pay123",
  "eventType": "payment.completed",
  "aggregateId": "pay_abc789",
  "aggregateType": "payment",
  "timestamp": "2024-01-15T11:00:00Z",
  "version": 1,
  "correlationId": "req_def456",
  "causationId": "evt_ride_complete",
  "metadata": {
    "userId": "user_123",
    "source": "payment-service",
    "environment": "production"
  },
  "payload": {
    "rideId": "ride_xyz789",
    "amount": 2500,
    "currency": "NGN",
    "paymentMethod": "card",
    "transactionRef": "txn_123456"
  }
}
```

## Kafka Topics

### Topic Naming Convention

```
{domain}.{aggregate}.{event-type}
```

### Topics Configuration

| Topic | Partitions | Retention | Consumers |
|-------|------------|-----------|-----------|
| `ride.events` | 12 | 7 days | notification, loyalty, analytics |
| `payment.events` | 6 | 30 days | notification, loyalty, finance |
| `driver.events` | 6 | 7 days | matching, analytics |
| `location.events` | 24 | 1 day | safety, analytics |
| `auth.events` | 3 | 7 days | analytics |

### Consumer Groups

| Consumer Group | Topics | Purpose |
|----------------|--------|---------|
| `notification-service` | ride, payment | Send notifications |
| `loyalty-service` | ride, payment | Award points |
| `analytics-service` | all | Aggregate metrics |
| `ai-service` | ride, location | Train models |
| `safety-service` | location | Monitor rides |

## Error Handling

### Retry Strategy

```mermaid
flowchart TB
    E[Event Received] --> P{Process}
    P -->|Success| A[Acknowledge]
    P -->|Failure| R{Retry Count}
    R -->|< 3| W[Wait + Retry]
    W --> P
    R -->|>= 3| D[Dead Letter Queue]
    D --> M[Manual Review]
```

### Dead Letter Queue

Failed events after 3 retries go to DLQ:
- Preserved for investigation
- Manual reprocessing possible
- Alerting configured

## Monitoring

### Key Metrics

| Metric | Alert Threshold |
|--------|-----------------|
| Consumer lag | > 10,000 messages |
| Processing errors | > 1% |
| Event throughput | < 80% baseline |
| DLQ messages | > 100 |

### Distributed Tracing

- Correlation ID passed through events
- OpenTelemetry for tracing
- Application Insights visualization

## References

- [Event-Driven Architecture by Martin Fowler](https://martinfowler.com/articles/201701-event-driven.html)
- [Apache Kafka Documentation](https://kafka.apache.org/documentation/)
- [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/)

## Related ADRs

- [ADR 001: Microservices Architecture](./001-microservices-architecture.md)
- [ADR 002: Database per Service](./002-database-per-service.md)
- [ADR 005: Real-time Location Tracking](./005-real-time-location-tracking.md)
