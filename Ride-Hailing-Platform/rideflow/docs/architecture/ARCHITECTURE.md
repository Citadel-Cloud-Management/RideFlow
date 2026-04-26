# RideFlow Platform Architecture

## Overview

RideFlow is a modern, cloud-native ride-hailing platform built using a microservices architecture. The platform is designed for scalability, resilience, and maintainability, leveraging AWS cloud infrastructure with Kubernetes orchestration.

## High-Level Architecture Diagram

```mermaid
graph TB
    subgraph "Client Applications"
        MA[Mobile App<br/>React Native]
        WR[Rider Web App<br/>React/TypeScript]
        WD[Driver Web App<br/>React/TypeScript]
        WA[Admin Dashboard<br/>React/TypeScript]
    end

    subgraph "Edge Layer"
        FD[AWS CloudFront + WAF<br/>WAF + CDN]
        CDN[CloudFront<br/>Static Assets]
    end

    subgraph "API Layer"
        AG[API Gateway<br/>Express.js]
        SR[Socket.IO<br/>Real-time]
    end

    subgraph "Core Services"
        AS[Auth Service]
        US[User Service]
        DS[Driver Service]
        RS[Ride Service]
        PS[Payment Service]
        MS[Matching Service]
        PRS[Pricing Service]
        NS[Notification Service]
    end

    subgraph "Business Services"
        LS[Loyalty Service]
        SS[Safety Service]
        SBS[Subscription Service]
        NGS[Negotiation Service]
        PLS[Pooling Service]
        ADS[Admin Service]
        AIS[AI Service]
        SUS[Sustainability Service]
        DFS[Driver Finance Service]
        MPS[Maps Service]
        ANS[Analytics Service]
    end

    subgraph "Data Layer"
        PG[(PostgreSQL<br/>Primary Database)]
        MG[(MongoDB<br/>Location Data)]
        RD[(Redis<br/>Cache/Sessions)]
    end

    subgraph "Messaging"
        KF[Apache Kafka<br/>Event Streaming]
        SB[Amazon SQS<br/>Queue Processing]
    end

    subgraph "Infrastructure"
        EKS[Amazon EKS]
        ECR[Amazon ECR]
        KV[AWS Secrets Manager]
        LA[CloudWatch Logs]
        AI[AWS X-Ray]
    end

    MA & WR & WD & WA --> FD
    FD --> AG
    FD --> CDN
    AG --> SR
    AG --> AS & US & DS & RS & PS & MS & PRS & NS
    AG --> LS & SS & SBS & NGS & PLS & ADS & AIS & SUS & DFS & MPS & ANS

    AS & US & DS --> PG
    RS --> PG & MG
    PS & LS & SS --> PG
    SBS & NGS & ADS --> PG

    AS & AG & MS --> RD

    RS & NS & AIS --> KF
    PS & DS --> KF

    AG & AS --> KV
```

## Technology Stack

### Frontend Applications

| Application | Technology | Purpose |
|-------------|------------|---------|
| Mobile App | React Native, TypeScript | Cross-platform mobile app for riders and drivers |
| Rider Web App | React, TypeScript, Vite | Web-based rider booking interface |
| Driver Web App | React, TypeScript, Vite | Web-based driver management interface |
| Admin Dashboard | React, TypeScript, Tailwind | Administrative control panel |

### Backend Services

| Service | Technology | Port | Purpose |
|---------|------------|------|---------|
| API Gateway | Node.js, Express | 3000 | Request routing, authentication, rate limiting |
| Auth Service | Node.js, Express | 3001 | User authentication, OAuth, JWT management |
| User Service | Node.js, Express | 3002 | User profile management, preferences |
| Driver Service | Node.js, Express | 3003 | Driver profiles, documents, verification |
| Notification Service | Node.js, Express | 3004 | Push, SMS, email notifications |
| Pricing Service | Node.js, Express | 3005 | Dynamic pricing, surge pricing |
| Payment Service | Node.js, Express | 3006 | Payment processing, transactions |
| Matching Service | Node.js, Express | 3007 | Driver-rider matching algorithm |
| Subscription Service | Node.js, Express | 3008 | Subscription plans management |
| Negotiation Service | Node.js, Express | 3009 | Fare negotiation between riders and drivers |
| Ride Service | Node.js, Express | 3010 | Ride lifecycle management |
| Loyalty Service | Node.js, Express | 3012 | Points, rewards, tier management |
| Maps Service | Node.js, Express | 3013 | Geocoding, routing, ETA |
| Safety Service | Node.js, Express | 3014 | Emergency features, background checks |
| AI Service | Node.js, Express | 3015 | ML predictions, demand forecasting |
| Admin Service | Node.js, Express | 3016 | Admin operations, analytics |
| Pooling Service | Node.js, Express | 3017 | Ride pooling/sharing |
| Driver Finance Service | Node.js, Express | 3018 | Driver earnings, payouts |
| Sustainability Service | Node.js, Express | 3019 | Carbon tracking, green rewards |
| Analytics Service | Python, FastAPI | 8000 | Real-time analytics, reporting |

