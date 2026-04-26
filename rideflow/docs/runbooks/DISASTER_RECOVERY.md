# Disaster Recovery Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2024-12-28 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |

---

## Table of Contents

1. [Overview](#overview)
2. [RTO/RPO Objectives](#rtorpo-objectives)
3. [Disaster Classification](#disaster-classification)
4. [Failover Procedures](#failover-procedures)
5. [Region Failover Steps](#region-failover-steps)
6. [Data Center Recovery](#data-center-recovery)
7. [Communication Plan](#communication-plan)
8. [Testing and Validation](#testing-and-validation)

---

## Overview

This runbook provides procedures for recovering the RideFlow platform from disaster scenarios. It covers both partial and complete failures across our infrastructure.

### Architecture Overview

```
                    ┌─────────────────────────────────────────┐
                    │           Azure Front Door              │
                    │         (Global Load Balancer)          │
                    └─────────────────────────────────────────┘
                              │                   │
                              │                   │
              ┌───────────────┴───────────────┐   │
              │                               │   │
              ▼                               ▼   ▼
┌─────────────────────────────┐   ┌─────────────────────────────┐
│      PRIMARY REGION         │   │        DR REGION            │
│       (East US)             │   │       (West US 2)           │
│                             │   │                             │
│  ┌───────────────────────┐  │   │  ┌───────────────────────┐  │
│  │   AKS Cluster         │  │   │  │   AKS Cluster         │  │
│  │   - All Services      │  │   │  │   - All Services      │  │
│  │   - Scaled for prod   │  │   │  │   - Warm standby      │  │
│  └───────────────────────┘  │   │  └───────────────────────┘  │
│                             │   │                             │
│  ┌───────────────────────┐  │   │  ┌───────────────────────┐  │
│  │   PostgreSQL Primary  │──┼───┼──│   PostgreSQL Replica  │  │
│  └───────────────────────┘  │   │  └───────────────────────┘  │
│                             │   │                             │
│  ┌───────────────────────┐  │   │  ┌───────────────────────┐  │
│  │   Redis Primary       │──┼───┼──│   Redis Replica       │  │
│  └───────────────────────┘  │   │  └───────────────────────┘  │
│                             │   │                             │
│  ┌───────────────────────┐  │   │  ┌───────────────────────┐  │
│  │   Blob Storage        │══╪═══╪══│   Blob Storage (GRS)  │  │
│  └───────────────────────┘  │   │  └───────────────────────┘  │
│                             │   │                             │
└─────────────────────────────┘   └─────────────────────────────┘
```

### Key Contacts

| Role | Name | Contact | Backup |
|------|------|---------|--------|
| DR Lead | TBD | [Phone/Slack] | TBD |
| Database Lead | TBD | [Phone/Slack] | TBD |
| Infrastructure Lead | TBD | [Phone/Slack] | TBD |
| Communications Lead | TBD | [Phone/Slack] | TBD |
| Executive Sponsor | TBD | [Phone] | TBD |

---

## RTO/RPO Objectives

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
| Session Data | N/A (ephemeral) | Immediate | Recreated |

---

## Disaster Classification

### Level 1: Service Degradation

**Description**: Single service or component failure with automatic recovery

**Examples**:
- Pod crash with automatic restart
- Single node failure
- Transient network issues

**Response**: Automated - No manual intervention required

---

### Level 2: Partial Outage

**Description**: Multiple services affected or extended single service outage

**Examples**:
- Multiple pod failures
- Database read replica failure
- Cache cluster degradation
- Single availability zone failure

**Response**:
1. On-call engineer assesses impact
2. Execute component-level failover if needed
3. Monitor recovery
4. Update status page

---

### Level 3: Major Outage

**Description**: Significant platform functionality unavailable

**Examples**:
- Primary database failure
- Multiple service failures
- Storage system failure
- Major network partition

**Response**:
1. Declare incident (P1)
2. Activate incident response team
3. Execute service failover procedures
4. Consider region failover if extended
5. Executive communication required

---

### Level 4: Complete Outage / Regional Disaster

**Description**: Complete platform unavailable or regional infrastructure failure

**Examples**:
- Complete data center failure
- Regional Azure outage
- Catastrophic data corruption
- Ransomware attack

**Response**:
1. Declare disaster recovery activation
2. Activate DR team and war room
3. Execute full region failover
4. Continuous executive and customer communication
5. Post-recovery analysis required

---

## Failover Procedures

### Component-Level Failover

#### Database Failover

**Scenario**: Primary PostgreSQL database unavailable

**Automatic Failover (Azure HA)**:
- Azure Flexible Server with zone-redundant HA handles automatic failover
- Typical failover time: 60-120 seconds
- Connection strings remain unchanged

**Manual Failover to Read Replica**:
```bash
# 1. Verify primary is unavailable
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "state"

# 2. Promote read replica to primary
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-prod \
  --name rideflow-db-prod-replica

# 3. Update application connection strings
kubectl set env deployment --all -n production \
  DB_HOST=rideflow-db-prod-replica.postgres.database.azure.com

# 4. Restart affected services
kubectl rollout restart deployment -n production

# 5. Verify connectivity
kubectl logs -n production deploy/api-gateway --tail=50 | grep -i database
```

**Post-Failover Actions**:
- [ ] Verify all services connected to new primary
- [ ] Create new read replica from promoted server
- [ ] Update monitoring to point to new primary
- [ ] Document timeline and actions taken

---

#### Redis/Cache Failover

**Scenario**: Redis cluster unavailable

**Automatic Failover**:
- Azure Cache for Redis Premium with zone redundancy handles automatic failover
- Sentinel-managed failover for self-hosted Redis

**Manual Failover**:
```bash
# 1. Check Redis cluster status
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli cluster info

# 2. For Azure Cache, initiate failover
az redis force-reboot \
  --resource-group rideflow-prod \
  --name rideflow-redis \
  --reboot-type AllNodes

# 3. For self-hosted, trigger manual failover
kubectl exec -n production redis-sentinel-0 -- \
  redis-cli -p 26379 SENTINEL failover mymaster

# 4. Verify new master
kubectl exec -n production redis-sentinel-0 -- \
  redis-cli -p 26379 SENTINEL master mymaster

# 5. Application services should auto-reconnect
# Force restart if needed:
kubectl rollout restart deployment -n production -l uses-redis=true
```

---

#### Message Queue Failover

**Scenario**: Azure Service Bus unavailable

**Response**:
```bash
# 1. Check Service Bus status
az servicebus namespace show \
  --resource-group rideflow-prod \
  --name rideflow-servicebus \
  --query "status"

# 2. If regional outage, fail over to paired namespace
# (Requires Geo-DR configuration)
az servicebus georecovery-alias fail-over \
  --resource-group rideflow-dr \
  --namespace-name rideflow-servicebus-dr \
  --alias rideflow-servicebus-alias

# 3. Update connection strings
kubectl create secret generic servicebus-credentials -n production \
  --from-literal=connection-string="<DR-CONNECTION-STRING>" \
  --dry-run=client -o yaml | kubectl apply -f -

# 4. Restart queue consumers
kubectl rollout restart deployment -n production -l component=queue-consumer
```

---

### Kubernetes Cluster Failover

**Scenario**: Primary EKS cluster unavailable

**Pre-requisites**:
- DR cluster running in warm standby
- Shared container registry
- DNS or Front Door routing in place

**Procedure**:
```bash
# 1. Verify DR cluster status
az aks show \
  --resource-group rideflow-dr \
  --name rideflow-aks-dr \
  --query "provisioningState"

# 2. Scale up DR cluster workloads
kubectl config use-context rideflow-aks-dr

# Scale up all deployments
kubectl scale deployment --all -n production --replicas=<production-count>

# 3. Verify pods are running
kubectl get pods -n production

# 4. Update database connection to DR replica
# (See Database Failover section)

# 5. Update Front Door to route to DR cluster
az afd endpoint update \
  --resource-group rideflow-global \
  --profile-name rideflow-frontdoor \
  --endpoint-name api \
  --origin-group dr-origin-group

# 6. Verify traffic is flowing to DR cluster
kubectl logs -n production deploy/api-gateway --tail=50

# 7. Monitor for 15 minutes before considering stable
```

---

## Region Failover Steps

### Full Regional Failover Procedure

**Trigger Conditions**:
- Complete regional Azure outage
- Network connectivity loss to primary region
- Data corruption requiring clean failover

**Time Estimate**: 30-60 minutes for full failover

---

#### Phase 1: Assessment and Declaration (0-5 minutes)

```
┌─────────────────────────────────────────────────────────────┐
│                    DR ACTIVATION                            │
└─────────────────────────────────────────────────────────────┘

1. [ ] Verify primary region is unavailable
       - Check Azure Status: https://status.azure.com
       - Attempt to reach primary endpoints
       - Check monitoring for regional alerts

2. [ ] Notify DR Lead and Executive Sponsor
       - Page: DR Lead
       - Call: Executive Sponsor

3. [ ] Declare DR activation
       - Create war room (Teams/Slack channel)
       - Assemble DR team
       - Begin logging all actions

4. [ ] Initial communication
       - Update status page: "Investigating"
       - Notify customer support team
```

---

#### Phase 2: Database Failover (5-15 minutes)

```bash
# 1. Stop application traffic to prevent data inconsistency
# (May already be stopped due to outage)

# 2. Check replication lag on DR replica
az postgres flexible-server show \
  --resource-group rideflow-dr \
  --name rideflow-db-dr \
  --query "replicaCapacity"

# 3. Promote DR database to primary
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr \
  --name rideflow-db-dr

# 4. Verify database is writable
psql "host=rideflow-db-dr.postgres.database.azure.com \
      user=rideflow_admin \
      dbname=rideflow_core \
      sslmode=require" \
  -c "INSERT INTO health_check (timestamp) VALUES (NOW());"

# 5. Document potential data loss
# Compare last known transaction time with DR replica state
```

**Checklist**:
- [ ] DR database promoted successfully
- [ ] Database accepting writes
- [ ] Data loss documented (if any)

---

#### Phase 3: Cache and Queue Failover (10-20 minutes)

```bash
# 1. Activate DR Redis cluster
kubectl config use-context rideflow-aks-dr

# Verify Redis is running
kubectl exec -n production deploy/redis-cluster-0 -- redis-cli ping

# 2. Failover Service Bus (if using Geo-DR)
az servicebus georecovery-alias fail-over \
  --resource-group rideflow-dr \
  --namespace-name rideflow-servicebus-dr \
  --alias rideflow-servicebus

# 3. Update secrets in DR cluster with new endpoints
kubectl apply -f /dr-configs/production-secrets.yaml
```

**Checklist**:
- [ ] Redis cluster operational
- [ ] Service Bus failover complete
- [ ] Secrets updated in DR cluster

---

#### Phase 4: Application Failover (15-30 minutes)

```bash
# 1. Scale up DR cluster workloads
kubectl config use-context rideflow-aks-dr

# Apply production configuration
kubectl apply -k /infrastructure/kubernetes/overlays/dr-production/

# 2. Scale services to production levels
kubectl scale deployment api-gateway -n production --replicas=10
kubectl scale deployment ride-service -n production --replicas=20
kubectl scale deployment matching-service -n production --replicas=15
kubectl scale deployment payment-service -n production --replicas=8
kubectl scale deployment auth-service -n production --replicas=6
kubectl scale deployment notification-service -n production --replicas=10

# 3. Wait for all pods to be ready
kubectl wait --for=condition=ready pod -l tier=critical -n production --timeout=300s

# 4. Run health checks
for svc in api-gateway ride-service payment-service auth-service; do
  echo "Checking $svc..."
  kubectl exec -n production deploy/$svc -- curl -s localhost:8080/health
done
```

**Checklist**:
- [ ] All Tier 1 services running
- [ ] Health checks passing
- [ ] Tier 2 services running

---

#### Phase 5: Traffic Failover (25-40 minutes)

```bash
# 1. Update Azure Front Door to route to DR region
az afd origin-group update \
  --resource-group rideflow-global \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --probe-path "/health" \
  --probe-protocol Https

# Disable primary origin
az afd origin update \
  --resource-group rideflow-global \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name primary-origin \
  --enabled-state Disabled

# Enable DR origin as primary
az afd origin update \
  --resource-group rideflow-global \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name dr-origin \
  --enabled-state Enabled \
  --priority 1

# 2. Purge CDN cache
az afd endpoint purge \
  --resource-group rideflow-global \
  --profile-name rideflow-frontdoor \
  --endpoint-name api \
  --content-paths "/*"

# 3. Verify traffic is flowing to DR
# Check DR cluster logs for incoming requests
kubectl logs -n production deploy/api-gateway --tail=100 -f
```

**Checklist**:
- [ ] Front Door routing updated
- [ ] Traffic flowing to DR region
- [ ] User requests being served

---

#### Phase 6: Validation and Monitoring (35-60 minutes)

```bash
# 1. Run synthetic monitoring checks
curl -X POST https://api.rideflow.com/health/full

# 2. Test critical user flows
# - User login
# - Request ride
# - Driver accept
# - Payment processing

# 3. Monitor error rates
# Check Grafana dashboards

# 4. Verify all integrations
# - Payment processor connectivity
# - SMS/Push notification delivery
# - Map service availability
```

**Checklist**:
- [ ] Synthetic monitors passing
- [ ] Error rates at normal levels
- [ ] Critical user flows working
- [ ] All external integrations verified

---

#### Phase 7: Communication and Closure

```bash
# 1. Update status page to "Monitoring"
# 2. Send customer communication
# 3. Continue monitoring for 2-4 hours
# 4. Declare DR complete when stable
# 5. Update status page to "Resolved"
# 6. Begin post-incident review planning
```

---

## Data Center Recovery

### Recovery from Complete Data Loss

**Scenario**: Both primary and DR data centers lost (catastrophic failure)

**Recovery Sources** (in priority order):
1. Geo-redundant storage backups
2. Cross-region database backups (Azure backup vault)
3. Offline/archival backups

**Procedure**:
```bash
# 1. Provision new infrastructure in tertiary region
az group create --name rideflow-recovery --location centralus

# 2. Deploy infrastructure using Terraform
cd infrastructure/terraform
terraform init
terraform apply -var="environment=recovery" -var="region=centralus"

# 3. Restore database from geo-redundant backup
az postgres flexible-server create \
  --resource-group rideflow-recovery \
  --name rideflow-db-recovery \
  --location centralus \
  --source-server <backup-vault-id> \
  --restore-point-in-time <latest-available>

# 4. Restore blob storage from GRS
az storage account failover \
  --name rideflowstorage \
  --resource-group rideflow-recovery

# 5. Deploy application stack
kubectl apply -k /infrastructure/kubernetes/overlays/production/

# 6. Update DNS to new infrastructure
# Work with DNS provider to update records
```

### Data Reconciliation

After any failover, data reconciliation may be required:

```bash
# 1. Identify data discrepancies
# Compare transaction logs between old and new systems

# 2. Reconcile payment data
# Payment service has built-in reconciliation:
kubectl exec -n production deploy/payment-service -- \
  ./reconcile-payments --start-date <failover-time> --dry-run

# 3. Reconcile ride data
# Check for rides that were in-progress during failover
psql -c "
SELECT id, status, driver_id, updated_at
FROM rides
WHERE updated_at BETWEEN '<failover-start>' AND '<failover-end>'
  AND status IN ('in_progress', 'driver_assigned');
"

# 4. Contact affected users/drivers if manual intervention needed
```

---

## Communication Plan

### Internal Communication

**War Room Setup**:
- Primary: Slack channel `#dr-warroom`
- Bridge: Teams meeting (always-on during DR)
- Status updates: Every 15 minutes

**Notification Sequence**:
1. **Immediate**: On-call engineer, DR Lead
2. **5 minutes**: Engineering Manager, VP Engineering
3. **15 minutes**: CTO, Customer Support Lead
4. **30 minutes**: CEO, Communications Lead
5. **As needed**: Legal, Compliance

### External Communication

**Status Page Updates**:

| Phase | Status | Message Template |
|-------|--------|------------------|
| Detection | Investigating | "We are investigating reports of [issue]" |
| Failover Started | Major Outage | "We have identified an issue and are implementing our recovery plan" |
| Failover Complete | Partial Recovery | "Services are being restored. Some users may experience issues" |
| Validation | Monitoring | "Services have been restored. We are monitoring for stability" |
| Resolved | Resolved | "The incident has been resolved. All services are operational" |

### Customer Communication Templates

**Initial Notification**:
```
Subject: RideFlow Service Disruption Notice

We are currently experiencing a service disruption that is affecting
[rides/payments/app functionality]. Our team is actively working to
restore full service.

During this time:
- New ride requests may be delayed or unavailable
- Existing rides may experience tracking issues
- Payment processing may be affected

We apologize for the inconvenience and will provide updates every
[15/30] minutes.

For urgent assistance, please contact [support channel].

Thank you for your patience.
```

**Resolution Notification**:
```
Subject: RideFlow Service Restored

We are pleased to inform you that the service disruption has been resolved.
All services have been restored to normal operation.

Summary:
- Duration: [X hours, Y minutes]
- Affected services: [list]
- Root cause: [brief, non-technical explanation]

[If applicable: Compensation details]

We have taken steps to prevent similar issues in the future. If you
experience any ongoing issues, please contact support.

We apologize for any inconvenience caused.
```

---

## Testing and Validation

### DR Test Schedule

| Test Type | Frequency | Duration | Scope |
|-----------|-----------|----------|-------|
| Tabletop Exercise | Monthly | 2 hours | Discussion-based walkthrough |
| Component Failover | Quarterly | 4 hours | Database, cache, or queue failover |
| Full DR Test | Annually | 8 hours | Complete region failover |
| Chaos Engineering | Weekly | Varies | Random failure injection |

### Tabletop Exercise Template

**Agenda**:
1. Scenario introduction (10 min)
2. Phase-by-phase walkthrough (60 min)
3. Role-play decision points (30 min)
4. Identify gaps and improvements (20 min)
5. Action items and next steps (10 min)

**Sample Scenarios**:
- Primary region complete failure at peak traffic
- Database corruption discovered after 6 hours
- Ransomware attack on production systems
- Extended cloud provider outage (24+ hours)

### DR Test Procedure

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

# Phase 1: Simulate primary failure
echo ""
echo "=== Phase 1: Simulating Primary Failure ==="
# Scale down primary cluster to simulate failure
kubectl config use-context rideflow-aks-prod
kubectl scale deployment --all -n production --replicas=0

# Phase 2: Execute failover
echo ""
echo "=== Phase 2: Executing Failover ==="
START_TIME=$(date +%s)

# [Insert failover commands from procedures above]

# Phase 3: Validation
echo ""
echo "=== Phase 3: Validation ==="
kubectl config use-context rideflow-aks-dr

# Run validation tests
./scripts/validate-dr.sh

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""
echo "=== DR Test Complete ==="
echo "Failover duration: $DURATION seconds"
echo "RTO target: 900 seconds (15 minutes)"

if [ $DURATION -le 900 ]; then
  echo "Result: PASSED - Within RTO"
else
  echo "Result: FAILED - Exceeded RTO"
fi

# Phase 4: Failback
echo ""
echo "=== Phase 4: Failback to Primary ==="
read -p "Ready to failback? (yes/no): " FAILBACK
if [ "$FAILBACK" == "yes" ]; then
  # Restore primary
  kubectl config use-context rideflow-aks-prod
  kubectl scale deployment --all -n production --replicas=<original-count>

  # Wait for primary to be ready
  kubectl wait --for=condition=ready pod -l tier=critical -n production --timeout=300s

  # Switch traffic back
  # [Insert traffic switch commands]
fi

echo ""
echo "DR test complete. Please document findings."
```

### Post-Test Review

**Review Template**:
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

## Appendix: Quick Reference

### DR Contacts Wallet Card

```
┌─────────────────────────────────────────┐
│         DR QUICK REFERENCE              │
├─────────────────────────────────────────┤
│ Azure Status: status.azure.com          │
│ Status Page: status.rideflow.com        │
│ War Room: slack.com/rideflow/dr-warroom │
│                                         │
│ DR Lead: [Phone]                        │
│ VP Engineering: [Phone]                 │
│ CTO: [Phone]                            │
│                                         │
│ Primary Region: East US                 │
│ DR Region: West US 2                    │
│                                         │
│ RTO: 15 minutes                         │
│ RPO: 5 minutes                          │
└─────────────────────────────────────────┘
```

### Failover Command Cheat Sheet

```bash
# Switch kubectl context
kubectl config use-context rideflow-aks-dr

# Promote database
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr \
  --name rideflow-db-dr

# Scale up DR cluster
kubectl scale deployment --all -n production --replicas=<count>

# Update Front Door
az afd origin update \
  --profile-name rideflow-frontdoor \
  --origin-group-name default \
  --origin-name dr-origin \
  --enabled-state Enabled \
  --priority 1
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
