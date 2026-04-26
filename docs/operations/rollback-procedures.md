# RideFlow Rollback Procedures

**Document Version:** 1.0
**Last Updated:** 2026-01-05
**Classification:** Operations Manual
**Owner:** Platform Operations Team

---

## 1. Overview

This document provides detailed rollback procedures for the RideFlow platform. Rollbacks are critical operations that restore services to a previous known-good state following a failed deployment or detected issues.

---

## 2. Rollback Decision Matrix

### 2.1 When to Rollback

| Condition | Threshold | Action |
|-----------|-----------|--------|
| Health check failures | 3 consecutive | Auto-rollback |
| Error rate increase | >5% above baseline | Auto-rollback |
| P95 latency spike | >2x baseline | Manual evaluation |
| Pod restart loops | CrashLoopBackOff | Auto-rollback |
| Memory/CPU exhaustion | >90% sustained | Manual evaluation |
| Security vulnerability | CVSS >= 9.0 in deployed version | Immediate rollback |
| Data corruption detected | Any occurrence | Immediate rollback |
| Customer-impacting bug | P1 severity | Manual rollback |

### 2.2 Rollback Authorization

| Scope | Environment | Authorized Roles |
|-------|-------------|------------------|
| Single service | Development | Developer, DevOps |
| Single service | Staging | DevOps, Platform Lead |
| Single service | Production | Platform Lead, Platform Admin |
| Multiple services | Production | Platform Admin + Incident Commander |
| Full platform | Production | Platform Admin + VP Engineering |

---

## 3. Automatic Rollback Mechanisms

### 3.1 Azure DevOps Pipeline Rollback

**Location:** `azure-pipelines-cd-prod.yml` (Lines 155-177)

The production deployment pipeline includes automatic rollback on stage failure:

```yaml
- stage: Rollback
  displayName: 'Rollback (if needed)'
  dependsOn: PostDeployment
  condition: failed()
  jobs:
    - deployment: RollbackProduction
      environment: 'Production'
      strategy:
        runOnce:
          deploy:
            steps:
              - task: Kubernetes@1
                displayName: 'Execute Rollback'
                inputs:
                  connectionType: 'Kubernetes Service Connection'
                  kubernetesServiceEndpoint: '$(kubernetesServiceConnection)'
                  command: 'rollout'
                  arguments: 'undo deployment --all -n rideflow'
                  namespace: 'rideflow'
```

### 3.2 AWS CodePipeline Rollback

**Location:** `codepipeline/stages/buildspec-deploy-production.yml` (Lines 49-52, 124-140)

```yaml
# Pre-deployment: Record current revision for rollback
pre_build:
  commands:
    - ROLLBACK_REVISION=$(kubectl rollout history deployment/${SERVICE_NAME} -n ${NAMESPACE} | tail -2 | head -1 | awk '{print $1}')
    - echo "Recording rollback revision: ${ROLLBACK_REVISION}"
    - echo "${ROLLBACK_REVISION}" > /tmp/rollback_revision.txt

# On failure: Execute rollback
on_failure:
  commands:
    - |
      ROLLBACK_REVISION=$(cat /tmp/rollback_revision.txt)
      if [ "${ROLLBACK_REVISION}" != "" ] && [ "${ROLLBACK_REVISION}" != "0" ]; then
        echo "Rolling back to revision ${ROLLBACK_REVISION}..."
        kubectl rollout undo deployment/${SERVICE_NAME} -n ${NAMESPACE} --to-revision=${ROLLBACK_REVISION}
        kubectl rollout status deployment/${SERVICE_NAME} -n ${NAMESPACE} --timeout=300s
        echo "Rollback completed successfully"
      else
        echo "No previous revision available for rollback"
        exit 1
      fi
```

### 3.3 GitHub Actions Canary Rollback

**Location:** `rideflow/.github/workflows/cd-aws.yml` (Lines 508-529)

```yaml
- name: Monitor Canary Rollout
  run: |
    # Wait for canary at 25%
    kubectl argo rollouts status api-gateway -n rideflow --timeout=600s

    # Check error rates via Prometheus
    ERROR_RATE=$(curl -s "http://prometheus:9090/api/v1/query?query=rate(http_requests_total{status=~'5..'}[5m])")

    if [ $(echo "$ERROR_RATE > 0.05" | bc) -eq 1 ]; then
      echo "Error rate threshold exceeded, triggering rollback"
      kubectl argo rollouts abort api-gateway -n rideflow
      exit 1
    fi
```

