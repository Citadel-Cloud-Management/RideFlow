# RideFlow SaaS Architecture

## System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           INTERNET / CLIENTS                                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌─────────────┐  │
│  │ Rider App│  │Driver App│  │Admin Panel│  │Landing Pg│  │ 3rd Party   │  │
│  │(React/   │  │(React/   │  │(React/   │  │(React/   │  │ API Clients │  │
│  │ Flutter) │  │ Flutter) │  │ Vite)    │  │ Vite)    │  │ (REST API)  │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────┬──────┘  │
└───────┼──────────────┼──────────────┼──────────────┼──────────────┼─────────┘
        │              │              │              │              │
        ▼              ▼              ▼              ▼              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         AWS EDGE LAYER                                      │
│  ┌─────────────┐  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ CloudFront  │  │  Route 53   │  │   AWS WAF     │  │  ACM (TLS/SSL)  │  │
│  │ (CDN)       │  │  (DNS)      │  │  (DDoS/Bot)   │  │  (Certificates) │  │
│  └──────┬──────┘  └──────┬──────┘  └──────┬───────┘  └─────────────────┘  │
└─────────┼────────────────┼────────────────┼────────────────────────────────┘
          │                │                │
          ▼                ▼                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      APPLICATION LOAD BALANCER (ALB)                        │
│           ┌──────────────────────────────────────────────┐                  │
│           │  Rate Limiting │ API Key Auth │ Tenant Router │                  │
│           └──────────────────────┬───────────────────────┘                  │
└─────────────────────────────────┼───────────────────────────────────────────┘
                                  │
          ┌───────────────────────┼───────────────────────┐
          ▼                       ▼                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     AMAZON EKS CLUSTER                                      │
│                                                                             │
│  ┌─── SaaS Platform Services (NEW) ─────────────────────────────────────┐  │
│  │                                                                       │  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐               │  │
│  │  │ tenant-svc   │  │ billing-svc  │  │ saas-admin   │               │  │
│  │  │              │  │              │  │  -svc         │               │  │
│  │  │ • Tenant CRUD│  │ • Stripe sub │  │ • Metrics    │               │  │
│  │  │ • Isolation  │  │ • Metering   │  │ • Tenants    │               │  │
│  │  │ • Provision  │  │ • Invoices   │  │ • Feature    │               │  │
│  │  │ • Settings   │  │ • Webhooks   │  │   flags      │               │  │
│  │  │ • Feature    │  │ • Dunning    │  │ • Health     │               │  │
│  │  │   flags      │  │ • Usage bill │  │ • Audit log  │               │  │
│  │  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘               │  │
│  │         │                 │                  │                        │  │
│  └─────────┼─────────────────┼──────────────────┼───────────────────────┘  │
│            │                 │                  │                           │
│  ┌─── Core Platform Services (EXISTING 19) ─────────────────────────────┐  │
│  │                                                                       │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │  │
│  │  │api-gateway │  │auth-service│  │user-service│  │ride-service│     │  │
│  │  │• Routing   │  │• JWT/OAuth │  │• Profiles  │  │• Lifecycle │     │  │
│  │  │• Rate limit│  │• MFA       │  │• KYC       │  │• Matching  │     │  │
│  │  │• API keys  │  │• SSO       │  │• Prefs     │  │• Tracking  │     │  │
│  │  │• Tenant ctx│  │• RBAC      │  │            │  │            │     │  │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │  │
│  │                                                                       │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │  │
│  │  │payment-svc │  │matching-svc│  │pricing-svc │  │notif-svc   │     │  │
│  │  │• Multi-gate│  │• Algorithm │  │• Surge     │  │• Push/SMS  │     │  │
│  │  │• Stripe    │  │• ML model  │  │• Dynamic   │  │• Email     │     │  │
│  │  │• PayPal    │  │• Proximity │  │• Fare calc │  │• In-app    │     │  │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │  │
│  │                                                                       │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │  │
│  │  │analytics   │  │subscription│  │loyalty-svc │  │pooling-svc │     │  │
│  │  │-service    │  │-service    │  │• Rewards   │  │• Ride share│     │  │
│  │  │• BI        │  │• Plans     │  │• Points    │  │• Route opt │     │  │
│  │  │• Dashboards│  │• Trials    │  │• Tiers     │  │            │     │  │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │  │
│  │                                                                       │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐     │  │
│  │  │negotiation │  │driver-fin  │  │fraud-svc   │  │admin-svc   │     │  │
│  │  │-service    │  │-service    │  │• Detection │  │• Fleet mgmt│     │  │
│  │  │• Fare nego │  │• Payouts   │  │• Velocity  │  │• Operations│     │  │
│  │  └────────────┘  └────────────┘  └────────────┘  └────────────┘     │  │
│  │                                                                       │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────────────────────┐     │  │
│  │  │ai-service  │  │marketing   │  │ api-gateway (tenant-aware) │     │  │
│  │  │• ML predict│  │-service    │  │ Injects X-Tenant-ID into   │     │  │
│  │  │• Forecasting│ │• Campaigns │  │ all downstream requests    │     │  │
│  │  └────────────┘  └────────────┘  └────────────────────────────┘     │  │
│  │                                                                       │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
          │              │              │              │
          ▼              ▼              ▼              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        DATA LAYER                                           │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ RDS Postgres │  │ ElastiCache  │  │ Amazon MSK   │  │ Amazon S3    │   │
