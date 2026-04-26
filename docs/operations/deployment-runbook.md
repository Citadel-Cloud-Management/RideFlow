# Deployment Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.0 |
| Last Updated | 2024-12-29 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Table of Contents

1. [Deployment Lock Mechanism](#deployment-lock-mechanism)
2. [Pre-Deployment Checklist](#pre-deployment-checklist)
3. [Deployment Steps](#deployment-steps)
4. [Rollback Procedures](#rollback-procedures)
5. [Canary Deployment Process](#canary-deployment-process)
6. [Blue-Green Deployment Process](#blue-green-deployment-process)
7. [Post-Deployment Verification](#post-deployment-verification)

---

## Deployment Lock Mechanism

> **CRITICAL**: Only one deployment can be in progress at a time. The deployment lock prevents concurrent deployments which can cause service instability and make rollbacks difficult.

### Lock Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Deployment Lock System                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────┐     ┌──────────────────┐     ┌─────────────┐ │
│  │ CI/CD        │────▶│ DynamoDB Lock    │────▶│ Kubernetes  │ │
│  │ Pipeline     │     │ Table            │     │ Deployment  │ │
│  └──────────────┘     └──────────────────┘     └─────────────┘ │
│                              │                                   │
│                              ▼                                   │
│                       ┌─────────────┐                           │
│                       │ Lock State  │                           │
│                       │ • owner     │                           │
│                       │ • timestamp │                           │
│                       │ • ttl       │                           │
│                       │ • version   │                           │
│                       └─────────────┘                           │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### Lock Configuration

```yaml
# infrastructure/terraform/modules/cicd/dynamodb-lock.tf
resource "aws_dynamodb_table" "deployment_lock" {
  name         = "rideflow-deployment-lock"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "environment"

  attribute {
    name = "environment"
    type = "S"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  tags = {
    Name        = "rideflow-deployment-lock"
    Environment = "shared"
    Purpose     = "deployment-coordination"
  }
}
```

### Acquiring the Lock

```bash
#!/bin/bash
# scripts/acquire-deployment-lock.sh

set -e

ENVIRONMENT="${1:-production}"
LOCK_OWNER="${2:-$(whoami)@$(hostname)}"
DEPLOYMENT_ID="${3:-$(uuidgen)}"
LOCK_TTL_MINUTES="${4:-30}"
TABLE_NAME="rideflow-deployment-lock"

EXPIRES_AT=$(($(date +%s) + (LOCK_TTL_MINUTES * 60)))

echo "Attempting to acquire deployment lock..."
echo "  Environment: $ENVIRONMENT"
echo "  Owner: $LOCK_OWNER"
echo "  Deployment ID: $DEPLOYMENT_ID"
echo "  TTL: ${LOCK_TTL_MINUTES} minutes"

# Try to acquire lock with conditional write
RESULT=$(aws dynamodb put-item \
  --table-name "$TABLE_NAME" \
  --item "{
    \"environment\": {\"S\": \"$ENVIRONMENT\"},
    \"lock_owner\": {\"S\": \"$LOCK_OWNER\"},
    \"deployment_id\": {\"S\": \"$DEPLOYMENT_ID\"},
    \"acquired_at\": {\"N\": \"$(date +%s)\"},
    \"expires_at\": {\"N\": \"$EXPIRES_AT\"},
    \"version\": {\"S\": \"v$(date +%Y%m%d%H%M%S)\"}
  }" \
  --condition-expression "attribute_not_exists(environment) OR expires_at < :now" \
  --expression-attribute-values "{\":now\": {\"N\": \"$(date +%s)\"}}" \
  --return-values "NONE" 2>&1) || {

  # Lock acquisition failed - check who owns it
  CURRENT_LOCK=$(aws dynamodb get-item \
    --table-name "$TABLE_NAME" \
    --key "{\"environment\": {\"S\": \"$ENVIRONMENT\"}}" \
    --query "Item" --output json)

  CURRENT_OWNER=$(echo "$CURRENT_LOCK" | jq -r '.lock_owner.S')
  CURRENT_DEPLOYMENT=$(echo "$CURRENT_LOCK" | jq -r '.deployment_id.S')
  ACQUIRED_AT=$(echo "$CURRENT_LOCK" | jq -r '.acquired_at.N')
  ACQUIRED_TIME=$(date -d "@$ACQUIRED_AT" "+%Y-%m-%d %H:%M:%S UTC")

  echo ""
  echo "❌ LOCK ACQUISITION FAILED"
  echo "=========================="
  echo "A deployment is already in progress:"
  echo "  Current Owner: $CURRENT_OWNER"
  echo "  Deployment ID: $CURRENT_DEPLOYMENT"
  echo "  Started At: $ACQUIRED_TIME"
  echo ""
  echo "Options:"
  echo "  1. Wait for current deployment to complete"
  echo "  2. Check #deployments Slack channel for status"
  echo "  3. Force release lock (DANGEROUS): ./release-deployment-lock.sh $ENVIRONMENT --force"
  echo ""
  exit 1
}

echo ""
echo "✅ LOCK ACQUIRED SUCCESSFULLY"
echo "============================="
echo "Deployment ID: $DEPLOYMENT_ID"
echo "Lock expires: $(date -d "@$EXPIRES_AT" "+%Y-%m-%d %H:%M:%S UTC")"
echo ""
echo "Remember to release the lock when done:"
echo "  ./release-deployment-lock.sh $ENVIRONMENT $DEPLOYMENT_ID"
echo ""

# Output deployment ID for pipeline use
echo "DEPLOYMENT_ID=$DEPLOYMENT_ID"
```

### Releasing the Lock

```bash
#!/bin/bash
# scripts/release-deployment-lock.sh

set -e

ENVIRONMENT="${1:-production}"
DEPLOYMENT_ID="${2}"
FORCE="${3}"
TABLE_NAME="rideflow-deployment-lock"

if [ "$FORCE" == "--force" ]; then
  echo "⚠️  FORCE RELEASING LOCK"
  echo "This should only be done if:"
  echo "  - The deployment process crashed"
  echo "  - The lock owner is unreachable"
  echo "  - You have confirmed no deployment is in progress"
  echo ""
  read -p "Type 'CONFIRM' to force release: " CONFIRM
  if [ "$CONFIRM" != "CONFIRM" ]; then
    echo "Aborted."
    exit 1
  fi

  aws dynamodb delete-item \
    --table-name "$TABLE_NAME" \
    --key "{\"environment\": {\"S\": \"$ENVIRONMENT\"}}"

  echo "✅ Lock forcefully released"
  exit 0
fi

if [ -z "$DEPLOYMENT_ID" ]; then
  echo "Usage: $0 <environment> <deployment_id>"
  echo "       $0 <environment> --force"
  exit 1
fi

# Release lock only if we own it
RESULT=$(aws dynamodb delete-item \
  --table-name "$TABLE_NAME" \
  --key "{\"environment\": {\"S\": \"$ENVIRONMENT\"}}" \
  --condition-expression "deployment_id = :did" \
  --expression-attribute-values "{\":did\": {\"S\": \"$DEPLOYMENT_ID\"}}" \
  2>&1) || {
  echo "❌ Failed to release lock - you may not be the owner"
  echo "Use --force flag if you're certain no deployment is in progress"
  exit 1
}

echo "✅ Lock released successfully"
```

### Checking Lock Status

```bash
#!/bin/bash
# scripts/check-deployment-lock.sh

ENVIRONMENT="${1:-production}"
TABLE_NAME="rideflow-deployment-lock"

LOCK=$(aws dynamodb get-item \
  --table-name "$TABLE_NAME" \
  --key "{\"environment\": {\"S\": \"$ENVIRONMENT\"}}" \
  --query "Item" --output json 2>/dev/null)

if [ -z "$LOCK" ] || [ "$LOCK" == "null" ]; then
  echo "🔓 No deployment lock for $ENVIRONMENT"
  echo "   Deployments can proceed"
  exit 0
fi

OWNER=$(echo "$LOCK" | jq -r '.lock_owner.S')
DEPLOYMENT_ID=$(echo "$LOCK" | jq -r '.deployment_id.S')
ACQUIRED_AT=$(echo "$LOCK" | jq -r '.acquired_at.N')
EXPIRES_AT=$(echo "$LOCK" | jq -r '.expires_at.N')
NOW=$(date +%s)

if [ "$NOW" -gt "$EXPIRES_AT" ]; then
  echo "⏰ Lock exists but has EXPIRED"
  echo "   Owner: $OWNER"
  echo "   Deployment ID: $DEPLOYMENT_ID"
  echo "   Expired at: $(date -d "@$EXPIRES_AT" "+%Y-%m-%d %H:%M:%S UTC")"
  echo ""
  echo "   Lock will be automatically cleaned up on next deployment attempt"
  exit 0
fi

REMAINING=$((EXPIRES_AT - NOW))
REMAINING_MIN=$((REMAINING / 60))

echo "🔒 Deployment lock is ACTIVE"
echo "   Environment: $ENVIRONMENT"
echo "   Owner: $OWNER"
echo "   Deployment ID: $DEPLOYMENT_ID"
echo "   Acquired: $(date -d "@$ACQUIRED_AT" "+%Y-%m-%d %H:%M:%S UTC")"
echo "   Expires: $(date -d "@$EXPIRES_AT" "+%Y-%m-%d %H:%M:%S UTC")"
echo "   Time remaining: ${REMAINING_MIN} minutes"
exit 1
```

### CI/CD Pipeline Integration

```yaml
# .github/workflows/cd.yml (excerpt)
jobs:
  acquire-lock:
    runs-on: ubuntu-latest
    outputs:
      deployment_id: ${{ steps.lock.outputs.deployment_id }}
    steps:
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::${{ secrets.AWS_ACCOUNT_ID }}:role/github-actions-deploy
          aws-region: us-east-1

      - name: Acquire deployment lock
        id: lock
        run: |
          DEPLOYMENT_ID=$(uuidgen)
          ./scripts/acquire-deployment-lock.sh production \
            "github-actions/${{ github.actor }}" \
            "$DEPLOYMENT_ID" \
            30
          echo "deployment_id=$DEPLOYMENT_ID" >> $GITHUB_OUTPUT

  deploy:
    needs: acquire-lock
    runs-on: ubuntu-latest
    steps:
      # ... deployment steps ...

  release-lock:
    needs: [acquire-lock, deploy]
    if: always()  # Run even if deploy fails
    runs-on: ubuntu-latest
    steps:
      - name: Release deployment lock
        run: |
          ./scripts/release-deployment-lock.sh production \
            ${{ needs.acquire-lock.outputs.deployment_id }}
```

### Manual Lock Override (Emergency Only)

```bash
# For emergencies when lock prevents critical hotfix
# Requires VP Engineering approval

# Step 1: Check current lock status
./scripts/check-deployment-lock.sh production

# Step 2: Contact lock owner via Slack/PagerDuty
# If unreachable, proceed with approval

# Step 3: Document in #incidents channel
echo "Emergency lock override initiated by $(whoami) for hotfix"

# Step 4: Force release
./scripts/release-deployment-lock.sh production --force

# Step 5: Immediately acquire new lock for your deployment
./scripts/acquire-deployment-lock.sh production
```

### Lock Monitoring

```promql
# Alert if lock held > 45 minutes (stale deployment)
aws_dynamodb_item_age{table="rideflow-deployment-lock"} > 2700

# Alert if lock acquisition failures > 3 in 1 hour
rate(deployment_lock_acquisition_failures_total[1h]) > 3
```

---

## Pre-Deployment Checklist

### Code Review Checklist

```
[ ] Code Review
    [ ] At least 2 approvals received
    [ ] All review comments addressed
    [ ] No unresolved conversations

[ ] Testing
    [ ] All unit tests passing
    [ ] Integration tests passing
    [ ] E2E tests passing (if applicable)
    [ ] Manual QA signoff (for major features)

[ ] Security
    [ ] Security scan passed (Snyk/Dependabot)
    [ ] No critical vulnerabilities
    [ ] No secrets in code
    [ ] OWASP checks passed

[ ] Documentation
    [ ] Breaking changes documented
    [ ] API changes documented
    [ ] Migration guide (if needed)
    [ ] Runbook updates (if needed)
```

### Infrastructure Checklist

```bash
# Check cluster capacity
kubectl top nodes
kubectl describe nodes | grep -E "(Allocatable:|Allocated resources)" -A 5

# Verify current deployment health
kubectl get pods -n rideflow --field-selector=status.phase!=Running

# Check HPA status
kubectl get hpa -n rideflow

# Verify no ongoing incidents
# Check PagerDuty and #platform-alerts Slack channel
```

### Communication Checklist

```
[ ] Communication
    [ ] Deployment scheduled in team calendar
    [ ] Stakeholders notified
    [ ] Customer support team informed
    [ ] On-call engineer aware

[ ] Rollback Preparation
    [ ] Rollback procedure reviewed
    [ ] Database migration rollback tested (if applicable)
    [ ] Feature flags ready for instant disable
```

### Pre-Deployment Commands

```bash
# Verify CI/CD status
gh run list --workflow=ci.yml --limit=5

# Check current versions
kubectl get deployments -n rideflow -o custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[0].image

# Verify database migration status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status

# Check feature flag status
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/admin/feature-flags | jq .

# Review recent changes
git log --oneline -20
```

---

## Deployment Steps

### Standard Deployment (CI/CD)

**Step 1: Create Release Tag**
```bash
# Ensure you're on main with latest changes
git checkout main
git pull origin main

# Verify all tests pass
gh run list --workflow=ci.yml --branch=main --limit=1

# Create version tag
VERSION="1.2.3"
git tag -a "v$VERSION" -m "Release $VERSION: [Brief description]"

# Push tag to trigger CD pipeline
git push origin "v$VERSION"
```

**Step 2: Monitor CI Pipeline**
```bash
# View pipeline runs
gh run list --workflow=ci.yml

# Watch specific run
gh run watch <run-id>

# View logs if needed
gh run view <run-id> --log
```

**Step 3: Approve Production Deployment**
```
1. Navigate to GitHub Actions
2. Find the CD workflow run for your tag
3. Click "Review deployments"
4. Select "production" environment
5. Add deployment notes
6. Click "Approve and deploy"
```

**Step 4: Monitor Deployment**
```bash
# Watch deployment rollout
kubectl rollout status deployment/api-gateway -n rideflow --timeout=600s

# Monitor all services
watch -n 2 "kubectl get pods -n rideflow | head -30"

# Check for errors in new pods
kubectl logs -n rideflow -l app=api-gateway --since=5m | grep -i error
```

### Manual Deployment (Emergency/Hotfix)

**Use only when CI/CD is unavailable**

```bash
# Step 1: Authenticate
az login
az account set --subscription "RideFlow Production"

# Step 2: Get AKS credentials
az aks get-credentials \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --overwrite-existing

# Step 3: Update image tag
kubectl set image deployment/api-gateway \
  api-gateway=rideflowacr.azurecr.io/api-gateway:v1.2.3 \
  -n rideflow

# Step 4: Monitor rollout
kubectl rollout status deployment/api-gateway -n rideflow

# Step 5: Verify deployment
kubectl get pods -n rideflow -l app=api-gateway
kubectl exec -n rideflow deploy/api-gateway -- curl -s localhost:8080/health
```

### Single Service Deployment

```bash
# Deploy specific service
SERVICE="ride-service"
VERSION="v1.2.3"

# Update deployment
kubectl set image deployment/$SERVICE \
  $SERVICE=rideflowacr.azurecr.io/$SERVICE:$VERSION \
  -n rideflow \
  --record

# Monitor rollout
kubectl rollout status deployment/$SERVICE -n rideflow --timeout=300s

# Verify
kubectl get pods -n rideflow -l app=$SERVICE
kubectl exec -n rideflow deploy/$SERVICE -- curl -s localhost:8080/health
```

### Full Platform Deployment

```bash
#!/bin/bash
# deploy-all-services.sh
VERSION="$1"

if [ -z "$VERSION" ]; then
  echo "Usage: $0 <version>"
  exit 1
fi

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

echo "Deploying version $VERSION to all services..."

for svc in "${SERVICES[@]}"; do
  echo "Deploying $svc..."
  kubectl set image deployment/$svc \
    $svc=rideflowacr.azurecr.io/$svc:$VERSION \
    -n rideflow \
    --record
done

echo "Waiting for rollouts..."
for svc in "${SERVICES[@]}"; do
  kubectl rollout status deployment/$svc -n rideflow --timeout=300s || echo "WARNING: $svc rollout may have failed"
done

echo "Deployment complete. Verifying health..."
for svc in "${SERVICES[@]}"; do
  STATUS=$(kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health 2>/dev/null | jq -r .status)
  echo "$svc: ${STATUS:-UNKNOWN}"
done
```

---

## Rollback Procedures

### Instant Rollback (Single Service)

```bash
# View rollout history
kubectl rollout history deployment/api-gateway -n rideflow

# Output example:
# REVISION  CHANGE-CAUSE
# 1         Initial deployment
# 2         kubectl set image deployment/api-gateway api-gateway=...:v1.2.2
# 3         kubectl set image deployment/api-gateway api-gateway=...:v1.2.3

# Rollback to previous version
kubectl rollout undo deployment/api-gateway -n rideflow

# Or rollback to specific revision
kubectl rollout undo deployment/api-gateway -n rideflow --to-revision=2

# Verify rollback
kubectl rollout status deployment/api-gateway -n rideflow
kubectl get pods -n rideflow -l app=api-gateway
```

### Full Platform Rollback

```bash
#!/bin/bash
# rollback-all.sh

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
)

echo "Rolling back all services..."

for svc in "${SERVICES[@]}"; do
  echo "Rolling back $svc..."
  kubectl rollout undo deployment/$svc -n rideflow
done

echo "Waiting for rollouts..."
for svc in "${SERVICES[@]}"; do
  kubectl rollout status deployment/$svc -n rideflow --timeout=300s
done

echo "Rollback complete. Current state:"
kubectl get deployments -n rideflow -o custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[0].image
```

### Database Migration Rollback

```bash
# Check current migration status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status

# If migration needs rollback:
# Option 1: Mark migration as rolled back
kubectl exec -n rideflow deploy/api-gateway -- \
  npx prisma migrate resolve --rolled-back <migration-name>

# Option 2: Apply down migration manually
kubectl exec -n rideflow deploy/api-gateway -- \
  psql "$DATABASE_URL" -f migrations/<migration>/down.sql

# Option 3: Restore from backup (for major issues)
# See database-runbook.md for PITR procedures
```

### Feature Flag Rollback

```bash
# Disable feature via API
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -X PATCH localhost:8080/admin/feature-flags/new-matching-algorithm \
  -H "Content-Type: application/json" \
  -d '{"enabled": false}'

# Or via environment variable
kubectl set env deployment/matching-service \
  FEATURE_NEW_ALGORITHM=false \
  -n rideflow
```

### Rollback Decision Matrix

| Symptom | Action | Rollback Type |
|---------|--------|---------------|
| Error rate > 5% | Immediate rollback | Service rollback |
| Latency 3x baseline | Investigate, then rollback | Service rollback |
| Single service failing | Rollback that service | Single service |
| Multiple services failing | Full rollback | Platform rollback |
| Database migration failing | Rollback migration + app | Migration + service |
| Feature causing issues | Disable feature flag | Feature toggle |

---

## Canary Deployment Process

### Overview

Canary deployments route a small percentage of traffic to new version before full rollout.

### Step 1: Deploy Canary

```yaml
# Apply canary deployment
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
        ports:
        - containerPort: 8080
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "1000m"
        readinessProbe:
          httpGet:
            path: /health
            port: 8080
          initialDelaySeconds: 5
          periodSeconds: 10
        livenessProbe:
          httpGet:
            path: /health
            port: 8080
          initialDelaySeconds: 15
          periodSeconds: 20
```

```bash
# Deploy canary
kubectl apply -f canary-deployment.yaml

# Verify canary is running
kubectl get pods -n rideflow -l app=api-gateway,version=canary
```

### Step 2: Route Traffic (10%)

```bash
# Using Azure Front Door weight-based routing
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name stable \
  --weight 90

az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name canary \
  --weight 10
```

### Step 3: Monitor Canary

```bash
# Compare metrics between stable and canary

# Error rate comparison
echo "Stable error rate:"
kubectl logs -n rideflow -l app=api-gateway,version=stable --since=5m | grep -c error

echo "Canary error rate:"
kubectl logs -n rideflow -l app=api-gateway,version=canary --since=5m | grep -c error

# Watch canary logs
kubectl logs -n rideflow -l app=api-gateway,version=canary -f

# Check Grafana for:
# - sum(rate(http_requests_total{status=~"5..",version="canary"}[5m])) / sum(rate(http_requests_total{version="canary"}[5m]))
# - histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{version="canary"}[5m]))
```

### Step 4: Progressive Rollout

```bash
# If canary healthy after 15 minutes, increase to 25%
az afd origin update ... --origin-name canary --weight 25
az afd origin update ... --origin-name stable --weight 75

# Wait 15 minutes, monitor

# Increase to 50%
az afd origin update ... --origin-name canary --weight 50
az afd origin update ... --origin-name stable --weight 50

# Wait 15 minutes, monitor

# Full rollout (100%)
az afd origin update ... --origin-name canary --weight 100
az afd origin update ... --origin-name stable --weight 0
```

### Step 5: Promote or Rollback

**If Successful - Promote**:
```bash
# Update stable deployment with canary version
kubectl set image deployment/api-gateway \
  api-gateway=rideflowacr.azurecr.io/api-gateway:v1.2.4 \
  -n rideflow

# Delete canary
kubectl delete deployment api-gateway-canary -n rideflow

# Reset traffic weights
az afd origin update ... --origin-name stable --weight 100
```

**If Issues - Rollback**:
```bash
# Route all traffic to stable
az afd origin update ... --origin-name stable --weight 100
az afd origin update ... --origin-name canary --weight 0

# Delete canary
kubectl delete deployment api-gateway-canary -n rideflow

# Investigate and fix before retry
```

---

## Blue-Green Deployment Process

### Overview

Blue-Green maintains two identical environments. One serves traffic (blue) while the other is updated (green). Traffic is switched instantly when ready.

### Architecture

```
                        +------------------+
                        |  Azure Front     |
                        |  Door / LB       |
                        +------------------+
                               |
                    +----------+----------+
                    |                     |
              Active Switch         Standby
                    |                     |
                    v                     v
            +---------------+     +---------------+
            |    BLUE       |     |    GREEN      |
            |  Environment  |     |  Environment  |
            |  (v1.2.3)     |     |  (v1.2.4)     |
            +---------------+     +---------------+
```

### Step 1: Prepare Green Environment

```bash
# Create green namespace (if using namespace-based blue-green)
kubectl create namespace rideflow-green

# Or use deployment labels
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway-green
  namespace: rideflow
  labels:
    app: api-gateway
    slot: green
spec:
  replicas: 5
  selector:
    matchLabels:
      app: api-gateway
      slot: green
  template:
    metadata:
      labels:
        app: api-gateway
        slot: green
    spec:
      containers:
      - name: api-gateway
        image: rideflowacr.azurecr.io/api-gateway:v1.2.4
        # ... rest of spec
EOF
```

### Step 2: Verify Green Environment

```bash
# Check green pods are healthy
kubectl get pods -n rideflow -l app=api-gateway,slot=green

# Run health checks against green
kubectl port-forward -n rideflow deploy/api-gateway-green 8081:8080 &
curl localhost:8081/health

# Run smoke tests against green
./scripts/smoke-tests.sh --port=8081
```

### Step 3: Switch Traffic

```bash
# Update service selector to point to green
kubectl patch service api-gateway -n rideflow --type=json \
  -p='[{"op": "replace", "path": "/spec/selector/slot", "value": "green"}]'

# Or update Azure Front Door
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-gateway-group \
  --origin-name green \
  --enabled-state Enabled \
  --priority 1

az afd origin update ... --origin-name blue --priority 2
```

### Step 4: Monitor and Validate

```bash
# Monitor error rates
kubectl logs -n rideflow -l app=api-gateway,slot=green -f | grep error

# Run full validation
./scripts/post-deployment-validation.sh

# Keep blue environment running for quick rollback (15-30 minutes)
```

### Step 5: Cleanup or Rollback

**If Successful**:
```bash
# Scale down blue environment
kubectl scale deployment api-gateway-blue -n rideflow --replicas=0

# Or delete after confirming stability
kubectl delete deployment api-gateway-blue -n rideflow

# Relabel green as blue for next deployment
kubectl patch deployment api-gateway-green -n rideflow \
  --type=json -p='[{"op": "replace", "path": "/metadata/labels/slot", "value": "blue"}]'
```

**If Rollback Needed**:
```bash
# Switch traffic back to blue
kubectl patch service api-gateway -n rideflow --type=json \
  -p='[{"op": "replace", "path": "/spec/selector/slot", "value": "blue"}]'

# Or update Front Door
az afd origin update ... --origin-name blue --priority 1
az afd origin update ... --origin-name green --priority 2

# Delete failed green environment
kubectl delete deployment api-gateway-green -n rideflow
```

---

## Post-Deployment Verification

### Automated Verification Script

```bash
#!/bin/bash
# post-deployment-verification.sh

echo "============================================"
echo "Post-Deployment Verification"
echo "Time: $(date)"
echo "============================================"

FAILED=0

# Step 1: Verify all pods running
echo ""
echo "Step 1: Checking pod status..."
NON_RUNNING=$(kubectl get pods -n rideflow --field-selector=status.phase!=Running 2>/dev/null | wc -l)
if [ "$NON_RUNNING" -gt 1 ]; then
  echo "FAIL: $((NON_RUNNING - 1)) pods not in Running state"
  kubectl get pods -n rideflow --field-selector=status.phase!=Running
  FAILED=1
else
  echo "PASS: All pods running"
fi

# Step 2: Health check all services
echo ""
echo "Step 2: Checking service health..."
SERVICES=(api-gateway auth-service ride-service payment-service matching-service)
for svc in "${SERVICES[@]}"; do
  HEALTH=$(kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health 2>/dev/null | jq -r .status)
  if [ "$HEALTH" == "healthy" ]; then
    echo "PASS: $svc is healthy"
  else
    echo "FAIL: $svc health check failed"
    FAILED=1
  fi
done

# Step 3: Check external endpoint
echo ""
echo "Step 3: Checking external endpoint..."
RESPONSE=$(curl -sf https://api.rideflow.io/health 2>/dev/null | jq -r .status)
if [ "$RESPONSE" == "healthy" ]; then
  echo "PASS: External endpoint healthy"
else
  echo "FAIL: External endpoint not responding"
  FAILED=1
fi

# Step 4: Check error rate
echo ""
echo "Step 4: Checking error rate (last 5 min)..."
ERRORS=$(kubectl logs -n rideflow -l tier=critical --since=5m 2>/dev/null | grep -c -i error)
if [ "$ERRORS" -lt 10 ]; then
  echo "PASS: Error count acceptable ($ERRORS errors)"
else
  echo "WARN: Elevated error count ($ERRORS errors)"
fi

# Step 5: Check dependencies
echo ""
echo "Step 5: Checking external dependencies..."
DEPS=$(kubectl exec -n rideflow deploy/api-gateway -- curl -sf localhost:8080/health/dependencies 2>/dev/null)
DB_STATUS=$(echo "$DEPS" | jq -r .database.status)
REDIS_STATUS=$(echo "$DEPS" | jq -r .redis.status)

if [ "$DB_STATUS" == "healthy" ]; then
  echo "PASS: Database connection healthy"
else
  echo "FAIL: Database connection issue"
  FAILED=1
fi

if [ "$REDIS_STATUS" == "healthy" ]; then
  echo "PASS: Redis connection healthy"
else
  echo "FAIL: Redis connection issue"
  FAILED=1
fi

# Summary
echo ""
echo "============================================"
if [ "$FAILED" -eq 0 ]; then
  echo "RESULT: All verifications PASSED"
  exit 0
else
  echo "RESULT: Some verifications FAILED"
  echo "Review issues above and consider rollback"
  exit 1
fi
```

### Manual Verification Checklist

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
    [ ] Notifications are delivered

[ ] Metrics
    [ ] Error rate < 0.1%
    [ ] P95 latency < 500ms
    [ ] No spike in 5xx errors

[ ] External Integrations
    [ ] Payment gateway connected
    [ ] Maps API connected
    [ ] Push notification service connected

[ ] Database
    [ ] Migrations applied successfully
    [ ] Connection pool healthy
    [ ] No deadlocks or long queries
```

### Post-Deployment Communication

```
# Post to #deployments Slack channel

**Deployment Complete**

**Version**: v1.2.3
**Environment**: Production
**Time**: [YYYY-MM-DD HH:MM] UTC
**Deployed By**: @[username]
**Status**: SUCCESS

**Changes Included**:
- Feature: [description]
- Fix: [description]
- Improvement: [description]

**Verification Status**:
- [x] All pods running
- [x] Health checks passing
- [x] External endpoint accessible
- [x] Error rate normal
- [x] Dependencies healthy

**Monitoring**: https://grafana.rideflow.internal/d/deployment-v1.2.3

**Rollback Command**:
kubectl rollout undo deployment/api-gateway -n rideflow

**On-Call**: @[on-call-name]

cc: @engineering @product
```

---

## Deployment Schedule

### Recommended Deployment Windows

| Day | Time (UTC) | Risk Level | Notes |
|-----|------------|------------|-------|
| Monday | 14:00-17:00 | Medium | Start of week, team available |
| Tuesday | 14:00-17:00 | Low | Best day for deployments |
| Wednesday | 14:00-17:00 | Low | Good day for deployments |
| Thursday | 14:00-17:00 | Medium | End of week approaching |
| Friday | - | High | Avoid except for critical fixes |
| Weekend | - | High | Emergency only |

### Deployment Freeze Periods

- Major holidays
- Before/during marketing campaigns
- During major events affecting traffic
- During planned maintenance windows

---

## Emergency Contacts

| Team | Email | Phone | Slack |
|------|-------|-------|-------|
| Primary On-Call | oncall@rideflow.io | +1-888-743-3356 | #oncall |
| Platform Team | platform@rideflow.io | - | #platform-alerts |
| DevOps Team | devops@rideflow.io | - | #platform-alerts |
| NOC | noc@rideflow.io | +1-888-743-3357 | #oncall |
| Engineering Leads | engineering-leads@rideflow.io | - | #oncall |

**Escalation Path for Deployment Issues:**
1. Primary On-Call (0-10 min): oncall@rideflow.io
2. DevOps Team (10-20 min): devops@rideflow.io
3. Engineering Leads (20-30 min): engineering-leads@rideflow.io
4. VP Engineering (30+ min): vp-engineering@rideflow.io

---

## Quick Reference

```bash
# Standard deployment
git tag -a v1.2.3 -m "Release 1.2.3" && git push origin v1.2.3

# Check deployment status
kubectl rollout status deployment/<name> -n rideflow

# View deployment history
kubectl rollout history deployment/<name> -n rideflow

# Rollback
kubectl rollout undo deployment/<name> -n rideflow

# Verify health
kubectl exec -n rideflow deploy/<name> -- curl -s localhost:8080/health

# View logs
kubectl logs -n rideflow deploy/<name> --tail=100
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Added canary, blue-green, comprehensive procedures |
