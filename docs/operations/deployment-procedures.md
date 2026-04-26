# RideFlow Deployment Procedures Guide

**Document Version**: 1.0
**Created By**: AGENT 14 - Release Manager
**Date**: 2026-01-05
**Classification**: Operations Manual

---

## Table of Contents

1. [Overview](#1-overview)
2. [Release Versioning Strategy](#2-release-versioning-strategy)
3. [Release Creation Process](#3-release-creation-process)
4. [Deployment Pipelines](#4-deployment-pipelines)
5. [Environment-Specific Procedures](#5-environment-specific-procedures)
6. [Rollback Procedures](#6-rollback-procedures)
7. [Post-Deployment Verification](#7-post-deployment-verification)
8. [Emergency Procedures](#8-emergency-procedures)
9. [Release Artifacts](#9-release-artifacts)
10. [Contacts and Escalation](#10-contacts-and-escalation)

---

## 1. Overview

### 1.1 Platform Architecture

RideFlow consists of 20 microservices deployed on Azure Kubernetes Service (AKS):

| Tier | Services |
|------|----------|
| **Critical** | api-gateway, auth-service, ride-service, payment-service |
| **High** | matching-service, notification-service, driver-service, pricing-service |
| **Medium** | user-service, admin-service, maps-service, safety-service |
| **Standard** | negotiation-service, pooling-service, subscription-service, loyalty-service, driver-finance-service, ai-service, analytics-service, sustainability-service |

### 1.2 Deployment Environments

| Environment | Purpose | URL |
|-------------|---------|-----|
| Development | Feature testing | dev.rideflow.io |
| Staging | Integration testing | staging.rideflow.io |
| Production | Live traffic | api.rideflow.io |

### 1.3 Container Registry

- **Registry**: rideflowacr.azurecr.io
- **Authentication**: Azure OIDC (federated identity)

---

## 2. Release Versioning Strategy

### 2.1 Semantic Versioning

All RideFlow packages follow semantic versioning (SemVer):

```
MAJOR.MINOR.PATCH[-PRERELEASE]

Examples:
- 1.0.0      (initial release)
- 1.1.0      (minor feature)
- 1.1.1      (patch fix)
- 2.0.0-beta (major prerelease)
```

### 2.2 Version Increment Guidelines

| Change Type | Version Bump | Example |
|-------------|--------------|---------|
| Breaking API changes | MAJOR | 1.0.0 -> 2.0.0 |
| New features (backward compatible) | MINOR | 1.0.0 -> 1.1.0 |
| Bug fixes | PATCH | 1.0.0 -> 1.0.1 |
| Pre-release | PRERELEASE suffix | 1.0.0 -> 1.1.0-alpha |

### 2.3 Current Version Status

| Component | Version |
|-----------|---------|
| Platform Root | 1.0.0 |
| Most Services | 1.0.0 |
| payment-service | 2.0.0 |

### 2.4 Version Tag Format

Git tags follow the pattern: `v{MAJOR}.{MINOR}.{PATCH}[-{PRERELEASE}]`

```bash
# Create version tag
git tag -a v1.2.3 -m "Release v1.2.3: Description"
git push origin v1.2.3
```

---

## 3. Release Creation Process

### 3.1 Prerequisites

Before creating a release:

- [ ] All tests passing on main branch
- [ ] Code review completed with 2+ approvals
- [ ] Security scans passing (no critical vulnerabilities)
- [ ] Documentation updated for breaking changes
- [ ] Stakeholders notified

### 3.2 Automated Release (Recommended)

**Trigger via Git Tag:**
```bash
# Checkout main and pull latest
git checkout main
git pull origin main

# Create and push tag
VERSION="1.2.3"
git tag -a "v$VERSION" -m "Release $VERSION: Brief description"
git push origin "v$VERSION"
```

**Trigger via Manual Dispatch:**
1. Navigate to GitHub Actions
2. Select "Release" workflow
3. Click "Run workflow"
4. Fill in:
   - Version: `1.2.3`
   - Release type: major/minor/patch/prerelease
   - Pre-release: true/false
   - Draft: true/false
5. Click "Run workflow"

### 3.3 Release Pipeline Steps

```
1. PREPARE
   - Determine version from tag or input
   - Validate version format
   - Get previous version for changelog

2. TEST
   - Install dependencies (pnpm install)
   - Run tests (pnpm test)
   - Run linting (pnpm lint)

3. BUILD IMAGES
   - Build 20 service images in parallel
   - Push to Azure Container Registry
   - Tag with version and 'latest'

4. UPDATE VERSIONS
   - Update package.json files
   - Update Flutter pubspec.yaml
   - Update Kubernetes manifests
   - Commit and push changes

5. CREATE RELEASE
   - Generate changelog
   - Create GitHub Release
   - Attach release notes

6. NOTIFY
   - Send Slack notification
   - Send Teams notification
   - Create deployment tracking issue
```

---

## 4. Deployment Pipelines

### 4.1 GitHub Actions Pipeline

**File**: `.github/workflows/release.yml`

**Trigger**: Push to tags matching `v*`

**Key Jobs**:
- `prepare`: Version determination, changelog generation
- `test`: Unit tests, linting
- `build-images`: Docker builds for all services
- `update-versions`: Version file updates
- `create-release`: GitHub Release creation
- `notify`: Team notifications

### 4.2 Azure DevOps Pipeline

**File**: `azure-pipelines-release.yml`

**Stages**:

1. **DeployDev** (Automatic)
   - Triggered on dev branch
   - Helm deployments
   - Smoke tests

2. **DeployStaging** (Canary)
   - Triggered on main branch
   - Progressive rollout: 25% -> 50% -> 100%
   - Integration tests

3. **DeployProduction** (Blue-Green)
   - Manual approval required
   - Blue-Green deployment
   - Post-deployment validation

### 4.3 Unified Production Deployment

**File**: `.github/workflows/unified-deployment.yml`

**Features**:
- Scheduled deployment support
- Confirmation required: `DEPLOY-PRODUCTION`
- Security scanning gate (Gitleaks, Trivy)
- Full test suite execution
- All 20 services deployment

---

## 5. Environment-Specific Procedures

### 5.1 Development Deployment

```bash
# Automatic on dev branch push
git checkout dev
git push origin dev

# Monitor deployment
kubectl --context rideflow-aks-dev get pods -n rideflow-dev
```

### 5.2 Staging Deployment

```bash
# Automatic on main branch merge (after dev)
git checkout main
git merge dev
git push origin main

# Monitor canary rollout
kubectl --context rideflow-aks-staging get pods -n rideflow-staging
```

### 5.3 Production Deployment

**Standard Deployment:**
```bash
# 1. Create version tag
git tag -a v1.2.3 -m "Release v1.2.3"
git push origin v1.2.3

# 2. Approve in GitHub Actions
# Navigate to Actions -> Select run -> Review deployments -> Approve

# 3. Monitor deployment
kubectl --context rideflow-aks-prod rollout status deployment/api-gateway -n rideflow
```

**Manual Deployment (Emergency):**
```bash
# Get AKS credentials
az aks get-credentials --resource-group rideflow-prod-rg --name rideflow-prod-aks

# Update specific service
SERVICE="api-gateway"
VERSION="v1.2.3"
kubectl set image deployment/$SERVICE $SERVICE=rideflowacr.azurecr.io/$SERVICE:$VERSION -n rideflow

# Monitor rollout
kubectl rollout status deployment/$SERVICE -n rideflow
```

---

## 6. Rollback Procedures

### 6.1 Single Service Rollback

```bash
# View rollout history
kubectl rollout history deployment/api-gateway -n rideflow

# Rollback to previous version
kubectl rollout undo deployment/api-gateway -n rideflow

# Rollback to specific revision
kubectl rollout undo deployment/api-gateway -n rideflow --to-revision=2

# Verify rollback
kubectl rollout status deployment/api-gateway -n rideflow
kubectl get pods -n rideflow -l app=api-gateway
```

### 6.2 Full Platform Rollback

```bash
#!/bin/bash
# rollback-all-services.sh

SERVICES=(
  "api-gateway"
  "auth-service"
  "user-service"
  "driver-service"
  "ride-service"
  "payment-service"
  "notification-service"
  "matching-service"
  "pricing-service"
  "negotiation-service"
  "pooling-service"
  "subscription-service"
  "loyalty-service"
  "admin-service"
  "driver-finance-service"
  "ai-service"
  "analytics-service"
  "maps-service"
  "safety-service"
  "sustainability-service"
)

for svc in "${SERVICES[@]}"; do
  echo "Rolling back $svc..."
  kubectl rollout undo deployment/$svc -n rideflow
done

echo "Verifying rollback..."
for svc in "${SERVICES[@]}"; do
  kubectl rollout status deployment/$svc -n rideflow --timeout=300s
done
```

### 6.3 Database Migration Rollback

```bash
# Check migration status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status

# Option 1: Mark migration as rolled back
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate resolve --rolled-back <migration-name>

# Option 2: Apply down migration manually
kubectl exec -n rideflow deploy/api-gateway -- psql "$DATABASE_URL" -f migrations/<migration>/down.sql
```

### 6.4 Feature Flag Rollback

```bash
# Disable feature via API
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -X PATCH localhost:8080/admin/feature-flags/<feature-name> \
  -H "Content-Type: application/json" \
  -d '{"enabled": false}'

# Or via environment variable
kubectl set env deployment/<service> FEATURE_<NAME>=false -n rideflow
```

### 6.5 Blue-Green Rollback

```bash
# Switch traffic back to blue (stable) environment
kubectl patch service api-gateway -n rideflow --type=json \
  -p='[{"op": "replace", "path": "/spec/selector/slot", "value": "blue"}]'

# Delete failed green deployment
kubectl delete deployment api-gateway-green -n rideflow
```

### 6.6 Canary Rollback

```bash
# Route all traffic to stable
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name stable \
  --weight 100

az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name canary \
  --weight 0

# Delete canary deployment
kubectl delete deployment api-gateway-canary -n rideflow
```

---

## 7. Post-Deployment Verification

### 7.1 Automated Verification Script

```bash
#!/bin/bash
# post-deployment-verify.sh

echo "=== Post-Deployment Verification ==="

# Check all pods running
echo "Checking pod status..."
NON_RUNNING=$(kubectl get pods -n rideflow --field-selector=status.phase!=Running 2>/dev/null | wc -l)
[ "$NON_RUNNING" -gt 1 ] && echo "FAIL: Pods not running" || echo "PASS: All pods running"

# Health check critical services
echo "Checking service health..."
CRITICAL_SERVICES=(api-gateway auth-service ride-service payment-service matching-service)
for svc in "${CRITICAL_SERVICES[@]}"; do
  HEALTH=$(kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health 2>/dev/null | jq -r .status)
  [ "$HEALTH" == "healthy" ] && echo "PASS: $svc" || echo "FAIL: $svc"
done

# Check external endpoint
echo "Checking external access..."
curl -sf https://api.rideflow.io/health && echo "PASS: External endpoint" || echo "FAIL: External endpoint"
```

### 7.2 Manual Verification Checklist

```
[ ] Pod Verification
    [ ] All pods in Running state
    [ ] No recent restarts (< 5 min)
    [ ] Correct image version deployed

[ ] Health Checks
    [ ] All service health endpoints returning 200
    [ ] Readiness probes passing
    [ ] Liveness probes passing

[ ] External Access
    [ ] api.rideflow.io/health returns 200
    [ ] Mobile app can reach API
    [ ] Admin portal accessible

[ ] Critical User Flows
    [ ] User can log in
    [ ] User can request ride
    [ ] Driver can accept ride
    [ ] Payment can be processed

[ ] Metrics
    [ ] Error rate < 0.1%
    [ ] P95 latency < 500ms
    [ ] No spike in 5xx errors
```

### 7.3 Monitoring Dashboards

- **Grafana**: https://grafana.rideflow.internal
- **Azure Monitor**: Azure Portal > rideflow-prod-aks
- **Application Insights**: Azure Portal > rideflow-ai

---

## 8. Emergency Procedures

### 8.1 Emergency Hotfix Deployment

```bash
# 1. Create hotfix branch
git checkout -b hotfix/critical-fix main
# Apply fix
git commit -am "hotfix: description"
git push origin hotfix/critical-fix

# 2. Fast-track merge
# Request expedited review (skip normal 2-reviewer requirement with VP approval)

# 3. Create hotfix tag
git checkout main
git merge hotfix/critical-fix
git tag -a v1.2.4-hotfix -m "Hotfix: critical issue"
git push origin v1.2.4-hotfix

# 4. Monitor deployment
kubectl rollout status deployment/api-gateway -n rideflow
```

### 8.2 Deployment Lock Override

```bash
# Check current lock status
./scripts/check-deployment-lock.sh production

# Force release (REQUIRES VP APPROVAL)
./scripts/release-deployment-lock.sh production --force

# Acquire new lock
./scripts/acquire-deployment-lock.sh production
```

### 8.3 Service Isolation

```bash
# Remove service from load balancer
kubectl scale deployment/<service> -n rideflow --replicas=0

# OR remove from service selector
kubectl patch service <service> -n rideflow --type=json \
  -p='[{"op": "add", "path": "/spec/selector/isolated", "value": "true"}]'
```

---

## 9. Release Artifacts

### 9.1 Container Images

**Location**: Azure Container Registry (rideflowacr.azurecr.io)

**Tagging Strategy**:
- `<service>:<version>` - Version-specific tag
- `<service>:latest` - Most recent release
- `<service>:production` - Current production image

**Example**:
```
rideflowacr.azurecr.io/api-gateway:1.2.3
rideflowacr.azurecr.io/api-gateway:latest
rideflowacr.azurecr.io/api-gateway:production
```

### 9.2 GitHub Releases

Each release includes:
- Release notes with changelog
- Docker pull commands
- Deployment instructions
- Service-to-image mapping
- Link to full changelog

### 9.3 OCI Image Labels

All images include standard labels:
```yaml
org.opencontainers.image.source: GitHub repository URL
org.opencontainers.image.revision: Git SHA
org.opencontainers.image.version: Release version
org.opencontainers.image.created: Build timestamp
```

---

## 10. Contacts and Escalation

### 10.1 Team Contacts

| Role | Contact | Slack |
|------|---------|-------|
| Primary On-Call | oncall@rideflow.io | #oncall |
| Platform Team | platform@rideflow.io | #platform-alerts |
| DevOps Team | devops@rideflow.io | #platform-alerts |
| NOC | noc@rideflow.io | #oncall |

### 10.2 Phone Contacts

- On-Call: +1-888-743-3356
- NOC: +1-888-743-3357

### 10.3 Escalation Path

| Time | Contact |
|------|---------|
| 0-10 min | Primary On-Call |
| 10-20 min | DevOps Team |
| 20-30 min | Engineering Leads |
| 30+ min | VP Engineering |

### 10.4 Post-Deployment Communication

After successful deployment, post to #deployments:

```
**Deployment Complete**

**Version**: v1.2.3
**Environment**: Production
**Time**: [YYYY-MM-DD HH:MM] UTC
**Deployed By**: @[username]
**Status**: SUCCESS

**Changes Included**:
- Feature: [description]
- Fix: [description]

**Monitoring**: https://grafana.rideflow.internal/d/deployment-v1.2.3
**Rollback**: kubectl rollout undo deployment/<service> -n rideflow

cc: @engineering @product
```

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-05 | AGENT 14 | Initial release governance documentation |

---

## Related Documents

- [Deployment Runbook](./deployment-runbook.md)
- [Disaster Recovery](./disaster-recovery.md)
- [Incident Response](./incident-response.md)
- [On-Call Runbook](./on-call-runbook.md)
