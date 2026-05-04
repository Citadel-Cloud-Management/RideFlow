# RideFlow — Production Readiness Checklist

> Version 1.0 | Last updated: 2026-05-04
> All items must be verified before go-live authorization.

## 1. Infrastructure

- [ ] EKS cluster provisioned in us-east-1 with Kubernetes 1.28+
- [ ] Aurora PostgreSQL provisioned with encryption at rest (KMS)
- [ ] ElastiCache Redis 7 provisioned in private subnet
- [ ] MSK Kafka cluster provisioned (3 brokers minimum)
- [ ] CloudFront CDN configured for frontend apps
- [ ] Route 53 DNS records pointing to ALB
- [ ] AWS WAF enabled on ALB (rate limiting 2000 req/min/IP)
- [ ] VPC with private subnets for all data services
- [ ] Security groups with least-privilege access
- [ ] S3 buckets for static assets, backups, Terraform state
- [ ] ECR repositories for all 28 service images
- [ ] PgBouncer configured for connection pooling

## 2. Security

- [ ] No hardcoded secrets in source code (TruffleHog scan clean)
- [ ] All secrets in AWS Secrets Manager with rotation schedule
- [ ] JWT signing keys minimum 256-bit, rotated every 90 days
- [ ] HTTPS enforced everywhere (TLS 1.2+)
- [ ] Istio mTLS strict mode on all inter-service traffic
- [ ] Network policies default-deny on all namespaces
- [ ] RBAC with least-privilege ServiceAccounts per service
- [ ] Container images scanned (Trivy + Grype) — zero CRITICAL
- [ ] IaC scanned (Checkov + tfsec) — zero HIGH
- [ ] CodeQL SAST scan clean on all services
- [ ] OWASP ZAP dynamic scan completed
- [ ] Helmet.js enabled on all Express services
- [ ] CORS restricted to explicit origins (no wildcards)
- [ ] Rate limiting on auth (10/min), global (100/min), payments (30/min)
- [ ] CSRF protection with timing-safe comparison
- [ ] Input validation (Zod) at all controller boundaries

## 3. Observability

- [ ] OpenTelemetry instrumented on all services
- [ ] CloudWatch dashboards: Platform Overview, Service Health, Ride Lifecycle
- [ ] Grafana dashboards: RED metrics per service, SLO burn rate
- [ ] Alerting configured: error rate >5%, p99 >2s, pod restarts
- [ ] Sentry initialized on all 3 frontend apps + backend services
- [ ] Structured JSON logging (pino) on all services
- [ ] Correlation IDs propagated across all service calls
- [ ] CloudTrail audit logging enabled
- [ ] Consumer lag monitoring on Kafka topics

## 4. Testing

- [ ] Unit test coverage ≥80% on critical services (auth, ride, payment)
- [ ] Integration tests pass for all API endpoints
- [ ] E2E tests pass for critical flows (signup, book ride, pay, rate)
- [ ] Load test baseline established (K6 smoke test clean)
- [ ] AI eval suite score ≥4.0/5.0 overall, ≥4.0 safety
- [ ] Performance targets met: p95 <500ms, error rate <1%
- [ ] Mobile app smoke test on iOS + Android

## 5. Data

- [ ] All Prisma migrations applied and verified
- [ ] Database indexes created for all foreign keys + query columns
- [ ] Seed scripts tested and working for staging
- [ ] Backup automation configured (daily RDS snapshots)
- [ ] Point-in-time recovery enabled (7-day retention)
- [ ] Soft-delete implemented on all user-facing tables

## 6. Deployment

- [ ] Blue/green deployment pipeline tested on staging
- [ ] Rollback procedure documented and tested
- [ ] Health check endpoints (/health, /ready) on all services
- [ ] Readiness probes configured in Kubernetes
- [ ] Liveness probes configured in Kubernetes
- [ ] HPA configured (min 2, max 10 replicas) on all services
- [ ] PDB configured (minAvailable: 1) on all services
- [ ] Graceful shutdown (terminationGracePeriodSeconds: 30)
- [ ] Resource limits set on all pods (CPU + memory)

## 7. Documentation

- [ ] CLAUDE.md reflects actual repository state
- [ ] OpenAPI specs current for all services
- [ ] README per service with setup instructions
- [ ] Incident response runbook documented
- [ ] On-call rotation established
- [ ] Rollback procedures documented with commands
- [ ] DR plan documented with RTO/RPO targets

## 8. Compliance

- [ ] GDPR data processing procedures documented
- [ ] Data retention policies implemented
- [ ] User data deletion endpoint functional
- [ ] Privacy policy reviewed by legal
- [ ] Terms of service reviewed by legal
- [ ] PCI-DSS compliance for payment processing

## 9. SLO Targets

| Service | Availability | p95 Latency | Error Rate |
|---------|-------------|-------------|------------|
| API Gateway | 99.95% | 200ms | <0.1% |
| Auth | 99.95% | 300ms | <0.5% |
| Ride Lifecycle | 99.9% | 500ms | <1% |
| Payment | 99.99% | 500ms | <0.1% |
| Matching | 99.9% | 1000ms | <1% |
| Notifications | 99.5% | 200ms | <2% |

## Sign-Off

| Role | Name | Date | Approved |
|------|------|------|----------|
| Engineering Lead | | | [ ] |
| Security Lead | | | [ ] |
| DevOps Lead | | | [ ] |
| Product Owner | | | [ ] |
| QA Lead | | | [ ] |
