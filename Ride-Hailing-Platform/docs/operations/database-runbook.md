# Database Operations Runbook

## Document Information

| Field | Value |
|-------|-------|
| Version | 2.1 |
| Last Updated | 2025-01-04 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Table of Contents

1. [Credential Access Procedures](#credential-access-procedures)
2. [Database Architecture](#database-architecture)
3. [Backup Procedures](#backup-procedures)
4. [Restore Procedures](#restore-procedures)
5. [Migration Procedures](#migration-procedures)
6. [Performance Troubleshooting](#performance-troubleshooting)
7. [Connection Pooling Configuration](#connection-pooling-configuration)
8. [Maintenance Operations](#maintenance-operations)

---

## Credential Access Procedures

> **CRITICAL**: This section documents how to retrieve database credentials for emergency access.
> All credential access must be logged and audited. Only authorized personnel may access production credentials.

### AWS Secrets Manager Access

Database credentials are stored in AWS Secrets Manager and synchronized to Kubernetes via External Secrets Operator.

#### Prerequisites

```bash
# Ensure AWS CLI is configured with appropriate credentials
aws sts get-caller-identity

# Required IAM permissions:
# - secretsmanager:GetSecretValue
# - secretsmanager:DescribeSecret
# - kms:Decrypt (for encrypted secrets)
```

#### Retrieving Credentials from Secrets Manager

```bash
# List available database secrets
aws secretsmanager list-secrets \
  --filters Key=name,Values=rideflow \
  --query "SecretList[].{Name:Name,ARN:ARN}" \
  --output table

# Get production database credentials
aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString \
  --output text | jq .

# Expected output structure:
# {
#   "host": "rideflow-db-prod.xxxxx.us-east-1.rds.amazonaws.com",
#   "port": "5432",
#   "username": "rideflow_admin",
#   "password": "<password>",
#   "dbname": "rideflow_core",
#   "connection_string": "postgresql://..."
# }

# Get specific credential fields
DB_HOST=$(aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString --output text | jq -r '.host')

DB_PASSWORD=$(aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString --output text | jq -r '.password')

echo "Host: $DB_HOST"
# Note: Never echo passwords to terminal in production
```

#### Secret Names Reference

| Secret Name | Purpose | Rotation |
|-------------|---------|----------|
| `rideflow/prod/database/postgres` | Primary PostgreSQL credentials | 90 days |
| `rideflow/prod/database/postgres-readonly` | Read replica credentials | 90 days |
| `rideflow/prod/database/documentdb` | DocumentDB credentials | 90 days |
| `rideflow/prod/redis/auth` | ElastiCache Redis AUTH token | 90 days |
| `rideflow/staging/database/postgres` | Staging PostgreSQL credentials | Manual |

### Kubernetes Secrets Access

Credentials are synchronized from AWS Secrets Manager to Kubernetes via External Secrets Operator.

#### Viewing Kubernetes Secrets

```bash
# List database-related secrets
kubectl get secrets -n rideflow -l app.kubernetes.io/component=database

# View secret metadata (does not reveal values)
kubectl describe secret db-credentials -n rideflow

# Decode secret values (requires cluster access)
kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.host}' | base64 -d
kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.username}' | base64 -d
kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.password}' | base64 -d

# Get full connection string
kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.connection-string}' | base64 -d
```

#### External Secrets Status

```bash
# Check ExternalSecret sync status
kubectl get externalsecrets -n rideflow

# Detailed status of database secret
kubectl describe externalsecret db-credentials -n rideflow

# If sync failed, check External Secrets Operator logs
kubectl logs -n external-secrets -l app.kubernetes.io/name=external-secrets -f

# Force refresh of a secret
kubectl annotate externalsecret db-credentials -n rideflow \
  force-sync=$(date +%s) --overwrite
```

### Emergency Credential Rotation

#### When to Rotate Credentials

- Suspected credential compromise
- Employee with access leaves the company
- Credential found in logs or exposed
- Regular rotation schedule (90 days)

#### Rotation Procedure

```bash
# Step 1: Generate new password
NEW_PASSWORD=$(openssl rand -base64 32 | tr -dc 'a-zA-Z0-9' | head -c 32)

# Step 2: Update password in RDS
aws rds modify-db-instance \
  --db-instance-identifier rideflow-db-prod \
  --master-user-password "$NEW_PASSWORD" \
  --apply-immediately

# Step 3: Update AWS Secrets Manager
# Get current secret
CURRENT_SECRET=$(aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString --output text)

# Update with new password
UPDATED_SECRET=$(echo "$CURRENT_SECRET" | jq --arg pw "$NEW_PASSWORD" '.password = $pw')

aws secretsmanager put-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --secret-string "$UPDATED_SECRET"

# Step 4: Force Kubernetes secret refresh
kubectl annotate externalsecret db-credentials -n rideflow \
  force-sync=$(date +%s) --overwrite

# Step 5: Verify sync completed
kubectl get externalsecret db-credentials -n rideflow -o jsonpath='{.status.conditions[0].status}'

# Step 6: Rolling restart of dependent services
kubectl rollout restart deployment -n rideflow -l uses-database=true

# Step 7: Verify services are healthy
kubectl get pods -n rideflow -l uses-database=true -w
```

#### Automated Rotation (Secrets Manager Native)

```bash
# Check rotation status
aws secretsmanager describe-secret \
  --secret-id rideflow/prod/database/postgres \
  --query "{RotationEnabled:RotationEnabled,LastRotatedDate:LastRotatedDate,NextRotationDate:NextRotationDate}"

# Trigger immediate rotation (if rotation Lambda is configured)
aws secretsmanager rotate-secret \
  --secret-id rideflow/prod/database/postgres

# Monitor rotation progress
aws secretsmanager describe-secret \
  --secret-id rideflow/prod/database/postgres \
  --query "VersionIdsToStages"
```

### Direct Database Connection (Emergency)

For emergency troubleshooting when normal access paths are unavailable:

#### Method 1: Via Kubernetes Pod

```bash
# Create temporary pod with psql client
kubectl run db-emergency-access \
  --image=postgres:15-alpine \
  --rm -it \
  --restart=Never \
  --namespace=rideflow \
  --env="PGPASSWORD=$(kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.password}' | base64 -d)" \
  -- psql \
    -h $(kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.host}' | base64 -d) \
    -U $(kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.username}' | base64 -d) \
    -d rideflow_core
```

#### Method 2: Via AWS Session Manager (Bastion)

```bash
# Start Session Manager session to bastion host
aws ssm start-session \
  --target i-xxxxxxxxxxxxxxxxx \
  --document-name AWS-StartInteractiveCommand \
  --parameters command="bash"

# From bastion, retrieve credentials and connect
DB_SECRET=$(aws secretsmanager get-secret-value \
  --secret-id rideflow/prod/database/postgres \
  --query SecretString --output text)

PGPASSWORD=$(echo $DB_SECRET | jq -r '.password') psql \
  -h $(echo $DB_SECRET | jq -r '.host') \
  -U $(echo $DB_SECRET | jq -r '.username') \
  -d rideflow_core
```

#### Method 3: Via AWS RDS IAM Authentication

```bash
# Generate IAM auth token (15-minute validity)
DB_HOST="rideflow-db-prod.xxxxx.us-east-1.rds.amazonaws.com"
DB_USER="rideflow_iam_user"

TOKEN=$(aws rds generate-db-auth-token \
  --hostname $DB_HOST \
  --port 5432 \
  --username $DB_USER)

# Connect using token as password
PGPASSWORD=$TOKEN psql \
  "host=$DB_HOST port=5432 dbname=rideflow_core user=$DB_USER sslmode=require"
```

### Credential Access Troubleshooting

#### Cannot Access Secrets Manager

```bash
# Verify IAM permissions
aws sts get-caller-identity
aws iam simulate-principal-policy \
  --policy-source-arn $(aws sts get-caller-identity --query Arn --output text) \
  --action-names secretsmanager:GetSecretValue \
  --resource-arns "arn:aws:secretsmanager:us-east-1:*:secret:rideflow/*"

# Check if secret exists
aws secretsmanager describe-secret \
  --secret-id rideflow/prod/database/postgres

# Check KMS key access (if secret is encrypted)
aws kms describe-key --key-id alias/rideflow-secrets
```

#### Kubernetes Secret Not Syncing

```bash
# Check ExternalSecret status
kubectl get externalsecret db-credentials -n rideflow -o yaml

# Common issues:
# 1. SecretStore not configured
kubectl get secretstore -n rideflow

# 2. IAM role for service account misconfigured
kubectl describe sa external-secrets -n external-secrets

# 3. Network connectivity to AWS
kubectl run test-aws \
  --image=amazon/aws-cli \
  --rm -it \
  --restart=Never \
  --namespace=rideflow \
  -- sts get-caller-identity
```

#### Connection Refused After Rotation

```bash
# Check if pods have new credentials
kubectl exec -n rideflow deploy/api-gateway -- env | grep -i database

# Force restart if env vars are stale
kubectl rollout restart deployment -n rideflow api-gateway
kubectl rollout status deployment -n rideflow api-gateway

# Check RDS is accepting connections
nc -zv rideflow-db-prod.xxxxx.us-east-1.rds.amazonaws.com 5432
```

### Access Audit

All credential access is logged. To review access:

```bash
# CloudTrail events for Secrets Manager access
aws cloudtrail lookup-events \
  --lookup-attributes AttributeKey=EventName,AttributeValue=GetSecretValue \
  --start-time $(date -d '24 hours ago' --iso-8601) \
  --query "Events[?contains(CloudTrailEvent, 'rideflow')].{Time:EventTime,User:Username,Event:EventName}" \
  --output table

# Kubernetes audit logs for secret access
kubectl logs -n kube-system -l component=kube-apiserver | \
  grep -E "secrets.*db-credentials"
```

---

## Database Architecture

### Overview

```
+------------------------------------------------------------------+
|                     PRIMARY REGION (East US)                      |
+------------------------------------------------------------------+
|                                                                    |
|  +------------------------------------------------------------+  |
|  |              PostgreSQL Flexible Server                      |  |
|  |              rideflow-db-prod                                |  |
|  |                                                              |  |
|  |  +---------------------------+  +------------------------+  |  |
|  |  | rideflow_core             |  | rideflow_analytics     |  |  |
|  |  | - users                   |  | - metrics              |  |  |
|  |  | - drivers                 |  | - reports              |  |  |
|  |  | - rides                   |  | - events               |  |  |
|  |  | - payments                |  |                        |  |  |
|  |  | - vehicles                |  |                        |  |  |
|  |  +---------------------------+  +------------------------+  |  |
|  |                                                              |  |
|  |  +---------------------------+                               |  |
|  |  | rideflow_auth             |                               |  |
|  |  | - sessions                |                               |  |
|  |  | - tokens                  |                               |  |
|  |  | - permissions             |                               |  |
|  |  +---------------------------+                               |  |
|  +------------------------------------------------------------+  |
|                              |                                    |
|                       Streaming Replication                       |
|                              |                                    |
|  +------------------------------------------------------------+  |
|  |              Read Replica (Same Region)                      |  |
|  |              rideflow-db-prod-replica                        |  |
|  +------------------------------------------------------------+  |
|                                                                    |
+------------------------------------------------------------------+
                               |
                        Geo-Replication
                               |
                               v
+------------------------------------------------------------------+
|                      DR REGION (West US 2)                        |
+------------------------------------------------------------------+
|  +------------------------------------------------------------+  |
|  |              Geo-Replica Server                              |  |
|  |              rideflow-db-dr                                  |  |
|  +------------------------------------------------------------+  |
+------------------------------------------------------------------+
```

### Database Specifications

| Database | Purpose | Estimated Size | RPO | RTO |
|----------|---------|----------------|-----|-----|
| rideflow_core | Primary business data | 500 GB | 5 min | 1 hour |
| rideflow_analytics | Analytics and reporting | 1 TB | 1 hour | 4 hours |
| rideflow_auth | Authentication data | 50 GB | 5 min | 30 min |

### Connection Information

```bash
# Primary Server
Host: rideflow-db-prod.postgres.database.azure.com
Port: 5432
SSL: Required

# Read Replica
Host: rideflow-db-prod-replica.postgres.database.azure.com
Port: 5432
SSL: Required

# DR Region
Host: rideflow-db-dr.postgres.database.azure.com
Port: 5432
SSL: Required
```

---

## Backup Procedures

### Automated Backup Configuration

Azure Database for PostgreSQL Flexible Server provides:

| Setting | Value |
|---------|-------|
| Backup Retention | 35 days |
| Backup Window | 2:00 AM - 4:00 AM UTC |
| Backup Redundancy | Geo-redundant (GRS) |
| Backup Type | Full daily + Continuous WAL |
| Point-in-Time Recovery | Any point within retention |

**Verify Backup Configuration**:
```bash
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{
    backupRetention: backup.backupRetentionDays,
    geoRedundant: backup.geoRedundantBackup,
    earliestRestore: backup.earliestRestoreDate
  }"
```

### Manual Backup Procedures

#### When to Use Manual Backups
- Before major schema migrations
- Before risky data operations
- For long-term archival (beyond 35 days)
- Creating development/staging copies

#### Full Database Dump

```bash
# Method 1: Using pg_dump from Kubernetes pod
kubectl run db-backup \
  --image=postgres:15 \
  --rm -it \
  --restart=Never \
  --namespace=rideflow \
  --env="PGPASSWORD=$(kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.password}' | base64 -d)" \
  -- bash

# Inside the pod:
pg_dump \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -F c \
  -Z 9 \
  -v \
  -f /tmp/rideflow_core_$(date +%Y%m%d_%H%M%S).dump

# Method 2: Using Azure CLI with managed identity
az storage blob upload \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core_$(date +%Y%m%d_%H%M%S).dump" \
  --file /tmp/rideflow_core_*.dump \
  --auth-mode login
```

#### Automated Manual Backup Script

```bash
#!/bin/bash
# backup-all-databases.sh
# Usage: ./backup-all-databases.sh

set -e

BACKUP_DATE=$(date +%Y%m%d_%H%M%S)
DATABASES=("rideflow_core" "rideflow_analytics" "rideflow_auth")
STORAGE_ACCOUNT="rideflowbackups"
CONTAINER="database-backups"
DB_HOST="${DB_HOST:-rideflow-db-prod.postgres.database.azure.com}"
DB_USER="${DB_USER:-rideflow_admin}"

echo "Starting backup at $(date)"
echo "Host: $DB_HOST"

for DB in "${DATABASES[@]}"; do
  echo ""
  echo "=========================================="
  echo "Backing up: $DB"
  echo "=========================================="

  BACKUP_FILE="/tmp/${DB}_${BACKUP_DATE}.dump"
  CHECKSUM_FILE="${BACKUP_FILE}.sha256"

  # Create backup with compression
  echo "Creating dump..."
  PGPASSWORD="$DB_PASSWORD" pg_dump \
    -h "$DB_HOST" \
    -U "$DB_USER" \
    -d "$DB" \
    -F c \
    -Z 9 \
    -v \
    -f "$BACKUP_FILE" 2>&1 | tail -5

  # Calculate checksum
  echo "Calculating checksum..."
  sha256sum "$BACKUP_FILE" > "$CHECKSUM_FILE"

  # Get file size
  SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
  echo "Backup size: $SIZE"

  # Upload to Azure Blob Storage
  echo "Uploading to Azure..."
  az storage blob upload \
    --account-name "$STORAGE_ACCOUNT" \
    --container-name "$CONTAINER" \
    --name "manual/${DB}/${DB}_${BACKUP_DATE}.dump" \
    --file "$BACKUP_FILE" \
    --auth-mode login

  az storage blob upload \
    --account-name "$STORAGE_ACCOUNT" \
    --container-name "$CONTAINER" \
    --name "manual/${DB}/${DB}_${BACKUP_DATE}.sha256" \
    --file "$CHECKSUM_FILE" \
    --auth-mode login

  # Cleanup local files
  rm -f "$BACKUP_FILE" "$CHECKSUM_FILE"

  echo "Completed: $DB"
done

echo ""
echo "=========================================="
echo "All backups completed at $(date)"
echo "=========================================="
```

#### Kubernetes CronJob for Automated Backups

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: database-backup
  namespace: rideflow
spec:
  schedule: "0 3 * * *"  # Daily at 3 AM UTC
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 7
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      activeDeadlineSeconds: 7200  # 2 hour timeout
      template:
        spec:
          serviceAccountName: backup-operator
          containers:
          - name: backup
            image: rideflowacr.azurecr.io/db-backup:latest
            env:
            - name: DB_HOST
              valueFrom:
                secretKeyRef:
                  name: db-credentials
                  key: host
            - name: DB_USER
              valueFrom:
                secretKeyRef:
                  name: db-credentials
                  key: username
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-credentials
                  key: password
            - name: AZURE_STORAGE_CONNECTION_STRING
              valueFrom:
                secretKeyRef:
                  name: storage-credentials
                  key: connection-string
            command: ["/scripts/backup-all-databases.sh"]
            resources:
              requests:
                memory: "512Mi"
                cpu: "250m"
              limits:
                memory: "2Gi"
                cpu: "1000m"
          restartPolicy: OnFailure
```

### Backup Verification

```bash
# List recent backups
az storage blob list \
  --account-name rideflowbackups \
  --container-name database-backups \
  --prefix "manual/rideflow_core/" \
  --query "sort_by([].{name:name, created:properties.creationTime, size:properties.contentLength}, &created)[-5:]" \
  -o table

# Verify backup integrity
BACKUP_FILE="rideflow_core_20241229_030000.dump"

# Download backup
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/$BACKUP_FILE" \
  --file "/tmp/$BACKUP_FILE"

# Download checksum
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/${BACKUP_FILE%.dump}.sha256" \
  --file "/tmp/${BACKUP_FILE}.sha256"

# Verify checksum
cd /tmp && sha256sum -c "${BACKUP_FILE}.sha256"

# Verify backup is readable
pg_restore --list "/tmp/$BACKUP_FILE" > /dev/null && echo "Backup is valid"
```

---

## Restore Procedures

### Point-in-Time Recovery (PITR)

**Use Cases**:
- Accidental data deletion
- Corruption recovery
- Rollback after failed migration

**Step 1: Identify Recovery Point**
```bash
# Check earliest available restore point
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "backup.earliestRestoreDate"

# Determine target time (before the incident)
# Example: Incident at 2024-12-29 14:30 UTC
RECOVERY_TIME="2024-12-29T14:25:00Z"
```

**Step 2: Create Restored Server**
```bash
# Create new server from point-in-time
az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-restored \
  --source-server rideflow-db-prod \
  --restore-time "$RECOVERY_TIME"

# Monitor progress (takes 15-60 minutes)
watch -n 30 "az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-restored \
  --query state -o tsv"
```

**Step 3: Verify Restored Data**
```bash
# Connect to restored server
PGPASSWORD="$DB_PASSWORD" psql \
  "host=rideflow-db-prod-restored.postgres.database.azure.com \
   user=rideflow_admin \
   dbname=rideflow_core \
   sslmode=require"

# Verify data
SELECT COUNT(*) FROM users;
SELECT COUNT(*) FROM rides WHERE created_at < '2024-12-29 14:25:00';
SELECT MAX(created_at) FROM rides;  -- Should be before incident
```

**Step 4: Extract and Apply Data**
```bash
# Export specific data from restored server
pg_dump \
  -h rideflow-db-prod-restored.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -t users \
  --data-only \
  -f recovered_users.sql

# Review before applying
head -50 recovered_users.sql

# Apply to production (CAREFUL!)
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -f recovered_users.sql
```

**Step 5: Cleanup**
```bash
# Delete restored server (saves costs)
az postgres flexible-server delete \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-restored \
  --yes
```

### Full Database Restore from Dump

```bash
# Download backup from Azure
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/rideflow_core_20241229_030000.dump" \
  --file /tmp/rideflow_core.dump

# Verify checksum
sha256sum -c /tmp/rideflow_core.dump.sha256

# Option 1: Restore to new database
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -c "CREATE DATABASE rideflow_core_restored;"

pg_restore \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core_restored \
  -j 4 \
  -v \
  --no-owner \
  --no-privileges \
  /tmp/rideflow_core.dump

# Option 2: Restore to existing database (DESTRUCTIVE)
# First, drop and recreate (during maintenance window only)
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -c "DROP DATABASE rideflow_core;"

PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -c "CREATE DATABASE rideflow_core;"

pg_restore \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -j 4 \
  -v \
  --no-owner \
  /tmp/rideflow_core.dump
```

### Table-Level Recovery

```bash
# Create PITR server
az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-pitr-temp \
  --source-server rideflow-db-prod \
  --restore-time "2024-12-29T14:25:00Z"

# Wait for ready state
# Then export specific table
pg_dump \
  -h rideflow-db-pitr-temp.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -t rides \
  --data-only \
  -f recovered_rides.sql

# Review carefully
head -100 recovered_rides.sql
wc -l recovered_rides.sql

# Apply to production
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -f recovered_rides.sql

# Cleanup
az postgres flexible-server delete \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-pitr-temp \
  --yes
```

---

## Migration Procedures

### Schema Migration Workflow

**Pre-Migration Checklist**:
- [ ] Migration tested in staging environment
- [ ] Rollback script prepared and tested
- [ ] Backup taken before migration
- [ ] Maintenance window scheduled
- [ ] Stakeholders notified
- [ ] Monitoring dashboards ready

### Running Migrations

```bash
# Using Prisma (from application pod)
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate deploy

# Or run migration job
kubectl apply -f - <<EOF
apiVersion: batch/v1
kind: Job
metadata:
  name: db-migration-$(date +%Y%m%d%H%M%S)
  namespace: rideflow
spec:
  template:
    spec:
      containers:
      - name: migrate
        image: rideflowacr.azurecr.io/api-gateway:latest
        command: ["npx", "prisma", "migrate", "deploy"]
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: db-credentials
              key: connection-string
      restartPolicy: Never
  backoffLimit: 1
EOF

# Monitor migration
kubectl logs -n rideflow -l job-name=db-migration-* -f
```

### Rollback Migrations

```bash
# Check current migration status
kubectl exec -n rideflow deploy/api-gateway -- npx prisma migrate status

# Mark migration as rolled back
kubectl exec -n rideflow deploy/api-gateway -- \
  npx prisma migrate resolve --rolled-back <migration-name>

# Apply down migration manually
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -f migrations/<migration>/down.sql
```

### Large Table Migration (Zero Downtime)

```sql
-- Example: Adding column to large table without locking

-- Step 1: Add column with NULL allowed
ALTER TABLE rides ADD COLUMN new_status VARCHAR(50);

-- Step 2: Backfill in batches
DO $$
DECLARE
  batch_size INT := 10000;
  total_updated INT := 0;
  rows_updated INT;
BEGIN
  LOOP
    UPDATE rides
    SET new_status = status
    WHERE id IN (
      SELECT id FROM rides
      WHERE new_status IS NULL
      LIMIT batch_size
    );

    GET DIAGNOSTICS rows_updated = ROW_COUNT;
    total_updated := total_updated + rows_updated;

    RAISE NOTICE 'Updated % rows (total: %)', rows_updated, total_updated;

    EXIT WHEN rows_updated = 0;

    -- Brief pause to reduce load
    PERFORM pg_sleep(0.5);
  END LOOP;
END $$;

-- Step 3: Add constraints after backfill
ALTER TABLE rides ALTER COLUMN new_status SET NOT NULL;
ALTER TABLE rides ADD CONSTRAINT chk_new_status CHECK (new_status IN ('pending', 'active', 'completed', 'cancelled'));

-- Step 4: Create index concurrently
CREATE INDEX CONCURRENTLY idx_rides_new_status ON rides(new_status);
```

---

## Performance Troubleshooting

### Identifying Slow Queries

```sql
-- Find long-running queries
SELECT
  pid,
  now() - query_start AS duration,
  state,
  query
FROM pg_stat_activity
WHERE state != 'idle'
  AND now() - query_start > interval '30 seconds'
ORDER BY duration DESC;

-- Find queries waiting on locks
SELECT
  blocked.pid AS blocked_pid,
  blocked.query AS blocked_query,
  blocking.pid AS blocking_pid,
  blocking.query AS blocking_query
FROM pg_stat_activity blocked
JOIN pg_stat_activity blocking ON blocking.pid = ANY(pg_blocking_pids(blocked.pid))
WHERE blocked.pid != blocking.pid;

-- Query statistics (requires pg_stat_statements extension)
SELECT
  query,
  calls,
  total_exec_time / 1000 AS total_seconds,
  mean_exec_time AS avg_ms,
  rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

### Analyzing Query Plans

```sql
-- Explain analyze for slow query
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT r.*, u.name as user_name, d.name as driver_name
FROM rides r
JOIN users u ON r.user_id = u.id
LEFT JOIN drivers d ON r.driver_id = d.id
WHERE r.created_at > now() - interval '7 days'
ORDER BY r.created_at DESC
LIMIT 100;

-- Look for:
-- - Sequential scans on large tables (need index)
-- - High "actual rows" vs "estimated rows" (need ANALYZE)
-- - Nested loops with high row counts
-- - Sort operations on disk
```

### Index Analysis

```sql
-- Find missing indexes (high seq scans)
SELECT
  schemaname,
  relname,
  seq_scan,
  seq_tup_read,
  idx_scan,
  CASE WHEN seq_scan > 0 THEN seq_tup_read / seq_scan ELSE 0 END AS avg_seq_tup_read
FROM pg_stat_user_tables
WHERE seq_scan > 100
  AND (seq_tup_read / GREATEST(seq_scan, 1)) > 10000
ORDER BY seq_tup_read DESC
LIMIT 20;

-- Find unused indexes
SELECT
  schemaname,
  relname AS table_name,
  indexrelname AS index_name,
  idx_scan AS scans,
  pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
WHERE idx_scan = 0
  AND indexrelname NOT LIKE '%_pkey'
ORDER BY pg_relation_size(indexrelid) DESC
LIMIT 20;

-- Check index bloat
SELECT
  current_database(),
  schemaname,
  tablename,
  indexname,
  pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_stat_user_indexes
WHERE pg_relation_size(indexrelid) > 100000000  -- > 100MB
ORDER BY pg_relation_size(indexrelid) DESC;
```

### Connection Monitoring

```sql
-- Current connections by state
SELECT
  state,
  COUNT(*) AS connections,
  MAX(now() - state_change) AS max_duration
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY state;

-- Connections by application
SELECT
  application_name,
  COUNT(*) AS connections,
  SUM(CASE WHEN state = 'active' THEN 1 ELSE 0 END) AS active,
  SUM(CASE WHEN state = 'idle' THEN 1 ELSE 0 END) AS idle
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY application_name
ORDER BY connections DESC;

-- Kill long-running idle connections
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state = 'idle'
  AND now() - state_change > interval '30 minutes';
```

### Terminate Runaway Queries

```sql
-- Kill specific query
SELECT pg_terminate_backend(<pid>);

-- Kill all queries running longer than 10 minutes
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state = 'active'
  AND now() - query_start > interval '10 minutes'
  AND pid != pg_backend_pid();
```

---

## Connection Pooling Configuration

### PgBouncer Setup

```yaml
# pgbouncer-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: pgbouncer-config
  namespace: rideflow
data:
  pgbouncer.ini: |
    [databases]
    rideflow_core = host=rideflow-db-prod.postgres.database.azure.com port=5432 dbname=rideflow_core
    rideflow_analytics = host=rideflow-db-prod.postgres.database.azure.com port=5432 dbname=rideflow_analytics
    rideflow_auth = host=rideflow-db-prod.postgres.database.azure.com port=5432 dbname=rideflow_auth

    [pgbouncer]
    listen_addr = 0.0.0.0
    listen_port = 5432
    auth_type = scram-sha-256
    auth_file = /etc/pgbouncer/userlist.txt

    # Pool settings
    pool_mode = transaction
    max_client_conn = 2000
    default_pool_size = 50
    min_pool_size = 10
    reserve_pool_size = 10
    reserve_pool_timeout = 3

    # Timeouts
    server_connect_timeout = 15
    server_idle_timeout = 600
    server_lifetime = 3600
    client_idle_timeout = 0
    client_login_timeout = 60
    query_timeout = 300

    # Logging
    log_connections = 1
    log_disconnections = 1
    log_pooler_errors = 1
    stats_period = 60
```

### PgBouncer Operations

```bash
# Connect to PgBouncer admin console
kubectl exec -n rideflow deploy/pgbouncer -- \
  psql -p 6432 -U pgbouncer pgbouncer

# Admin commands inside console:
SHOW POOLS;
SHOW CLIENTS;
SHOW SERVERS;
SHOW STATS;
SHOW DATABASES;

# Reload configuration
RELOAD;

# Pause/Resume database (for maintenance)
PAUSE rideflow_core;
RESUME rideflow_core;
```

### Scaling PgBouncer

```bash
# Scale PgBouncer pods
kubectl scale deployment pgbouncer -n rideflow --replicas=5

# Update pool size (edit configmap and restart)
kubectl edit configmap pgbouncer-config -n rideflow
kubectl rollout restart deployment pgbouncer -n rideflow

# Monitor connections
kubectl exec -n rideflow deploy/pgbouncer -- \
  psql -p 6432 -U pgbouncer pgbouncer -c "SHOW POOLS;"
```

---

## Maintenance Operations

### VACUUM and ANALYZE

```sql
-- Check tables needing vacuum
SELECT
  schemaname,
  relname,
  n_live_tup,
  n_dead_tup,
  ROUND(n_dead_tup * 100.0 / NULLIF(n_live_tup + n_dead_tup, 0), 2) AS dead_pct,
  last_vacuum,
  last_autovacuum,
  last_analyze
FROM pg_stat_user_tables
WHERE n_dead_tup > 10000
ORDER BY n_dead_tup DESC;

-- Manual vacuum for specific table
VACUUM (VERBOSE) rides;

-- Vacuum with analysis
VACUUM (VERBOSE, ANALYZE) rides;

-- Update statistics only
ANALYZE rides;
ANALYZE users;
ANALYZE payments;
```

### Reindex Operations

```sql
-- Reindex specific index (non-blocking)
REINDEX INDEX CONCURRENTLY idx_rides_created_at;

-- Reindex entire table (non-blocking)
REINDEX TABLE CONCURRENTLY rides;

-- Check index health
SELECT
  indexrelid::regclass AS index,
  indisvalid,
  indisready,
  indislive
FROM pg_index
WHERE NOT indisvalid;
```

### Table Bloat Management

```sql
-- Check table bloat
SELECT
  schemaname,
  relname,
  n_live_tup,
  n_dead_tup,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
WHERE n_dead_tup > n_live_tup * 0.2  -- More than 20% dead tuples
ORDER BY n_dead_tup DESC;

-- Reclaim space (requires brief lock)
VACUUM FULL rides;  -- Use with caution in production

-- Alternative: Use pg_repack (no lock)
-- pg_repack -d rideflow_core -t rides
```

### Connection Cleanup

```bash
# Kill idle connections older than 30 minutes
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "
  SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity
  WHERE state = 'idle'
    AND now() - state_change > interval '30 minutes'
    AND pid != pg_backend_pid();"

# Kill all connections to specific database (for maintenance)
kubectl exec -n rideflow deploy/postgres-proxy -- psql -c "
  SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity
  WHERE datname = 'rideflow_core'
    AND pid != pg_backend_pid();"
```

---

## Emergency Contacts

| Team | Email | Phone | Slack |
|------|-------|-------|-------|
| Primary On-Call | oncall@rideflow.io | +1-888-743-3356 | #oncall |
| Database Team | dba@rideflow.io | - | #platform-alerts |
| Platform Team | platform@rideflow.io | - | #platform-alerts |
| NOC | noc@rideflow.io | +1-888-743-3357 | #oncall |
| Engineering Leads | engineering-leads@rideflow.io | - | #oncall |

**Escalation Path for Database Issues:**
1. Primary On-Call (0-10 min): oncall@rideflow.io
2. Database Team (10-20 min): dba@rideflow.io
3. Engineering Leads (20-30 min): engineering-leads@rideflow.io
4. VP Engineering (30+ min): vp-engineering@rideflow.io

---

## Quick Reference

### Common Commands

```bash
# Connect to database
PGPASSWORD="$DB_PASSWORD" psql \
  "host=rideflow-db-prod.postgres.database.azure.com \
   user=rideflow_admin \
   dbname=rideflow_core \
   sslmode=require"

# Check database size
psql -c "SELECT pg_size_pretty(pg_database_size('rideflow_core'));"

# Check table sizes
psql -c "SELECT relname, pg_size_pretty(pg_total_relation_size(relid))
         FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 10;"

# Check replication lag
az postgres flexible-server replica list \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod

# Database metrics
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod-rg/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod \
  --metric "cpu_percent,memory_percent,storage_percent,connections_active" \
  --interval PT5M
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
| 2.0 | 2024-12-29 | Platform Team | Comprehensive update with detailed procedures |
| 2.1 | 2025-01-04 | Platform Team | Added Credential Access Procedures section (AWS Secrets Manager, K8s secrets, rotation) |
