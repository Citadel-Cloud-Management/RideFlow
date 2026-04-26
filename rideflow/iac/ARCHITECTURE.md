# RideFlow Infrastructure Architecture

> **Document Version:** 1.0
> **Last Updated:** January 2026
> **Infrastructure Provider:** AWS
> **Region:** us-east-1 (Primary), us-west-2 (Secondary/DR)

---

## 1. System Overview

### High-Level Architecture Diagram

```
                                    +-----------------+
                                    |   CloudFront    |
                                    |   Distribution  |
                                    +--------+--------+
                                             |
                                    +--------v--------+
                                    |    WAF v2       |
                                    | (Rate Limiting) |
                                    +--------+--------+
                                             |
                    +------------------------+------------------------+
                    |                                                 |
           +--------v--------+                              +---------v---------+
           |  S3 Static      |                              |    Application    |
           |  Assets Bucket  |                              |    Load Balancer  |
           +-----------------+                              +---------+---------+
                                                                      |
                                              +---------------------------------------------+
                                              |              EKS Cluster                   |
                                              |  +----------------------------------------+|
                                              |  |         Kubernetes Services           ||
                                              |  |  +------+ +------+ +------+ +------+ ||
                                              |  |  | API  | | User | | Ride | |Driver| ||
                                              |  |  | GW   | | Svc  | | Svc  | | Svc  | ||
                                              |  |  +------+ +------+ +------+ +------+ ||
                                              |  |  +------+ +------+ +------+ +------+ ||
                                              |  |  |Paymnt| |Notify| |Match | | AI   | ||
                                              |  |  | Svc  | | Svc  | | Svc  | | Svc  | ||
                                              |  |  +------+ +------+ +------+ +------+ ||
                                              |  +----------------------------------------+|
                                              +---------------------------------------------+
                                                                      |
                    +------------------------+------------------------+------------------------+
                    |                        |                        |                        |
           +--------v--------+      +--------v--------+      +--------v--------+      +--------v--------+
           |    RDS          |      |   DocumentDB    |      |   ElastiCache   |      |    DynamoDB     |
           |   PostgreSQL    |      |   (MongoDB)     |      |     Redis       |      |  (WebSocket)    |
           +--------+--------+      +--------+--------+      +-----------------+      +-----------------+
                    |                        |
           +--------v--------+      +--------v--------+
           |   Secrets       |      |   AWS Backup    |
           |   Manager       |      |    Vault        |
           +-----------------+      +-----------------+
```

### Mermaid Diagram

```mermaid
graph TB
    subgraph "Edge Layer"
        CF[CloudFront CDN]
        WAF[AWS WAF v2]
    end

    subgraph "API Gateway Layer"
        APIGW[API Gateway WebSocket]
        ALB[Application Load Balancer]
    end

    subgraph "Compute - EKS Cluster"
        subgraph "Node Groups"
            NG1[On-Demand Nodes]
            NG2[Spot Nodes]
        end
        subgraph "Services"
            API[API Gateway]
            USER[User Service]
            RIDE[Ride Service]
            DRIVER[Driver Service]
            PAY[Payment Service]
            NOTIFY[Notification Service]
            MATCH[Matching Service]
            PRICE[Pricing Service]
            AI[AI Service]
        end
    end

    subgraph "Data Layer"
        RDS[(RDS PostgreSQL)]
        DOCDB[(DocumentDB)]
        REDIS[(ElastiCache Redis)]
        DDB[(DynamoDB)]
    end

    subgraph "Messaging"
        SNS[SNS Topics]
        SQS[SQS Queues]
        KIN[Kinesis Streams]
        EB[EventBridge]
    end

    subgraph "Security"
        KMS[KMS Keys]
        SM[Secrets Manager]
        IAM[IAM Roles/OIDC]
    end

    CF --> WAF
    WAF --> ALB
    WAF --> CF
    ALB --> API
    APIGW --> DDB
    API --> USER
    API --> RIDE
    API --> DRIVER
    API --> PAY
    RIDE --> MATCH
    MATCH --> DRIVER
    NOTIFY --> SNS
    SNS --> SQS
    DRIVER --> KIN
    USER --> RDS
    RIDE --> RDS
    DRIVER --> DOCDB
    PAY --> RDS
    ALL --> REDIS
    ALL --> SM
```

