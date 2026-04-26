# ADR 002: Database per Service

## Status

Accepted

## Date

2024-01-15

## Context

With the adoption of microservices architecture (see [ADR 001](./001-microservices-architecture.md)), we need to decide on the data management strategy:

1. **Shared Database**: All services share one database
2. **Database per Service**: Each service owns its database
3. **Shared Schema with Private Tables**: Single database, isolated schemas

Key requirements:
- Services must be independently deployable
- Services must be loosely coupled
- Data consistency must be maintained
- Performance must be optimal for each service's needs
- Different data models suit different services

## Decision

We chose **Database per Service** pattern with **Polyglot Persistence**.

### Database Distribution

| Service | Database | Rationale |
|---------|----------|-----------|
| Auth Service | PostgreSQL | Relational data, ACID transactions |
| User Service | PostgreSQL | Structured user data |
| Driver Service | PostgreSQL | Driver profiles, documents |
| Ride Service | PostgreSQL + MongoDB | Transactions + geospatial |
| Payment Service | PostgreSQL | Financial transactions, audit |
| Matching Service | Redis | Real-time, in-memory operations |
| Pricing Service | Redis | Fast lookups, caching |
| Notification Service | Redis | Message queuing |
| Loyalty Service | PostgreSQL | Points transactions |
| Safety Service | PostgreSQL | Incident records |
| Others | PostgreSQL | Default for structured data |

### Polyglot Persistence

```mermaid
graph TB
    subgraph "PostgreSQL Databases"
        PG1[(auth_db)]
        PG2[(user_db)]
        PG3[(driver_db)]
        PG4[(ride_db)]
        PG5[(payment_db)]
        PG6[(loyalty_db)]
    end

    subgraph "MongoDB"
        MG1[(location_db)]
        MG2[(analytics_db)]
    end

    subgraph "Redis"
        RD1[(cache)]
        RD2[(sessions)]
        RD3[(driver_locations)]
    end

    AS[Auth Service] --> PG1
    US[User Service] --> PG2
    DS[Driver Service] --> PG3
    RS[Ride Service] --> PG4 & MG1
    PS[Payment Service] --> PG5
    MS[Matching Service] --> RD3
    LS[Loyalty Service] --> PG6
    ANS[Analytics Service] --> MG2
```

## Rationale

### Why Database per Service?

1. **Loose Coupling**
   - Services don't share tables or schemas
   - Schema changes don't affect other services
   - No hidden dependencies through data

2. **Independent Deployment**
   - Each service manages its migrations
   - Deploy without coordinating database changes
   - Roll back safely per service

3. **Optimized Data Models**
   - Ride Service uses PostgreSQL for transactions
   - Ride Service uses MongoDB for location tracking
   - Matching Service uses Redis for real-time queries

4. **Independent Scaling**
   - Scale payment database independently
   - Read replicas where needed
   - Different storage tiers per service

5. **Fault Isolation**
   - Database failure affects only one service
   - Other services continue operating
   - Faster recovery

### Why Polyglot Persistence?

| Use Case | Best Fit Database |
|----------|-------------------|
| User profiles, transactions | PostgreSQL (ACID) |
| Location tracking, routes | MongoDB (geospatial) |
| Real-time driver locations | Redis (in-memory) |
| Session storage | Redis (TTL support) |
| Event streaming | Kafka (log-based) |
| Full-text search | Elasticsearch (future) |

## Consequences

### Positive

- **Service Independence**: True loose coupling achieved
- **Performance Optimization**: Right database for right job
- **Scalability**: Scale databases independently
- **Team Autonomy**: Teams own their data completely
- **Technology Freedom**: Adopt new databases as needed

### Negative

- **Data Consistency**: No cross-service ACID transactions
- **Data Duplication**: Some data replicated across services
- **Query Complexity**: No cross-service joins
- **Operational Overhead**: More databases to manage
- **Increased Costs**: Multiple database instances

## Data Consistency Strategies

### Saga Pattern for Distributed Transactions

```mermaid
sequenceDiagram
    participant RS as Ride Service
    participant PS as Payment Service
    participant DS as Driver Service
    participant LS as Loyalty Service

    RS->>RS: Complete Ride
    RS->>PS: Process Payment

    alt Payment Success
        PS->>RS: Payment Confirmed
        RS->>DS: Update Driver Stats
        RS->>LS: Award Points
    else Payment Failed
        PS->>RS: Payment Failed
        RS->>RS: Mark Ride Payment Pending
    end
```

### Event Sourcing for State Synchronization

```mermaid
flowchart LR
    subgraph "Write Side"
        S[Service] --> DB[(Database)]
        S --> E[Event Published]
    end

    subgraph "Event Bus"
        E --> KF[Kafka]
    end

    subgraph "Read Side"
        KF --> C1[Consumer 1]
        KF --> C2[Consumer 2]
        C1 --> V1[(View 1)]
        C2 --> V2[(View 2)]
    end
```

### Data Replication Patterns

| Pattern | Use Case |
|---------|----------|
| Event-Carried State Transfer | Service needs subset of another's data |
| API Composition | Real-time queries across services |
| CQRS | Optimized read views |
| Database Views | Reporting (analytics) |

## Cross-Service Data Access

When Service A needs data from Service B:

1. **API Call** (Synchronous)
   - Real-time, guaranteed consistency
   - Adds latency, coupling
   - Use for critical data

2. **Event Subscription** (Asynchronous)
   - Eventually consistent
   - Decoupled, resilient
   - Use for non-critical data

3. **Cached Replica** (Hybrid)
   - Local cache of remote data
   - Fast reads, eventual consistency
   - Use for frequently accessed data

## Migration Strategy

Each service manages its own migrations:

```bash
# Auth Service
backend/services/auth-service/prisma/
  schema.prisma
  migrations/

# Ride Service
backend/services/ride-service/prisma/
  schema.prisma
  migrations/
```

Migrations are:
- Versioned in service repository
- Applied during deployment
- Backward compatible (expand-contract)

## Backup and Recovery

| Database | Backup Strategy | RPO | RTO |
|----------|-----------------|-----|-----|
| PostgreSQL | Continuous WAL + Daily | 5 min | 1 hour |
| MongoDB | Continuous oplog | 5 min | 1 hour |
| Redis | RDB + AOF | 1 min | 15 min |

## Compliance

This decision:
- Supports GDPR data isolation requirements
- Enables PCI DSS compliance for payment data
- Allows data residency per service if needed

## References

- [Database per Service Pattern](https://microservices.io/patterns/data/database-per-service.html)
- [Saga Pattern](https://microservices.io/patterns/data/saga.html)
- [CQRS Pattern](https://martinfowler.com/bliki/CQRS.html)

## Related ADRs

- [ADR 001: Microservices Architecture](./001-microservices-architecture.md)
- [ADR 003: Event-Driven Communication](./003-event-driven-communication.md)
