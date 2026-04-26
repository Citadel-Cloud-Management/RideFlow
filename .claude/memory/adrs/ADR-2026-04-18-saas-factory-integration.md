# ADR-2026-04-18: Citadel SaaS Factory Integration

## Status
Accepted

## Context
RideFlow is a TypeScript/Express microservices ride-hailing platform on AWS EKS. Citadel SaaS Factory is a Python/FastAPI universal SaaS framework with 265 autonomous agents, comprehensive .claude/ intelligence, security policies, and IaC. We evaluated the factory for aligned assets to accelerate RideFlow's development.

## Decision
Integrate the **intelligence layer** (.claude/ directory) and **infrastructure patterns** while skipping all backend application code (Python/FastAPI misalignment).

### Alignment Score: 5.5/10 — ADAPT Mode

| Dimension | Score | Rationale |
|-----------|-------|-----------|
| Language + runtime | 0 | Python vs TypeScript |
| Framework | 0 | FastAPI vs Express |
| Architecture | 1 | Both microservices |
| Cloud + infra | 1 | Both AWS (factory also supports others) |
| Data layer | 0.5 | Both PostgreSQL + Redis, but factory uses RabbitMQ only |
| Auth + billing | 0 | Keycloak vs custom JWT, different billing stacks |
| Event bus | 0.5 | Factory RabbitMQ, RideFlow Kafka + RabbitMQ |
| Compliance | 0.5 | Both GDPR, different scopes |
| Code conventions | 1 | Both clean architecture |
| CI + test | 1 | Both GitHub Actions, similar test frameworks |

### What We Integrated (Score ≥ 5 with adaptation)
1. **.claude/ intelligence layer** — Rules, commands, hooks, skills, templates, MCP configs, agent registry (all language-agnostic, adapted to TypeScript)
2. **Agent registry** — 265 agents catalogued, ~100 enabled for RideFlow's pre-launch scope
3. **Security policies** — Kyverno, OPA, Trivy patterns (K8s-native, cloud-agnostic)
4. **Deployment patterns** — Blue/green, canary, HPA (adapted from K3s to EKS)
5. **CI/CD workflow structure** — Multi-stage pipeline with security gates
6. **Monitoring patterns** — Adapted from Prometheus/Grafana to CloudWatch/X-Ray

### What We Skipped (Score < 5)
1. **Backend code** — Python/FastAPI, SQLAlchemy, Alembic, Celery → wrong language
2. **Frontend code** — Next.js → RideFlow uses React/Vite
3. **Auth implementation** — Keycloak → RideFlow uses custom JWT/Passport
4. **Docker Compose stack** — Different service set (Keycloak, MinIO, Traefik)
5. **Ansible playbooks** — RideFlow uses Terraform exclusively
6. **Linkerd service mesh** — Not in RideFlow's architecture
7. **HashiCorp Vault** — RideFlow uses AWS Secrets Manager
8. **Prometheus/Grafana/Loki** — RideFlow uses AWS CloudWatch/X-Ray/Container Insights
9. **ArgoCD/Kustomize** — RideFlow uses Helm + GitHub Actions CD
10. **K3s bootstrap** — RideFlow uses managed EKS

### Conflicts Resolved
| Conflict | Resolution | Rationale |
|----------|-----------|-----------|
| Python templates (.py.tmpl) | Replaced with TypeScript (.ts.tmpl) | Match target language |
| Prometheus metrics | Replaced with CloudWatch EMF | AWS-native mandate |
| Grafana dashboards | Replaced with CloudWatch Dashboards | AWS-native mandate |
| Keycloak auth | Skipped, kept custom JWT | Don't downgrade existing auth |
| MinIO object storage | Skipped, kept S3 | AWS-native |
| Traefik reverse proxy | Skipped, kept ALB | AWS-native |
| RabbitMQ (sole broker) | Kept as secondary alongside Kafka | RideFlow uses both |

## Consequences
- RideFlow gains a comprehensive .claude/ intelligence directory with 18 rules, 19 commands, 10 skills, 14 templates, 8 hooks, 8 MCP configs, and ~100 enabled agents
- All infrastructure references are AWS-native
- No existing RideFlow code was modified or downgraded
- Templates and patterns adapted to TypeScript/Express/Prisma
- Future factory updates can be selectively merged if alignment improves