---

## 2. AWS Services Used

### Compute Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **EKS** | `rideflow-eks-{env}` | Kubernetes cluster hosting all microservices |
| **EKS Node Groups** | `rideflow-nodes-{env}` | On-demand EC2 instances for workloads |
| **EKS Spot Nodes** | `rideflow-spot-nodes-{env}` | Cost-optimized spot instances |
| **Karpenter** | N/A | Kubernetes-native autoscaling (optional) |
| **Lambda** | `rideflow-ai-*` | AI/ML inference functions |

### Networking Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **VPC** | `rideflow-{env}-vpc` | Isolated network environment |
| **Internet Gateway** | `rideflow-{env}-igw` | Internet connectivity for public subnets |
| **NAT Gateway** | `rideflow-{env}-nat-{1-3}` | Outbound internet for private subnets |
| **Application Load Balancer** | `rideflow-{env}-alb` | HTTP/HTTPS load balancing |
| **VPC Endpoints** | Multiple | Private AWS service access (S3, ECR, Secrets Manager, etc.) |

### Database Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **RDS PostgreSQL** | `rideflow-{env}-postgres` | Primary relational database (users, rides, payments) |
| **DocumentDB** | `rideflow-{env}-docdb` | MongoDB-compatible document store (driver locations, logs) |
| **ElastiCache Redis** | `rideflow-{env}-redis` | Session caching, real-time data, rate limiting |
| **DynamoDB** | `rideflow-{env}-ws-connections` | WebSocket connection state management |

### Messaging Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **SNS** | `rideflow-{env}-ride-events` | Ride lifecycle event notifications |
| **SNS** | `rideflow-{env}-driver-events` | Driver status and location updates |
| **SNS** | `rideflow-{env}-payment-events` | Payment transaction events |
| **SQS** | `rideflow-{env}-ride-requests` | Ride request processing queue |
| **SQS** | `rideflow-{env}-notifications` | Push notification delivery queue |
| **SQS** | `rideflow-{env}-payments` | Payment processing queue |
| **Kinesis** | `rideflow-{env}-location-tracking` | Real-time driver location streaming |
| **Kinesis** | `rideflow-{env}-analytics-events` | Analytics event streaming |
| **EventBridge** | `rideflow-{env}-events` | Event-driven architecture bus |

### CDN and Edge Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **CloudFront** | Distribution | Global CDN for static assets and API acceleration |
| **S3** | `rideflow-{env}-static-assets-*` | Static asset storage (frontend, images) |
| **WAF v2** | `rideflow-{env}-waf` | Web application firewall |
| **API Gateway v2** | `rideflow-{env}-websocket` | WebSocket API for real-time communication |

### Security Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **KMS** | `alias/rideflow-{env}-key` | Encryption key for data at rest |
| **Secrets Manager** | `rideflow/{env}/*` | Application secrets storage |
| **WAF v2** | `rideflow-{env}-waf` | DDoS protection, rate limiting, SQL injection prevention |
| **Cognito** | `rideflow-{env}-users` | User authentication and authorization |
| **IAM** | Multiple roles | Service-level permissions with IRSA |

### Monitoring Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **CloudWatch Logs** | `/aws/eks/rideflow-{env}/*` | Application and cluster logging |
| **CloudWatch Alarms** | `rideflow-{env}-*` | Infrastructure alerts |
| **CloudWatch Dashboard** | `rideflow-{env}-dashboard` | Operational visibility |
| **X-Ray** | N/A | Distributed tracing |
| **Container Insights** | N/A | EKS container monitoring |

