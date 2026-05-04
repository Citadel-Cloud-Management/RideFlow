# RideFlow — Master Intelligence File

> Next-Generation Ride-Hailing Platform | 28 Microservices | TypeScript + Express
> Competing with Uber, Lyft, Grab, DiDi — Global $342B Market
> Version 2.0 | Pre-Launch

## Overview

RideFlow is a production-ready ride-hailing platform built as a TypeScript microservices architecture on AWS EKS. It provides real-time ride booking, driver matching, multi-gateway payments, surge pricing, ride pooling, and comprehensive fleet management through admin, driver, and rider applications.

## Architecture

| Layer | Technology |
|-------|-----------|
| Backend | Express.js (TypeScript, Node 20.x) |
| Frontend | React 18 + Vite + Tailwind CSS |
| Mobile | Flutter (Dart) |
| Database | PostgreSQL 15 (RDS) + MongoDB (DocumentDB) |
| ORM | Prisma 5.7 |
| Cache | Redis 7 (ElastiCache) |
| Search | Amazon OpenSearch Service |
| Analytics | Amazon Redshift / ClickHouse on EC2 |
| Monitoring | Amazon CloudWatch + X-Ray + Container Insights |
| Logging | CloudWatch Logs + Logs Insights |
| Alerts | CloudWatch Alarms + SNS |
| Error Tracking | Sentry (SaaS) |
| CDN | Amazon CloudFront |
| DNS | Amazon Route 53 |
| WAF | AWS WAF |
| Secrets | AWS Secrets Manager |
| Object Storage | Amazon S3 |
| Container Registry | Amazon ECR |
| Load Balancer | AWS ALB (Application Load Balancer) |
| Encryption | AWS KMS |
| Auth | Custom JWT (Passport.js, OAuth2) |
| Payments | Stripe + PayPal + Braintree + Paystack + Flutterwave |
| Messaging | Kafka (MSK) + RabbitMQ |
| Real-time | Socket.io |
| Orchestration | Amazon EKS (Kubernetes 1.28+) |
| IaC | Terraform (S3 backend, DynamoDB lock) |
| CI/CD | GitHub Actions |
| Validation | Zod 3.22 |
| Maps | Google Maps API + Mapbox fallback |
| Monorepo | Turbo 1.10 |

## Microservices (28)

| Service | Responsibility |
|---------|---------------|
| admin-service | Fleet management, operations |
| ai-service | ML predictions, demand forecasting |
| analytics-service | Business intelligence, metrics (Python/FastAPI) |
| api-gateway | Routing, rate limiting, load balancing |
| audit-service | Audit logging, compliance tracking |
| auth-service | JWT, OAuth2, MFA, session management |
| billing-service | Invoice generation, billing cycles |
| driver-finance-service | Payouts, earnings, statements |
| driver-service | Driver onboarding, status, location |
| file-service | File upload, storage management (S3) |
| fraud-service | Payment fraud, velocity checks |
| loyalty-service | Rewards, points, tiers |
| maps-service | Geocoding, route calculation, ETA |
| matching-service | Driver-rider matching algorithms |
| negotiation-service | Fare negotiation |
| notification-service | Push, SMS, email, in-app |
| onboarding-service | Tenant onboarding workflows |
| payment-service | Multi-gateway processing, refunds |
| pooling-service | Ride sharing, route optimization |
| pricing-service | Surge, dynamic pricing, fare calculation |
| ride-service | Ride lifecycle, matching, tracking |
| saas-admin-service | Multi-tenant platform administration |
| safety-service | Emergency alerts, safety features |
| subscription-service | Plans, trials, proration |
| sustainability-service | Carbon tracking, green ride options |
| tenant-service | Tenant management, isolation |
| user-service | User profiles, preferences, verification |
| marketing-service | Campaigns, promotions |

## Agent System

71 specialized agents across 8 domains (adapted from Citadel SaaS Factory, 265 source agents). Full registry: `.claude/agents/_registry.yaml`