---

## 4. Manual Rollback Procedures

### 4.1 Single Service Rollback (Kubernetes)

**Scenario:** Rolling back a single microservice to its previous version.

**Step 1: Verify Current State**
```bash
# Check deployment history
kubectl rollout history deployment/<SERVICE_NAME> -n rideflow

# Example output:
# REVISION  CHANGE-CAUSE
# 1         Initial deployment
# 2         Update to v1.2.0
# 3         Update to v1.3.0 (current)
```

**Step 2: Identify Target Revision**
```bash
# View specific revision details
kubectl rollout history deployment/<SERVICE_NAME> -n rideflow --revision=2
```

**Step 3: Execute Rollback**
```bash
# Rollback to previous revision
kubectl rollout undo deployment/<SERVICE_NAME> -n rideflow

# OR rollback to specific revision
kubectl rollout undo deployment/<SERVICE_NAME> -n rideflow --to-revision=2
```

**Step 4: Monitor Rollback**
```bash
# Watch rollback progress
kubectl rollout status deployment/<SERVICE_NAME> -n rideflow --watch

# Verify pods are healthy
kubectl get pods -n rideflow -l app=<SERVICE_NAME>

# Check pod logs
kubectl logs -n rideflow -l app=<SERVICE_NAME> --tail=100
```

**Step 5: Verify Service Health**
```bash
# Check endpoint health
curl -f https://api.rideflow.io/health

# Check service-specific health
curl -f https://api.rideflow.io/<SERVICE_NAME>/health
```

### 4.2 Multiple Services Rollback

**Scenario:** Rolling back all services in the rideflow namespace.

```bash
# Step 1: Record current state
kubectl get deployments -n rideflow -o wide > /tmp/deployment-state-pre-rollback.txt

# Step 2: Execute namespace-wide rollback
kubectl rollout undo deployment --all -n rideflow

# Step 3: Monitor all rollbacks
kubectl rollout status deployment --all -n rideflow --watch

# Step 4: Verify all services
for svc in api-gateway auth-service user-service driver-service ride-service payment-service; do
  echo "Checking $svc..."
  kubectl rollout status deployment/$svc -n rideflow --timeout=300s
done
```

### 4.3 Kustomize-Based Rollback

**Scenario:** Using Kustomize to rollback to a specific tagged version.

```bash
# Step 1: Navigate to production overlay
cd infrastructure/kubernetes/overlays/production

# Step 2: Update image tags to previous version
kustomize edit set image \
  rideflow/api-gateway:v1.2.0 \
  rideflow/auth-service:v1.2.0 \
  rideflow/user-service:v1.2.0 \
  rideflow/driver-service:v1.2.0 \
  rideflow/ride-service:v1.2.0

# Step 3: Apply rollback configuration
kustomize build . | kubectl apply -f -

# Step 4: Monitor rollback
kubectl rollout status deployment --all -n rideflow
```

### 4.4 Helm-Based Rollback

**Scenario:** Rolling back Helm releases for infrastructure components.

```bash
# Step 1: List release history
helm history <RELEASE_NAME> -n <NAMESPACE>

# Example output:
# REVISION  STATUS      DESCRIPTION
# 1         deployed    Install complete
# 2         deployed    Upgrade complete
# 3         deployed    Upgrade complete (current)

# Step 2: Rollback to previous revision
helm rollback <RELEASE_NAME> <REVISION> -n <NAMESPACE>

# Example:
helm rollback nginx-ingress 2 -n ingress-nginx

# Step 3: Verify rollback
helm status <RELEASE_NAME> -n <NAMESPACE>
```

---

## 5. Database Rollback Procedures

### 5.1 Prisma Migration Rollback

**Scenario:** Rolling back database schema changes.

**WARNING:** Database rollbacks may cause data loss. Always backup first.

```bash
# Step 1: Create backup
pg_dump -h $DB_HOST -U $DB_USER -d rideflow > backup_$(date +%Y%m%d_%H%M%S).sql

# Step 2: Check migration history
npx prisma migrate status

# Step 3: Rollback last migration (if supported)
# Note: Prisma doesn't support automatic rollback
# Manual rollback SQL must be prepared during migration development

# Step 4: Apply rollback SQL
psql -h $DB_HOST -U $DB_USER -d rideflow -f migrations/rollback/20240105_rollback.sql

# Step 5: Reset Prisma client
npx prisma generate
```