### CI/CD Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **ECR** | `rideflow-{env}` | Docker image registry |
| **CodePipeline** | `rideflow-pipeline-{env}` | CI/CD orchestration |
| **CodeBuild** | `rideflow-build-{env}` | Docker image builds |
| **CodeBuild** | `rideflow-build-test` | Test execution |
| **CodeBuild** | `rideflow-build-deploy-*` | EKS deployments |
| **CodeStar Connections** | `rideflow-{env}-github` | GitHub source integration |

### Backup and DR Services

| Service | Resource Name | Purpose |
|---------|--------------|---------|
| **AWS Backup** | `rideflow-{env}-backup-vault` | Centralized backup management |
| **S3** | `rideflow-terraform-state-*` | Terraform state storage |
| **DynamoDB** | `rideflow-terraform-locks` | Terraform state locking |

---

## 3. Data Flow

### Request Flow (User to Service)

```
User Request
     |
     v
CloudFront (CDN) ---> Cache Hit? ---> Return Cached Response
     |
     | Cache Miss
     v
WAF v2 (Security Check)
     |
     | Passes Security
     v
Application Load Balancer
     |
     v
EKS Ingress Controller
     |
     v
API Gateway Service (Port 8080)
     |
     v
Appropriate Microservice
     |
     v
Database/Cache Layer
```

### Real-Time Location Update Flow

```
Driver Mobile App
       |
       v
API Gateway WebSocket --> DynamoDB (Connection State)
       |
       v
Location Service (EKS)
       |
       v
Kinesis Stream (rideflow-{env}-location-tracking)
       |
       +--> Analytics Consumer
       |
       +--> Matching Service Consumer
       |
       +--> Real-time Push to Rider
```

### Event-Driven Notification Flow

```
Ride State Change
       |
       v
SNS Topic (rideflow-{env}-ride-events)
       |
       +--> SQS (rideflow-{env}-notifications)
       |         |
       |         v
       |    Notification Service
       |         |
       |         +--> Push Notification (FCM/APNs)
       |         |
       |         +--> SMS (via SNS)
       |         |
       |         +--> Email (via SES)
       |
       +--> EventBridge (Cross-service events)
```

### Payment Processing Flow

```
Payment Request
       |
       v
Payment Service
       |
       v
SQS Queue (rideflow-{env}-payments)
       |
       v
Payment Processor
       |
       +--> Stripe/Payment Gateway
       |
       v
SNS Topic (rideflow-{env}-payment-events)
       |
       +--> Update Ride Status
       |
       +--> Send Receipt Notification
       |
       +--> Update Driver Earnings
```

---

## 4. Service Dependencies

### Dependency Matrix

```
                    Depends On
                    ------------------------------------
Service             | RDS | DocDB | Redis | SQS | SNS | Kinesis |
--------------------|-----|-------|-------|-----|-----|---------|
API Gateway         |     |       |   X   |     |     |         |
User Service        |  X  |       |   X   |     |     |         |
Ride Service        |  X  |       |   X   |  X  |  X  |         |
Driver Service      |  X  |   X   |   X   |     |  X  |    X    |
Payment Service     |  X  |       |   X   |  X  |  X  |         |
Notification Service|     |       |   X   |  X  |  X  |         |
Matching Service    |  X  |       |   X   |  X  |     |    X    |
Pricing Service     |  X  |       |   X   |     |     |         |
AI Service          |     |   X   |   X   |     |     |    X    |
```

### Service Communication Patterns

```
+-----------------+     REST/gRPC     +-----------------+
|  API Gateway    |------------------>|  User Service   |
+-----------------+                   +-----------------+
        |
        | REST/gRPC
        v
+-----------------+     Events/SQS    +-----------------+
|  Ride Service   |------------------>| Matching Service|
+-----------------+                   +-----------------+
        |                                     |
        | SNS Events                          | Kinesis
        v                                     v
+-----------------+                   +-----------------+
|Payment Service  |                   | Driver Service  |
+-----------------+                   +-----------------+
        |
        | SNS Events
        v
+-----------------+
|Notification Svc |
+-----------------+
```

