# RideFlow Disaster Recovery Plan

> **Document Version:** 1.0
> **Last Updated:** January 2026
> **Classification:** Internal - Operations
> **Review Frequency:** Quarterly

---

## Table of Contents

1. [RTO/RPO Definitions](#1-rtorpo-definitions)
2. [Backup Strategy](#2-backup-strategy)
3. [Cross-Region Replication](#3-cross-region-replication)
4. [Failover Procedures](#4-failover-procedures)
5. [Recovery Procedures](#5-recovery-procedures)
6. [Business Continuity](#6-business-continuity)
7. [Testing Schedule](#7-testing-schedule)
8. [Data Recovery](#8-data-recovery)
9. [Infrastructure Recovery](#9-infrastructure-recovery)
10. [Post-Incident Review](#10-post-incident-review)

---

## 1. RTO/RPO Definitions

### Recovery Objectives Overview

| Service Tier | RTO (Recovery Time Objective) | RPO (Recovery Point Objective) | Priority |
|--------------|-------------------------------|--------------------------------|----------|
| **Tier 1 - Critical** | 15 minutes | 1 minute | P1 |
| **Tier 2 - High** | 1 hour | 5 minutes | P2 |
| **Tier 3 - Medium** | 4 hours | 1 hour | P3 |
| **Tier 4 - Low** | 24 hours | 24 hours | P4 |

### Service Classification

#### Tier 1 - Critical Services (RTO: 15 min, RPO: 1 min)

| Service | Component | Justification |
|---------|-----------|---------------|
| **Ride Service** | EKS Deployment | Core business functionality - active rides |
| **Driver Service** | EKS Deployment | Real-time driver tracking and matching |
| **Payment Service** | EKS Deployment | Financial transactions in progress |
| **API Gateway** | EKS Deployment | Entry point for all client requests |
| **RDS PostgreSQL** | `rideflow-{env}-postgres` | Primary transactional database |
| **ElastiCache Redis** | `rideflow-{env}-redis` | Session state, active ride data |

#### Tier 2 - High Priority Services (RTO: 1 hour, RPO: 5 min)

| Service | Component | Justification |
|---------|-----------|---------------|
| **User Service** | EKS Deployment | User authentication and profiles |
| **Matching Service** | EKS Deployment | Ride-driver matching algorithms |
| **Notification Service** | EKS Deployment | Push notifications and alerts |
| **DocumentDB** | `rideflow-{env}-docdb` | Driver locations, event logs |
| **SQS Queues** | All production queues | Message processing |

#### Tier 3 - Medium Priority Services (RTO: 4 hours, RPO: 1 hour)

| Service | Component | Justification |
|---------|-----------|---------------|
| **Pricing Service** | EKS Deployment | Dynamic pricing calculations |
| **AI Service** | Lambda Functions | ETA predictions, recommendations |
| **Kinesis Streams** | Location tracking, analytics | Real-time streaming |
| **CloudFront CDN** | Distribution | Static asset delivery |

#### Tier 4 - Low Priority Services (RTO: 24 hours, RPO: 24 hours)

| Service | Component | Justification |
|---------|-----------|---------------|
| **Analytics Pipeline** | Kinesis, S3 | Historical data analysis |
| **CI/CD Pipeline** | CodePipeline, CodeBuild | Build and deployment |
| **Monitoring Dashboards** | CloudWatch | Operational visibility |
| **Log Aggregation** | CloudWatch Logs | Debugging and audit |

### RTO/RPO by Data Store

```
+-------------------+----------+----------+------------------------+
|    Data Store     |   RTO    |   RPO    |    Recovery Method     |
+-------------------+----------+----------+------------------------+
| RDS PostgreSQL    | 15 min   | 1 min    | Multi-AZ failover,     |
|                   |          |          | Point-in-time recovery |
+-------------------+----------+----------+------------------------+
| DocumentDB        | 30 min   | 5 min    | Replica promotion,     |
|                   |          |          | Snapshot restore       |
+-------------------+----------+----------+------------------------+
| ElastiCache Redis | 15 min   | 1 min    | Multi-AZ failover,     |
|                   |          |          | Snapshot restore       |
+-------------------+----------+----------+------------------------+
| DynamoDB          | 5 min    | 0 min    | Global tables (async), |
|                   |          |          | Point-in-time recovery |
+-------------------+----------+----------+------------------------+
| S3 Buckets        | 1 hour   | 0 min    | Cross-region           |
|                   |          |          | replication (CRR)      |
+-------------------+----------+----------+------------------------+
```

---

## 2. Backup Strategy

### AWS Backup Configuration

RideFlow uses AWS Backup for centralized backup management as defined in the Terraform backup module.

#### Backup Vault Configuration

```hcl
# From: infrastructure/terraform/modules/backup/main.tf
resource "aws_backup_vault" "main" {
  name = "${var.resource_prefix}-backup-vault"
  tags = var.tags
}
```

**Vault Details:**
- **Name:** `rideflow-{env}-backup-vault`
- **Encryption:** AWS managed keys (default) or customer-managed KMS key
- **Access Policy:** Restricted to backup service role only

#### Backup Plan Configuration

```hcl
# From: infrastructure/terraform/modules/backup/main.tf
resource "aws_backup_plan" "main" {
  name = "${var.resource_prefix}-backup-plan"

  rule {
    rule_name         = "daily-backup"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 2 * * ? *)"  # 2:00 AM UTC daily

    lifecycle {
      delete_after = var.backup_retention_days  # Default: 30 days
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.main.arn
      lifecycle {
        delete_after = var.backup_retention_days * 2  # 60 days for copies
      }
    }
  }
}
```

### Backup Schedules by Resource Type

| Resource | Schedule | Retention (Dev/Staging) | Retention (Production) | Cross-Region Copy |
|----------|----------|-------------------------|------------------------|-------------------|
| **RDS PostgreSQL** | Daily at 02:00 UTC | 7 days | 30 days | Yes |
| **DocumentDB** | Daily at 02:00 UTC | 7 days | 30 days | Yes |
| **ElastiCache Redis** | Daily at 02:00 UTC | 1 day | 7 days | No |
| **EBS Volumes** | Daily at 02:00 UTC | 7 days | 30 days | Yes |
| **EFS File Systems** | Daily at 02:00 UTC | 7 days | 30 days | Yes |

### Database-Specific Backup Configuration

#### RDS PostgreSQL

```hcl
# From: infrastructure/terraform/modules/database/main.tf
resource "aws_db_instance" "postgres" {
  # ...
  backup_retention_period = var.environment == "prod" ? 30 : 7
  backup_window           = "02:00-03:00"
  maintenance_window      = "sun:03:00-sun:04:00"
  # ...
}
```

- **Automated Backups:** Enabled with configurable retention
- **Backup Window:** 02:00-03:00 UTC (off-peak hours)
- **Manual Snapshots:** Created before major changes
- **Transaction Logs:** Archived every 5 minutes for PITR

#### DocumentDB

```hcl
# From: infrastructure/terraform/modules/database/main.tf
resource "aws_docdb_cluster" "main" {
  # ...
  backup_retention_period = var.environment == "prod" ? 30 : 7
  preferred_backup_window = "02:00-03:00"
  # ...
}
```

- **Continuous Backup:** Enabled
- **Snapshot Frequency:** Daily automated + on-demand
- **Retention:** 7-30 days based on environment

#### ElastiCache Redis

```hcl
# From: infrastructure/terraform/modules/cache/main.tf
resource "aws_elasticache_replication_group" "main" {
  # ...
  snapshot_retention_limit = var.environment == "prod" ? 7 : 1
  snapshot_window          = "02:00-03:00"
  # ...
}
```

- **Automatic Snapshots:** Daily
- **Manual Snapshots:** Before deployments
- **Retention:** 1-7 days based on environment

### Backup IAM Roles

```hcl
# From: infrastructure/terraform/modules/backup/main.tf
resource "aws_iam_role" "backup" {
  name = "${var.resource_prefix}-backup-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "backup.amazonaws.com" }
    }]
  })
}

# Attached policies:
# - arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup
# - arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores
```

### Backup Verification Process

1. **Daily Verification:**
   - AWS Backup reports checked automatically
   - Slack notification on backup failures

2. **Weekly Verification:**
   - Sample restore test in non-production environment
   - Verify data integrity with checksums

3. **Monthly Verification:**
   - Full restore drill in isolated environment
   - Application connectivity test
   - Performance baseline comparison

---

## 3. Cross-Region Replication

### Multi-Region Architecture

RideFlow operates in an active-passive multi-region configuration as defined in the Terraform multi-region module.

```
Primary Region: us-east-1
Secondary Region: us-west-2
```

#### Multi-Region Terraform Configuration

```hcl
# From: infrastructure/terraform/multi-region/main.tf
provider "aws" {
  alias  = "primary"
  region = var.primary_region  # us-east-1
}

provider "aws" {
  alias  = "secondary"
  region = var.secondary_region  # us-west-2
}

module "primary_region" {
  source = "./modules/regional-infrastructure"
  providers = { aws = aws.primary }

  resource_prefix = "${var.project_name}-${var.environment}-primary"
  is_primary      = true
}

module "secondary_region" {
  source = "./modules/regional-infrastructure"
  providers = { aws = aws.secondary }

  resource_prefix = "${var.project_name}-${var.environment}-secondary"
  is_primary      = false
}
```

### Route 53 Health Checks

```hcl
# From: infrastructure/terraform/multi-region/main.tf
resource "aws_route53_health_check" "primary" {
  fqdn              = module.primary_region.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/health"
  failure_threshold = 3
  request_interval  = 30
}

resource "aws_route53_health_check" "secondary" {
  fqdn              = module.secondary_region.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/health"
  failure_threshold = 3
  request_interval  = 30
}
```

### Replication Configuration by Service

#### RDS PostgreSQL Cross-Region Replication

| Configuration | Value |
|---------------|-------|
| **Replication Type** | Cross-Region Read Replica |
| **Source Region** | us-east-1 |
| **Target Region** | us-west-2 |
| **Replication Lag Target** | < 1 minute |
| **Storage Encryption** | Same KMS key family |

**Setup Commands:**
```bash
# Create cross-region read replica
aws rds create-db-instance-read-replica \
  --db-instance-identifier rideflow-prod-postgres-replica-west \
  --source-db-instance-identifier arn:aws:rds:us-east-1:992382449461:db:rideflow-prod-postgres \
  --region us-west-2 \
  --db-instance-class db.r6g.large \
  --storage-encrypted \
  --kms-key-id alias/rideflow-prod-key
```

#### S3 Cross-Region Replication

| Bucket | Replication Status | Destination |
|--------|-------------------|-------------|
| `rideflow-{env}-static-assets-*` | Enabled | us-west-2 replica bucket |
| `rideflow-terraform-state-*` | Enabled | us-west-2 state bucket |
| `rideflow-{env}-artifacts-*` | Enabled | us-west-2 artifacts bucket |

**S3 Replication Configuration:**
```json
{
  "Role": "arn:aws:iam::992382449461:role/rideflow-s3-replication-role",
  "Rules": [
    {
      "Status": "Enabled",
      "Priority": 1,
      "DeleteMarkerReplication": { "Status": "Disabled" },
      "Filter": { "Prefix": "" },
      "Destination": {
        "Bucket": "arn:aws:s3:::rideflow-prod-static-assets-us-west-2",
        "ReplicationTime": {
          "Status": "Enabled",
          "Time": { "Minutes": 15 }
        },
        "Metrics": {
          "Status": "Enabled",
          "EventThreshold": { "Minutes": 15 }
        }
      }
    }
  ]
}
```

#### DynamoDB Global Tables

| Table | Regions | Replication |
|-------|---------|-------------|
| `rideflow-{env}-ws-connections` | us-east-1, us-west-2 | Automatic (< 1 second) |

**DynamoDB Global Table Setup:**
```bash
aws dynamodb update-table \
  --table-name rideflow-prod-ws-connections \
  --replica-updates 'Create={RegionName=us-west-2}'
```

#### DocumentDB (Manual Snapshot Copy)

DocumentDB does not support native cross-region replication. Recovery strategy:

1. **Automated Snapshot Copy:** Daily snapshots copied to us-west-2
2. **Manual Failover:** Restore from snapshot in DR region
3. **RPO:** Up to 24 hours (snapshot frequency)

**Snapshot Copy Script:**
```bash
#!/bin/bash
# Copy latest DocumentDB snapshot to DR region
LATEST_SNAPSHOT=$(aws docdb describe-db-cluster-snapshots \
  --db-cluster-identifier rideflow-prod-docdb \
  --query 'DBClusterSnapshots | sort_by(@, &SnapshotCreateTime) | [-1].DBClusterSnapshotIdentifier' \
  --output text)

aws docdb copy-db-cluster-snapshot \
  --source-db-cluster-snapshot-identifier $LATEST_SNAPSHOT \
  --target-db-cluster-snapshot-identifier ${LATEST_SNAPSHOT}-dr-copy \
  --source-region us-east-1 \
  --region us-west-2 \
  --kms-key-id alias/rideflow-prod-key
```

#### ElastiCache (Global Datastore)

For production Redis clusters:

| Configuration | Value |
|---------------|-------|
| **Global Datastore** | Enabled (Production only) |
| **Primary Cluster** | us-east-1 |
| **Secondary Cluster** | us-west-2 |
| **Replication Lag** | < 1 second |

---

## 4. Failover Procedures

### Failover Decision Matrix

| Scenario | Automatic Failover | Manual Failover | Failover Time |
|----------|-------------------|-----------------|---------------|
| Single AZ failure | Yes (Multi-AZ) | No | 1-2 minutes |
| RDS instance failure | Yes (Multi-AZ) | No | 1-2 minutes |
| Complete region failure | No | Yes | 15-30 minutes |
| Network partition | Partial | Yes | 5-15 minutes |
| Data corruption | No | Yes | 30-60 minutes |

### Automatic Failover (Multi-AZ)

#### RDS Multi-AZ Failover

Configured in Terraform:
```hcl
# From: infrastructure/terraform/modules/database/main.tf
resource "aws_db_instance" "postgres" {
  multi_az = var.environment == "prod"  # Enabled for production
}
```

**Failover Triggers:**
- Primary instance failure
- AZ failure
- Instance type change
- OS patching
- Manual failover request

**Failover Process:**
1. AWS detects primary failure
2. DNS CNAME record updated to standby
3. Standby promoted to primary
4. Applications reconnect automatically
5. New standby provisioned

#### ElastiCache Automatic Failover

```hcl
# From: infrastructure/terraform/modules/cache/main.tf
resource "aws_elasticache_replication_group" "main" {
  automatic_failover_enabled = var.elasticache_num_cache_nodes > 1
  multi_az_enabled           = var.environment == "prod"
}
```

### Manual Regional Failover Runbook

#### Pre-Failover Checklist

```
[ ] Confirm primary region is unavailable
[ ] Verify DR region health status
[ ] Notify incident commander and stakeholders
[ ] Prepare rollback plan
[ ] Document start time for RTO tracking
```

#### Step 1: DNS Failover (5 minutes)

```bash
# Update Route 53 to point to DR region
# Option A: Automatic via health check (if configured)
# Option B: Manual weight adjustment

# Check current routing policy
aws route53 list-resource-record-sets \
  --hosted-zone-id Z1234567890ABC \
  --query "ResourceRecordSets[?Name=='api.rideflow.com.']"

# Update to DR region
aws route53 change-resource-record-sets \
  --hosted-zone-id Z1234567890ABC \
  --change-batch '{
    "Changes": [{
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "api.rideflow.com",
        "Type": "A",
        "AliasTarget": {
          "HostedZoneId": "Z3AADJGX6KTTL2",
          "DNSName": "rideflow-prod-secondary-alb.us-west-2.elb.amazonaws.com",
          "EvaluateTargetHealth": true
        }
      }
    }]
  }'
```

#### Step 2: Database Promotion (10 minutes)

**RDS Read Replica Promotion:**
```bash
# Promote read replica to standalone instance
aws rds promote-read-replica \
  --db-instance-identifier rideflow-prod-postgres-replica-west \
  --region us-west-2

# Monitor promotion status
aws rds describe-db-instances \
  --db-instance-identifier rideflow-prod-postgres-replica-west \
  --query 'DBInstances[0].DBInstanceStatus' \
  --region us-west-2
```

**DocumentDB Restore from Snapshot:**
```bash
# Identify latest snapshot
SNAPSHOT_ID=$(aws docdb describe-db-cluster-snapshots \
  --region us-west-2 \
  --query 'DBClusterSnapshots | sort_by(@, &SnapshotCreateTime) | [-1].DBClusterSnapshotIdentifier' \
  --output text)

# Restore cluster
aws docdb restore-db-cluster-from-snapshot \
  --db-cluster-identifier rideflow-prod-docdb-dr \
  --snapshot-identifier $SNAPSHOT_ID \
  --engine docdb \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --db-subnet-group-name rideflow-prod-secondary-db-subnet-group \
  --region us-west-2
```

#### Step 3: Application Configuration Update (5 minutes)

```bash
# Update Secrets Manager with DR database endpoints
aws secretsmanager update-secret \
  --secret-id rideflow/prod/postgres-connection \
  --secret-string '{
    "host": "rideflow-prod-postgres-replica-west.xxxxxx.us-west-2.rds.amazonaws.com",
    "port": 5432,
    "database": "rideflow",
    "username": "rideflow_admin"
  }' \
  --region us-west-2

# Restart EKS deployments to pick up new configuration
kubectl rollout restart deployment -n rideflow-prod --context=arn:aws:eks:us-west-2:992382449461:cluster/rideflow-eks-prod-secondary
```

#### Step 4: Verify Failover (5 minutes)

```bash
# Health check verification
curl -s https://api.rideflow.com/health | jq .

# Database connectivity test
kubectl exec -it deployment/ride-service -n rideflow-prod -- \
  psql -h $DB_HOST -U $DB_USER -d rideflow -c "SELECT 1;"

# Redis connectivity test
kubectl exec -it deployment/api-gateway -n rideflow-prod -- \
  redis-cli -h $REDIS_HOST -a $REDIS_AUTH ping

# End-to-end test
./scripts/dr-smoke-tests.sh
```

#### Step 5: Post-Failover Monitoring

```bash
# Monitor error rates
aws cloudwatch get-metric-statistics \
  --namespace "RideFlow/Production" \
  --metric-name "ErrorRate" \
  --start-time $(date -u -d '5 minutes ago' +%Y-%m-%dT%H:%M:%SZ) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%SZ) \
  --period 60 \
  --statistics Average

# Monitor latency
aws cloudwatch get-metric-statistics \
  --namespace "RideFlow/Production" \
  --metric-name "APILatency" \
  --dimensions Name=Service,Value=api-gateway \
  --start-time $(date -u -d '5 minutes ago' +%Y-%m-%dT%H:%M:%SZ) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%SZ) \
  --period 60 \
  --statistics p99
```

### Failback Procedure

#### Pre-Failback Requirements

1. Primary region fully restored and healthy
2. Data synchronized from DR to primary
3. All systems verified in primary region
4. Maintenance window scheduled
5. Stakeholder approval obtained

#### Failback Steps

1. **Establish Reverse Replication** (30 minutes)
   ```bash
   # Create new read replica in primary region from DR database
   aws rds create-db-instance-read-replica \
     --db-instance-identifier rideflow-prod-postgres-failback \
     --source-db-instance-identifier arn:aws:rds:us-west-2:992382449461:db:rideflow-prod-postgres-replica-west \
     --region us-east-1
   ```

2. **Synchronize Data** (1-4 hours depending on data volume)
   - Monitor replication lag until near zero
   - Verify transaction counts match

3. **Planned Failback** (15 minutes)
   - Follow same failover procedure in reverse
   - Use maintenance window for minimal impact

---

## 5. Recovery Procedures

### Database Recovery Procedures

#### RDS PostgreSQL Point-in-Time Recovery

```bash
# List available restore times
aws rds describe-db-instances \
  --db-instance-identifier rideflow-prod-postgres \
  --query 'DBInstances[0].{LatestRestorableTime:LatestRestorableTime,EarliestRestorableTime:LatestRestorableTime}'

# Perform point-in-time restore
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier rideflow-prod-postgres \
  --target-db-instance-identifier rideflow-prod-postgres-pitr \
  --restore-time "2026-01-04T12:00:00Z" \
  --db-instance-class db.r6g.large \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --db-subnet-group-name rideflow-prod-db-subnet-group \
  --no-multi-az \
  --publicly-accessible false
```

#### RDS Snapshot Restore

```bash
# List available snapshots
aws rds describe-db-snapshots \
  --db-instance-identifier rideflow-prod-postgres \
  --query 'DBSnapshots | sort_by(@, &SnapshotCreateTime) | [-5:].[DBSnapshotIdentifier,SnapshotCreateTime]'

# Restore from snapshot
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres-restored \
  --db-snapshot-identifier rideflow-prod-postgres-snapshot-20260104 \
  --db-instance-class db.r6g.large \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --db-subnet-group-name rideflow-prod-db-subnet-group
```

#### DocumentDB Cluster Restore

```bash
# List available snapshots
aws docdb describe-db-cluster-snapshots \
  --db-cluster-identifier rideflow-prod-docdb \
  --query 'DBClusterSnapshots | sort_by(@, &SnapshotCreateTime) | [-5:].[DBClusterSnapshotIdentifier,SnapshotCreateTime]'

# Restore cluster from snapshot
aws docdb restore-db-cluster-from-snapshot \
  --db-cluster-identifier rideflow-prod-docdb-restored \
  --snapshot-identifier rideflow-prod-docdb-snapshot-20260104 \
  --engine docdb \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --db-subnet-group-name rideflow-prod-db-subnet-group

# Create instances for restored cluster
aws docdb create-db-instance \
  --db-instance-identifier rideflow-prod-docdb-restored-1 \
  --db-cluster-identifier rideflow-prod-docdb-restored \
  --db-instance-class db.r6g.large \
  --engine docdb
```

#### ElastiCache Redis Recovery

```bash
# List available snapshots
aws elasticache describe-snapshots \
  --replication-group-id rideflow-prod-redis \
  --query 'Snapshots | sort_by(@, &NodeSnapshots[0].SnapshotCreateTime) | [-5:].[SnapshotName,NodeSnapshots[0].SnapshotCreateTime]'

# Restore from snapshot
aws elasticache create-replication-group \
  --replication-group-id rideflow-prod-redis-restored \
  --replication-group-description "Restored Redis cluster" \
  --snapshot-name rideflow-prod-redis-snapshot-20260104 \
  --cache-node-type cache.r6g.large \
  --security-group-ids sg-xxxxxxxxx \
  --cache-subnet-group-name rideflow-prod-cache-subnet-group \
  --automatic-failover-enabled \
  --multi-az-enabled
```

### Service Recovery Procedures

#### EKS Service Recovery

```bash
# Check current deployment status
kubectl get deployments -n rideflow-prod

# Scale deployment to 0 then back up (force restart)
kubectl scale deployment ride-service -n rideflow-prod --replicas=0
kubectl scale deployment ride-service -n rideflow-prod --replicas=3

# Or rollout restart (graceful)
kubectl rollout restart deployment ride-service -n rideflow-prod

# Rollback to previous version if needed
kubectl rollout undo deployment ride-service -n rideflow-prod

# Check rollout status
kubectl rollout status deployment ride-service -n rideflow-prod
```

#### Lambda Function Recovery

```bash
# List function versions
aws lambda list-versions-by-function \
  --function-name rideflow-prod-ai-pricing

# Rollback to previous version
aws lambda update-alias \
  --function-name rideflow-prod-ai-pricing \
  --name prod \
  --function-version 5  # Previous stable version

# Or update to $LATEST
aws lambda update-alias \
  --function-name rideflow-prod-ai-pricing \
  --name prod \
  --function-version '$LATEST'
```

### Data Corruption Recovery

#### Identify Corruption Timeline

```sql
-- Find when corruption might have occurred
SELECT
  xact_start,
  query,
  state
FROM pg_stat_activity
WHERE datname = 'rideflow'
ORDER BY xact_start DESC
LIMIT 100;

-- Check for recent schema changes
SELECT
  schemaname,
  tablename,
  last_vacuum,
  last_analyze
FROM pg_stat_user_tables
ORDER BY last_analyze DESC;
```

#### Selective Table Recovery

```bash
# Export specific tables from PITR instance
pg_dump -h rideflow-prod-postgres-pitr.xxx.rds.amazonaws.com \
  -U rideflow_admin -d rideflow \
  -t rides -t payments \
  -F c -f /tmp/recovered_tables.dump

# Import into production (after truncating corrupted data)
pg_restore -h rideflow-prod-postgres.xxx.rds.amazonaws.com \
  -U rideflow_admin -d rideflow \
  -c -F c /tmp/recovered_tables.dump
```

---

## 6. Business Continuity

### Communication Plan

#### Escalation Matrix

| Severity | Response Time | Primary Contact | Secondary Contact | Escalation |
|----------|---------------|-----------------|-------------------|------------|
| **SEV1** - Complete Outage | 5 minutes | On-call Engineer | Platform Lead | VP Engineering (15 min) |
| **SEV2** - Partial Outage | 15 minutes | On-call Engineer | Team Lead | Platform Lead (30 min) |
| **SEV3** - Degraded Performance | 30 minutes | On-call Engineer | - | Team Lead (1 hour) |
| **SEV4** - Minor Issue | 4 hours | On-call Engineer | - | - |

#### Contact Information

| Role | Name | Phone | Email | Slack |
|------|------|-------|-------|-------|
| Incident Commander | [TBD] | +1-xxx-xxx-xxxx | incident@rideflow.com | @incident-commander |
| Platform Lead | [TBD] | +1-xxx-xxx-xxxx | platform@rideflow.com | @platform-team |
| Database Admin | [TBD] | +1-xxx-xxx-xxxx | dba@rideflow.com | @dba-team |
| Security Lead | [TBD] | +1-xxx-xxx-xxxx | security@rideflow.com | @security-team |
| VP Engineering | [TBD] | +1-xxx-xxx-xxxx | vp-eng@rideflow.com | @vp-engineering |

### Stakeholder Notification Templates

#### Initial Incident Notification

```
Subject: [INCIDENT] RideFlow Service Disruption - SEV{1/2/3}

Status: INVESTIGATING
Impact: {Description of user impact}
Start Time: {UTC timestamp}

We are currently investigating {brief description}.

Affected Services:
- {Service 1}
- {Service 2}

Current Actions:
- {Action 1}
- {Action 2}

Next Update: {Time} or sooner if status changes

Incident Commander: {Name}
```

#### Status Update Template

```
Subject: [UPDATE] RideFlow Service Disruption - SEV{1/2/3}

Status: {INVESTIGATING|IDENTIFIED|MONITORING|RESOLVED}
Duration: {Time since start}

Update:
{Description of current status and actions taken}

Metrics:
- Error Rate: {X}%
- Affected Users: ~{N}
- Estimated Recovery: {Time}

Next Update: {Time}
```

#### Resolution Notification

```
Subject: [RESOLVED] RideFlow Service Disruption - SEV{1/2/3}

Status: RESOLVED
Total Duration: {Duration}
Root Cause: {Brief description}

Impact Summary:
- Duration: {X hours Y minutes}
- Affected Users: ~{N}
- Failed Requests: ~{N}

Resolution:
{What was done to resolve}

Follow-up:
- Post-incident review scheduled for {Date}
- Preventive measures being implemented

We apologize for any inconvenience caused.
```

### External Communication Channels

| Channel | Purpose | Update Frequency |
|---------|---------|------------------|
| Status Page (status.rideflow.com) | Public status | Real-time |
| Twitter (@RideFlowStatus) | Major incidents | Every 30 min during SEV1 |
| In-App Notification | User communication | At incident start/end |
| Email (affected users) | Direct communication | Major incidents only |
| Partner API Status | B2B partners | Real-time |

### Incident Response Roles

#### Incident Commander (IC)

**Responsibilities:**
- Overall incident coordination
- Communication with stakeholders
- Decision making authority
- Timeline documentation

**Actions:**
1. Establish incident channel (#incident-YYYYMMDD)
2. Assign roles to responders
3. Coordinate status updates
4. Authorize major changes

#### Technical Lead

**Responsibilities:**
- Technical investigation
- Root cause analysis
- Recovery execution
- Technical documentation

**Actions:**
1. Lead technical troubleshooting
2. Coordinate with other teams
3. Execute recovery procedures
4. Document technical details

#### Communications Lead

**Responsibilities:**
- Status page updates
- Internal communications
- External communications
- Customer support coordination

**Actions:**
1. Update status page
2. Send stakeholder notifications
3. Coordinate with support team
4. Draft public communications

---

## 7. Testing Schedule

### DR Drill Calendar

| Drill Type | Frequency | Duration | Participants | Next Scheduled |
|------------|-----------|----------|--------------|----------------|
| **Tabletop Exercise** | Monthly | 2 hours | All engineering | First Monday each month |
| **Component Failover** | Monthly | 4 hours | Platform team | Third Wednesday each month |
| **Full Regional Failover** | Quarterly | 8 hours | All teams | Q1: March, Q2: June, Q3: Sept, Q4: Dec |
| **Data Recovery Test** | Monthly | 2 hours | DBA + Platform | Second Tuesday each month |
| **Communication Drill** | Quarterly | 1 hour | All stakeholders | With regional failover |

### Tabletop Exercise Scenarios

1. **Scenario: Complete Region Failure**
   - Primary region (us-east-1) becomes unavailable
   - Walk through failover decision and execution
   - Validate communication procedures

2. **Scenario: Database Corruption**
   - Critical data corruption detected
   - Determine PITR restore point
   - Plan selective data recovery

3. **Scenario: Security Breach**
   - Suspected data breach detected
   - Coordinate with security team
   - Plan service isolation and recovery

4. **Scenario: Cascading Service Failure**
   - Single service failure causing chain reaction
   - Identify dependencies
   - Plan staged recovery

### Component Failover Tests

#### Monthly Test Rotation

| Month | Component | Test Type |
|-------|-----------|-----------|
| January | RDS PostgreSQL | Multi-AZ failover |
| February | ElastiCache Redis | Replica promotion |
| March | DocumentDB | Snapshot restore |
| April | EKS Node Group | Node rotation |
| May | RDS PostgreSQL | PITR restore |
| June | Full Regional | DR failover |
| July | ElastiCache Redis | Global datastore failover |
| August | DocumentDB | Cross-region restore |
| September | Full Regional | DR failover |
| October | RDS PostgreSQL | Snapshot restore |
| November | SQS/SNS | Queue recovery |
| December | Full Regional | DR failover |

### Test Execution Template

```markdown
# DR Test Report: {Test Name}
Date: {YYYY-MM-DD}
Duration: {Start} - {End}
Lead: {Name}

## Objectives
- {Objective 1}
- {Objective 2}

## Pre-Test Checklist
- [ ] Notify stakeholders
- [ ] Verify monitoring is active
- [ ] Document baseline metrics
- [ ] Confirm rollback procedure

## Test Steps
1. {Step 1} - Expected: {Result} - Actual: {Result} - Status: {Pass/Fail}
2. {Step 2} - Expected: {Result} - Actual: {Result} - Status: {Pass/Fail}

## Metrics
- RTO Achieved: {Time}
- RPO Achieved: {Time}
- Error Rate During Test: {%}
- User Impact: {Description}

## Issues Found
- {Issue 1} - Severity: {High/Medium/Low}
- {Issue 2} - Severity: {High/Medium/Low}

## Action Items
- [ ] {Action 1} - Owner: {Name} - Due: {Date}
- [ ] {Action 2} - Owner: {Name} - Due: {Date}

## Conclusion
{Summary of test results and recommendations}
```

### Success Criteria

| Metric | Target | Acceptable | Failure |
|--------|--------|------------|---------|
| RTO (Tier 1) | < 15 min | < 30 min | > 30 min |
| RTO (Tier 2) | < 1 hour | < 2 hours | > 2 hours |
| RPO (Tier 1) | < 1 min | < 5 min | > 5 min |
| RPO (Tier 2) | < 5 min | < 15 min | > 15 min |
| Data Integrity | 100% | 99.99% | < 99.99% |
| Service Availability Post-Recovery | 99.9% | 99% | < 99% |

---

## 8. Data Recovery

### Point-in-Time Recovery (PITR)

#### RDS PostgreSQL PITR

**Capabilities:**
- Recovery to any point within backup retention period
- 5-minute granularity (transaction log archival)
- Recovery window: 7-30 days based on environment

**PITR Process:**

```bash
# Step 1: Identify target recovery time
# Check CloudWatch logs for corruption/error timestamp

# Step 2: Verify recovery point is available
aws rds describe-db-instances \
  --db-instance-identifier rideflow-prod-postgres \
  --query 'DBInstances[0].{Earliest:LatestRestorableTime}'

# Step 3: Create PITR instance
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier rideflow-prod-postgres \
  --target-db-instance-identifier rideflow-prod-postgres-pitr-$(date +%Y%m%d%H%M) \
  --restore-time "2026-01-04T10:30:00Z" \
  --db-instance-class db.r6g.large \
  --db-subnet-group-name rideflow-prod-db-subnet-group \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --no-publicly-accessible

# Step 4: Wait for instance availability
aws rds wait db-instance-available \
  --db-instance-identifier rideflow-prod-postgres-pitr-$(date +%Y%m%d%H%M)

# Step 5: Validate data integrity
psql -h <pitr-endpoint> -U rideflow_admin -d rideflow \
  -c "SELECT COUNT(*) FROM rides WHERE created_at > '2026-01-04';"
```

#### DynamoDB Point-in-Time Recovery

**Capabilities:**
- Continuous backups with per-second granularity
- Recovery window: 35 days
- No impact on table performance

**PITR Process:**

```bash
# Enable PITR (should already be enabled)
aws dynamodb update-continuous-backups \
  --table-name rideflow-prod-ws-connections \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true

# Restore to point in time
aws dynamodb restore-table-to-point-in-time \
  --source-table-name rideflow-prod-ws-connections \
  --target-table-name rideflow-prod-ws-connections-pitr \
  --restore-date-time "2026-01-04T10:30:00Z"
```

### Snapshot Restoration

#### Automated Snapshot Schedule

| Resource | Snapshot Type | Frequency | Retention |
|----------|---------------|-----------|-----------|
| RDS PostgreSQL | Automated | Daily at 02:00 UTC | 30 days |
| DocumentDB | Automated | Daily at 02:00 UTC | 30 days |
| ElastiCache Redis | Automated | Daily at 02:00 UTC | 7 days |
| EBS Volumes | AWS Backup | Daily at 02:00 UTC | 30 days |

#### Manual Snapshot Creation

**Before Major Changes:**

```bash
# RDS Manual Snapshot
aws rds create-db-snapshot \
  --db-instance-identifier rideflow-prod-postgres \
  --db-snapshot-identifier rideflow-prod-postgres-pre-migration-$(date +%Y%m%d)

# DocumentDB Manual Snapshot
aws docdb create-db-cluster-snapshot \
  --db-cluster-identifier rideflow-prod-docdb \
  --db-cluster-snapshot-identifier rideflow-prod-docdb-pre-migration-$(date +%Y%m%d)

# ElastiCache Manual Snapshot
aws elasticache create-snapshot \
  --replication-group-id rideflow-prod-redis \
  --snapshot-name rideflow-prod-redis-pre-migration-$(date +%Y%m%d)
```

### Data Validation Procedures

#### Post-Recovery Validation Checklist

```bash
#!/bin/bash
# data-validation.sh

# 1. Row count validation
echo "=== Row Count Validation ==="
psql -h $DB_HOST -U $DB_USER -d rideflow -c "
  SELECT 'users' as table_name, COUNT(*) as row_count FROM users
  UNION ALL
  SELECT 'rides', COUNT(*) FROM rides
  UNION ALL
  SELECT 'payments', COUNT(*) FROM payments
  UNION ALL
  SELECT 'drivers', COUNT(*) FROM drivers;
"

# 2. Recent data validation
echo "=== Recent Data Check ==="
psql -h $DB_HOST -U $DB_USER -d rideflow -c "
  SELECT MAX(created_at) as latest_record FROM rides;
  SELECT MAX(created_at) as latest_payment FROM payments;
"

# 3. Foreign key integrity
echo "=== FK Integrity Check ==="
psql -h $DB_HOST -U $DB_USER -d rideflow -c "
  SELECT COUNT(*) as orphaned_rides
  FROM rides r
  LEFT JOIN users u ON r.user_id = u.id
  WHERE u.id IS NULL;
"

# 4. Checksum validation (for critical tables)
echo "=== Checksum Validation ==="
psql -h $DB_HOST -U $DB_USER -d rideflow -c "
  SELECT MD5(string_agg(id::text || amount::text, '')) as payment_checksum
  FROM (SELECT id, amount FROM payments ORDER BY id LIMIT 10000) t;
"
```

#### Application-Level Validation

```bash
# Run smoke tests against recovered database
kubectl run recovery-test --rm -it --image=rideflow/test-runner:latest \
  --env="DB_HOST=$RECOVERED_DB_HOST" \
  --env="TEST_SUITE=data-integrity" \
  -- npm run test:integrity
```

---

## 9. Infrastructure Recovery

### Terraform State Recovery

#### State File Location

```hcl
# From: infrastructure/terraform/multi-region/main.tf
backend "s3" {
  bucket         = "rideflow-terraform-state-992382449461"
  key            = "multi-region/terraform.tfstate"
  region         = "us-east-1"
  dynamodb_table = "rideflow-terraform-locks"
  encrypt        = true
}
```

#### State Recovery Procedures

**If State File is Corrupted:**

```bash
# Step 1: List state file versions
aws s3api list-object-versions \
  --bucket rideflow-terraform-state-992382449461 \
  --prefix multi-region/terraform.tfstate

# Step 2: Restore previous version
aws s3api get-object \
  --bucket rideflow-terraform-state-992382449461 \
  --key multi-region/terraform.tfstate \
  --version-id "abc123xyz" \
  terraform.tfstate.recovered

# Step 3: Verify state file
terraform show terraform.tfstate.recovered

# Step 4: Replace current state
aws s3 cp terraform.tfstate.recovered \
  s3://rideflow-terraform-state-992382449461/multi-region/terraform.tfstate
```

**If State Lock is Stuck:**

```bash
# Identify lock owner
aws dynamodb get-item \
  --table-name rideflow-terraform-locks \
  --key '{"LockID": {"S": "rideflow-terraform-state-992382449461/multi-region/terraform.tfstate-md5"}}'

# Force unlock (use with caution)
terraform force-unlock <lock-id>
```

### DR Region Infrastructure Provisioning

#### Step 1: Initialize DR Terraform Configuration

```bash
cd infrastructure/terraform/multi-region

# Initialize with DR backend config
terraform init \
  -backend-config="bucket=rideflow-terraform-state-992382449461" \
  -backend-config="key=dr-recovery/terraform.tfstate" \
  -backend-config="region=us-west-2"
```

#### Step 2: Apply DR Infrastructure

```bash
# Review planned changes
terraform plan \
  -var="environment=prod" \
  -var="primary_region=us-west-2" \
  -var="is_dr_recovery=true" \
  -out=dr-recovery.tfplan

# Apply infrastructure
terraform apply dr-recovery.tfplan
```

#### Step 3: Verify Infrastructure

```bash
# Verify VPC and networking
aws ec2 describe-vpcs \
  --filters "Name=tag:Name,Values=rideflow-prod-secondary-vpc" \
  --region us-west-2

# Verify EKS cluster
aws eks describe-cluster \
  --name rideflow-eks-prod-secondary \
  --region us-west-2

# Verify load balancer
aws elbv2 describe-load-balancers \
  --names rideflow-prod-secondary-alb \
  --region us-west-2
```

### EKS Cluster Recovery

#### Cluster Recreation

```bash
# If EKS cluster needs recreation
terraform apply -target=module.secondary_region.aws_eks_cluster.main

# Update kubeconfig
aws eks update-kubeconfig \
  --name rideflow-eks-prod-secondary \
  --region us-west-2 \
  --alias rideflow-dr

# Verify cluster access
kubectl --context=rideflow-dr get nodes
```

#### Deploy Applications

```bash
# Apply Kubernetes manifests
kubectl --context=rideflow-dr apply -f k8s/namespaces/
kubectl --context=rideflow-dr apply -f k8s/config/
kubectl --context=rideflow-dr apply -f k8s/secrets/
kubectl --context=rideflow-dr apply -f k8s/deployments/

# Verify deployments
kubectl --context=rideflow-dr get deployments -n rideflow-prod
kubectl --context=rideflow-dr get pods -n rideflow-prod
```

### Infrastructure Validation

```bash
#!/bin/bash
# infrastructure-validation.sh

echo "=== VPC Validation ==="
aws ec2 describe-vpcs --region us-west-2 \
  --filters "Name=tag:Project,Values=RideFlow" \
  --query 'Vpcs[*].[VpcId,State]'

echo "=== EKS Cluster Status ==="
aws eks describe-cluster --name rideflow-eks-prod-secondary --region us-west-2 \
  --query 'cluster.[name,status,endpoint]'

echo "=== Node Group Status ==="
aws eks list-nodegroups --cluster-name rideflow-eks-prod-secondary --region us-west-2

echo "=== RDS Status ==="
aws rds describe-db-instances --region us-west-2 \
  --query 'DBInstances[?contains(DBInstanceIdentifier,`rideflow`)].[DBInstanceIdentifier,DBInstanceStatus]'

echo "=== Load Balancer Status ==="
aws elbv2 describe-load-balancers --region us-west-2 \
  --query 'LoadBalancers[?contains(LoadBalancerName,`rideflow`)].[LoadBalancerName,State.Code]'

echo "=== Security Groups ==="
aws ec2 describe-security-groups --region us-west-2 \
  --filters "Name=tag:Project,Values=RideFlow" \
  --query 'SecurityGroups[*].[GroupId,GroupName]'
```

---

## 10. Post-Incident Review

### Post-Incident Review Process

#### Timeline

| Day | Activity |
|-----|----------|
| Day 0 | Incident resolution |
| Day 1 | Initial incident summary |
| Day 2-3 | Root cause analysis |
| Day 4-5 | Post-incident review meeting |
| Day 7 | Final report and action items |
| Day 14 | Action item progress review |
| Day 30 | Action item completion verification |

### Post-Incident Review Template

```markdown
# Post-Incident Review: {Incident Title}

## Incident Summary
- **Incident ID:** INC-{YYYYMMDD}-{NNN}
- **Severity:** SEV{1/2/3/4}
- **Duration:** {Start Time} - {End Time} ({Total Duration})
- **Impact:** {Number of affected users/requests/transactions}
- **Incident Commander:** {Name}

## Timeline
| Time (UTC) | Event |
|------------|-------|
| HH:MM | {Event 1} |
| HH:MM | {Event 2} |
| HH:MM | {Event 3} |

## Root Cause Analysis

### What Happened
{Detailed description of the incident}

### Why It Happened
{Root cause analysis using 5 Whys or similar technique}

### Contributing Factors
- {Factor 1}
- {Factor 2}
- {Factor 3}

## What Went Well
- {Positive 1}
- {Positive 2}

## What Could Be Improved
- {Improvement 1}
- {Improvement 2}

## Action Items

| ID | Action | Owner | Priority | Due Date | Status |
|----|--------|-------|----------|----------|--------|
| 1 | {Action} | {Name} | {P1/P2/P3} | {Date} | {Open/In Progress/Done} |
| 2 | {Action} | {Name} | {P1/P2/P3} | {Date} | {Open/In Progress/Done} |

## Lessons Learned
{Key takeaways from this incident}

## Metrics Impact
- **MTTD (Mean Time to Detect):** {Time}
- **MTTR (Mean Time to Recover):** {Time}
- **Customer Impact:** {Metrics}
- **Revenue Impact:** {Estimate if applicable}

## Appendix
- Link to incident channel transcript
- Link to relevant dashboards
- Link to related pull requests
```

### Improvement Tracking

#### Action Item Categories

| Category | Examples | Typical Priority |
|----------|----------|------------------|
| **Prevention** | Code fixes, configuration changes | P1-P2 |
| **Detection** | New alerts, monitoring improvements | P2 |
| **Response** | Runbook updates, automation | P2-P3 |
| **Process** | Training, documentation | P3 |

#### Action Item Prioritization

| Priority | Response Time | Description |
|----------|---------------|-------------|
| **P1** | 7 days | Critical - prevents recurrence of major incident |
| **P2** | 30 days | Important - significantly improves reliability |
| **P3** | 90 days | Normal - incremental improvement |

### Metrics and Reporting

#### Incident Metrics Dashboard

Track the following metrics over time:

| Metric | Definition | Target |
|--------|------------|--------|
| **MTBF** | Mean Time Between Failures | > 30 days |
| **MTTD** | Mean Time to Detect | < 5 minutes |
| **MTTR** | Mean Time to Recovery | < 30 minutes |
| **Incident Count** | Total incidents per month | < 5 |
| **SEV1 Count** | Critical incidents per quarter | 0 |
| **Action Item Completion** | % completed on time | > 90% |

#### Monthly DR Report Template

```markdown
# Monthly DR Report: {Month Year}

## Summary
- Total Incidents: {N}
- DR Drills Completed: {N}
- Action Items Completed: {N}/{Total}

## Incident Summary
| Date | ID | Severity | Duration | Root Cause |
|------|-----|----------|----------|------------|
| {Date} | {ID} | SEV{N} | {Duration} | {Brief} |

## DR Drill Results
| Date | Type | Result | RTO Achieved | RPO Achieved |
|------|------|--------|--------------|--------------|
| {Date} | {Type} | Pass/Fail | {Time} | {Time} |

## Key Metrics
- Average MTTR: {Time}
- Backup Success Rate: {%}
- Replication Lag (avg): {Time}

## Outstanding Action Items
| ID | Description | Owner | Due Date | Status |
|----|-------------|-------|----------|--------|

## Recommendations
- {Recommendation 1}
- {Recommendation 2}
```

### Continuous Improvement Process

```
                    +-------------------+
                    |   Incident        |
                    |   Occurs          |
                    +--------+----------+
                             |
                    +--------v----------+
                    |   Response &      |
                    |   Recovery        |
                    +--------+----------+
                             |
                    +--------v----------+
                    |   Post-Incident   |
                    |   Review          |
                    +--------+----------+
                             |
            +----------------+----------------+
            |                |                |
    +-------v------+  +------v-------+  +----v--------+
    |  Prevention  |  |  Detection   |  |  Response   |
    |  Actions     |  |  Actions     |  |  Actions    |
    +-------+------+  +------+-------+  +----+--------+
            |                |                |
            +----------------+----------------+
                             |
                    +--------v----------+
                    |   Implementation  |
                    |   & Verification  |
                    +--------+----------+
                             |
                    +--------v----------+
                    |   DR Drill        |
                    |   Validation      |
                    +-------------------+
```

---

## Appendix A: Quick Reference Commands

### Database Commands

```bash
# RDS Status
aws rds describe-db-instances --db-instance-identifier rideflow-prod-postgres

# Create RDS Snapshot
aws rds create-db-snapshot --db-instance-identifier rideflow-prod-postgres --db-snapshot-identifier manual-$(date +%Y%m%d%H%M)

# RDS Failover
aws rds reboot-db-instance --db-instance-identifier rideflow-prod-postgres --force-failover

# DocumentDB Status
aws docdb describe-db-clusters --db-cluster-identifier rideflow-prod-docdb

# ElastiCache Status
aws elasticache describe-replication-groups --replication-group-id rideflow-prod-redis
```

### EKS Commands

```bash
# Cluster Status
aws eks describe-cluster --name rideflow-eks-prod

# Node Group Status
aws eks describe-nodegroup --cluster-name rideflow-eks-prod --nodegroup-name rideflow-nodes-prod

# Pod Status
kubectl get pods -n rideflow-prod -o wide

# Restart Deployment
kubectl rollout restart deployment -n rideflow-prod
```

### Route 53 Commands

```bash
# List Health Checks
aws route53 list-health-checks

# Get Health Check Status
aws route53 get-health-check-status --health-check-id <id>

# Update DNS Record
aws route53 change-resource-record-sets --hosted-zone-id <zone-id> --change-batch file://dns-update.json
```

---

## Appendix B: Contact Information

| Role | Primary Contact | Backup Contact | Escalation |
|------|-----------------|----------------|------------|
| Incident Commander | oncall-ic@rideflow.com | platform-lead@rideflow.com | vp-eng@rideflow.com |
| Platform Team | oncall-platform@rideflow.com | platform-lead@rideflow.com | - |
| Database Team | oncall-dba@rideflow.com | dba-lead@rideflow.com | - |
| Security Team | oncall-security@rideflow.com | security-lead@rideflow.com | ciso@rideflow.com |
| AWS Support | AWS Support Console | - | TAM: tam@aws.amazon.com |

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | January 2026 | Platform Team | Initial DR documentation |

---

**Next Review Date:** April 2026 (Quarterly Review)