│  │ (per-tenant  │  │ Redis 7      │  │ (Kafka)      │  │ (assets,     │   │
│  │  schema or   │  │ • Sessions   │  │ • Events     │  │  uploads,    │   │
│  │  RLS)        │  │ • Cache      │  │ • Audit log  │  │  backups)    │   │
│  │              │  │ • Rate limit │  │ • Metering   │  │              │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                     │
│  │ DocumentDB   │  │ OpenSearch   │  │ Secrets Mgr  │                     │
│  │ (MongoDB)    │  │ (search,     │  │ (JWT keys,   │                     │
│  │ • Geospatial │  │  analytics)  │  │  API keys,   │                     │
│  │ • Driver loc │  │              │  │  Stripe keys)│                     │
│  └──────────────┘  └──────────────┘  └──────────────┘                     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     OBSERVABILITY LAYER                                      │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ CloudWatch   │  │ X-Ray        │  │ Sentry       │  │ PostHog      │   │
│  │ • Metrics    │  │ • Traces     │  │ • Errors     │  │ • Product    │   │
│  │ • Logs       │  │ • Service map│  │ • Perf       │  │   analytics  │   │
│  │ • Alarms     │  │              │  │              │  │ • Funnels    │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐                                        │
│  │ Prometheus   │  │ Grafana      │  (self-hosted on EKS for K8s metrics)  │
│  │ • K8s metrics│  │ • Dashboards │                                        │
│  └──────────────┘  └──────────────┘                                        │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                     EXTERNAL INTEGRATIONS                                   │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Stripe       │  │ SendGrid /   │  │ Twilio       │  │ Google Maps  │   │
│  │ • Billing    │  │ AWS SES      │  │ • SMS        │  │ • Geocoding  │   │
│  │ • Subscr.    │  │ • Email      │  │ • Voice      │  │ • Directions │   │
│  │ • Invoices   │  │ • Templates  │  │              │  │ • ETA        │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                     │
│  │ OpenAI       │  │ Firebase     │  │ PayPal /     │                     │
│  │ • Copilot    │  │ • Push notif │  │ Paystack /   │                     │
│  │ • Support AI │  │ • Analytics  │  │ Flutterwave  │                     │
│  │ • Forecasting│  │              │  │ (alt gateways│                     │
│  └──────────────┘  └──────────────┘  └──────────────┘                     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Multi-Tenancy Strategy

```
┌─────────────────────────────────────────────┐
│           TENANT ISOLATION MODEL            │
│                                             │
│  Option A: Schema-per-tenant (Enterprise)   │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐      │
│  │tenant_a │ │tenant_b │ │tenant_c │      │
│  │(schema) │ │(schema) │ │(schema) │      │
│  └────┬────┘ └────┬────┘ └────┬────┘      │
│       └────────────┼──────────┘             │
│                    ▼                        │
│           ┌────────────────┐                │
│           │  PostgreSQL    │                │
│           │  (shared DB)   │                │
│           └────────────────┘                │
│                                             │
│  Option B: RLS (Starter/Growth)             │
│  ┌─────────────────────────────┐           │
│  │  Shared tables with         │           │
│  │  tenant_id column + RLS     │           │
│  │  policies                    │           │
│  └─────────────────────────────┘           │
│                                             │
│  Request Flow:                              │
│  API Gateway → Extract tenant from:         │
│    1. JWT claim (tenant_id)                 │
│    2. Subdomain (acme.rideflow.io)          │
│    3. API key lookup                        │
│  → Set X-Tenant-ID header                   │
│  → All downstream services enforce          │
│    tenant isolation at query level           │
└─────────────────────────────────────────────┘
```

## Billing Architecture

```
┌──────────────────────────────────────────────────────────┐
│                  BILLING FLOW                            │
│                                                          │
│  Signup → Trial (14d) → Subscribe → Active → Renewal    │
│                              │                           │
│                              ▼                           │
│  ┌──────────────────────────────────────────────────┐   │
│  │              billing-service                      │   │
│  │                                                    │   │
│  │  ┌─────────────┐  ┌──────────────┐              │   │
│  │  │ Subscription│  │ Usage Meter  │              │   │
│  │  │ Manager     │  │              │              │   │
│  │  │ • Create    │  │ • Rides/mo   │              │   │
│  │  │ • Upgrade   │  │ • API calls  │              │   │
│  │  │ • Downgrade │  │ • Storage    │              │   │
│  │  │ • Cancel    │  │ • Notifs     │              │   │
│  │  │ • Prorate   │  │              │              │   │
│  │  └──────┬──────┘  └──────┬───────┘              │   │
│  │         │                │                        │   │
│  │         ▼                ▼                        │   │
│  │  ┌─────────────────────────────────┐             │   │
│  │  │        Stripe API               │             │   │
│  │  │  • Customers                    │             │   │
│  │  │  • Subscriptions                │             │   │
│  │  │  • Payment Intents              │             │   │
│  │  │  • Invoices                     │             │   │
│  │  │  • Usage Records                │             │   │
│  │  │  • Webhooks                     │             │   │
│  │  └─────────────────────────────────┘             │   │
│  │                                                    │   │
│  │  Webhook Events:                                  │   │
│  │  • invoice.paid → activate/renew                  │   │
│  │  • invoice.payment_failed → dunning flow          │   │
│  │  • customer.subscription.updated → sync plan      │   │
│  │  • customer.subscription.deleted → deactivate     │   │
│  └──────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────┘
```

## RBAC Model

```
┌──────────────────────────────────────────────────────────┐
│                    ROLE HIERARCHY                         │
│                                                          │
│  Super Admin (platform owner)                            │
│  ├── Full system access                                  │
│  ├── Manage all tenants                                  │
│  ├── View platform metrics (MRR, churn, health)          │
│  ├── Feature flag management                             │
│  └── Billing configuration                               │
│                                                          │
│  Tenant Admin (customer organization admin)              │
│  ├── Manage own tenant users                             │
│  ├── View tenant analytics                               │
│  ├── Configure tenant settings                           │
│  ├── Manage billing/subscription                         │
│  └── API key management                                  │
│                                                          │
│  Tenant User (operator within tenant)                    │
│  ├── Operate within assigned permissions                 │
│  ├── View dashboards                                     │
│  ├── Manage rides/drivers/fleet                          │
│  └── Limited settings access                             │
│                                                          │
│  Guest (read-only / public API)                          │
│  ├── Read-only API access                                │
│  ├── Public endpoints only                               │
│  └── Rate limited                                        │
│                                                          │
│  Permission Model: role → permissions[] → resources[]    │
│  Enforcement: JWT claims + middleware guard               │
└──────────────────────────────────────────────────────────┘
```

## Folder Structure (Reused vs New Code)

```
RideFlow/
├── Ride-Hailing-Platform/
│   └── rideflow/
│       ├── apps/
│       │   ├── web-app/
│       │   │   ├── admin/          [EXISTING] Fleet management dashboard
│       │   │   ├── driver/         [EXISTING] Driver app
│       │   │   ├── rider/          [EXISTING] Rider app
│       │   │   ├── saas-admin/     [NEW] Platform admin (MRR, tenants, health)
│       │   │   └── landing/        [NEW] Marketing site + pricing page
│       │   └── mobile-app/         [EXISTING] Flutter mobile
│       ├── backend/
│       │   ├── services/
│       │   │   ├── api-gateway/    [EXTEND] Add tenant routing, API key auth
│       │   │   ├── auth-service/   [EXTEND] Add RBAC, MFA, SSO, tenant auth
│       │   │   ├── user-service/   [EXTEND] Add tenant-scoped user management
│       │   │   ├── ride-service/   [EXISTING] Core ride lifecycle
│       │   │   ├── payment-service/[EXISTING] Multi-gateway payments
│       │   │   ├── billing-service/[NEW] Stripe subscriptions, metering, dunning
│       │   │   ├── tenant-service/ [NEW] Tenant CRUD, provisioning, isolation
│       │   │   ├── saas-admin-svc/ [NEW] Platform metrics, feature flags
│       │   │   ├── ... (16 more existing services)
│       │   │   └── onboarding-svc/ [NEW] Signup → trial → activation flows
│       │   └── shared/
│       │       ├── middleware/
│       │       │   ├── tenant.ts   [NEW] Tenant context middleware
│       │       │   ├── rbac.ts     [NEW] Permission guard middleware
│       │       │   └── api-key.ts  [NEW] API key authentication
│       │       └── types/
│       │           ├── tenant.ts   [NEW] Tenant types
│       │           └── billing.ts  [NEW] Billing types
│       ├── packages/               [EXISTING] shared-types, shared-schemas
│       ├── infrastructure/
│       │   └── terraform/          [EXISTING + EXTRACTED] AWS IaC
│       └── tests/                  [EXISTING + NEW] E2E for SaaS flows
├── compliance/                     [EXTRACTED] From citadel-saas-factory
│   ├── frameworks/                 8 compliance framework YAML files
│   └── policies/                   5 security policy YAML files
├── security/                       [EXTRACTED] From citadel-saas-factory
│   ├── falco/                      Runtime security rules
│   ├── kyverno/                    6 K8s pod security policies
│   ├── opa/                        Policy enforcement
│   ├── sigma/                      3 SIEM detection rules
│   └── trivy/                      Container scanning config
├── monitoring/                     [EXTRACTED + ADAPTED]
│   ├── prometheus/                 Alert rules
│   ├── grafana/                    Dashboard JSON
│   ├── alertmanager/               Alert routing
│   └── loki/                       Log aggregation
├── gitops/                         [EXTRACTED + ADAPTED]
│   ├── argocd/                     Application CRDs
│   ├── base/                       K8s base manifests
│   └── overlays/                   Environment overlays
├── docs/
│   ├── saas/                       [NEW] Business model, architecture, manifest
│   └── adr/                        [EXISTING]
└── .claude/                        [EXISTING + ENHANCED]
```