---

## 5. Network Architecture

### VPC Layout

```
VPC CIDR: 10.0.0.0/16 (configurable)
|
+-- Availability Zone A (us-east-1a)
|   |
|   +-- Public Subnet: 10.0.1.0/24
|   |   - NAT Gateway
|   |   - ALB Nodes
|   |
|   +-- Private Subnet: 10.0.11.0/24
|   |   - EKS Worker Nodes
|   |   - Application Workloads
|   |
|   +-- Database Subnet: 10.0.21.0/24
|       - RDS Primary/Replica
|       - DocumentDB
|       - ElastiCache
|
+-- Availability Zone B (us-east-1b)
|   |
|   +-- Public Subnet: 10.0.2.0/24
|   +-- Private Subnet: 10.0.12.0/24
|   +-- Database Subnet: 10.0.22.0/24
|
+-- Availability Zone C (us-east-1c)
    |
    +-- Public Subnet: 10.0.3.0/24
    +-- Private Subnet: 10.0.13.0/24
    +-- Database Subnet: 10.0.23.0/24
```

### Subnet Configuration

| Subnet Type | CIDR Range | Public IP | NAT Gateway | Purpose |
|-------------|------------|-----------|-------------|---------|
| Public | 10.0.1-3.0/24 | Yes | N/A | Load Balancers, NAT Gateways |
| Private | 10.0.11-13.0/24 | No | Yes | EKS Nodes, Application Workloads |
| Database | 10.0.21-23.0/24 | No | Yes | RDS, DocumentDB, ElastiCache |

### Security Groups

| Security Group | Inbound Rules | Outbound Rules | Associated Resources |
|----------------|---------------|----------------|---------------------|
| `rideflow-{env}-alb-sg` | 80/443 from 0.0.0.0/0 | All traffic | Application Load Balancer |
| `rideflow-{env}-eks-sg` | 443 from VPC CIDR | All traffic | EKS Cluster, Nodes |
| `rideflow-{env}-database-sg` | 5432, 27017 from EKS SG | None | RDS, DocumentDB |
| `rideflow-{env}-cache-sg` | 6379 from EKS SG | None | ElastiCache Redis |
| `rideflow-codebuild-sg` | None | All traffic | CodeBuild Projects |
| `rideflow-vpc-endpoints-sg` | 443 from VPC CIDR | All traffic | VPC Interface Endpoints |

### VPC Endpoints (Cost Optimization)

| Endpoint | Type | Purpose |
|----------|------|---------|
| S3 | Gateway | ECR image layers, application assets |
| DynamoDB | Gateway | WebSocket connection state |
| ECR API | Interface | Container registry API |
| ECR DKR | Interface | Docker registry |
| CloudWatch Logs | Interface | Log shipping |
| Secrets Manager | Interface | Secrets retrieval |
| STS | Interface | IAM role assumption (IRSA) |

---

## 6. Messaging Architecture

### SNS Topics

```
rideflow-{env}-ride-events
    |
    +--> Subscription: SQS (notifications queue)
    +--> Subscription: Lambda (analytics)
    +--> Subscription: EventBridge

rideflow-{env}-driver-events
    |
    +--> Subscription: SQS (matching queue)
    +--> Subscription: Kinesis (analytics)

rideflow-{env}-payment-events
    |
    +--> Subscription: SQS (notifications)
    +--> Subscription: Lambda (reconciliation)
```

### SQS Queues

| Queue | Visibility Timeout | Retention | DLQ | Max Receives |
|-------|-------------------|-----------|-----|--------------|
| `rideflow-{env}-ride-requests` | 30s | 24h | Yes | 3 |
| `rideflow-{env}-notifications` | 30s | 24h | Yes | 3 |
| `rideflow-{env}-payments` | 60s | 24h | Yes | 5 |
| `*-dlq` | N/A | 14 days | No | N/A |

