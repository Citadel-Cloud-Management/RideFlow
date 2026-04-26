# Implementation Roadmap

> Prioritized build plan: what's kept, refactored, extended, or built from scratch

## Phase 1: Foundation (Days 1-3) - COMPLETED

### Kept (from citadel-saas-factory)
- [x] Compliance frameworks (8 YAML files) → `compliance/frameworks/`
- [x] Security policies (5 YAML files) → `compliance/policies/`
- [x] Falco runtime rules → `security/falco/`
- [x] Kyverno pod security policies (6) → `security/kyverno/`
- [x] OPA policy → `security/opa/`
- [x] Sigma detection rules (3) → `security/sigma/`
- [x] Trivy scanning config → `security/trivy/`
- [x] Prometheus alert rules → `monitoring/prometheus/`
- [x] Grafana dashboard → `monitoring/grafana/`
- [x] AlertManager config → `monitoring/alertmanager/`
- [x] Loki log config → `monitoring/loki/`
- [x] ArgoCD GitOps application → `gitops/argocd/`
- [x] Kustomize base manifests → `gitops/base/`
- [x] Environment overlays → `gitops/overlays/`

### Refactored (adapted for RideFlow)
- [x] ArgoCD application.yaml → renamed to rideflow-platform
- [x] Base deployment.yaml → Node.js container port 3000, ECR registry

### Built from Scratch
- [x] Business model canvas → `docs/saas/BUSINESS_MODEL.md`
- [x] Asset extraction manifest → `docs/saas/ASSET_EXTRACTION_MANIFEST.md`
- [x] Architecture diagram → `docs/saas/ARCHITECTURE.md`
- [x] Cost analysis → `docs/saas/DEPLOYMENT_COST_ANALYSIS.md`

## Phase 2: Core SaaS Services (Days 3-7) - COMPLETED

### Built from Scratch
- [x] **tenant-service** — Full service with:
  - Prisma schema (Tenant, TenantMember, ApiKey, UsageRecord)
  - CRUD operations, lifecycle management (trial/active/suspend/cancel)
  - API key generation/validation/revocation
  - Usage tracking and metrics
  - Feature flag management per tenant
  - Plan-based limits (Starter/Growth/Enterprise)
  - REST API routes with Zod validation

- [x] **billing-service** — Full service with:
  - Prisma schema (Subscription, Invoice, UsageMeter, WebhookEvent)
  - Stripe customer + subscription creation with trial
  - Plan upgrades with proration
  - Subscription cancellation (immediate + end-of-period)
  - Billing portal session creation
  - Usage metering pipeline
  - Webhook handler (idempotent, with event deduplication)
  - Dunning flow for failed payments
  - Invoice history and retrieval

- [x] **Shared middleware**:
  - `tenant.ts` — Tenant context extraction (JWT, header, subdomain, API key)
  - `rbac.ts` — Role hierarchy (SUPER_ADMIN > ADMIN > USER > GUEST), permission checks, tenant access control
  - `apiKey.ts` — API key authentication, scope validation

## Phase 3: Frontend (Days 7-10) - COMPLETED

### Built from Scratch
- [x] **Landing page** (`apps/web-app/landing/`) — Conversion-optimized with:
  - Hero section with email capture
  - Social proof stats
  - Feature grid (6 features)
  - 3-tier pricing table (Starter/Growth/Enterprise)
  - CTA section
  - Footer with navigation
  - WCAG 2.1 AA accessibility

- [x] **SaaS Admin Dashboard** (`apps/web-app/saas-admin/`) — Platform admin with:
  - Overview tab: 6 KPI metric cards, recent tenants table
  - Tenants tab: searchable tenant list with CRUD
  - System Health tab: per-service health monitoring
  - Feature Flags tab: global flag management
  - Revenue tab placeholder

## Phase 4: Integration & Hardening (Days 10-12) - TODO

### Extend Existing Services
- [ ] **api-gateway** — Add tenant routing middleware, API key auth passthrough
- [ ] **auth-service** — Add RBAC claims to JWT, tenant-scoped tokens, MFA endpoints
- [ ] **user-service** — Add tenant-scoped user management
- [ ] **notification-service** — Add billing event notifications (trial ending, payment failed, plan changed)

### Build
- [ ] Onboarding flow: signup → email verify → create tenant → trial start → first ride setup wizard
- [ ] Email templates: welcome, trial ending, payment failed, payment success, plan upgraded
- [ ] PostHog analytics integration on landing page + dashboard
- [ ] Referral system: unique invite links, attribution tracking

## Phase 5: Production Hardening (Days 12-14) - TODO

### Security
- [ ] Penetration testing on tenant isolation
- [ ] RLS policy implementation in PostgreSQL for multi-tenant queries
- [ ] API key rotation mechanism
- [ ] Audit logging for all admin actions
- [ ] Rate limiting per API key with Redis

### Testing
- [ ] Unit tests for tenant-service (80%+ coverage)
- [ ] Unit tests for billing-service (80%+ coverage)
- [ ] Integration tests for Stripe webhook handling
- [ ] E2E tests for signup → subscribe → first ride flow
- [ ] Load testing for multi-tenant query isolation

### DevOps
- [ ] GitHub Actions pipeline (as documented in DEPLOYMENT_COST_ANALYSIS.md)
- [ ] Terraform modules for billing-service and tenant-service RDS
- [ ] Helm charts for new services
- [ ] Health check endpoints wired to Kubernetes probes
- [ ] CloudWatch alarms for billing webhook failures

---

## What's Reused vs New — Summary

| Category | Reused from Factory | Built from Scratch | Extended Existing |
|----------|-------------------|--------------------|-------------------|
| Infrastructure | 28 files (compliance, security, monitoring, gitops) | 0 | 2 (adapted for RideFlow) |
| Backend Services | 0 (Python stack, not compatible) | 2 services (tenant, billing) | 4 services (gateway, auth, user, notif) |
| Shared Middleware | 0 | 3 modules (tenant, rbac, apiKey) | 1 (middleware index) |
| Frontend | 0 | 2 apps (landing, saas-admin) | 0 |
| Documentation | 0 | 5 documents (biz model, manifest, arch, cost, roadmap) | 0 |

**Total new code: ~3,000 lines across 25+ files**
**Total extracted assets: 28 files from citadel-saas-factory**