### 5.2 Database Point-in-Time Recovery

**Scenario:** Restoring database to a specific point in time (AWS RDS).

```bash
# Step 1: Identify restore point
aws rds describe-db-cluster-snapshots \
  --db-cluster-identifier rideflow-prod-postgres

# Step 2: Create restore to point in time
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier rideflow-prod-postgres \
  --target-db-instance-identifier rideflow-prod-postgres-restored \
  --restore-time "2026-01-05T10:30:00Z"

# Step 3: Update application connection strings
# (Requires service redeployment with new DB endpoint)
```

---

## 6. Rollback Communication

### 6.1 Notification Templates

**Rollback Initiated:**
```
[ROLLBACK INITIATED] RideFlow Platform

Service(s): <SERVICE_LIST>
Environment: <ENV>
Initiated By: <ACTOR>
Reason: <REASON>
Target Version: <VERSION>

Status: In Progress
ETA: <ETA>

Incident Slack: #incident-<ID>
```

**Rollback Complete:**
```
[ROLLBACK COMPLETE] RideFlow Platform

Service(s): <SERVICE_LIST>
Environment: <ENV>
Duration: <DURATION>
Current Version: <VERSION>

Status: Services restored to previous version
Next Steps: <ACTION_ITEMS>

Post-mortem scheduled: <DATE>
```

### 6.2 Communication Channels

| Audience | Channel | When |
|----------|---------|------|
| Platform Team | #platform-alerts Slack | Immediately |
| DevOps | PagerDuty | P1/P0 incidents |
| Engineering | #engineering Slack | Within 15 minutes |
| Customer Support | #support-escalations | Customer-impacting |
| Management | Email to leadership | P0 incidents |

---

## 7. Post-Rollback Checklist

### 7.1 Immediate Actions (0-30 minutes)

- [ ] Verify all rolled-back services are healthy
- [ ] Confirm health check endpoints return 200
- [ ] Check error rates have returned to baseline
- [ ] Verify customer-facing functionality
- [ ] Update incident channel with status
- [ ] Notify customer support if customer-impacting

### 7.2 Short-Term Actions (30 min - 4 hours)

- [ ] Document rollback details in incident log
- [ ] Identify root cause of failed deployment
- [ ] Review deployment logs and metrics
- [ ] Create bug ticket for deployment issue
- [ ] Schedule post-mortem meeting
- [ ] Update deployment artifacts with fix

### 7.3 Follow-Up Actions (24-72 hours)

- [ ] Conduct post-mortem meeting
- [ ] Document lessons learned
- [ ] Update runbooks if needed
- [ ] Implement preventive measures
- [ ] Re-deploy fixed version (following standard process)
- [ ] Close incident ticket

---

## 8. Emergency Rollback Contacts

### 8.1 Escalation Path

| Level | Contact | Response Time |
|-------|---------|---------------|
| L1 | On-call DevOps Engineer | 15 minutes |
| L2 | Platform Lead | 30 minutes |
| L3 | Platform Admin | 1 hour |
| L4 | VP Engineering | 2 hours |

### 8.2 Contact Information

| Role | Slack | PagerDuty |
|------|-------|-----------|
| DevOps On-Call | @devops-oncall | devops-oncall |
| Platform Lead | @platform-leads | platform-lead |
| Platform Admin | @platform-admins | platform-admin |
| Incident Commander | @incident-commanders | incident-commander |

---

## 9. Rollback Scripts Repository

All rollback scripts are maintained in:
- **Repository:** `rideflow/platform-ops`
- **Path:** `scripts/rollback/`
- **Documentation:** `docs/runbooks/rollback/`

### 9.1 Available Scripts

| Script | Purpose |
|--------|---------|
| `rollback-service.sh` | Single service rollback |
| `rollback-namespace.sh` | Full namespace rollback |
| `rollback-helm.sh` | Helm release rollback |
| `rollback-database.sh` | Database schema rollback |
| `rollback-infrastructure.sh` | Terraform state rollback |

---

## 10. Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-05 | Agent 09 | Initial procedures document |

**Review Schedule:** Monthly
**Next Review:** 2026-02-05
**Test Schedule:** Quarterly rollback drill