### Kinesis Streams

| Stream | Shards (Dev) | Shards (Prod) | Retention | Use Case |
|--------|--------------|---------------|-----------|----------|
| `rideflow-{env}-location-tracking` | 1 | 4 | 24h | Real-time driver GPS |
| `rideflow-{env}-analytics-events` | 1 | 2 | 48h | Analytics pipeline |

### EventBridge

```
Event Bus: rideflow-{env}-events

Rules:
  - Pipeline Events -> SNS (notifications)
  - Spot Interruption -> SQS (Karpenter)
  - Scheduled Events -> Lambda (maintenance)
```

---

## 7. Database Architecture

### RDS PostgreSQL

| Property | Dev/Staging | Production |
|----------|-------------|------------|
| Instance Class | db.t3.medium | db.r6g.large |
| Engine Version | PostgreSQL 15.4 | PostgreSQL 15.4 |
| Storage | 20 GB GP3 | 100 GB GP3 |
| Max Storage | 40 GB | 200 GB |
| Multi-AZ | No | Yes |
| Read Replicas | 0 | 1-2 |
| Backup Retention | 7 days | 30 days |
| Performance Insights | Yes | Yes |
| Encryption | AES-256 (KMS) | AES-256 (KMS) |

**Database Schema:**
- `users` - User accounts and profiles
- `rides` - Ride requests and history
- `payments` - Payment transactions
- `pricing` - Dynamic pricing rules
- `promotions` - Discounts and campaigns

### DocumentDB (MongoDB-compatible)

| Property | Dev/Staging | Production |
|----------|-------------|------------|
| Instance Class | db.t3.medium | db.r6g.large |
| Instance Count | 1 | 3 |
| Engine | DocumentDB 5.0 | DocumentDB 5.0 |
| TLS | Enabled | Enabled |
| Backup Retention | 7 days | 30 days |
| Encryption | AES-256 (KMS) | AES-256 (KMS) |

**Collections:**
- `driver_locations` - Real-time GPS positions
- `ride_events` - Event sourcing logs
- `audit_logs` - Security audit trail

### ElastiCache Redis

| Property | Dev/Staging | Production |
|----------|-------------|------------|
| Node Type | cache.t3.micro | cache.r6g.large |
| Nodes | 1 | 2+ |
| Engine | Redis 7.0 | Redis 7.0 |
| Multi-AZ | No | Yes |
| Automatic Failover | No | Yes |
| Encryption at Rest | Yes | Yes |
| Encryption in Transit | Yes | Yes |
| Auth Token | Yes | Yes |

**Cache Usage:**
- Session data
- Rate limiting counters
- Real-time driver availability
- Surge pricing cache
- API response caching

### DynamoDB

| Table | Partition Key | Sort Key | GSI | Billing |
|-------|---------------|----------|-----|---------|
| `rideflow-{env}-ws-connections` | connectionId | N/A | userId-index | PAY_PER_REQUEST |

---

## 8. CI/CD Architecture

### Pipeline Flow

```
+-------------+     +-------------+     +-------------+     +-------------+     +-------------+
|   GitHub    |---->|    Build    |---->|    Test     |---->|   Deploy    |---->|   Deploy    |
|   Source    |     | (CodeBuild) |     | (CodeBuild) |     |   Staging   |     |   Prod      |
+-------------+     +-------------+     +-------------+     +-------------+     +-------------+
                          |                   |                   |                   |
                          v                   v                   v                   v
                    +----------+        +---------+        +-----------+        +---------+
                    |   ECR    |        | Reports |        | Staging   |        |  Prod   |
                    | Registry |        |         |        | Namespace |        |Namespace|
                    +----------+        +---------+        +-----------+        +---------+
                                                                 |
                                                                 v
                                                          +-------------+
                                                          |   Manual    |
                                                          |   Approval  |
                                                          +-------------+
```

