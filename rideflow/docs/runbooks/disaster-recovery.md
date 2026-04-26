# Disaster Recovery Runbook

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
2. [RPO/RTO Targets](#rporto-targets)
3. [Failover Procedures to Secondary Region](#failover-procedures-to-secondary-region)
4. [Data Replication Verification](#data-replication-verification)
5. [Failback Procedures](#failback-procedures)
6. [DR Testing Schedule](#dr-testing-schedule)
7. [Related Documentation](#related-documentation)

---

## Overview

This runbook provides procedures for recovering the RideFlow platform from disaster scenarios. It covers both partial and complete failures across our infrastructure.

### Architecture Overview

```
                    +------------------------------------------+
                    |           Azure Front Door               |
                    |         (Global Load Balancer)           |
                    +------------------------------------------+
                              |                   |
                              |                   |
              +---------------+---------------+   |
              |                               |   |
              v                               v   v
+-----------------------------+   +-----------------------------+
|      PRIMARY REGION         |   |        DR REGION            |
|       (East US)             |   |       (West US 2)           |
|                             |   |                             |
|  +----------------------+   |   |  +----------------------+   |
|  |   AKS Cluster        |   |   |  |   AKS Cluster        |   |
|  |   - All Services     |   |   |  |   - All Services     |   |
|  |   - Full production  |   |   |  |   - Warm standby     |   |
|  +----------------------+   |   |  +----------------------+   |
|                             |   |                             |
|  +----------------------+   |   |  +----------------------+   |
|  |   PostgreSQL Primary |---+---+->|   PostgreSQL Replica |   |
|  +----------------------+   |   |  +----------------------+   |
|                             |   |                             |
|  +----------------------+   |   |  +----------------------+   |
|  |   Redis Primary      |---+---+->|   Redis Replica      |   |
|  +----------------------+   |   |  +----------------------+   |
|                             |   |                             |
|  +----------------------+   |   |  +----------------------+   |
|  |   Blob Storage       |===+===+==>|  Blob Storage (GRS) |   |
|  +----------------------+   |   |  +----------------------+   |
|                             |   |                             |
+-----------------------------+   +-----------------------------+
```

### Key Contacts

| Role | Primary Contact | Backup Contact |
|------|-----------------|----------------|
| DR Lead | @dr-lead | @backup-dr-lead |
| Database Lead | @db-lead | @backup-db-lead |
| Infrastructure Lead | @infra-lead | @backup-infra-lead |
| Communications Lead | @comms-lead | @backup-comms-lead |
| Executive Sponsor | CTO | VP Engineering |

---

## RPO/RTO Targets

### Definitions

- **RTO (Recovery Time Objective)**: Maximum acceptable time to restore service
- **RPO (Recovery Point Objective)**: Maximum acceptable data loss (time)

### Service Level Targets

| Tier | Services | RTO | RPO | Failover Type |
|------|----------|-----|-----|---------------|
| Tier 1 - Critical | API Gateway, Auth, Ride Service, Payment Service | 15 minutes | 5 minutes | Automatic |
| Tier 2 - High | Matching Service, Notification Service, Driver Service | 30 minutes | 15 minutes | Semi-automatic |
| Tier 3 - Medium | Analytics, Admin Portal, Reporting | 4 hours | 1 hour | Manual |
| Tier 4 - Low | Internal Tools, Dev Environments | 24 hours | 24 hours | Manual |

### Data Recovery Targets

| Data Type | RPO | RTO | Backup Method |
|-----------|-----|-----|---------------|
| User/Driver Data | 5 minutes | 1 hour | Continuous replication |
| Ride Data | 5 minutes | 1 hour | Continuous replication |
| Payment Data | 1 minute | 30 minutes | Synchronous replication |
| Analytics Data | 1 hour | 4 hours | Hourly snapshots |
| Application Logs | 24 hours | 8 hours | Daily archival |
| Session Data | N/A (ephemeral) | Immediate | Recreated on failover |

---

## Failover Procedures to Secondary Region

### Disaster Classification

| Level | Description | Response |
|-------|-------------|----------|
| Level 1 | Service degradation (auto-recovery) | Automated - No intervention |
| Level 2 | Partial outage | Component-level failover |
| Level 3 | Major outage | Service failover, consider region failover |
| Level 4 | Regional disaster | Full region failover |

### Full Regional Failover Procedure

**Trigger Conditions**:
- Complete regional Azure outage
- Network connectivity loss to primary region
- Data corruption requiring clean failover
- Extended outage > 1 hour with no ETA

**Total Estimated Time**: 30-60 minutes

---

#### Phase 1: Assessment and Declaration (0-5 minutes)

**Step 1: Verify Primary Region is Unavailable**
```bash
# Check Azure status
curl -s https://status.azure.com/api/status?api-version=2017-09-01 | jq .

# Attempt to reach primary endpoints
curl -s https://api.rideflow.io/health --connect-timeout 10
kubectl --context rideflow-aks-prod get nodes --request-timeout=10s

# Check monitoring for regional alerts
# Review Grafana/Azure Monitor dashboards
```

**Step 2: Declare DR Activation**
```
1. [ ] Page DR Lead: @dr-lead
2. [ ] Notify Executive Sponsor (CTO)
3. [ ] Create war room channel: #dr-warroom-YYYY-MM-DD
4. [ ] Start video bridge for coordination
5. [ ] Begin timeline documentation
```

**Step 3: Initial Communication**
```
# Update status page to "Investigating"
# Notify customer support team
# Prepare initial customer communication
```

---

#### Phase 2: Database Failover (5-15 minutes)

**Step 1: Check Replication Status**
```bash
# Check DR replica lag
az postgres flexible-server show \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr \
  --query "replicaCapacity"

# Check replication delay
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-dr-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M
```

**Step 2: Promote DR Database to Primary**
```bash
# CRITICAL: This breaks replication permanently
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr

# Verify database is now writable
psql "host=rideflow-db-dr.postgres.database.azure.com \
      user=rideflow_admin \
      dbname=rideflow_core \
      sslmode=require" \
  -c "INSERT INTO health_check (timestamp) VALUES (NOW());"
```

**Expected Output**: INSERT 0 1 (confirms database is writable)

**Step 3: Document Data Loss**
```bash
# Compare last known primary timestamp with DR replica
psql -h rideflow-db-dr.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -c "SELECT MAX(updated_at) FROM rides; SELECT MAX(updated_at) FROM payments;"

# Document any gap for post-incident reconciliation
```

**Checklist**:
- [ ] DR database promoted successfully
- [ ] Database accepting writes
- [ ] Data loss documented (if any)

---

#### Phase 3: Cache and Queue Failover (10-20 minutes)

**Step 1: Verify DR Redis**
```bash
kubectl config use-context rideflow-aks-dr

# Check Redis is operational
kubectl exec -n rideflow deploy/redis-cluster-0 -- redis-cli ping
# Expected: PONG

kubectl exec -n rideflow deploy/redis-cluster-0 -- redis-cli cluster info
# Expected: cluster_state:ok
```

**Step 2: Failover Service Bus (if using Geo-DR)**
```bash
az servicebus georecovery-alias fail-over \
  --resource-group rideflow-dr-rg \
  --namespace-name rideflow-servicebus-dr \
  --alias rideflow-servicebus-alias
```

**Step 3: Update Configuration Secrets**
```bash
# Apply DR-specific secrets
kubectl apply -f /dr-configs/production-secrets.yaml -n rideflow
```

**Checklist**:
- [ ] Redis cluster operational
- [ ] Service Bus failover complete (if applicable)
- [ ] Secrets updated in DR cluster

---

#### Phase 4: Application Failover (15-30 minutes)

**Step 1: Scale Up DR Workloads**
```bash
kubectl config use-context rideflow-aks-dr

# Apply production configuration
kubectl apply -k /infrastructure/kubernetes/overlays/production/
```

**Step 2: Scale to Production Levels**
```bash
# Critical services
kubectl scale deployment api-gateway -n rideflow --replicas=10
kubectl scale deployment auth-service -n rideflow --replicas=6
kubectl scale deployment ride-service -n rideflow --replicas=15
kubectl scale deployment payment-service -n rideflow --replicas=8

# High-priority services
kubectl scale deployment matching-service -n rideflow --replicas=12
kubectl scale deployment notification-service -n rideflow --replicas=8
kubectl scale deployment driver-service -n rideflow --replicas=8
```

**Step 3: Wait for Pods to be Ready**
```bash
# Wait for critical services
kubectl wait --for=condition=ready pod \
  -l tier=critical \
  -n rideflow \
  --timeout=300s

# Verify all pods running
kubectl get pods -n rideflow | grep -v Running
# Expected: No output (all pods running)
```

**Step 4: Run Health Checks**
```bash
for svc in api-gateway auth-service ride-service payment-service matching-service; do
  echo "=== Checking $svc ==="
  kubectl exec -n rideflow deploy/$svc -- curl -s localhost:8080/health
  echo ""
done
```

**Expected Output**: All services return healthy status.

**Checklist**:
- [ ] All Tier 1 services running
- [ ] Health checks passing
- [ ] Tier 2 services running

---

#### Phase 5: Traffic Failover (25-40 minutes)

**Step 1: Update Azure Front Door**
```bash
# Disable primary origin
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name primary-origin \
  --enabled-state Disabled

# Enable DR origin as primary
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name dr-origin \
  --enabled-state Enabled \
  --priority 1
```

**Step 2: Purge CDN Cache**
```bash
az afd endpoint purge \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --endpoint-name api \
  --content-paths "/*"
```

**Step 3: Verify Traffic Flow**
```bash
# Check DR cluster logs for incoming requests
kubectl logs -n rideflow deploy/api-gateway --tail=100 | grep "HTTP"

# Test external endpoint
curl -s https://api.rideflow.io/health
# Expected: {"status":"healthy",...}
```

**Checklist**:
- [ ] Front Door routing updated
- [ ] CDN cache purged
- [ ] Traffic flowing to DR region
- [ ] External endpoints responding

---

#### Phase 6: Validation and Monitoring (35-60 minutes)

**Step 1: Run Synthetic Monitoring**
```bash
# Full health check
curl -X POST https://api.rideflow.io/health/full

# Test critical user flows
# - User login
# - Request ride
# - Driver accept
# - Payment processing
```

**Step 2: Verify External Integrations**
```bash
# Check payment processor connectivity
kubectl exec -n rideflow deploy/payment-service -- \
  curl -s localhost:8080/health/dependencies | jq '.paymentGateway'

# Check notification services
kubectl exec -n rideflow deploy/notification-service -- \
  curl -s localhost:8080/health/dependencies
```

**Step 3: Monitor for Stability**
```bash
# Watch error rates for 15 minutes
kubectl logs -n rideflow -l tier=critical -f | grep -i error

# Check Grafana dashboards
# - Error rate should be < 1%
# - Latency should be within normal range
```

**Checklist**:
- [ ] Synthetic monitors passing
- [ ] Error rates at normal levels
- [ ] Critical user flows working
- [ ] All external integrations verified

---

#### Phase 7: Communication and Closure

**Step 1: Update Status Page**
```
Status: "Services Restored - Monitoring"

Message: We have successfully restored all services. We are actively
monitoring the platform and will provide a final update shortly.
```

**Step 2: Customer Communication**
```
Subject: RideFlow Service Update - [Date]

We want to inform you that all RideFlow services have been restored.

What happened:
- Starting at [time], some users experienced service disruption
- Our systems automatically initiated disaster recovery procedures
- All services were restored at [time]

Impact:
- Some rides may have been interrupted
- [Any compensation details]

We apologize for any inconvenience and appreciate your patience.
```

**Step 3: Close DR Event**
```
1. [ ] Update status page to "Resolved"
2. [ ] Send final customer communication
3. [ ] Archive war room channel after 7 days
4. [ ] Schedule post-incident review (within 5 business days)
5. [ ] Document timeline and actions taken
```

---

## Data Replication Verification

### Continuous Monitoring

**PostgreSQL Replication**
```bash
# Check replication lag
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-dr-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M \
  --aggregation Average

# Alert threshold: > 60 seconds
```

**Expected Output**: Replication delay should be < 60 seconds normally.

**Redis Replication**
```bash
kubectl exec -n rideflow deploy/redis-cluster-0 -- \
  redis-cli info replication | grep -E "(role|connected_slaves|master_link_status)"
```

### Weekly Verification

```bash
#!/bin/bash
# verify-replication.sh

echo "=== Replication Verification Report ==="
echo "Date: $(date)"
echo ""

# PostgreSQL
echo "PostgreSQL Replication Status:"
az postgres flexible-server replica list \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "[].{name:name, state:state, replicationRole:replicationRole}"

# Compare row counts
echo ""
echo "Row Count Comparison:"
PRIMARY_USERS=$(psql -h rideflow-db-prod.postgres.database.azure.com -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM users")
DR_USERS=$(psql -h rideflow-db-dr.postgres.database.azure.com -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM users")
echo "Users - Primary: $PRIMARY_USERS, DR: $DR_USERS"

PRIMARY_RIDES=$(psql -h rideflow-db-prod.postgres.database.azure.com -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM rides")
DR_RIDES=$(psql -h rideflow-db-dr.postgres.database.azure.com -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM rides")
echo "Rides - Primary: $PRIMARY_RIDES, DR: $DR_RIDES"

# Storage
echo ""
echo "Blob Storage GRS Status:"
az storage account show \
  --resource-group rideflow-prod-rg \
  --name rideflowstorage \
  --query "{replication:primaryEndpoints, geoReplication:geoReplicationStats}"

echo ""
echo "Verification complete."
```

---

## Failback Procedures

### Prerequisites for Failback

- Primary region fully operational
- Primary database restored or rebuilt
- Replication re-established
- Minimum 24 hours stability in DR region

### Failback Procedure

**Step 1: Prepare Primary Region**
```bash
# Verify primary infrastructure
az aks show \
  --resource-group rideflow-prod-rg \
  --name rideflow-prod-aks \
  --query "provisioningState"

# Create new database from DR (now primary)
az postgres flexible-server replica create \
  --resource-group rideflow-prod-rg \
  --source-server /subscriptions/<sub-id>/resourceGroups/rideflow-dr-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --replica-name rideflow-db-prod-new \
  --location eastus
```

**Step 2: Wait for Replication to Catch Up**
```bash
# Monitor replication lag
while true; do
  LAG=$(az monitor metrics list \
    --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod-new \
    --metric "physical_replication_delay_in_seconds" \
    --interval PT1M \
    --aggregation Average \
    --query "value[0].timeseries[0].data[-1].average" -o tsv)
  echo "Replication lag: ${LAG}s"
  if [ "$LAG" -lt 5 ]; then
    echo "Replication caught up!"
    break
  fi
  sleep 30
done
```

**Step 3: Schedule Maintenance Window**
```
# Announce maintenance window
# - 15-30 minute window for failback
# - Schedule during lowest traffic period
# - Notify customers in advance
```

**Step 4: Execute Failback**
```bash
# Stop writes to DR database
kubectl scale deployment --all -n rideflow --replicas=0

# Wait for final replication
sleep 60

# Promote primary replica to new primary
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-new

# Scale up primary cluster
kubectl config use-context rideflow-aks-prod
kubectl apply -k /infrastructure/kubernetes/overlays/production/

# Update secrets with new database connection
kubectl apply -f /configs/production-secrets.yaml -n rideflow

# Scale up services
kubectl scale deployment api-gateway -n rideflow --replicas=10
# ... scale other services
```

**Step 5: Switch Traffic Back**
```bash
# Enable primary origin
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name primary-origin \
  --enabled-state Enabled \
  --priority 1

# Disable DR origin (set lower priority)
az afd origin update \
  --resource-group rideflow-global-rg \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name dr-origin \
  --priority 2
```

**Step 6: Re-establish DR Replication**
```bash
# Create new DR replica
az postgres flexible-server replica create \
  --resource-group rideflow-dr-rg \
  --source-server rideflow-db-prod-new \
  --replica-name rideflow-db-dr \
  --location westus2
```

---

## DR Testing Schedule

> **SRE-002 UPDATE (January 2025)**: DR drill frequency has been increased.
> All drills must be tracked using the [DR Drill Checklist](./dr-drill-checklist.md).
> Automated scheduling via [GitHub Actions](./.github/workflows/dr-drill-scheduler.yml).

### Test Types and Frequency (Updated)

| Test Type | Frequency | Duration | Scope | Owner |
|-----------|-----------|----------|-------|-------|
| Tabletop Exercise | Monthly | 2 hours | Discussion-based walkthrough | DR Lead |
| Component Failover | Monthly (rotating) | 4 hours | Database, cache, or queue failover | Varies |
| Full DR Test | Bi-annually | 8 hours | Complete region failover | DR Lead |
| Chaos Engineering | Weekly | Varies | Random failure injection | Platform Team |
| Backup Restore Test | Weekly | 2 hours | PITR and full restore validation | DBA Team |

### Monthly Drill Calendar

| Month | Week | Drill Type | Focus Area | Lead |
|-------|------|-----------|------------|------|
| January | Week 2 | Tabletop | Process Review | DR Lead |
| February | Week 2 | Component | Database Failover | DBA Lead |
| March | Week 2 | Tabletop | Communication | DR Lead |
| April | Week 2 | Component | Cache (Redis) | Platform Lead |
| May | Week 2 | Tabletop | Escalation Paths | DR Lead |
| June | Week 2 | **Full DR** | All Systems | DR Lead |
| July | Week 2 | Tabletop | Post-Incident | DR Lead |
| August | Week 2 | Component | Database Failover | DBA Lead |
| September | Week 2 | Tabletop | Team Onboarding | DR Lead |
| October | Week 2 | Component | Queue (SQS/SNS) | Platform Lead |
| November | Week 2 | Tabletop | Cross-Region | DR Lead |
| December | Week 2 | **Full DR** | All Systems | DR Lead |

### Required Drill Metrics

Each drill must capture and report these metrics:

| Metric | Target | Measurement Method |
|--------|--------|-------------------|
| Detection Time | < 5 min | Time from simulated failure to first alert |
| Decision Time | < 5 min | Time from alert to failover decision |
| Database RTO | < 15 min | Time to promote and verify DR database |
| Application RTO | < 15 min | Time for all critical services to be ready |
| Traffic Switchover | < 5 min | Time to redirect traffic to DR |
| Total RTO | < 45 min | End-to-end recovery time |
| RPO Achieved | < 5 min | Maximum data loss in minutes |
| Drill Success Rate | 100% | All validation checks pass |

### Drill Notification Schedule

Automated notifications are sent via Slack and email:
- **1 week before**: Drill reminder with preparation checklist
- **1 day before**: Final confirmation request
- **Day of**: Drill start notification
- **After drill**: Results summary with metrics

### Annual DR Test Procedure

```bash
#!/bin/bash
# dr-test.sh - Full DR test procedure

set -e

echo "=== RideFlow DR Test ==="
echo "Date: $(date)"
echo "Lead: $DR_LEAD"

# Pre-test checklist
echo ""
echo "Pre-test checklist:"
echo "[ ] DR team assembled and briefed"
echo "[ ] Stakeholders notified of test"
echo "[ ] Monitoring dashboards ready"
echo "[ ] Rollback procedure verified"
echo ""
read -p "All items checked? (yes/no): " CONFIRM
if [ "$CONFIRM" != "yes" ]; then
  echo "Test aborted."
  exit 1
fi

START_TIME=$(date +%s)

# Phase 1: Simulate primary failure
echo ""
echo "=== Phase 1: Simulating Primary Failure ==="
kubectl config use-context rideflow-aks-prod
kubectl scale deployment --all -n rideflow --replicas=0

# Phase 2: Execute failover (use procedures above)
echo ""
echo "=== Phase 2: Executing Failover ==="
# [Execute failover procedures]

# Phase 3: Validation
echo ""
echo "=== Phase 3: Validation ==="
kubectl config use-context rideflow-aks-dr
kubectl get pods -n rideflow

# Run health checks
./scripts/validate-dr.sh

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""
echo "=== DR Test Results ==="
echo "Failover duration: $DURATION seconds"
echo "RTO target: 900 seconds (15 minutes)"

if [ $DURATION -le 900 ]; then
  echo "Result: PASSED - Within RTO"
else
  echo "Result: FAILED - Exceeded RTO"
fi

# Phase 4: Failback
echo ""
read -p "Ready to failback to primary? (yes/no): " FAILBACK
if [ "$FAILBACK" == "yes" ]; then
  # Execute failback
  kubectl config use-context rideflow-aks-prod
  kubectl scale deployment --all -n rideflow --replicas=<original-count>
  # ... complete failback
fi

echo ""
echo "DR test complete. Please document findings."
```

### DR Test Report Template

```markdown
# DR Test Review

## Test Information
- Date: YYYY-MM-DD
- Type: [Tabletop/Component/Full]
- Lead: [Name]
- Participants: [Names]

## Metrics
- Time to detection: X minutes
- Time to failover decision: X minutes
- Failover duration: X minutes
- Total recovery time: X minutes
- Data loss (if any): X minutes of data

## RTO/RPO Achievement
- RTO Target: 15 minutes | Achieved: X minutes | Status: PASS/FAIL
- RPO Target: 5 minutes | Achieved: X minutes | Status: PASS/FAIL

## Issues Encountered
1. [Issue description and impact]
2. [Issue description and impact]

## Action Items
| Item | Owner | Due Date | Priority |
|------|-------|----------|----------|
| [Action] | [Name] | [Date] | [P1/P2/P3] |

## Recommendations
- [Recommendation 1]
- [Recommendation 2]
```

---

## Quick Reference

### DR Wallet Card

```
+----------------------------------------------------------+
|              DR QUICK REFERENCE                           |
+----------------------------------------------------------+
| Azure Status: status.azure.com                            |
| Status Page: status.rideflow.com                          |
| War Room: slack.com/rideflow/#dr-warroom                  |
|                                                           |
| DR Lead: [Phone Number]                                   |
| VP Engineering: [Phone Number]                            |
| CTO: [Phone Number]                                       |
|                                                           |
| Primary Region: East US                                   |
| DR Region: West US 2                                      |
|                                                           |
| RTO: 15 minutes                                           |
| RPO: 5 minutes                                            |
+----------------------------------------------------------+
```

### Emergency Commands

```bash
# Switch to DR cluster
kubectl config use-context rideflow-aks-dr

# Promote DR database
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr-rg \
  --name rideflow-db-dr

# Scale up DR cluster
kubectl scale deployment --all -n rideflow --replicas=<count>

# Update Front Door
az afd origin update \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name dr-origin \
  --enabled-state Enabled \
  --priority 1
```

---

## Related Documentation

- [Incident Response Runbook](./incident-response.md)
- [Database Backup and Restore](./database-backup-restore.md)
- [Scaling Runbook](./scaling-runbook.md)
- [Disaster Recovery (detailed)](./DISASTER_RECOVERY.md)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 1.1 | 2025-01-05 | Platform Team | SRE-002: Increased DR drill frequency to monthly, added drill calendar and metrics |
