# RideFlow Disaster Recovery Runbook

> Last updated: 2026-04-26
> Owner: Platform Engineering / SRE Team
> Review cadence: Quarterly

---

## Table of Contents

1. [Decision Matrix](#1-decision-matrix)
2. [RTO / RPO Targets](#2-rto--rpo-targets)
3. [Contact List and Escalation](#3-contact-list-and-escalation)
4. [Failure Scenarios and Procedures](#4-failure-scenarios-and-procedures)
   - [4.1 RDS PostgreSQL Failure](#41-rds-postgresql-failure)
   - [4.2 ElastiCache Redis Failure](#42-elasticache-redis-failure)
   - [4.3 Amazon MSK (Kafka) Failure](#43-amazon-msk-kafka-failure)
   - [4.4 EKS Cluster Failure](#44-eks-cluster-failure)
   - [4.5 Full Region Failure](#45-full-region-failure)
   - [4.6 S3 Data Loss](#46-s3-data-loss)
   - [4.7 OpenSearch Failure](#47-opensearch-failure)
5. [Full Failover Procedure](#5-full-failover-procedure)
6. [Failback Procedure](#6-failback-procedure)
7. [Post-Incident Review Checklist](#7-post-incident-review-checklist)

---

## 1. Decision Matrix

Use this matrix to decide between **waiting for recovery** and **initiating failover**.

| Condition | Action | Rationale |
|-----------|--------|-----------|
| Single-AZ failure, Multi-AZ failover succeeds | **Wait** | AWS handles AZ failover automatically for RDS Multi-AZ and ElastiCache |
| RDS primary down, replica healthy | **Wait 15 min**, then promote replica | RDS Multi-AZ failover is automatic; give it time |
| RDS down > 15 min, no auto-recovery | **Restore from PITR** | Use `rds-restore.sh` to restore to last known good state |
| Redis cluster unreachable | **Wait 5 min**, then restore from snapshot | Redis data is ephemeral; sessions can be rebuilt |
| Kafka broker(s) down | **Wait 10 min** | MSK auto-replaces brokers; partitions rebalance |
| Kafka cluster fully down > 10 min | **Reset offsets** or **replay from S3** | Use `kafka-restore.sh` to recover |
| EKS control plane down | **Wait 30 min** | AWS manages control plane; very rare |
| EKS nodes unhealthy (> 50%) | **Scale replacement nodes** | Use ASG/managed node group to replace |
| Full region outage (AWS status page) | **Initiate full failover** | Use `failover.sh` immediately |
| Full region outage < 30 min | **Monitor**, prepare failover | AWS regional outages often resolve within 30 min |
| Full region outage > 30 min | **Execute full failover** | Customer impact exceeds failover risk |
| Sustained data corruption detected | **Restore from PITR** | Identify corruption time, restore to before |

**Key principle**: Prefer waiting for AWS auto-recovery over manual failover when the expected recovery time is within RTO.

---

## 2. RTO / RPO Targets

| Service | RTO | RPO | Recovery Method |
|---------|-----|-----|-----------------|
| RDS PostgreSQL | 15 min | 1 hour (hourly snapshots) | PITR or snapshot restore |
| RDS (full region failure) | 30 min | < 5 min (cross-region replica lag) | Promote DR read replica |
| ElastiCache Redis | 5 min | 0 (in-memory, ephemeral) | Restore from snapshot or rebuild |
| Amazon MSK (Kafka) | 10 min | 0 (3x replication within cluster) | Broker replacement or offset reset |
| EKS Cluster | 15 min | N/A (stateless) | Node replacement or DR cluster |
| S3 | 0 min | 0 (11 nines durability) | Cross-region replication |
| OpenSearch | 30 min | 1 hour (automated snapshots) | Restore from snapshot |
| Full platform failover | 30 min | 1 hour (RDS RPO is the bottleneck) | DR region activation |

---

## 3. Contact List and Escalation

### Escalation Levels

| Level | Role | Response Time | When |
|-------|------|---------------|------|
| L1 | On-call SRE | 5 min | Any alert fires |
| L2 | SRE Team Lead | 15 min | L1 cannot resolve in 15 min |
| L3 | VP Engineering | 30 min | Full failover decision needed |
| L4 | CTO | 30 min | Customer-facing outage > 30 min |

### Contact List

> **Store actual contact details in your incident management tool (PagerDuty/OpsGenie), not in this runbook.** The entries below are role placeholders.

| Role | Contact Method |
|------|---------------|
| On-call SRE | PagerDuty escalation policy: `rideflow-sre` |
| SRE Team Lead | PagerDuty: `sre-lead` + Slack: `#sre-incidents` |
| VP Engineering | PagerDuty: `vp-eng` + Phone (see PagerDuty) |
| CTO | PagerDuty: `cto` + Phone (see PagerDuty) |
| AWS Support | Enterprise Support: Case via AWS Console or TAM |
| Stripe Support | Dashboard: https://dashboard.stripe.com/support |

### Communication Channels

| Channel | Purpose |
|---------|---------|
| Slack `#incident-active` | Real-time incident coordination |
| Slack `#sre-alerts` | Automated alert notifications |
| Status Page | Customer-facing status updates |
| SNS Topic `rideflow-prod-dr-notifications` | Automated DR event notifications |

---

## 4. Failure Scenarios and Procedures

### 4.1 RDS PostgreSQL Failure

#### Symptoms
- CloudWatch alarm: `rideflow-prod-rds-backup-failed`
- API returns 500 errors with database connection failures
- Service readiness probes failing (`/ready` endpoint)

#### Single-AZ Failure (Multi-AZ Auto-Recovery)

1. **Monitor** RDS events in the AWS Console for automatic failover
2. **Verify** auto-failover completes:
   ```bash
   aws rds describe-events --source-identifier rideflow-prod-primary --source-type db-instance --duration 60
   ```
3. **Check** application reconnection (pods should reconnect automatically)
4. **Verify** via health endpoint:
   ```bash
   curl https://api.rideflow.io/ready
   ```

#### Point-in-Time Restore

```bash
# List available restore window
./scripts/dr/rds-restore.sh --mode pitr --dry-run

# Restore to a specific time
./scripts/dr/rds-restore.sh --mode pitr --restore-time 2026-04-26T10:30:00Z

# Restore from a specific snapshot
./scripts/dr/rds-restore.sh --mode snapshot --snapshot-id rds:rideflow-prod-primary-2026-04-26-02-00
```

Expected duration: 15-25 minutes.

#### Cross-Region Replica Promotion (Region Failure)

```bash
# Part of full failover; see Section 5
./scripts/dr/failover.sh --dry-run  # Preview
./scripts/dr/failover.sh            # Execute
```

### 4.2 ElastiCache Redis Failure

#### Symptoms
- Rate limiting stops working (all requests pass through)
- Session-dependent operations fail (auth tokens not found)
- Cache hit rate drops to 0% in CloudWatch

#### Procedure

1. **Check** ElastiCache status:
   ```bash
   aws elasticache describe-replication-groups --replication-group-id rideflow-prod-redis
   ```

2. **If single node failure**: ElastiCache auto-recovers with Multi-AZ. Wait 5 minutes.

3. **If cluster failure**: Restore from snapshot:
   ```bash
   # List snapshots
   ./scripts/dr/redis-restore.sh --list-snapshots

   # Restore
   ./scripts/dr/redis-restore.sh --snapshot-name <name>
   ```

4. **Immediate mitigation** while restoring:
   - Services should gracefully degrade (bypass cache, read from DB)
   - Rate limiting falls back to in-memory per-pod limits
   - Sessions: users will need to re-authenticate

Expected duration: 5-15 minutes.

### 4.3 Amazon MSK (Kafka) Failure

#### Symptoms
- Consumer lag increasing in CloudWatch
- Events not being processed (ride status updates delayed)
- Notification delivery delays

#### Procedure

1. **Verify** topic and consumer group health:
   ```bash
   ./scripts/dr/kafka-restore.sh --action verify
   ```

2. **If broker failure**: MSK auto-replaces brokers. Wait 10 minutes. Monitor:
   ```bash
   aws kafka describe-cluster --cluster-arn <arn> --query 'ClusterInfo.State'
   ```

3. **If consumer lag is high** after recovery:
   ```bash
   # Reset offsets to latest (skip backed-up messages)
   ./scripts/dr/kafka-restore.sh --action reset-offsets \
     --topic ride.trip.completed \
     --group analytics-service.ride.trip.completed \
     --reset-to latest

   # Or replay from S3 archive if data loss occurred
   ./scripts/dr/kafka-restore.sh --action replay \
     --topic payment.charge.succeeded \
     --s3-path s3://rideflow-prod-kafka-archive/payment.charge.succeeded/2026/04/26/
   ```

4. **Restart** consuming services after offset reset:
   ```bash
   kubectl rollout restart deployment analytics-service -n rideflow
   ```

Expected duration: 10-30 minutes.

### 4.4 EKS Cluster Failure

#### Symptoms
- kubectl commands timeout or fail
- All service health checks failing
- ALB returning 502/503 errors

#### Procedure

1. **Check** EKS cluster status:
   ```bash
   aws eks describe-cluster --name rideflow-prod-eks --query 'cluster.status'
   ```

2. **If control plane issue**: AWS manages this. Wait 30 minutes. Contact AWS Support if persistent.

3. **If node failure** (nodes NotReady):
   ```bash
   # Check node status
   kubectl get nodes

   # Cordon unhealthy nodes
   kubectl cordon <node-name>

   # Scale up node group to replace
   aws eks update-nodegroup-config \
     --cluster-name rideflow-prod-eks \
     --nodegroup-name default \
     --scaling-config minSize=6,maxSize=20,desiredSize=10
   ```

4. **If cluster unrecoverable**: Initiate full failover to DR region (Section 5).

### 4.5 Full Region Failure

See [Section 5: Full Failover Procedure](#5-full-failover-procedure).

### 4.6 S3 Data Loss

S3 provides 99.999999999% durability. Data loss is extremely unlikely.

1. **Check** if objects exist in the cross-region replica bucket:
   ```bash
   aws s3 ls s3://rideflow-prod-uploads-dr/ --region us-west-2
   ```

2. **Restore** from replica:
   ```bash
   aws s3 sync s3://rideflow-prod-uploads-dr s3://rideflow-prod-uploads --region us-east-1
   ```

3. **If versioning enabled**, restore previous versions:
   ```bash
   aws s3api list-object-versions --bucket rideflow-prod-uploads --prefix <key>
   ```

### 4.7 OpenSearch Failure

1. **Check** domain status:
   ```bash
   aws opensearch describe-domain --domain-name rideflow-prod-search --query 'DomainStatus.Processing'
   ```

2. **Restore** from automated snapshot:
   ```bash
   curl -X POST "https://<opensearch-endpoint>/_snapshot/cs-automated/<snapshot-id>/_restore" \
     -H "Content-Type: application/json" \
     -d '{"indices": "*", "include_global_state": false}'
   ```

3. **Reindex** if snapshot is stale: Trigger reindex jobs from PostgreSQL source data.

---

## 5. Full Failover Procedure

**When**: Full us-east-1 region outage confirmed (AWS status page or > 30 min unresponsive).

**Who**: L2+ approval required. L3 (VP Engineering) must authorize.

### Pre-Failover Checklist

- [ ] Confirmed primary region is down (not just a single service)
- [ ] Checked AWS Health Dashboard for region status
- [ ] L2+ has authorized the failover
- [ ] Team is assembled in `#incident-active`
- [ ] Status page updated: "Investigating service disruption"

### Execute Failover

```bash
# 1. Dry run first
./scripts/dr/failover.sh --dry-run

# 2. Review the dry run output

# 3. Execute
./scripts/dr/failover.sh
# Type 'FAILOVER' when prompted

# 4. Monitor the log file for progress
tail -f scripts/dr/logs/failover_*.log
```

### Post-Failover Verification

- [ ] `curl https://api.rideflow.io/health` returns `{"status": "ok"}`
- [ ] `curl https://api.rideflow.io/ready` shows all checks passing
- [ ] Rider app can request rides
- [ ] Driver app can accept rides
- [ ] Payment processing works (test with Stripe test card)
- [ ] Notifications are being delivered
- [ ] Admin dashboard loads

### Post-Failover Communication

- [ ] Update status page: "Service restored via disaster recovery. Monitoring."
- [ ] Send internal notification to all engineering teams
- [ ] Notify customer support of any expected degradation

---

## 6. Failback Procedure

**When**: Primary region is confirmed healthy and stable for at least 1 hour.

**Timing**: Schedule during lowest-traffic window (typically 02:00-05:00 UTC).

```bash
# 1. Dry run
./scripts/dr/failback.sh --dry-run

# 2. Execute
./scripts/dr/failback.sh
# Type 'FAILBACK' when prompted

# 3. Manual follow-up: re-establish RDS read replica
aws rds create-db-instance-read-replica \
  --db-instance-identifier rideflow-prod-dr-replica \
  --source-db-instance-identifier rideflow-prod-primary \
  --source-region us-east-1 \
  --region us-west-2

# 4. Verify S3 replication is active
aws s3api get-bucket-replication --bucket rideflow-prod-uploads

# 5. Run Terraform to reconcile state
terraform apply -target=module.disaster_recovery
```

---

## 7. Post-Incident Review Checklist

Complete within 48 hours of incident resolution.

### Timeline Reconstruction

- [ ] When was the incident first detected? (Alert time)
- [ ] When was the incident confirmed? (Human verification time)
- [ ] When was failover initiated?
- [ ] When was service restored?
- [ ] Total customer impact duration

### Technical Review

- [ ] Root cause identified
- [ ] Were RTO targets met?
- [ ] Were RPO targets met? Any data loss?
- [ ] Did automated alerts fire correctly?
- [ ] Did the DR scripts work as expected?
- [ ] Were there any manual steps that should be automated?
- [ ] Were runbook procedures accurate and complete?

### Process Review

- [ ] Was the escalation path followed correctly?
- [ ] Was communication timely (status page, internal, customer support)?
- [ ] Were there any bottlenecks in the response?
- [ ] Did team members have necessary access/permissions?

### Action Items

- [ ] Document root cause and contributing factors
- [ ] File tickets for any automation gaps
- [ ] Update this runbook with lessons learned
- [ ] Schedule follow-up DR drill if procedures changed
- [ ] Update RTO/RPO targets if they proved unrealistic

### DR Drill Schedule

| Drill Type | Frequency | Last Completed | Next Scheduled |
|-----------|-----------|----------------|----------------|
| RDS restore from snapshot | Monthly | YYYY-MM-DD | YYYY-MM-DD |
| Redis restore from snapshot | Monthly | YYYY-MM-DD | YYYY-MM-DD |
| Kafka offset reset | Quarterly | YYYY-MM-DD | YYYY-MM-DD |
| Full failover (dry run) | Quarterly | YYYY-MM-DD | YYYY-MM-DD |
| Full failover (live) | Annually | YYYY-MM-DD | YYYY-MM-DD |