### CodePipeline Stages

1. **Source Stage**
   - Provider: CodeStar Connection (GitHub)
   - Trigger: Push to configured branch
   - Output: Source code artifact

2. **Build Stage**
   - CodeBuild Project: `rideflow-build-{env}`
   - Actions:
     - Build Docker images for all services
     - Push to ECR with commit SHA tags
     - Run unit tests in parallel

3. **Deploy-Staging Stage**
   - CodeBuild Project: `rideflow-build-deploy-staging`
   - Actions:
     - Update Kubernetes manifests
     - Apply to staging namespace
     - Run smoke tests

4. **Approve Stage**
   - Manual approval gate
   - SNS notification to approvers
   - Timeout: 7 days

5. **Deploy-Prod Stage**
   - CodeBuild Project: `rideflow-build-deploy-prod`
   - Actions:
     - Blue/green or rolling deployment
     - Apply to production namespace
     - Run health checks

### ECR Repositories

| Repository | Image Tags | Lifecycle Policy |
|------------|------------|------------------|
| `rideflow-{env}` | `v*`, `latest`, `{commit-sha}` | Keep 30 tagged, expire untagged after 7 days |

### Build Environment

| Property | Value |
|----------|-------|
| Compute Type | BUILD_GENERAL1_MEDIUM |
| Image | aws/codebuild/amazonlinux2-x86_64-standard:5.0 |
| Privileged Mode | Yes (Docker builds) |
| VPC Integration | Yes (private subnet access) |
| Cache | Docker layer cache, source cache |

---

## 9. Multi-Region Strategy

### Active-Passive Configuration

```
                    +-------------------+
                    |    Route 53       |
                    | (Health Checks)   |
                    +---------+---------+
                              |
            +-----------------+------------------+
            |                                    |
   +--------v--------+                  +--------v--------+
   |   US-EAST-1     |                  |   US-WEST-2     |
   |   (PRIMARY)     |                  |   (SECONDARY)   |
   +--------+--------+                  +--------+--------+
            |                                    |
   +--------v--------+                  +--------v--------+
   |   CloudFront    |                  |   CloudFront    |
   +--------+--------+                  +--------+--------+
            |                                    |
   +--------v--------+                  +--------v--------+
   |      ALB        |                  |      ALB        |
   +--------+--------+                  +--------+--------+
            |                                    |
   +--------v--------+                  +--------v--------+
   |  EKS Cluster    |                  |  EKS Cluster    |
   +--------+--------+                  +--------+--------+
            |                                    |
   +--------v--------+                  +--------v--------+
   | RDS (Primary)   |----------------->| RDS (Replica)   |
   +-----------------+   Replication    +-----------------+
```

### Health Checks

| Check | Target | Interval | Threshold |
|-------|--------|----------|-----------|
| Primary ALB | `https://{alb}/health` | 30s | 3 failures |
| Secondary ALB | `https://{alb}/health` | 30s | 3 failures |

### Failover Strategy

1. **Automatic Detection**: Route 53 health checks monitor primary region
2. **DNS Failover**: Traffic redirected to secondary region on failure
3. **Database Promotion**: Manual RDS replica promotion (RPO: ~1 minute)
4. **Recovery**: Manual failback after primary restoration

### Terraform State Management

| Resource | Location | Purpose |
|----------|----------|---------|
| S3 Bucket | `rideflow-terraform-state-{account}` | State file storage |
| DynamoDB | `rideflow-terraform-locks` | State locking |
| State Key (Main) | `terraform.tfstate` | Single-region state |
| State Key (Multi) | `multi-region/terraform.tfstate` | Multi-region state |

---

## 10. Component Interactions

### Service-to-Service Communication

