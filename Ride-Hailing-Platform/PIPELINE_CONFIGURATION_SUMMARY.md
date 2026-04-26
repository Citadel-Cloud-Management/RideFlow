# Pipeline Configuration Summary
# RideFlow Platform - Azure DevOps Pipelines

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Created:** 2025-12-02

---

## Overview

This document provides a quick reference for all pipeline configurations, variable groups, service connections, and environments required for the RideFlow platform.

---

## Pipeline Summary Table

| # | Pipeline Name | YAML File | Folder | Trigger | Duration | Purpose |
|---|---------------|-----------|--------|---------|----------|---------|
| 1 | RideFlow-Build | azure-pipelines-build.yml | \Build | main, dev, feature/* | 45-60m | Build & test all services |
| 2 | RideFlow-CI | azure-pipelines-ci.yml | \CI | main, develop, staging | 5-10m | Lightweight CI validation |
| 3 | RideFlow-Release | azure-pipelines-release.yml | \Release | Manual | 90-120m | Multi-env deployment |
| 4 | RideFlow-Infrastructure | azure-pipelines-infra.yml | \Infrastructure | main (terraform/**) | 30-45m | Terraform infrastructure |
| 5 | RideFlow-Deploy-Staging | azure-pipelines-cd-staging.yml | \Deploy | Pipeline (CI/staging) | 15-20m | Staging deployment |
| 6 | RideFlow-Deploy-Production | azure-pipelines-cd-prod.yml | \Deploy | Manual | 45-60m | Production deployment |

---

## Service Connections Required

### Container Registry

| Name | Type | Registry | Purpose |
|------|------|----------|---------|
| rideflow-acr-connection | Docker Registry | rideflowacr.azurecr.io | Push/pull container images |

### Kubernetes Clusters

| Name | Type | Cluster | Namespace | Environment |
|------|------|---------|-----------|-------------|
| rideflow-aks-dev-connection | Kubernetes | rideflow-aks-dev | rideflow-dev | Development |
| rideflow-aks-staging-connection | Kubernetes | rideflow-aks-staging | rideflow-staging | Staging |
| rideflow-aks-prod-connection | Kubernetes | rideflow-aks-prod | rideflow-prod | Production |

### Azure Subscription

| Name | Type | Subscription | Purpose |
|------|------|--------------|---------|
| rideflow-azure-subscription | Azure Resource Manager | [Your subscription] | Infrastructure provisioning |
| Azure-Production | Azure Resource Manager | [Your subscription] | Deployment operations |

---

## Variable Groups Configuration

### Group 1: RideHailing-Shared

**Used by:** RideFlow-CI, RideFlow-Deploy-Staging, RideFlow-Deploy-Production

| Variable | Value | Secret |
|----------|-------|--------|
| ACR_NAME | rideflowacr | No |
| DOCKER_BUILDKIT | 1 | No |
| HELM_VERSION | 3.13.0 | No |
| NODE_VERSION | 20.x | No |
| GO_VERSION | 1.21.x | No |
| PYTHON_VERSION | 3.11 | No |

### Group 2: RideHailing-Dev

**Used by:** RideFlow-CI

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | dev | No |
| AKS_CLUSTER | aks-ridehailing-dev | No |
| RESOURCE_GROUP | rg-ridehailing-dev | No |
| LOG_LEVEL | debug | No |

### Group 3: RideHailing-Staging

**Used by:** RideFlow-Deploy-Staging

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | staging | No |
| AKS_CLUSTER | aks-ridehailing-staging | No |
| RESOURCE_GROUP | rg-ridehailing-staging | No |
| ACR_NAME | acrridehailingstaging | No |
| LOG_LEVEL | info | No |

### Group 4: RideHailing-Production

**Used by:** RideFlow-Deploy-Production

| Variable | Value | Secret |
|----------|-------|--------|
| ENVIRONMENT | production | No |
| AKS_CLUSTER | aks-ridehailing-prod | No |
| RESOURCE_GROUP | rg-ridehailing-prod | No |
| ACR_NAME | acrridehailingprod | No |
| LOG_LEVEL | warn | No |

### Group 5: rideflow-dev-variables

**Used by:** RideFlow-Release (Dev stage)

| Variable | Example Value | Secret | Notes |
|----------|---------------|--------|-------|
| POSTGRES_PASSWORD | [Generate] | Yes | PostgreSQL admin password |
| MONGODB_PASSWORD | [Generate] | Yes | MongoDB admin password |
| REDIS_PASSWORD | [Generate] | Yes | Redis password |
| JWT_ACCESS_SECRET | [Random 64 chars] | Yes | JWT signing key |
| JWT_REFRESH_SECRET | [Random 64 chars] | Yes | JWT refresh token key |

**Password Generation Commands:**
```bash
# PostgreSQL password
openssl rand -base64 32

# JWT secrets
openssl rand -hex 64
```

### Group 6: rideflow-staging-variables

**Used by:** RideFlow-Release (Staging stage)

| Variable | Secret | Notes |
|----------|--------|-------|
| POSTGRES_PASSWORD | Yes | Use different password than dev |
| MONGODB_PASSWORD | Yes | Use different password than dev |
| REDIS_PASSWORD | Yes | Use different password than dev |
| JWT_ACCESS_SECRET | Yes | Use different secret than dev |
| JWT_REFRESH_SECRET | Yes | Use different secret than dev |
| STRIPE_SECRET_KEY | Yes | Stripe test API key |
| STRIPE_WEBHOOK_SECRET | Yes | Stripe webhook signing secret |
| GOOGLE_MAPS_API_KEY | Yes | Google Maps API key |

### Group 7: rideflow-prod-variables

**Used by:** RideFlow-Release (Production stage)

| Variable | Secret | Notes |
|----------|--------|-------|
| POSTGRES_PASSWORD | Yes | Strong production password |
| MONGODB_PASSWORD | Yes | Strong production password |
| REDIS_PASSWORD | Yes | Strong production password |
| JWT_ACCESS_SECRET | Yes | Production JWT secret |
| JWT_REFRESH_SECRET | Yes | Production JWT refresh secret |
| STRIPE_SECRET_KEY | Yes | Stripe PRODUCTION API key |
| STRIPE_WEBHOOK_SECRET | Yes | Production webhook secret |
| GOOGLE_MAPS_API_KEY | Yes | Google Maps API key |
| TWILIO_AUTH_TOKEN | Yes | Twilio authentication token |
| SENDGRID_API_KEY | Yes | SendGrid email API key |
| SLACK_WEBHOOK_URL | Yes | Team notifications webhook |
| SNYK_TOKEN | Yes | Security scanning token |
| INFRACOST_API_KEY | Yes | Cost estimation API key |
| GRAFANA_ADMIN_PASSWORD | Yes | Monitoring dashboard password |

---

## Environments Configuration

| Environment Name | Description | Approvals | Timeout | Used By |
|------------------|-------------|-----------|---------|---------|
| rideflow-dev | Development environment | None | N/A | RideFlow-Release |
| rideflow-staging | Staging environment | Optional (1) | 24h | RideFlow-Release |
| rideflow-production | Production environment | REQUIRED (2) | 24h | RideFlow-Release |
| RideHailing-Staging | Staging deployment | None | N/A | RideFlow-Deploy-Staging |
| RideHailing-Production | Production deployment | REQUIRED (1) | 24h | RideFlow-Deploy-Production |
| rideflow-infra-dev | Dev infrastructure | None | N/A | RideFlow-Infrastructure |
| rideflow-infra-staging | Staging infrastructure | None | N/A | RideFlow-Infrastructure |
| rideflow-infra-production | Prod infrastructure | REQUIRED (2) | 24h | RideFlow-Infrastructure |

---

## Trigger Configurations

### Branch Triggers

| Pipeline | Branches | Path Exclusions |
|----------|----------|-----------------|
| RideFlow-Build | main, dev, feature/* | docs/**, *.md |
| RideFlow-CI | main, develop, staging, feature/*, release/*, hotfix/* | README.md, docs/**, **/*.md |
| RideFlow-Release | Manual (none) | N/A |
| RideFlow-Infrastructure | main | Only: infrastructure/terraform/** |
| RideFlow-Deploy-Staging | Pipeline (RideHailing-CI/staging) | N/A |
| RideFlow-Deploy-Production | Manual (none) | N/A |

### PR Triggers

| Pipeline | Target Branches |
|----------|-----------------|
| RideFlow-Build | main, dev |
| RideFlow-CI | main, develop, staging |
| RideFlow-Release | None |
| RideFlow-Infrastructure | main |
| RideFlow-Deploy-Staging | None |
| RideFlow-Deploy-Production | None |

---

## Agent Pool Settings

**All pipelines use:**
- **Pool:** Azure Pipelines
- **VM Image:** ubuntu-latest
- **Specifications:** 2 vCPUs, 7 GB RAM

**Special Requirements:**
- RideFlow-Infrastructure: Terraform installed
- RideFlow-Build: Docker, Node.js, Go, Python, Flutter
- RideFlow-Deploy-*: kubectl, Helm

---

## Deployment Strategies

### RideFlow-Release Pipeline

| Environment | Strategy | Details |
|-------------|----------|---------|
| Dev | Direct | Immediate deployment, no approval |
| Staging | Canary | Increments: 25%, 50%, 100% with monitoring |
| Production | Blue-Green | Deploy to green, test, switch traffic, monitor |

### RideFlow-Deploy-Production Pipeline

| Stage | Strategy | Details |
|-------|----------|---------|
| Deploy | Canary | Increments: 25%, 50%, 100% |
| Monitor | Automated | 30s between increments, error rate checking |
| Rollback | Automatic | Triggers on high error rates |

---

## Approval Gate Configuration

### Production Deployment (RideFlow-Release)

**Environment:** rideflow-production

**Approvers:**
- DevOps Lead (required)
- Engineering Manager (required)

**Instructions:**
```
Please review the staging deployment and approve production release.

Build ID: $(resources.pipeline.buildPipeline.runID)
Commit: $(Build.SourceVersion)

Staging URL: https://staging.rideflow.io

Checklist:
- [ ] Staging tests passed
- [ ] No critical bugs
- [ ] Performance acceptable
- [ ] Rollback plan ready
```

**Timeout:** 24 hours
**Action on timeout:** Reject

---

### Production Infrastructure (RideFlow-Infrastructure)

**Environment:** rideflow-infra-production

**Approvers:**
- DevOps Team (minimum 2)
- Platform Team (minimum 1)

**Instructions:**
```
CRITICAL: This will apply infrastructure changes to PRODUCTION.

Please review:
1. Terraform plan in tfplan-production artifact
2. Cost estimates
3. Impact on running services

Only approve if you are certain these changes are safe.
```

**Timeout:** 24 hours
**Action on timeout:** Reject

---

### Production Deployment (RideFlow-Deploy-Production)

**Environment:** RideHailing-Production

**Approvers:**
- devops@citadelcloudmanagement.com (or specific users)

**Instructions:**
```
Please review and approve production deployment.
Verify all tests have passed in staging.

Staging URL: [To be configured]
Test results: Review pipeline run
```

**Timeout:** 24 hours
**Action on timeout:** Reject

---

## Pipeline Dependencies

```
RideFlow-Build (main)
    ├── Builds Docker images
    ├── Publishes artifacts (manifests, charts)
    └── Triggers → RideFlow-Release (if main/dev branch)

RideFlow-Release
    ├── Consumes: RideFlow-Build artifacts
    ├── Deploys: Dev → Staging → Production
    └── Requires: rideflow-*-variables groups

RideFlow-Infrastructure
    ├── Independent (Terraform)
    ├── Creates: AKS, ACR, databases, networking
    └── Must run before: RideFlow-Release

RideFlow-CI (main/develop/staging)
    ├── Lightweight validation
    └── Triggers → RideFlow-Deploy-Staging (if staging branch)

RideFlow-Deploy-Staging
    ├── Consumes: RideFlow-CI artifacts (staging)
    └── Deploys to: AKS staging

RideFlow-Deploy-Production
    ├── Manual trigger only
    ├── Canary deployment
    └── Requires approval
```

---

## Artifacts Produced

### RideFlow-Build

| Artifact Name | Contents | Size | Used By |
|---------------|----------|------|---------|
| kubernetes-manifests | K8s YAML files with updated image tags | ~500 KB | RideFlow-Release |
| helm-charts | Helm charts for all services | ~2 MB | RideFlow-Release |
| build-report | JSON build metadata | ~10 KB | Documentation |
| rider-app-apk | Android APK (rider app) | ~50 MB | Mobile distribution |
| driver-app-apk | Android APK (driver app) | ~50 MB | Mobile distribution |

### RideFlow-Infrastructure

| Artifact Name | Contents | Size | Used By |
|---------------|----------|------|---------|
| tfplan-dev | Terraform plan for dev | ~100 KB | Apply stage |
| tfplan-staging | Terraform plan for staging | ~100 KB | Apply stage |
| tfplan-production | Terraform plan for production | ~100 KB | Apply stage |
| terraform-outputs-dev | Dev environment outputs | ~10 KB | Configuration |
| terraform-outputs-staging | Staging environment outputs | ~10 KB | Configuration |
| terraform-outputs-production | Production environment outputs | ~10 KB | Configuration |
| tfsec-report | Security scan report | ~50 KB | Security review |
| infra-validation-report | Validation status | ~10 KB | Documentation |

---

## Services Built by RideFlow-Build

### Node.js Services (6)
1. auth-service
2. user-service
3. driver-service
4. payment-service
5. notification-service
6. location-service

### Go Services (2)
7. trip-service
8. dispatch-engine

### Python Services (3)
9. pricing-service
10. analytics-service
11. ai-ml-service

### Frontend (1)
12. admin-portal (React)

### Mobile Apps (2)
13. rider-app (Flutter)
14. driver-app (Flutter)

**Total: 14 components**

---

## Resource Requirements

### Azure Resources Created by Infrastructure Pipeline

| Resource Type | Dev | Staging | Production | Purpose |
|---------------|-----|---------|------------|---------|
| AKS Cluster | 1 | 1 | 1 | Container orchestration |
| Node Pool | 1 (2 nodes) | 1 (3 nodes) | 1 (5 nodes) | Compute |
| PostgreSQL | 1 | 1 | 1 | Relational database |
| MongoDB | 1 | 1 | 1 | Document database |
| Redis Cache | 1 | 1 | 1 | Caching & sessions |
| Container Registry | Shared | Shared | 1 | Container images |
| Virtual Network | 1 | 1 | 1 | Network isolation |
| Load Balancer | 1 | 1 | 1 | Traffic distribution |
| Storage Account | 1 | 1 | 1 | State & backups |
| Key Vault | 1 | 1 | 1 | Secrets management |

### Estimated Monthly Costs

| Environment | Estimated Cost | Notes |
|-------------|----------------|-------|
| Development | $500-800/month | Minimal resources |
| Staging | $800-1,200/month | Reduced capacity |
| Production | $2,000-3,500/month | Full redundancy & scale |

*Costs based on East US region, standard tier services*

---

## Health Check Endpoints

All services expose health endpoints for monitoring:

| Service | Endpoint | Expected Response |
|---------|----------|-------------------|
| Auth Service | /api/auth/health | 200 OK |
| User Service | /api/user/health | 200 OK |
| Driver Service | /api/driver/health | 200 OK |
| Trip Service | /api/trip/health | 200 OK |
| Dispatch Engine | /api/dispatch/health | 200 OK |
| Pricing Service | /api/pricing/health | 200 OK |
| Payment Service | /api/payment/health | 200 OK |
| Notification Service | /api/notification/health | 200 OK |
| Location Service | /api/location/health | 200 OK |
| Analytics Service | /api/analytics/health | 200 OK |
| AI/ML Service | /api/ai-ml/health | 200 OK |

---

## Monitoring & Observability

### Tools Installed by Infrastructure Pipeline

| Tool | Purpose | Access URL |
|------|---------|------------|
| Prometheus | Metrics collection | http://monitoring.rideflow.io/prometheus |
| Grafana | Metrics visualization | http://monitoring.rideflow.io |
| Loki | Log aggregation | Integrated with Grafana |
| Alertmanager | Alert routing | http://monitoring.rideflow.io/alertmanager |

### Key Metrics to Monitor

- **Application:**
  - Request rate (RPS)
  - Error rate (%)
  - Response time (p50, p95, p99)
  - Active connections

- **Infrastructure:**
  - CPU utilization (%)
  - Memory usage (%)
  - Disk I/O
  - Network throughput

- **Business:**
  - Active rides
  - Driver availability
  - Payment success rate
  - User registrations

---

## Security Considerations

### Secrets Management

**Never commit these to repository:**
- Database passwords
- API keys
- JWT secrets
- Service principal credentials
- Webhook URLs

**Use variable groups with:**
- Secret flag enabled
- Limited pipeline access
- Regular rotation schedule

### RBAC Permissions Required

**For Service Connections:**
- AcrPush (Container Registry)
- Azure Kubernetes Service Cluster User Role
- Contributor (for infrastructure)

**For Pipelines:**
- Build Administrator (to create/edit)
- Release Administrator (for releases)

### Compliance

- [ ] All secrets stored in Key Vault
- [ ] Audit logging enabled
- [ ] Network security groups configured
- [ ] TLS/SSL certificates for ingress
- [ ] Regular security scans (Snyk, tfsec)
- [ ] Vulnerability patching process

---

## Rollback Procedures

### Application Rollback (RideFlow-Release)

**Automated (Blue-Green):**
```bash
# Automatically reverts on deployment failure
kubectl patch service rideflow -n rideflow-prod \
  -p '{"spec":{"selector":{"deployment":"blue"}}}'
```

**Manual Rollback:**
```bash
# Rollback to previous Helm release
helm rollback rideflow-green -n rideflow-prod
```

### Infrastructure Rollback (RideFlow-Infrastructure)

**Terraform Rollback:**
```bash
# Restore previous state
az storage blob copy start \
  --account-name rideflowterraformstate \
  --destination-blob production.tfstate \
  --source-container tfstate-backups \
  --source-blob production-[TIMESTAMP].tfstate
```

---

## Support & Maintenance

### Pipeline Maintenance Schedule

- **Weekly:** Review failed builds, update dependencies
- **Monthly:** Rotate secrets, review security scans
- **Quarterly:** Update agent images, review costs

### Escalation Path

1. **Build Failures:** DevOps team
2. **Deployment Issues:** Platform team
3. **Infrastructure Problems:** Cloud architects
4. **Security Incidents:** Security team

### Contact Information

- **DevOps Team:** devops@citadelcloudmanagement.com
- **Platform Team:** platform@citadelcloudmanagement.com
- **On-Call:** [PagerDuty/Slack channel]

---

## Quick Start Checklist

### Initial Setup (One-time)

- [ ] 1. Create service connections (ACR, AKS, Azure)
- [ ] 2. Create variable groups (7 groups)
- [ ] 3. Add secrets to variable groups
- [ ] 4. Create environments (8 environments)
- [ ] 5. Configure approval gates (3 production environments)
- [ ] 6. Run import script or manual import
- [ ] 7. Verify all pipelines created
- [ ] 8. Test build pipeline
- [ ] 9. Run infrastructure pipeline
- [ ] 10. Test release pipeline to dev

### Regular Operations

- [ ] 1. Commit code to feature branch
- [ ] 2. Create PR to dev/main
- [ ] 3. RideFlow-CI validates automatically
- [ ] 4. Merge triggers RideFlow-Build
- [ ] 5. Build artifacts used by RideFlow-Release
- [ ] 6. Manual trigger for production

---

## Appendix: URLs Quick Reference

| Resource | URL |
|----------|-----|
| **Project Home** | https://dev.azure.com/citadelcloudmanagement/RideHailing |
| **Pipelines** | https://dev.azure.com/citadelcloudmanagement/RideHailing/_build |
| **Environments** | https://dev.azure.com/citadelcloudmanagement/RideHailing/_environments |
| **Library** | https://dev.azure.com/citadelcloudmanagement/RideHailing/_library |
| **Service Connections** | https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/adminservices |
| **Repository** | https://dev.azure.com/citadelcloudmanagement/_git/RideHailing |
| **Import Script** | C:/Users/kogun/OneDrive/Documents/RideFlow/scripts/import-pipelines.ps1 |

---

**Last Updated:** 2025-12-02
**Version:** 1.0
**Maintainer:** Azure DevOps Pipeline Import Specialist
