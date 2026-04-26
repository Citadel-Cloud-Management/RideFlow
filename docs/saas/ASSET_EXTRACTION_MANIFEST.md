# Asset Extraction Manifest

> Maps every citadel-saas-factory asset to RideFlow integration status

## Classification Legend

| Tag | Meaning |
|-----|---------|
| **DIRECT** | Copy directly, minimal adaptation needed |
| **REFACTOR** | Extract pattern, rewrite for TypeScript/Express stack |
| **REFERENCE** | Use as design reference, build from scratch |
| **DISCARD** | Not applicable to RideFlow |

---

## 1. Infrastructure Assets

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `infrastructure/terraform/modules/network/` | **DIRECT** | `infrastructure/terraform/modules/network/` | VPC, subnets, security groups |
| `infrastructure/terraform/modules/compute/` | **REFACTOR** | `infrastructure/terraform/modules/ecs/` | Adapt to ECS Fargate (not EC2) |
| `infrastructure/terraform/modules/k8s-bootstrap/` | **REFERENCE** | — | RideFlow uses EKS, not K3s |
| `infrastructure/terraform/modules/platform-stack/` | **REFACTOR** | `infrastructure/terraform/modules/monitoring/` | Extract Prometheus/Grafana configs |
| `infrastructure/terraform/environments/` | **DIRECT** | `infrastructure/terraform/environments/` | Dev/staging/prod separation |
| `infrastructure/helm/citadel/` | **REFACTOR** | `infrastructure/helm/rideflow/` | Rename, adapt values for 19 services |
| `infrastructure/ansible/` | **DISCARD** | — | RideFlow uses Terraform + EKS, not Ansible |

## 2. GitOps & Deployment

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `gitops/argocd/application.yaml` | **DIRECT** | `gitops/argocd/application.yaml` | GitOps deployment |
| `gitops/base/deployment.yaml` | **REFACTOR** | `gitops/base/` | Adapt for Node.js containers |
| `gitops/base/network-policy.yaml` | **DIRECT** | `gitops/base/network-policy.yaml` | Network segmentation |
| `gitops/base/hpa.yaml` | **DIRECT** | `gitops/base/hpa.yaml` | Auto-scaling |
| `gitops/base/pdb.yaml` | **DIRECT** | `gitops/base/pdb.yaml` | Pod disruption budgets |
| `gitops/overlays/` | **DIRECT** | `gitops/overlays/` | Environment overlays |

## 3. Security

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `security/falco/custom-rules.yaml` | **DIRECT** | `security/falco/` | Runtime threat detection |
| `security/kyverno/*.yaml` (6 policies) | **DIRECT** | `security/kyverno/` | K8s pod security policies |
| `security/opa/deny-latest-tag.rego` | **DIRECT** | `security/opa/` | Policy enforcement |
| `security/sigma/*.yml` (3 rules) | **DIRECT** | `security/sigma/` | SIEM detection rules |
| `security/trivy/trivy.yaml` | **DIRECT** | `security/trivy/` | Container scanning |
| `security/guardrails/validators.yaml` | **REFERENCE** | — | AI guardrails (future) |

## 4. Compliance

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `compliance/frameworks/soc2.yaml` | **DIRECT** | `compliance/frameworks/` | SOC 2 compliance tracking |
| `compliance/frameworks/gdpr.yaml` | **DIRECT** | `compliance/frameworks/` | EU data protection |
| `compliance/frameworks/pci_dss.yaml` | **DIRECT** | `compliance/frameworks/` | Payment security |
| `compliance/frameworks/hipaa.yaml` | **DIRECT** | `compliance/frameworks/` | Medical transport vertical |
| `compliance/frameworks/ccpa.yaml` | **DIRECT** | `compliance/frameworks/` | California privacy |
| `compliance/frameworks/iso27001.yaml` | **DIRECT** | `compliance/frameworks/` | ISMS certification |
| `compliance/frameworks/owasp.yaml` | **DIRECT** | `compliance/frameworks/` | Application security |
| `compliance/frameworks/nist_ai.yaml` | **REFERENCE** | — | AI governance (future) |
| `compliance/policies/*.yaml` (5 files) | **DIRECT** | `compliance/policies/` | Security, privacy, access, incident, retention |
| `compliance/automation/scanner.py` | **REFACTOR** | `scripts/compliance-scan.ts` | Rewrite in TypeScript |

## 5. Monitoring & Observability

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `monitoring/prometheus/rules.yml` | **REFACTOR** | `monitoring/prometheus/` | Add RideFlow-specific metrics |
| `monitoring/grafana/dashboards/` | **REFACTOR** | `monitoring/grafana/` | Custom dashboards per service |
| `monitoring/alertmanager/config.yml` | **DIRECT** | `monitoring/alertmanager/` | Alert routing |
| `monitoring/loki/config.yml` | **DIRECT** | `monitoring/loki/` | Log aggregation |