```
+------------------+          gRPC/REST           +------------------+
|                  |----------------------------->|                  |
|   API Gateway    |                              |  User Service    |
|                  |<-----------------------------|                  |
+------------------+          Response            +------------------+
        |
        | REST
        v
+------------------+         Async Event          +------------------+
|                  |----------------------------->|                  |
|   Ride Service   |         (SNS/SQS)            |Matching Service  |
|                  |<-----------------------------|                  |
+------------------+          Response            +------------------+
        |                           |
        | SNS Event                 | Kinesis
        v                           v
+------------------+         +------------------+
|                  |         |                  |
| Payment Service  |         | Driver Service   |
|                  |         |                  |
+------------------+         +------------------+
        |
        | SNS Event
        v
+------------------+
|                  |
|Notification Svc  |
|                  |
+------------------+
```

### Authentication Flow (IRSA)

```
+------------------+     1. Request      +------------------+
|   Application    |-------------------->|   AWS STS        |
|   Pod            |                     |                  |
+------------------+                     +------------------+
        |                                        |
        | 2. Service Account                     | 3. Validate OIDC
        |    Token                               |    Token
        v                                        v
+------------------+                     +------------------+
|   Kubernetes     |                     |   EKS OIDC       |
|   Service Account|                     |   Provider       |
+------------------+                     +------------------+
        |
        | 4. Assume Role
        v
+------------------+     5. Access       +------------------+
|   IAM Role       |-------------------->|   AWS Service    |
|   (IRSA)         |                     |   (S3, RDS, etc) |
+------------------+                     +------------------+
```

### Secrets Access Pattern

```
+------------------+     1. Request      +------------------+
|   Application    |-------------------->| VPC Endpoint     |
|   Container      |                     | (Secrets Manager)|
+------------------+                     +------------------+
        |                                        |
        | 2. IRSA Auth                           | 3. Retrieve
        v                                        v
+------------------+                     +------------------+
|   IAM Role       |                     | Secrets Manager  |
|                  |                     |                  |
+------------------+                     +------------------+
        |                                        |
        | 4. KMS Decrypt                         |
        v                                        |
+------------------+                             |
|   KMS Key        |<----------------------------+
|                  |
+------------------+
```

### WebSocket Connection Management

```
+------------------+     1. Connect      +------------------+
|   Mobile App     |-------------------->| API Gateway      |
|                  |                     | WebSocket        |
+------------------+                     +------------------+
                                                 |
                                                 | 2. Store Connection
                                                 v
                                         +------------------+
                                         | DynamoDB         |
                                         | (Connections)    |
                                         +------------------+
                                                 |
+------------------+     4. Push Message         | 3. Lookup
|   Mobile App     |<----------------------------+    Connection
|                  |                     +------------------+
+------------------+                     | Backend Service  |
                                         |                  |
                                         +------------------+
```

---

## Appendix: Resource Naming Convention

| Resource Type | Naming Pattern | Example |
|---------------|----------------|---------|
| VPC | `rideflow-{env}-vpc` | `rideflow-prod-vpc` |
| Subnet | `rideflow-{env}-{type}-{az}` | `rideflow-prod-private-1a` |
| Security Group | `rideflow-{env}-{service}-sg` | `rideflow-prod-eks-sg` |
| EKS Cluster | `rideflow-eks-{env}` | `rideflow-eks-prod` |
| RDS Instance | `rideflow-{env}-postgres` | `rideflow-prod-postgres` |
| ElastiCache | `rideflow-{env}-redis` | `rideflow-prod-redis` |
| S3 Bucket | `rideflow-{purpose}-{account}` | `rideflow-artifacts-123456789` |
| IAM Role | `rideflow-{service}-role` | `rideflow-eks-cluster-role` |
| KMS Key | `alias/rideflow-{env}-{purpose}` | `alias/rideflow-prod-pipeline` |
| SNS Topic | `rideflow-{env}-{purpose}` | `rideflow-prod-ride-events` |
| SQS Queue | `rideflow-{env}-{purpose}` | `rideflow-prod-notifications` |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | January 2026 | Documentation Agent | Initial architecture documentation |
