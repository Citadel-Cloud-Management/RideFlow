# RideFlow — Project Memory

## Mission
Build a next-generation ride-hailing platform that competes with Uber, Lyft, Grab, and DiDi in the global $342B ride-hailing market. Deliver a production-ready, scalable, multi-region platform with 19 microservices, real-time matching, multi-gateway payments, and comprehensive fleet management.

## Scope
- In scope: Ride booking, driver matching, real-time tracking, multi-gateway payments (Stripe/PayPal/Braintree/Paystack/Flutterwave), surge pricing, ride pooling, subscriptions, loyalty programs, driver finance, fraud detection, admin portal, driver portal, rider app, mobile apps (Flutter), analytics, AI/ML optimization
- Non-goals: Vendor lock-in, monolithic rewrite, managed BaaS for core services

## Stack Manifest
- Primary language: TypeScript (Node 20.x)
- Backend framework: Express.js
- Frontend framework: React 18 + Vite + Tailwind CSS
- Mobile: Flutter (Dart)
- ORM: Prisma 5.7
- Validation: Zod 3.22
- Data layer: Amazon RDS PostgreSQL 15, Amazon DocumentDB (MongoDB), Amazon ElastiCache Redis 7, Amazon OpenSearch Service, Amazon Redshift
- Auth: Custom JWT (Passport.js, OAuth2 — Google, Apple, Facebook)
- Billing: Stripe 14.10 + PayPal + Braintree + Paystack + Flutterwave
- Event bus: Amazon MSK (Kafka) + Amazon MQ (RabbitMQ)
- Real-time: Socket.io
- Cloud target: AWS
- Compute: EKS (Kubernetes 1.28+), m5.xlarge, 3-10 nodes
- CI system: GitHub Actions
- IaC tool: Terraform (S3 backend, DynamoDB lock)
- Monorepo: Turbo 1.10

## Compliance
- GDPR (data export, consent, retention)
- CCPA (California privacy compliance)
- Regional payment compliance (Stripe, Paystack, Flutterwave)
- Background check integration (Checkr API)

## Code Conventions
- Naming: camelCase (variables/functions), PascalCase (classes/types/interfaces), UPPER_SNAKE (constants)
- Folder structure: Feature/domain-based, monorepo with Turbo
- Testing bar: 80% coverage minimum (vitest + jest + playwright)
- Immutability: Always create new objects, never mutate
- File size: 200-400 lines typical, 800 max
- Error handling: Explicit at every level, never swallow

## Agent Activation Policy
- Enabled agents: All engineering, devops, security, qa-testing, data-analytics, frontend, finance domains
- Disabled agents: hr-people (no hiring workflow), content (handled externally), marketing (separate platform), sales (no sales motion yet), legal (handled by counsel)

## AWS Service Map
| Category | AWS Service |
|----------|------------|
| Compute | Amazon EKS (Kubernetes 1.28+) |
| Container Registry | Amazon ECR |
| Database | Amazon RDS (PostgreSQL 15) |
| Document DB | Amazon DocumentDB |
| Cache | Amazon ElastiCache (Redis 7) |
| Search | Amazon OpenSearch Service |
| Analytics | Amazon Redshift |
| Messaging | Amazon MSK (Kafka) + Amazon MQ (RabbitMQ) |
| Object Storage | Amazon S3 |
| CDN | Amazon CloudFront |
| DNS | Amazon Route 53 |
| Load Balancer | AWS ALB |
| WAF | AWS WAF |
| Secrets | AWS Secrets Manager |
| Encryption | AWS KMS |
| Monitoring | Amazon CloudWatch + Container Insights |
| Tracing | AWS X-Ray |
| Logging | CloudWatch Logs + Logs Insights |
| Alerts | CloudWatch Alarms + Amazon SNS |
| CI/CD | GitHub Actions → Amazon ECR → Amazon EKS |
| IaC | Terraform (S3 backend, DynamoDB lock) |
| IAM | IRSA (IAM Roles for Service Accounts) |
| VPC | Private subnets, NAT Gateway, Security Groups |

## MCP Policy
- Enabled servers: github, filesystem, docker, kubernetes, postgres, redis
- Disabled servers: vault (using AWS Secrets Manager instead), prometheus (using CloudWatch + Container Insights)

## Hook Order
- pre-commit → lint + format + secret scan
- pre-push → test + security scan
- pre-deploy → image scan + smoke test
- post-deploy → health check + notify
- stop → final verification

## Command Entry Points
- deploy: `turbo run docker:build && kubectl apply -k infrastructure/`
- rollback: `git tag pre-rollback-$(date +%s) && kubectl rollout undo deployment/<svc>`
- test: `turbo run test`
- build: `turbo run build`
- migrate: `turbo run db:migrate`

## Rollback Protocol
- Last known green tag: (set after each successful deploy)
- Revert command: `kubectl rollout undo deployment/<service> -n <namespace>`
- DB rollback: `npx prisma migrate resolve --rolled-back <migration>`