## 6. Backend (Python → TypeScript Adaptation)

| Source Pattern | Classification | Target | Business Requirement |
|---------------|---------------|--------|---------------------|
| Auth middleware (Keycloak JWT) | **REFERENCE** | Extend existing auth-service | Pattern for JWKS rotation, tenant validation |
| Tenant middleware (X-Tenant-ID) | **REFACTOR** | New tenant-service | Multi-tenancy isolation pattern |
| Rate limit middleware | **REFACTOR** | Extend api-gateway | Already have rate limiting, add tenant-aware |
| Metrics middleware (Prometheus) | **REFACTOR** | Shared middleware package | RED metrics pattern |
| Audit middleware | **REFACTOR** | Shared middleware package | Audit logging pattern |
| Security headers middleware | **REFERENCE** | Already using Helmet.js | Validate coverage |
| Request ID middleware | **REFERENCE** | Already implemented | Validate correlation ID propagation |
| Health check endpoints | **REFERENCE** | Already implemented | Validate /health + /ready pattern |

## 7. Frontend (Next.js → Keep for Landing Page)

| Source Pattern | Classification | Target | Business Requirement |
|---------------|---------------|--------|---------------------|
| Next.js 14 config | **REFERENCE** | RideFlow uses React+Vite | Stack difference |
| Tailwind + Zustand + React Query | **REFERENCE** | Already using same stack | Validate patterns |
| Recharts dependency | **DIRECT** | Dashboard charts | Already in RideFlow frontend |

## 8. Docker & Local Dev

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `docker-compose.yml` | **REFERENCE** | Extend existing compose | Add Keycloak, MinIO patterns |
| Backend Dockerfile (multi-stage) | **REFERENCE** | Already have Node.js Dockerfiles | Validate security patterns |

## 9. Agent System & Intelligence

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `.claude/agents/_registry.yaml` | **REFERENCE** | Already have agent registry | Cross-reference for gaps |
| `.claude/agents/personas/` | **DIRECT** | `.claude/agents/personas/` | Solo founder, startup CTO personas |
| `.claude/commands/*.yaml` | **REFACTOR** | `.claude/commands/` | Adapt operational commands |
| `.claude/rules/guardrails.md` | **DIRECT** | `.claude/rules/` | AI guardrails rules |
| `docs/vault/` | **REFERENCE** | — | Knowledge vault pattern |
| `models/catalog.yaml` | **REFERENCE** | — | Model routing patterns |
| `engines/` | **REFERENCE** | — | Engine switching pattern |

## 10. Scripts & Automation

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `scripts/bootstrap.sh` | **REFERENCE** | — | Setup automation pattern |
| `scripts/deploy.sh` | **REFACTOR** | `scripts/deploy.sh` | Adapt for EKS deployment |
| `scripts/rollback.sh` | **REFACTOR** | `scripts/rollback.sh` | Emergency rollback |
| `Makefile` | **REFACTOR** | `Makefile` | Development commands |
| `lefthook.yml` | **DIRECT** | `lefthook.yml` | Git hooks |

## 11. Documentation & ADRs

| Source Path | Classification | Target Path | Business Requirement |
|------------|---------------|-------------|---------------------|
| `docs/adr/` (5 ADRs) | **REFERENCE** | `docs/adr/` | ADR pattern (content differs) |
| `docs/architecture.md` | **REFERENCE** | — | Architecture doc pattern |
| `docs/ai-memory-architecture.md` | **REFERENCE** | — | Agent memory design |

---

## Extraction Summary

| Classification | Count | % |
|---------------|-------|---|
| **DIRECT** (copy with minimal changes) | 28 assets | 35% |
| **REFACTOR** (adapt to TypeScript/RideFlow) | 22 assets | 28% |
| **REFERENCE** (design inspiration only) | 24 assets | 30% |
| **DISCARD** (not applicable) | 6 assets | 7% |

## What Must Be Built From Scratch

These capabilities don't exist in citadel-saas-factory and must be implemented:

1. **Stripe billing service** — subscription lifecycle, metering, webhooks, dunning
2. **Tenant management service** — tenant CRUD, isolation, provisioning, settings
3. **RBAC authorization layer** — roles, permissions, guards across all services
4. **Admin SaaS dashboard** — revenue metrics, tenant management, system health
5. **Customer dashboard** — billing history, usage, API keys, team management
6. **Landing page** — conversion-optimized marketing site with pricing
7. **Onboarding flow** — signup → trial → activation → first ride
8. **Email transactional system** — welcome, billing, alerts, onboarding drip
9. **API key management** — generation, rotation, rate limiting per key
10. **Feature flag system** — per-tenant feature toggling
11. **Referral/affiliate system** — tracking, attribution, payouts
12. **Usage metering pipeline** — ride counting, API calls, storage per tenant