| Domain | Count | Key Agents for RideFlow |
|--------|-------|------------------------|
| Executive & Strategy | 5 | Supervisor, CTO, CPO, VP Engineering, Decision Logger |
| Engineering | 15 | API Designer, Auth, Cache, WebSocket, Event Handler, Code Reviewer |
| Frontend | 8 | Component, Form, Table, State, API Client, A11y, Performance |
| DevOps | 14 | CI/CD, K8s, Helm, Terraform, Canary, Rollback, Monitoring |
| Security | 12 | SAST, SCA, Secret Scanner, Container Scanner, WAF, PII Detector |
| QA & Testing | 8 | Unit, Integration, E2E, Load, Coverage, Smoke, Flaky Detector |
| Data & Analytics | 5 | Schema, Migration, Index Optimizer, Query Optimizer, Dashboard |
| Finance & Billing | 4 | Billing, Payment, Subscription, Fraud Detector |

## Conventions

- **Immutability**: Always create new objects, never mutate
- **Small files**: 200-400 lines typical, 800 max
- **TDD**: Write tests first, 80% minimum coverage
- **Conventional commits**: `feat|fix|refactor|docs|test|chore|perf|ci: description`
- **Error handling**: Handle at every level, never swallow silently
- **Input validation**: Zod schemas at all system boundaries
- **Repository pattern**: All data access through repository interfaces

## Security Rules

- No hardcoded secrets — use environment variables or AWS Secrets Manager
- Validate all user input at system boundaries (Zod)
- Parameterized queries only via Prisma — no raw SQL concatenation
- Rate limiting on all API endpoints (express-rate-limit)
- CORS, CSRF, XSS protection (Helmet.js)
- JWT rotation and secure cookie handling
- Container image scanning before deployment (Amazon ECR image scanning + Trivy)
- Secret scanning in pre-commit hooks (TruffleHog)
- AWS WAF on ALB for DDoS and bot protection
- AWS KMS for encryption at rest
- VPC with private subnets for all data services
- Security groups with least-privilege access
- IAM roles for service accounts (IRSA) on EKS

## Commands

| Command | Purpose |
|---------|---------|
| `/deploy` | Deploy to target environment |
| `/rollback` | Emergency rollback with state snapshot |
| `/scaffold` | Generate code from templates |
| `/audit` | Run security and quality audit |
| `/status` | Check system and agent status |
| `/test` | Run test suites (unit/integration/e2e) |
| `/migrate` | Run database migrations |
| `/seed` | Seed database with test data |
| `/build` | Build all services |
| `/monitor` | Check observability stack |

## Project Structure

```
RideFlow/
├── Ride-Hailing-Platform/
│   └── rideflow/                     # Primary monorepo
│       ├── apps/
│       │   ├── web-app/              # React apps (admin, driver, rider, landing, saas-admin)
│       │   └── mobile-app/           # Flutter mobile
│       ├── backend/
│       │   ├── services/             # 28 microservices
│       │   └── shared/               # Shared utilities (OTel, security, cache)
│       ├── packages/                 # shared-types, shared-schemas, shared-middleware, shared
│       ├── infrastructure/
│       │   ├── terraform/            # AWS IaC modules
│       │   ├── helm/                 # Kubernetes Helm charts
│       │   └── kubernetes/           # K8s manifests, Istio, RBAC, network policies
│       └── tests/                    # E2E and load test suites
├── marketing-platform/               # Marketing services (11 microservices)
├── ai/                               # AI/ML module (agents, evals, tools)
├── docs/                             # Architecture docs, runbooks, wiki
├── .claude/                          # Intelligence layer (this directory)
└── .github/workflows/                # CI/CD pipelines
```

## Data Flow

```
Rider App → API Gateway → Auth Middleware → Service Router
                                              ↓
                              ┌────────────────┼────────────────┐
                              ↓                ↓                ↓
                         ride-service    payment-service   matching-service
                              ↓                ↓                ↓
                         PostgreSQL        Stripe API      Redis Cache
                              ↓
                         Kafka Events → notification-service → Push/SMS/Email
                                      → analytics-service → ClickHouse
                                      → fraud-service → Alert
```

## Environment Variables

All secrets managed via AWS Secrets Manager in production, `.env` files for local dev.
See `.env.example` files in each service directory for required variables.
Critical secrets: `JWT_SECRET`, `STRIPE_SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `KAFKA_BROKERS`

## Deployment

- **Local**: `docker-compose up` (all services + dependencies)
- **Staging**: GitHub Actions → ECR → EKS (staging namespace)
- **Production**: GitHub Actions → ECR → EKS (production namespace) with blue/green deploy
- **Rollback**: `git tag pre-deploy-<sha>` → `kubectl rollout undo` or Terraform revert