### Infrastructure

| Component | Technology | Purpose |
|-----------|------------|---------|
| Container Orchestration | Amazon EKS (EKS) | Service deployment and scaling |
| Container Registry | Amazon ECR (ECR) | Docker image storage |
| Secrets Management | AWS Secrets Manager | Secure credential storage |
| Load Balancing | AWS CloudFront + WAF | Global load balancing with WAF |
| Real-time Communication | Socket.IO | WebSocket connections |
| CDN | CloudFront | Static asset delivery |
| Monitoring | Amazon CloudWatch, AWS X-Ray | Observability |
| Logging | Amazon CloudWatch Logs | Centralized logging |

### Data Storage

| Database | Type | Use Case |
|----------|------|----------|
| PostgreSQL | Relational | Primary data store (users, rides, payments) |
| MongoDB | Document | Location data, ride tracking, geospatial queries |
| Redis | In-memory | Caching, session storage, rate limiting |

### Message Brokers

| Broker | Purpose |
|--------|---------|
| Apache Kafka / Amazon Kinesis | Event streaming, async communication |
| Amazon SQS | Queue-based message processing |

### Messaging & Notification Services

| Service | Purpose |
|---------|---------|
| Amazon SNS (Simple Notification Service) | Push notifications, SMS delivery |
| Amazon SES (Simple Email Service) | Transactional email delivery |
| Amazon SQS (Simple Queue Service) | Asynchronous message queuing |

### Managed Database Services

| Service | Purpose |
|---------|---------|
| Amazon RDS (PostgreSQL) | Managed relational database |
| Amazon ElastiCache (Redis) | Managed in-memory caching and sessions |

## Key Architectural Patterns

### 1. API Gateway Pattern
All client requests flow through a centralized API Gateway that handles:
- Request routing to appropriate microservices
- Authentication and authorization
- Rate limiting and throttling
- Request/response transformation
- API versioning

### 2. Database per Service
Each microservice owns its data and schema:
- Services communicate through APIs, not shared databases
- Enables independent scaling and deployment
- Supports polyglot persistence (SQL/NoSQL as appropriate)

### 3. Event-Driven Architecture
Services communicate asynchronously via events:
- Kafka / Amazon Kinesis for high-throughput event streaming
- Amazon SQS for reliable message queuing
- Enables loose coupling and eventual consistency

### 4. CQRS (Command Query Responsibility Segregation)
Separates read and write operations where beneficial:
- Analytics service uses read replicas
- Real-time dashboards use materialized views
- Improves query performance at scale

### 5. Circuit Breaker Pattern
Prevents cascade failures:
- Services implement circuit breakers for external calls
- Fallback mechanisms provide graceful degradation
- Health checks enable automatic recovery

## Security Architecture

```mermaid
graph LR
    subgraph "Security Layers"
        WAF[Web Application Firewall]
        TLS[TLS 1.3 Encryption]
        JWT[JWT Authentication]
        RBAC[Role-Based Access Control]
        AKV[AWS Secrets Manager]
    end

    subgraph "Security Features"
        OTP[OTP Verification]
        OAUTH[OAuth 2.0 / OIDC]
        MFA[Multi-Factor Auth]
        BG[Background Checks]
    end

    Client --> WAF --> TLS --> JWT --> RBAC
    JWT --> OAUTH
    JWT --> OTP
    RBAC --> MFA
    Services --> AKV
```

### Security Measures
- **Transport Security**: All traffic encrypted with TLS 1.3
- **API Security**: AWS CloudFront + WAF WAF with OWASP rules
- **Authentication**: JWT-based with short-lived access tokens
- **Authorization**: RBAC with granular permissions
- **Secrets**: Managed in AWS Secrets Manager
- **Data Protection**: Encryption at rest and in transit
- **Audit Logging**: Comprehensive audit trails

## Scalability Design

### Horizontal Scaling
- All services are stateless and horizontally scalable
- Kubernetes HPA (Horizontal Pod Autoscaler) for automatic scaling
- Database read replicas for read-heavy workloads

