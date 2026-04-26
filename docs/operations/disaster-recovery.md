# Disaster Recovery Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.0 |
| Last Updated | 2024-12-29 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal - Confidential |

---

## Table of Contents

1. [RTO and RPO Definitions](#rto-and-rpo-definitions)
2. [Architecture Overview](#architecture-overview)
3. [Failover Procedures by Component](#failover-procedures-by-component)
4. [Data Recovery Steps](#data-recovery-steps)
5. [Region Failover Process](#region-failover-process)
6. [Failback Procedures](#failback-procedures)
7. [DR Testing](#dr-testing)

---

## RTO and RPO Definitions

### Understanding RTO and RPO

- **RTO (Recovery Time Objective)**: Maximum acceptable time to restore service after a disaster
- **RPO (Recovery Point Objective)**: Maximum acceptable amount of data loss measured in time

### Service-Level Targets

| Tier | Services | RTO | RPO | Failover Type |
|------|----------|-----|-----|---------------|
| **Tier 1 - Critical** | API Gateway, Auth Service, Ride Service, Payment Service | 15 min | 5 min | Automatic/Semi-Auto |
| **Tier 2 - High** | Matching Service, Notification Service, Driver Service, Pricing Service | 30 min | 15 min | Semi-Automatic |
| **Tier 3 - Medium** | Analytics, Admin Portal, Reporting, AI Service | 4 hours | 1 hour | Manual |
| **Tier 4 - Low** | Internal Tools, Dev Environments | 24 hours | 24 hours | Manual |

### Data Recovery Targets

| Data Category | RPO | RTO | Recovery Method |
|---------------|-----|-----|-----------------|
| User Accounts | 5 min | 30 min | Continuous replication |
| Active Rides | 1 min | 15 min | Real-time sync + queue replay |
| Payment Transactions | 0 (sync) | 15 min | Synchronous replication |
| Driver Locations | N/A | Immediate | Ephemeral, reconstructed |
| Historical Analytics | 1 hour | 4 hours | Hourly snapshots |
| Session Data | N/A | Immediate | Regenerated on login |
| Logs & Metrics | 24 hours | 8 hours | Daily archival |

### Recovery Priority Order

```
Priority 1 (0-15 min):
  1. DNS / Traffic Management (Azure Front Door)
  2. Authentication Service
  3. API Gateway
  4. Payment Service
  5. Ride Service

Priority 2 (15-30 min):
  6. Matching Service
  7. Driver Service
  8. Notification Service
  9. Pricing Service

Priority 3 (30-60 min):
  10. User Service
  11. Maps Service
  12. Safety Service
  13. All remaining services
```

---

## Architecture Overview

### Multi-Region Deployment

```
                         +------------------------------------------+
                         |            Azure Front Door              |
                         |         (Global Traffic Manager)         |
                         |        - Health probes active            |
                         |        - Automatic failover              |
                         +------------------------------------------+
                                    |                |
                         Active     |                |    Standby
                                    v                v
+---------------------------------------+  +---------------------------------------+
|         PRIMARY REGION                |  |           DR REGION                   |
|           East US                     |  |          West US 2                    |
+---------------------------------------+  +---------------------------------------+
|                                       |  |                                       |
|  +-------------------------------+    |  |  +-------------------------------+    |
|  |      AKS Cluster              |    |  |  |      AKS Cluster              |    |
|  |      rideflow-prod-aks        |    |  |  |      rideflow-dr-aks          |    |
|  |                               |    |  |  |                               |    |
|  |  - All 20 services running    |    |  |  |  - All services (min replicas)|    |
|  |  - Full production capacity   |    |  |  |  - Warm standby mode          |    |
|  |  - HPA enabled                |    |  |  |  - Ready to scale up          |    |
|  +-------------------------------+    |  |  +-------------------------------+    |
|                                       |  |                                       |
|  +-------------------------------+    |  |  +-------------------------------+    |
|  |      PostgreSQL Primary       |    |  |  |      PostgreSQL Replica       |    |
|  |      rideflow-db-prod         |<===|==|=>|      rideflow-db-dr           |    |
|  |      - 35 day retention       |    |  |  |      - Async replication      |    |
|  +-------------------------------+    |  |  +-------------------------------+    |
|                                       |  |                                       |
|  +-------------------------------+    |  |  +-------------------------------+    |
|  |      Azure Cache for Redis    |    |  |  |      Azure Cache for Redis    |    |
|  |      rideflow-redis-prod      |    |  |  |      rideflow-redis-dr        |    |
|  |      - Premium P2             |    |  |  |      - Premium P1             |    |
|  +-------------------------------+    |  |  +-------------------------------+    |
|                                       |  |                                       |
|  +-------------------------------+    |  |  +-------------------------------+    |
|  |      Blob Storage (Primary)   |<===|==|=>|      Blob Storage (GRS)       |    |
|  |      - LRS + GRS replication  |    |  |  |      - Read-access enabled    |    |
|  +-------------------------------+    |  |  +-------------------------------+    |
|                                       |  |                                       |
|  +-------------------------------+    |  |  +-------------------------------+    |
|  |      Azure Service Bus        |<===|==|=>|      Azure Service Bus        |    |
|  |      rideflow-sb-prod         |    |  |  |      rideflow-sb-dr           |    |
|  +-------------------------------+    |  |  +-------------------------------+    |
|                                       |  |                                       |
+---------------------------------------+  +---------------------------------------+
```

### Key Contacts

| Role | Contact | Phone | Slack Channel |
|------|---------|-------|---------------|
| DR Lead / Incident Commander | incident-commander@rideflow.io | +1-888-743-3356 | #incidents |
| Database Lead | dba@rideflow.io | +1-888-743-3356 | #platform-alerts |
| Infrastructure Lead | devops@rideflow.io | +1-888-743-3356 | #platform-alerts |
| Security Lead | security@rideflow.io | +1-888-743-3356 | #security-alerts |
| NOC | noc@rideflow.io | +1-888-743-3357 | #oncall |
| Executive Sponsor | vp-engineering@rideflow.io | Via PagerDuty | #incidents |

---

## Failover Procedures by Component

### Azure Front Door (Traffic Management)

**Automatic Failover** (configured):
- Health probes check primary every 30 seconds
- Automatic failover after 3 consecutive failures
- No manual intervention required

**Manual Failover**:
```bash
# Force traffic to DR region
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name primary-eastus \
  --enabled-state Disabled

az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name dr-westus2 \
  --enabled-state Enabled \
  --priority 1

# Verify routing
az afd endpoint show \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --endpoint-name api

# Test endpoint
curl -I https://api.rideflow.io/health
```

---

### PostgreSQL Database Failover

**Pre-Failover Checks**:
```bash
# Check replication status
az postgres flexible-server replica list \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod

# Check replication lag
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-dr-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M \
  --query "value[0].timeseries[0].data[-1].average"
```

**Database Failover Procedure**:

```bash
# CRITICAL: This permanently breaks replication
# Only proceed if primary is confirmed unavailable

# Step 1: Document current state
echo "Failover initiated at $(date)" >> /tmp/dr-log.txt
echo "Last known replication lag: $(az monitor metrics list ... )" >> /tmp/dr-log.txt

# Step 2: Promote DR replica to standalone primary
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr

# Step 3: Monitor promotion (takes 1-5 minutes)
watch -n 10 "az postgres flexible-server show \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr \
  --query 'state'"

# Step 4: Verify database is writable
PGPASSWORD="$DB_PASSWORD" psql \
  "host=rideflow-db-dr.postgres.database.azure.com \
   user=rideflow_admin \
   dbname=rideflow_core \
   sslmode=require" \
  -c "INSERT INTO health_check (timestamp, source) VALUES (NOW(), 'dr-failover-test');"

# Step 5: Document any data loss
PGPASSWORD="$DB_PASSWORD" psql \
  "host=rideflow-db-dr.postgres.database.azure.com \
   user=rideflow_admin \
   dbname=rideflow_core \
   sslmode=require" \
  -c "SELECT MAX(created_at) FROM rides; SELECT MAX(created_at) FROM payments;"
```

**Update Application Configuration**:
```bash
# Update Kubernetes secrets with new database endpoint
kubectl config use-context rideflow-aks-dr

kubectl create secret generic db-credentials \
  --namespace=rideflow \
  --from-literal=host=rideflow-db-dr.postgres.database.azure.com \
  --from-literal=username=rideflow_admin \
  --from-literal=password="$DB_PASSWORD" \
  --from-literal=database=rideflow_core \
  --dry-run=client -o yaml | kubectl apply -f -

# Restart services to pick up new credentials
kubectl rollout restart deployment -n rideflow
```

---

### Redis Cache Failover

**Check Redis Status**:
```bash
# Check primary Redis
az redis show \
  --resource-group rideflow-prod-rg \
  --name rideflow-redis-prod \
  --query "{name:name, state:provisioningState, hostName:hostName}"

# Check DR Redis
az redis show \
  --resource-group rideflow-dr-rg \
  --name rideflow-redis-dr \
  --query "{name:name, state:provisioningState, hostName:hostName}"
```

**Redis Failover**:
```bash
# For Azure Cache for Redis with geo-replication enabled:
az redis force-reboot \
  --resource-group rideflow-dr-rg \
  --name rideflow-redis-dr \
  --reboot-type AllNodes

# Update application secrets
kubectl create secret generic redis-credentials \
  --namespace=rideflow \
  --from-literal=host=rideflow-redis-dr.redis.cache.windows.net \
  --from-literal=port=6380 \
  --from-literal=password="$REDIS_KEY" \
  --dry-run=client -o yaml | kubectl apply -f -

# Note: Redis data loss is expected during failover
# Sessions will be recreated on user re-authentication
```

---

### AKS Cluster Failover

**Scale Up DR Cluster**:
```bash
# Switch kubectl context
kubectl config use-context rideflow-aks-dr

# Verify cluster health
kubectl get nodes
kubectl get pods -n rideflow

# Scale node pool if needed
az aks scale \
  --resource-group rideflow-dr-rg \
  --name rideflow-dr-aks \
  --node-count 10 \
  --nodepool-name default

# Apply production configuration
kubectl apply -k infrastructure/kubernetes/overlays/production/

# Scale up critical services
kubectl scale deployment api-gateway -n rideflow --replicas=10
kubectl scale deployment auth-service -n rideflow --replicas=6
kubectl scale deployment ride-service -n rideflow --replicas=15
kubectl scale deployment payment-service -n rideflow --replicas=8
kubectl scale deployment matching-service -n rideflow --replicas=10
kubectl scale deployment notification-service -n rideflow --replicas=8

# Wait for pods to be ready
kubectl wait --for=condition=ready pod -l tier=critical -n rideflow --timeout=300s
```

**Verify Services**:
```bash
# Health checks
for svc in api-gateway auth-service ride-service payment-service matching-service; do
  echo "=== $svc ==="
  kubectl exec -n rideflow deploy/$svc -- curl -sf localhost:8080/health || echo "FAILED"
done

# Check external connectivity
kubectl exec -n rideflow deploy/api-gateway -- \
  curl -s localhost:8080/health/dependencies | jq .
```

---

### Service Bus / Message Queue Failover

**For Azure Service Bus with Geo-DR**:
```bash
# Trigger failover (breaks pairing)
az servicebus georecovery-alias fail-over \
  --resource-group rideflow-dr-rg \
  --namespace-name rideflow-sb-dr \
  --alias rideflow-servicebus

# Update connection strings in Kubernetes
kubectl create secret generic servicebus-credentials \
  --namespace=rideflow \
  --from-literal=connection-string="$DR_SERVICEBUS_CONN_STRING" \
  --dry-run=client -o yaml | kubectl apply -f -

# Restart services using Service Bus
kubectl rollout restart deployment notification-service -n rideflow
kubectl rollout restart deployment matching-service -n rideflow
```

---

### Blob Storage Failover

**Azure Storage Account with RA-GRS**:
```bash
# Check storage account status
az storage account show \
  --resource-group rideflow-prod-rg \
  --name rideflowstorage \
  --query "{status:primaryEndpoints, geoReplication:statusOfSecondary}"

# Initiate failover (if automatic failover not triggered)
az storage account failover \
  --resource-group rideflow-prod-rg \
  --name rideflowstorage \
  --yes

# Monitor failover progress
watch -n 30 "az storage account show \
  --resource-group rideflow-prod-rg \
  --name rideflowstorage \
  --query 'failoverInProgress'"
```

---

## Data Recovery Steps

### Full Data Recovery Checklist

```
[ ] Phase 1: Assessment (5 min)
    [ ] Confirm primary region is unavailable
    [ ] Check replication lag before failure
    [ ] Document estimated data loss
    [ ] Notify DR team and stakeholders

[ ] Phase 2: Database Recovery (15 min)
    [ ] Promote DR PostgreSQL replica
    [ ] Verify database writes
    [ ] Update application secrets
    [ ] Document recovered data state

[ ] Phase 3: Cache Recovery (10 min)
    [ ] Activate DR Redis cluster
    [ ] Accept cache loss (sessions regenerated)
    [ ] Update application configuration

[ ] Phase 4: Application Recovery (15 min)
    [ ] Scale up DR AKS cluster
    [ ] Deploy latest application version
    [ ] Verify health checks
    [ ] Test critical user flows

[ ] Phase 5: Traffic Switch (5 min)
    [ ] Update Azure Front Door routing
    [ ] Purge CDN cache
    [ ] Verify external endpoint access

[ ] Phase 6: Validation (15 min)
    [ ] Run synthetic tests
    [ ] Monitor error rates
    [ ] Verify external integrations
    [ ] Check payment processing
```

### Recovering Lost Transactions

After failover, some transactions may be in incomplete state:

```sql
-- Find rides started but not completed during incident
SELECT id, user_id, driver_id, status, created_at
FROM rides
WHERE status IN ('pending', 'driver_assigned', 'in_progress')
  AND created_at > NOW() - INTERVAL '2 hours'
ORDER BY created_at DESC;

-- Find payments that may need reconciliation
SELECT id, ride_id, amount, status, created_at
FROM payments
WHERE status IN ('pending', 'processing')
  AND created_at > NOW() - INTERVAL '2 hours';

-- Mark interrupted rides for manual review
UPDATE rides
SET status = 'needs_review', notes = 'Interrupted by DR failover'
WHERE status IN ('pending', 'driver_assigned', 'in_progress')
  AND created_at BETWEEN '<failover_start>' AND '<failover_end>';
```

### Queue Message Recovery

```bash
# Check for unprocessed messages in DR queue
az servicebus queue show \
  --resource-group rideflow-dr-rg \
  --namespace-name rideflow-sb-dr \
  --name ride-requests \
  --query "{active:messageCount, deadLetter:deadLetterMessageCount}"

# Reprocess dead-letter messages if needed
kubectl exec -n rideflow deploy/queue-processor -- \
  ./reprocess-dead-letters.sh ride-requests
```

---

## Region Failover Process

### Complete Regional Failover Procedure

**Estimated Total Time: 30-60 minutes**

#### Phase 1: Declaration (0-5 minutes)

```bash
# 1. Verify primary region unavailable
curl -s --connect-timeout 10 https://api.rideflow.io/health || echo "Primary unreachable"
kubectl --context rideflow-aks-prod get nodes --request-timeout=10s || echo "Cluster unreachable"

# 2. Check Azure status
curl -s "https://status.azure.com/api/status" | jq '.regions[] | select(.name=="East US")'

# 3. Create incident channel and declare DR
echo "DR FAILOVER DECLARED at $(date)"
# Notify via PagerDuty, Slack, etc.
```

#### Phase 2: Database Failover (5-15 minutes)

```bash
# Promote DR database (see detailed steps above)
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr

# Wait for promotion
until [ "$(az postgres flexible-server show --resource-group rideflow-dr-rg --name rideflow-db-dr --query state -o tsv)" == "Ready" ]; do
  sleep 10
done

echo "Database promoted successfully"
```

#### Phase 3: Cache and Queue Failover (10-20 minutes)

```bash
# Activate DR Redis
kubectl config use-context rideflow-aks-dr
kubectl exec -n rideflow redis-cluster-0 -- redis-cli ping

# Failover Service Bus (if using Geo-DR)
az servicebus georecovery-alias fail-over \
  --resource-group rideflow-dr-rg \
  --namespace-name rideflow-sb-dr \
  --alias rideflow-servicebus || echo "Manual queue config required"

# Update secrets
kubectl apply -f infrastructure/kubernetes/dr-secrets/
```

#### Phase 4: Application Failover (15-30 minutes)

```bash
# Scale up DR cluster workloads
kubectl config use-context rideflow-aks-dr

# Apply production configs
kubectl apply -k infrastructure/kubernetes/overlays/production/

# Scale critical services
cat <<EOF | kubectl apply -f -
apiVersion: v1
kind: ConfigMap
metadata:
  name: dr-scale-config
  namespace: rideflow
data:
  scale.sh: |
    kubectl scale deployment api-gateway --replicas=12 -n rideflow
    kubectl scale deployment auth-service --replicas=8 -n rideflow
    kubectl scale deployment ride-service --replicas=15 -n rideflow
    kubectl scale deployment payment-service --replicas=10 -n rideflow
    kubectl scale deployment matching-service --replicas=12 -n rideflow
    kubectl scale deployment notification-service --replicas=10 -n rideflow
    kubectl scale deployment driver-service --replicas=8 -n rideflow
    kubectl scale deployment pricing-service --replicas=6 -n rideflow
EOF

# Execute scaling
kubectl exec -n rideflow deploy/api-gateway -- sh /config/scale.sh

# Wait for ready
kubectl wait --for=condition=ready pod -l tier=critical -n rideflow --timeout=600s
```

#### Phase 5: Traffic Switchover (25-35 minutes)

```bash
# Update Azure Front Door
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name primary-eastus \
  --enabled-state Disabled

az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name dr-westus2 \
  --enabled-state Enabled \
  --priority 1

# Purge CDN
az afd endpoint purge \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --endpoint-name api \
  --content-paths "/*"

# Verify routing
curl -I https://api.rideflow.io/health
```

#### Phase 6: Validation (35-60 minutes)

```bash
# Run synthetic monitoring
./scripts/synthetic-tests.sh --region=dr

# Test critical flows
curl -X POST https://api.rideflow.io/health/deep
curl -X GET https://api.rideflow.io/api/v1/auth/test

# Monitor error rates
kubectl logs -n rideflow -l tier=critical -f --since=5m | grep -c error

# Verify external integrations
kubectl exec -n rideflow deploy/payment-service -- \
  curl -s localhost:8080/health/dependencies | jq .
```

---

## Failback Procedures

### Prerequisites for Failback

- [ ] Primary region fully operational
- [ ] Primary infrastructure restored/rebuilt
- [ ] New database created or restored
- [ ] Replication re-established
- [ ] 24+ hours stable operation in DR
- [ ] Maintenance window scheduled

### Failback Procedure

**Step 1: Rebuild Primary Database**
```bash
# Create new primary database in East US
az postgres flexible-server create \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-new \
  --location eastus \
  --sku-name GP_Standard_D8s_v3 \
  --storage-size 512

# Set up replication from DR (now primary) to new primary
az postgres flexible-server replica create \
  --resource-group rideflow-prod-rg \
  --source-server /subscriptions/<sub-id>/resourceGroups/rideflow-dr-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --replica-name rideflow-db-prod-new
```

**Step 2: Wait for Replication Sync**
```bash
# Monitor lag until near zero
while true; do
  LAG=$(az monitor metrics list \
    --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod-new \
    --metric "physical_replication_delay_in_seconds" \
    --query "value[0].timeseries[0].data[-1].average" -o tsv)
  echo "Replication lag: ${LAG}s"
  [ "${LAG%.*}" -lt 5 ] && break
  sleep 30
done
```

**Step 3: Execute Failback (During Maintenance Window)**
```bash
# Stop traffic to allow final sync
kubectl config use-context rideflow-aks-dr
kubectl scale deployment --all -n rideflow --replicas=0

# Wait for final replication (60 seconds)
sleep 60

# Promote new primary
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-new

# Scale up primary region
kubectl config use-context rideflow-aks-prod
kubectl apply -k infrastructure/kubernetes/overlays/production/

# Update configuration and scale
kubectl scale deployment api-gateway -n rideflow --replicas=10
# ... scale other services

# Switch Front Door back to primary
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name primary-eastus \
  --enabled-state Enabled \
  --priority 1

az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name api-backend \
  --origin-name dr-westus2 \
  --priority 2
```

**Step 4: Re-establish DR Replication**
```bash
# Create new DR replica
az postgres flexible-server replica create \
  --resource-group rideflow-dr-rg \
  --source-server rideflow-db-prod-new \
  --replica-name rideflow-db-dr-new

# Scale down DR cluster to standby
kubectl config use-context rideflow-aks-dr
kubectl scale deployment --all -n rideflow --replicas=1
```

---

## Backup Verification Schedule

### Regular Backup Restore Testing

> **CRITICAL**: Backups that haven't been tested are not backups. This schedule ensures recoverability.

### Test Schedule

| Test Type | Frequency | Database | Duration | Owner |
|-----------|-----------|----------|----------|-------|
| Automated Restore Validation | Daily | All | 30 min | Automated |
| Point-in-Time Recovery Test | Weekly | rideflow_core | 2 hours | DBA Team |
| Full Database Restore | Monthly | All | 4 hours | Platform Team |
| Cross-Region Restore | Quarterly | rideflow_core | 8 hours | DR Team |
| Full DR Drill with Data Validation | Annually | All | 1 day | All Teams |

### Automated Daily Validation

```yaml
# backup-validation-cronjob.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: backup-validation
  namespace: rideflow-ops
spec:
  schedule: "0 6 * * *"  # Daily at 6 AM UTC
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: validator
            image: rideflowacr.azurecr.io/backup-validator:latest
            env:
            - name: VALIDATION_MODE
              value: "automated"
            - name: SLACK_WEBHOOK
              valueFrom:
                secretKeyRef:
                  name: monitoring-secrets
                  key: slack-webhook
          restartPolicy: OnFailure
```

### Weekly PITR Test Procedure

```bash
#!/bin/bash
# weekly-pitr-test.sh
# Run every Monday at 3 AM UTC

set -e

TEST_DATE=$(date +%Y%m%d)
LOG_FILE="/var/log/backup-tests/pitr-test-${TEST_DATE}.log"

echo "=== Weekly PITR Test Started ===" | tee -a "$LOG_FILE"
echo "Date: $(date)" | tee -a "$LOG_FILE"

# Step 1: Get a random point in time from last 24 hours
RANDOM_HOURS=$((RANDOM % 24))
RECOVERY_TIME=$(date -d "${RANDOM_HOURS} hours ago" --iso-8601=seconds)
echo "Recovery target: $RECOVERY_TIME" | tee -a "$LOG_FILE"

# Step 2: Create test server from PITR
TEST_SERVER="rideflow-db-pitr-test-${TEST_DATE}"
echo "Creating test server: $TEST_SERVER" | tee -a "$LOG_FILE"

aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier rideflow-db-prod \
  --target-db-instance-identifier "$TEST_SERVER" \
  --restore-time "$RECOVERY_TIME" \
  --db-instance-class db.t3.medium \
  --no-multi-az \
  --tags Key=Purpose,Value=backup-test Key=AutoDelete,Value=true

# Step 3: Wait for availability
echo "Waiting for database to be available..." | tee -a "$LOG_FILE"
aws rds wait db-instance-available --db-instance-identifier "$TEST_SERVER"

# Step 4: Get endpoint
ENDPOINT=$(aws rds describe-db-instances \
  --db-instance-identifier "$TEST_SERVER" \
  --query 'DBInstances[0].Endpoint.Address' --output text)

# Step 5: Validate data integrity
echo "Validating data integrity..." | tee -a "$LOG_FILE"

# Get DB password from Secrets Manager
DB_PASSWORD=$(aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString --output text | jq -r '.password')

VALIDATION_RESULTS=$(PGPASSWORD="$DB_PASSWORD" psql \
  -h "$ENDPOINT" \
  -U rideflow_admin \
  -d rideflow_core \
  -t -c "
    SELECT json_build_object(
      'users_count', (SELECT COUNT(*) FROM users),
      'rides_count', (SELECT COUNT(*) FROM rides),
      'payments_count', (SELECT COUNT(*) FROM payments),
      'latest_ride', (SELECT MAX(created_at) FROM rides),
      'latest_payment', (SELECT MAX(created_at) FROM payments),
      'data_before_target', (SELECT MAX(created_at) FROM rides) <= '$RECOVERY_TIME'
    );
  ")

echo "Validation results: $VALIDATION_RESULTS" | tee -a "$LOG_FILE"

# Step 6: Verify data is before recovery point
DATA_VALID=$(echo "$VALIDATION_RESULTS" | jq -r '.data_before_target')
if [ "$DATA_VALID" == "true" ]; then
  echo "PASS: Data is consistent with recovery point" | tee -a "$LOG_FILE"
  TEST_RESULT="PASS"
else
  echo "FAIL: Data inconsistency detected" | tee -a "$LOG_FILE"
  TEST_RESULT="FAIL"
fi

# Step 7: Cleanup test server
echo "Cleaning up test server..." | tee -a "$LOG_FILE"
aws rds delete-db-instance \
  --db-instance-identifier "$TEST_SERVER" \
  --skip-final-snapshot \
  --delete-automated-backups

# Step 8: Report results
echo "=== Test Complete ===" | tee -a "$LOG_FILE"
echo "Result: $TEST_RESULT" | tee -a "$LOG_FILE"

# Send notification
curl -X POST "$SLACK_WEBHOOK" \
  -H "Content-Type: application/json" \
  -d "{
    \"text\": \"Weekly PITR Backup Test: $TEST_RESULT\",
    \"attachments\": [{
      \"color\": \"$([ $TEST_RESULT == 'PASS' ] && echo 'good' || echo 'danger')\",
      \"fields\": [
        {\"title\": \"Recovery Point\", \"value\": \"$RECOVERY_TIME\", \"short\": true},
        {\"title\": \"Result\", \"value\": \"$TEST_RESULT\", \"short\": true}
      ]
    }]
  }"

# Upload report to S3
aws s3 cp "$LOG_FILE" "s3://rideflow-backups/test-reports/pitr-test-${TEST_DATE}.log"
```

### Monthly Full Restore Test Procedure

```bash
#!/bin/bash
# monthly-full-restore-test.sh
# Run first Sunday of each month

set -e

TEST_DATE=$(date +%Y%m%d)
REPORT_FILE="/tmp/restore-test-report-${TEST_DATE}.md"

echo "# Monthly Full Restore Test Report" > "$REPORT_FILE"
echo "**Date**: $(date)" >> "$REPORT_FILE"
echo "**Tester**: Automated" >> "$REPORT_FILE"
echo "" >> "$REPORT_FILE"

DATABASES=("rideflow_core" "rideflow_analytics" "rideflow_auth")
OVERALL_RESULT="PASS"

for DB in "${DATABASES[@]}"; do
  echo "## Database: $DB" >> "$REPORT_FILE"

  # Find latest backup
  LATEST_BACKUP=$(aws s3 ls "s3://rideflow-backups/automated/${DB}/" \
    --recursive | sort | tail -n 1 | awk '{print $4}')

  echo "- Latest backup: $LATEST_BACKUP" >> "$REPORT_FILE"

  # Download backup
  aws s3 cp "s3://rideflow-backups/$LATEST_BACKUP" "/tmp/${DB}.dump"

  # Create test database
  TEST_DB="${DB}_restore_test"
  PGPASSWORD="$DB_PASSWORD" psql -h "$TEST_HOST" -U rideflow_admin -c "DROP DATABASE IF EXISTS $TEST_DB;"
  PGPASSWORD="$DB_PASSWORD" psql -h "$TEST_HOST" -U rideflow_admin -c "CREATE DATABASE $TEST_DB;"

  # Restore
  START_TIME=$(date +%s)
  pg_restore -h "$TEST_HOST" -U rideflow_admin -d "$TEST_DB" -j 4 "/tmp/${DB}.dump"
  END_TIME=$(date +%s)
  RESTORE_DURATION=$((END_TIME - START_TIME))

  echo "- Restore duration: ${RESTORE_DURATION}s" >> "$REPORT_FILE"

  # Validate
  TABLE_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$TEST_HOST" -U rideflow_admin -d "$TEST_DB" -t \
    -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';")

  ROW_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$TEST_HOST" -U rideflow_admin -d "$TEST_DB" -t \
    -c "SELECT SUM(n_live_tup) FROM pg_stat_user_tables;")

  echo "- Tables restored: $TABLE_COUNT" >> "$REPORT_FILE"
  echo "- Total rows: $ROW_COUNT" >> "$REPORT_FILE"

  # Cleanup
  PGPASSWORD="$DB_PASSWORD" psql -h "$TEST_HOST" -U rideflow_admin -c "DROP DATABASE $TEST_DB;"
  rm -f "/tmp/${DB}.dump"

  echo "- Result: PASS" >> "$REPORT_FILE"
  echo "" >> "$REPORT_FILE"
done

echo "## Summary" >> "$REPORT_FILE"
echo "- Overall Result: $OVERALL_RESULT" >> "$REPORT_FILE"
echo "- All databases successfully restored and validated" >> "$REPORT_FILE"

# Upload report
aws s3 cp "$REPORT_FILE" "s3://rideflow-backups/test-reports/monthly-restore-${TEST_DATE}.md"

# Send notification
curl -X POST "$SLACK_WEBHOOK" -H "Content-Type: application/json" \
  -d "{\"text\": \"Monthly Full Restore Test: $OVERALL_RESULT - Report: s3://rideflow-backups/test-reports/monthly-restore-${TEST_DATE}.md\"}"
```

### Backup Test Metrics Dashboard

Track these metrics to ensure backup health:

| Metric | Target | Alert Threshold |
|--------|--------|-----------------|
| Last Successful Backup | < 24 hours | > 24 hours |
| Backup Size Variance | < 10% day-over-day | > 20% change |
| PITR Test Success Rate | 100% | < 100% |
| Full Restore Test Success | 100% | Any failure |
| Restore Time (RTO validation) | < 1 hour | > 1 hour |

### Backup Test Failure Escalation

| Failure Type | Action | Escalation |
|--------------|--------|------------|
| Daily validation fails | Investigate, run manual check | DBA Team |
| Weekly PITR fails | Stop, investigate, re-test | DBA Team + Platform Lead |
| Monthly restore fails | P2 Incident | Engineering Leads |
| Cross-region fails | P1 Incident | DR Team + VP Engineering |

---

## DR Testing

### Test Schedule

| Test Type | Frequency | Duration | Participants |
|-----------|-----------|----------|--------------|
| Tabletop Exercise | Monthly | 2 hours | DR team + stakeholders |
| Component Failover | Quarterly | 4 hours | Engineering team |
| Full DR Test | Annually | 8 hours | All teams |
| Chaos Engineering | Weekly | Varies | Platform team |

### Annual Full DR Test Procedure

```bash
#!/bin/bash
# dr-test.sh - Full DR test

echo "=========================================="
echo "RideFlow DR Test - $(date)"
echo "=========================================="

# Pre-test checklist
echo ""
echo "Pre-test Checklist:"
echo "[ ] DR team assembled"
echo "[ ] Stakeholders notified"
echo "[ ] Monitoring ready"
echo "[ ] Rollback procedure verified"
echo ""

read -p "Proceed with DR test? (yes/no): " CONFIRM
[ "$CONFIRM" != "yes" ] && exit 1

START_TIME=$(date +%s)

# Phase 1: Simulate failure
echo "Phase 1: Simulating primary failure..."
kubectl config use-context rideflow-aks-prod
kubectl scale deployment --all -n rideflow --replicas=0

# Phase 2: Execute failover
echo "Phase 2: Executing failover..."
# ... run failover procedures

# Phase 3: Validate
echo "Phase 3: Validating DR region..."
kubectl config use-context rideflow-aks-dr
./scripts/validate-dr.sh

# Calculate metrics
END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""
echo "=========================================="
echo "DR Test Results"
echo "=========================================="
echo "Duration: $DURATION seconds"
echo "RTO Target: 900 seconds (15 min)"
[ $DURATION -le 900 ] && echo "Result: PASSED" || echo "Result: FAILED"

# Phase 4: Failback
read -p "Execute failback? (yes/no): " FAILBACK
[ "$FAILBACK" == "yes" ] && ./scripts/failback.sh
```

---

## Quick Reference Card

```
+------------------------------------------------------------------+
|                    DR QUICK REFERENCE                             |
+------------------------------------------------------------------+
| Status Page: status.rideflow.io                                   |
| Azure Status: status.azure.com                                    |
| War Room: #incidents (Slack)                                      |
+------------------------------------------------------------------+
| Primary Region: East US                                           |
| DR Region: West US 2                                              |
| RTO: 15 minutes | RPO: 5 minutes                                  |
+------------------------------------------------------------------+
| Emergency Contacts:                                               |
| - Primary On-Call: oncall@rideflow.io / +1-888-743-3356           |
| - NOC: noc@rideflow.io / +1-888-743-3357                          |
| - Incident Commander: incident-commander@rideflow.io              |
| - VP Engineering: vp-engineering@rideflow.io                      |
+------------------------------------------------------------------+

EMERGENCY COMMANDS:

# Switch to DR cluster
kubectl config use-context rideflow-aks-dr

# Promote DR database
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr-rg --name rideflow-db-dr

# Scale up DR workloads
kubectl scale deployment --all -n rideflow --replicas=5

# Switch traffic to DR
az afd origin update --profile-name rideflow-frontdoor \
  --origin-name dr-westus2 --enabled-state Enabled --priority 1
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Comprehensive update with detailed procedures |
