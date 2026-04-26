# Deployment Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Priority | MEDIUM |

---

## Table of Contents

1. [Overview](#overview)
2. [Pre-Deployment Checklist](#pre-deployment-checklist)
3. [Deployment Steps](#deployment-steps)
4. [Rollback Procedures](#rollback-procedures)
5. [Canary Deployment Process](#canary-deployment-process)
6. [Post-Deployment Verification](#post-deployment-verification)
7. [Related Documentation](#related-documentation)

---

## Overview

This runbook provides procedures for deploying changes to the RideFlow platform. It covers standard deployments, canary releases, and rollback procedures.

### Deployment Environments

| Environment | Purpose | Deployment Trigger | Approval Required |
|-------------|---------|-------------------|-------------------|
| Development | Feature development | Push to develop branch | No |
| Staging | Pre-production testing | Push to main branch | No |
| Production | Live environment | Git tag (v*) | Yes (2 reviewers) |

### Deployment Architecture

```
+----------------------------------------------------------+
|                     CI/CD Pipeline                        |
+----------------------------------------------------------+
|                                                           |
|  [GitHub]                                                 |
|     |                                                     |
|     v                                                     |
|  [GitHub Actions CI]                                      |
|     |-- Lint & Format                                    |
|     |-- Unit Tests                                       |
|     |-- Security Scan                                    |
|     |-- Build Docker Images                              |
|     v                                                     |
|  [Amazon ECR]                               |
|     |                                                     |
|     v                                                     |
|  [GitHub Actions CD]                                      |
|     |-- Dev Deployment (auto)                            |
|     |-- Staging Deployment (auto)                        |
|     |-- Production Deployment (manual approval)          |
|     v                                                     |
|  [Amazon EKS]                               |
|     |-- Kustomize overlays per environment               |
|     |-- Rolling updates with health checks               |
|                                                           |
+----------------------------------------------------------+
```

### Services Deployed

- api-gateway
- auth-service
- user-service
- driver-service
- ride-service
- payment-service
- notification-service
- matching-service
- pricing-service
- negotiation-service
- pooling-service
- subscription-service
- loyalty-service
- admin-service
- driver-finance-service
- ai-service
- analytics-service
- maps-service
- safety-service
- sustainability-service

---

## Pre-Deployment Checklist

### Code Review Checklist

- [ ] Code has been reviewed and approved by at least 2 reviewers
- [ ] All CI checks pass (lint, tests, security scan)
- [ ] No critical or high vulnerabilities in security scan
- [ ] Breaking changes documented and communicated
- [ ] Database migrations reviewed (if applicable)
- [ ] Feature flags configured for gradual rollout (if applicable)

### Infrastructure Checklist

- [ ] Sufficient cluster capacity for rolling deployment
- [ ] Database can handle connection spikes during deployment
- [ ] Monitoring dashboards are accessible
- [ ] Alerting is configured for deployment metrics
- [ ] On-call engineer is available

### Communication Checklist

- [ ] Deployment scheduled in team calendar
- [ ] Stakeholders notified of deployment window
- [ ] Customer support team informed of potential issues
- [ ] Rollback plan reviewed and ready

### Verification Commands

```bash
# Check cluster capacity
kubectl top nodes
kubectl describe nodes | grep -E "(Allocatable|Allocated)"

# Check current deployment status
kubectl get deployments -n rideflow

# Verify all pods are healthy
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# Check recent deployments
kubectl rollout history deployment -n rideflow

# Verify monitoring is working
curl -s https://grafana.rideflow.internal/api/health
```

---

## Deployment Steps

### Standard Deployment (Automated via CI/CD)

**Step 1: Create and Push Tag**
```bash
# Ensure you're on main branch with latest changes
git checkout main
git pull origin main

# Create version tag
git tag -a v1.2.3 -m "Release 1.2.3: Feature X, Bug fix Y"

# Push tag to trigger deployment
git push origin v1.2.3
```

**Step 2: Monitor CI Pipeline**
```bash
# View pipeline status
gh run list --workflow=ci.yml

# Watch specific run
gh run watch <run-id>
```

**Step 3: Approve Production Deployment**
```
1. Go to GitHub Actions
2. Find the CD workflow run
3. Click "Review deployments"
4. Select "production" environment
5. Add approval comment
6. Click "Approve and deploy"
```

**Step 4: Monitor Deployment Progress**
```bash
# Watch deployment rollout
kubectl rollout status deployment/api-gateway -n rideflow --timeout=600s

# Check all services
for deploy in api-gateway auth-service user-service driver-service ride-service payment-service; do
  echo "=== $deploy ==="
  kubectl rollout status deployment/$deploy -n rideflow --timeout=600s
done
```

**Expected Output**: Each deployment shows "successfully rolled out".

### Manual Deployment (Emergency)

**Use only when CI/CD is unavailable or for hotfixes.**

**Step 1: Login to Azure**
```bash
az login
az account set --subscription "RideFlow Production"
```

**Step 2: Get AKS Credentials**
```bash
az aks get-credentials \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --overwrite-existing
```

**Step 3: Update Image Tags**
```bash
cd infrastructure/kubernetes/overlays/production

# Update image tag for specific service
kustomize edit set image rideflowacr.azurecr.io/api-gateway:v1.2.3
```

**Step 4: Apply Configuration**
```bash
kustomize build . | kubectl apply -f -

# Or apply specific service
kubectl set image deployment/api-gateway \
  api-gateway=rideflowacr.azurecr.io/api-gateway:v1.2.3 \
  -n rideflow
```

**Step 5: Verify Deployment**
```bash
kubectl rollout status deployment/api-gateway -n rideflow
kubectl get pods -n rideflow -l app=api-gateway
```

---

## Rollback Procedures

### Automatic Rollback (Deployment Failure)

Kubernetes automatically rolls back if pods fail health checks:
- Readiness probe failures prevent traffic routing
- Liveness probe failures trigger pod restart
- If deployment exceeds progressDeadlineSeconds, it's marked as failed

### Manual Rollback

**Step 1: Identify Issue**
```bash
# Check deployment status
kubectl rollout status deployment/<service-name> -n rideflow

# Check pod events
kubectl describe deployment <service-name> -n rideflow | tail -20

# Check pod logs
kubectl logs -n rideflow -l app=<service-name> --tail=100 | grep -i error
```

**Step 2: View Rollout History**
```bash
kubectl rollout history deployment/<service-name> -n rideflow

# Output example:
# REVISION  CHANGE-CAUSE
# 1         Initial deployment
# 2         Update to v1.2.2
# 3         Update to v1.2.3 (current - failing)
```

**Step 3: Rollback to Previous Version**
```bash
# Rollback to immediately previous version
kubectl rollout undo deployment/<service-name> -n rideflow

# Or rollback to specific revision
kubectl rollout undo deployment/<service-name> -n rideflow --to-revision=2
```

**Step 4: Verify Rollback**
```bash
kubectl rollout status deployment/<service-name> -n rideflow
kubectl get pods -n rideflow -l app=<service-name>
```

**Expected Output**: Deployment shows previous version running.

**Step 5: Notify Stakeholders**
```
Notify:
- Engineering team via Slack #deployments
- On-call engineer if after hours
- Product team if customer-facing impact
```

### Rollback All Services

```bash
#!/bin/bash
# rollback-all.sh

SERVICES=(
  api-gateway
  auth-service
  user-service
  driver-service
  ride-service
  payment-service
  notification-service
  matching-service
)

echo "Rolling back all services to previous version..."

for svc in "${SERVICES[@]}"; do
  echo "Rolling back $svc..."
  kubectl rollout undo deployment/$svc -n rideflow
done

echo "Waiting for rollouts to complete..."

for svc in "${SERVICES[@]}"; do
  kubectl rollout status deployment/$svc -n rideflow --timeout=300s
done

echo "Rollback complete. Current status:"
kubectl get deployments -n rideflow
```

### Database Rollback

**If migration needs rollback:**
```bash
# Check migration status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status

# Rollback migration (creates down migration)
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate resolve --rolled-back <migration-name>

# Apply rollback migration
kubectl exec -n rideflow deploy/api-gateway -- npx prisma db execute --file ./down.sql
```

---

## Canary Deployment Process

### Overview

Canary deployments route a small percentage of traffic to new version before full rollout.

### Canary Configuration

```yaml
# canary-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway-canary
  namespace: rideflow
  labels:
    app: api-gateway
    version: canary
spec:
  replicas: 1
  selector:
    matchLabels:
      app: api-gateway
      version: canary
  template:
    metadata:
      labels:
        app: api-gateway
        version: canary
    spec:
      containers:
        - name: api-gateway
          image: rideflowacr.azurecr.io/api-gateway:v1.2.4-canary
          # ... rest of container spec
```

### Canary Deployment Steps

**Step 1: Deploy Canary Version**
```bash
# Deploy canary with 1 replica
kubectl apply -f infrastructure/kubernetes/canary/api-gateway-canary.yaml

# Verify canary is running
kubectl get pods -n rideflow -l app=api-gateway,version=canary
```

**Step 2: Route Traffic to Canary (10%)**
```bash
# Using Azure Front Door weighted backend
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name canary \
  --weight 10

# Or using Kubernetes service weights
kubectl apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: api-gateway
  namespace: rideflow
spec:
  selector:
    app: api-gateway
  ports:
    - port: 8080
EOF
```

**Step 3: Monitor Canary Metrics**
```bash
# Compare error rates between stable and canary
# Grafana query:
# sum(rate(http_requests_total{status=~"5..", version="canary"}[5m])) /
# sum(rate(http_requests_total{version="canary"}[5m]))

# Watch canary logs
kubectl logs -n rideflow -l app=api-gateway,version=canary -f
```

**Step 4: Increase Traffic (25%, 50%, 100%)**
```bash
# Gradually increase canary weight
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name canary \
  --weight 25

# Wait 15-30 minutes, monitor metrics

# Increase to 50%
az afd origin update ... --weight 50

# Wait 15-30 minutes, monitor metrics

# Full rollout (100%)
az afd origin update ... --weight 100
```

**Step 5: Promote Canary to Stable**
```bash
# Update stable deployment with canary image
kubectl set image deployment/api-gateway \
  api-gateway=rideflowacr.azurecr.io/api-gateway:v1.2.4 \
  -n rideflow

# Remove canary deployment
kubectl delete deployment api-gateway-canary -n rideflow

# Reset traffic weights
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name stable \
  --weight 100
```

### Canary Rollback

If issues detected during canary:

```bash
# Immediately route all traffic to stable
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

## Post-Deployment Verification

### Automated Smoke Tests

The CI/CD pipeline runs smoke tests automatically:

```bash
# Production smoke tests
curl -f https://api.rideflow.io/health || exit 1

# Health check loop
for i in {1..5}; do
  curl -f https://api.rideflow.io/health || exit 1
  sleep 10
done
```

### Manual Verification Checklist

**Step 1: Verify All Services Running**
```bash
kubectl get pods -n rideflow

# All pods should be Running with READY 1/1
# No restarts in the past few minutes
```

**Step 2: Check Health Endpoints**
```bash
for svc in api-gateway auth-service ride-service payment-service; do
  echo "=== $svc ==="
  kubectl exec -n rideflow deploy/$svc -- curl -s localhost:8080/health | jq .
done
```

**Expected Output**: All services return `{"status": "healthy"}`.

**Step 3: Check Critical User Flows**
```bash
# Test authentication
curl -X POST https://api.rideflow.io/auth/test-connection

# Test ride creation
curl -X POST https://api.rideflow.io/rides/health

# Test payment service
curl -X POST https://api.rideflow.io/payments/health
```

**Step 4: Verify External Integrations**
```bash
kubectl exec -n rideflow deploy/payment-service -- \
  curl -s localhost:8080/health/dependencies | jq .

kubectl exec -n rideflow deploy/notification-service -- \
  curl -s localhost:8080/health/dependencies | jq .
```

**Step 5: Check Error Rates**
```bash
# View recent errors in logs
kubectl logs -n rideflow -l tier=critical --since=10m | grep -i error | head -20

# Check Grafana dashboards for:
# - Error rate < 0.1%
# - Latency P95 < 500ms
# - No spike in 5xx errors
```

**Step 6: Check Database Migrations**
```bash
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status
# Expected: All migrations applied
```

### Post-Deployment Communication

```
# Post to #deployments channel

**Deployment Complete**

**Version**: v1.2.3
**Environment**: Production
**Time**: [timestamp]
**Status**: SUCCESS

**Changes**:
- Feature: [description]
- Fix: [description]

**Verification**:
- [ ] All services healthy
- [ ] Smoke tests passed
- [ ] Error rates normal
- [ ] External integrations verified

**Rollback Plan**: `kubectl rollout undo deployment/<service> -n rideflow`

**On-call**: @[name]
```

### Monitoring Period

After deployment:
1. Monitor for **15 minutes** for critical services
2. Monitor for **1 hour** for any elevated error rates
3. Keep rollback plan ready for **24 hours**
4. Schedule follow-up check next morning if after-hours deployment

---

## Troubleshooting Deployment Issues

### Deployment Stuck

```bash
# Check deployment events
kubectl describe deployment <service-name> -n rideflow | tail -30

# Check if pods are pending
kubectl get pods -n rideflow -l app=<service-name> | grep Pending

# Common issues:
# - Insufficient resources: Scale up nodes
# - Image pull error: Check registry credentials
# - ConfigMap/Secret missing: Verify configuration
```

### Image Pull Errors

```bash
# Check pod events
kubectl describe pod <pod-name> -n rideflow | grep -A 5 "Events"

# Verify ACR credentials
kubectl get secret acr-credentials -n rideflow

# Re-create ACR secret if needed
az acr credential show --name rideflowacr
kubectl create secret docker-registry acr-credentials \
  --docker-server=rideflowacr.azurecr.io \
  --docker-username=rideflowacr \
  --docker-password=<password> \
  -n rideflow
```

### Health Check Failures

```bash
# Check container logs
kubectl logs -n rideflow <pod-name>

# Test health endpoint from within pod
kubectl exec -n rideflow <pod-name> -- curl localhost:8080/health

# Check probe configuration
kubectl get deployment <service-name> -n rideflow -o yaml | grep -A 10 "livenessProbe"
```

---

## Related Documentation

- [CI/CD Pipeline](../../.github/workflows/cd.yml)
- [Incident Response Runbook](./incident-response.md)
- [Scaling Runbook](./scaling-runbook.md)
- [Troubleshooting Guide](./troubleshooting-guide.md)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