### Geographic Distribution
- AWS CloudFront + WAF for global load balancing
- CDN for static asset distribution
- Regional deployment support

### Performance Optimization
- Redis caching for frequently accessed data
- Database connection pooling
- Async processing for non-critical operations

## Resilience and Reliability

### High Availability
- Multi-AZ Kubernetes cluster
- Database failover with automatic recovery
- Load balancer health checks

### Disaster Recovery
- Automated database backups
- Cross-region replication capability
- Infrastructure as Code with Terraform

### Monitoring and Alerting
- AWS X-Ray for APM
- CloudWatch Logs for centralized logging
- Custom metrics and alerting rules

## Messaging Architecture

RideFlow uses a comprehensive AWS-based messaging architecture for notifications, communication, and event processing.

### Notification Flow

```mermaid
graph TB
    subgraph "Notification Service"
        NS[Notification Service<br/>:3004]
    end

    subgraph "AWS Messaging Services"
        SNS[Amazon SNS<br/>Push & SMS]
        SES[Amazon SES<br/>Email]
        SQS[Amazon SQS<br/>Queues]
    end

    subgraph "Delivery Channels"
        PUSH[Push Notifications<br/>iOS/Android]
        SMS[SMS Messages]
        EMAIL[Transactional Emails]
    end

    NS --> SNS
    NS --> SES
    NS --> SQS

    SNS --> PUSH
    SNS --> SMS
    SES --> EMAIL
    SQS --> |Dead Letter Queue| DLQ[DLQ Processing]
```

### Messaging Services

| Channel | AWS Service | Use Cases |
|---------|-------------|-----------|
| Push Notifications | Amazon SNS | Ride updates, driver alerts, promotional messages |
| SMS | Amazon SNS | OTP verification, emergency alerts, ride confirmations |
| Email | Amazon SES | Receipts, account notifications, marketing campaigns |
| Queues | Amazon SQS | Async processing, retry logic, dead letter handling |

### Event Streaming

| Component | Service | Purpose |
|-----------|---------|---------|
| Real-time Events | Amazon Kinesis | Location tracking, ride status updates |
| Batch Processing | Amazon Kinesis Data Firehose | Analytics data pipeline |
| Event Replay | Kinesis Data Streams | Event sourcing, replay capability |

## Development and Deployment

### CI/CD Pipeline
```mermaid
graph LR
    GH[GitHub] --> CI[GitHub Actions CI]
    CI --> TEST[Run Tests]
    TEST --> BUILD[Build Images]
    BUILD --> ECR[Push to ECR]
    ECR --> CD[GitHub Actions CD]
    CD --> DEV[Deploy to Dev]
    DEV --> STG[Deploy to Staging]
    STG --> PROD[Deploy to Production]
```

### Nightly Build Schedule

The platform includes automated nightly builds for comprehensive testing and validation:

| Schedule | Time (UTC) | Purpose |
|----------|------------|---------|
| Nightly Build | 9:00 PM (21:00) | Full integration tests, security scans, dependency updates |

**Nightly Build Tasks:**
- Full end-to-end test suite execution
- Security vulnerability scanning (SAST/DAST)
- Dependency version checking and updates
- Performance regression tests
- Docker image builds and vulnerability scanning
- Infrastructure validation (Terraform plan)

### Environment Strategy
- **Development**: Local Docker Compose
- **Staging**: EKS cluster with production-like config
- **Production**: Multi-node EKS with full security

## Service Communication

### Synchronous Communication
- REST APIs for request/response patterns
- gRPC for high-performance internal communication
- WebSocket (Socket.IO) for real-time updates

### Asynchronous Communication
- Kafka / Amazon Kinesis for event streaming (ride updates, location tracking)
- Amazon SQS for command processing (notifications, payments)
- Dead letter queues for failed message handling

## Data Flow Patterns

### Ride Request Flow
1. Rider submits ride request via API Gateway
2. Pricing Service calculates fare
3. Matching Service finds available drivers
4. Notification Service alerts drivers
5. Driver accepts via real-time WebSocket
6. Ride Service tracks ride lifecycle
7. Payment Service processes payment
8. Loyalty Service awards points

See [DATA_FLOW.md](./DATA_FLOW.md) for detailed flow diagrams.

## Related Documentation

- [Service Dependencies](./SERVICE_DEPENDENCIES.md) - Service interaction details
- [Data Flow](./DATA_FLOW.md) - Data flow diagrams
- [Architecture Decision Records](./DECISIONS/) - Key architectural decisions
- [Development Setup](../guides/DEVELOPMENT_SETUP.md) - Local development guide

