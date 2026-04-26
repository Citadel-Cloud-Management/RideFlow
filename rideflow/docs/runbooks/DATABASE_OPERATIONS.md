# Database Operations Runbook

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
2. [Backup Procedures](#backup-procedures)
3. [Point-in-Time Recovery](#point-in-time-recovery)
4. [Cross-Region Replication](#cross-region-replication)
5. [Restore Testing Procedures](#restore-testing-procedures)
6. [Data Verification](#data-verification)
7. [Maintenance Operations](#maintenance-operations)
8. [Emergency Procedures](#emergency-procedures)

---

## Overview

This runbook covers database backup, restore, and maintenance operations for the RideFlow platform. Our primary database is PostgreSQL running on Azure Database for PostgreSQL Flexible Server.

### Database Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    PRIMARY REGION (East US)                 │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │           PostgreSQL Primary Server                  │   │
│  │           rideflow-db-prod                          │   │
│  │           ┌─────────────────────────────────────┐   │   │
│  │           │  Databases:                         │   │   │
│  │           │  - rideflow_core                    │   │   │
│  │           │  - rideflow_analytics               │   │   │
│  │           │  - rideflow_auth                    │   │   │
│  │           └─────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                 │
│                    Replication                              │
│                           │                                 │
│  ┌─────────────────────────────────────────────────────┐   │
│  │           Read Replica (Same Region)                │   │
│  │           rideflow-db-prod-replica                  │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
                           │
                    Geo-Replication
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                    DR REGION (West US 2)                    │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────┐   │
│  │           Geo-Replica Server                        │   │
│  │           rideflow-db-dr                            │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Key Databases

| Database | Purpose | Size (Est.) | RPO | RTO |
|----------|---------|-------------|-----|-----|
| rideflow_core | Rides, Users, Drivers | 500 GB | 1 hour | 4 hours |
| rideflow_analytics | Analytics, Reports | 1 TB | 24 hours | 8 hours |
| rideflow_auth | Authentication, Sessions | 50 GB | 15 min | 1 hour |

---

## Backup Procedures

### Automated Backup Configuration

Azure Database for PostgreSQL Flexible Server provides automated backups:

| Setting | Value |
|---------|-------|
| Backup Retention | 35 days |
| Backup Window | 2:00 AM - 4:00 AM UTC |
| Backup Redundancy | Geo-redundant |
| Backup Frequency | Daily full + continuous WAL |

**Verify Backup Configuration**:
```bash
# Check backup configuration
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "{
    backupRetentionDays: backup.backupRetentionDays,
    geoRedundantBackup: backup.geoRedundantBackup,
    earliestRestoreDate: backup.earliestRestoreDate
  }"
```

### Manual Backup Procedures

#### Full Database Dump

**When to Use**:
- Before major migrations
- Creating test/staging environments
- Long-term archival beyond 35 days

**Procedure**:
```bash
# 1. Create backup pod with pg_dump
kubectl run db-backup \
  --image=postgres:15 \
  --rm -it \
  --restart=Never \
  --namespace=production \
  --env="PGPASSWORD=$(kubectl get secret db-credentials -n production -o jsonpath='{.data.password}' | base64 -d)" \
  -- bash

# 2. Inside the pod, run pg_dump
pg_dump \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -F c \
  -f /tmp/rideflow_core_$(date +%Y%m%d_%H%M%S).dump

# 3. Upload to Azure Blob Storage
az storage blob upload \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core_$(date +%Y%m%d_%H%M%S).dump" \
  --file /tmp/rideflow_core_*.dump
```

#### Automated Manual Backup Script

```bash
#!/bin/bash
# backup-database.sh
# Run via CronJob or manually

set -e

BACKUP_DATE=$(date +%Y%m%d_%H%M%S)
DATABASES=("rideflow_core" "rideflow_analytics" "rideflow_auth")
STORAGE_ACCOUNT="rideflowbackups"
CONTAINER="database-backups"

for DB in "${DATABASES[@]}"; do
  echo "Backing up $DB..."

  BACKUP_FILE="/tmp/${DB}_${BACKUP_DATE}.dump"

  # Create backup
  PGPASSWORD="$DB_PASSWORD" pg_dump \
    -h "$DB_HOST" \
    -U "$DB_USER" \
    -d "$DB" \
    -F c \
    -Z 9 \
    -f "$BACKUP_FILE"

  # Calculate checksum
  sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"

  # Upload to Azure
  az storage blob upload \
    --account-name "$STORAGE_ACCOUNT" \
    --container-name "$CONTAINER" \
    --name "manual/${DB}/${DB}_${BACKUP_DATE}.dump" \
    --file "$BACKUP_FILE"

  az storage blob upload \
    --account-name "$STORAGE_ACCOUNT" \
    --container-name "$CONTAINER" \
    --name "manual/${DB}/${DB}_${BACKUP_DATE}.dump.sha256" \
    --file "${BACKUP_FILE}.sha256"

  # Cleanup
  rm -f "$BACKUP_FILE" "${BACKUP_FILE}.sha256"

  echo "Backup of $DB completed."
done

echo "All backups completed successfully."
```

#### Kubernetes CronJob for Backups

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: database-backup
  namespace: production
spec:
  schedule: "0 3 * * *"  # Daily at 3 AM
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 7
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      template:
        spec:
          containers:
          - name: backup
            image: rideflow/db-backup:latest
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
            command: ["/scripts/backup-database.sh"]
          restartPolicy: OnFailure
```

### Backup Verification

**Daily Automated Check**:
```bash
# Verify latest backup exists
LATEST_BACKUP=$(az storage blob list \
  --account-name rideflowbackups \
  --container-name database-backups \
  --prefix "manual/rideflow_core/" \
  --query "sort_by([].{name:name, created:properties.creationTime}, &created)[-1].name" \
  -o tsv)

echo "Latest backup: $LATEST_BACKUP"

# Check backup age
BACKUP_DATE=$(echo "$LATEST_BACKUP" | grep -oP '\d{8}_\d{6}')
BACKUP_TIMESTAMP=$(date -d "${BACKUP_DATE:0:8} ${BACKUP_DATE:9:2}:${BACKUP_DATE:11:2}:${BACKUP_DATE:13:2}" +%s)
CURRENT_TIMESTAMP=$(date +%s)
AGE_HOURS=$(( (CURRENT_TIMESTAMP - BACKUP_TIMESTAMP) / 3600 ))

if [ $AGE_HOURS -gt 25 ]; then
  echo "WARNING: Latest backup is $AGE_HOURS hours old!"
  # Send alert
fi
```

---

## Point-in-Time Recovery

### Understanding PITR

Azure Database for PostgreSQL Flexible Server supports Point-in-Time Recovery (PITR) using continuous WAL archiving.

| Parameter | Value |
|-----------|-------|
| Earliest Restore Point | Backup retention start |
| Latest Restore Point | ~5 minutes from now |
| Granularity | Any point in time |
| Recovery Method | New server creation |

### PITR Procedure

**Scenario**: Recover data to a specific point in time (e.g., before accidental deletion)

**Step 1: Identify Recovery Point**
```bash
# Determine the exact time before the incident
# Example: Data was deleted at 2024-12-28 14:30:00 UTC
# Recovery target: 2024-12-28 14:25:00 UTC

RECOVERY_TIME="2024-12-28T14:25:00Z"
```

**Step 2: Verify Recovery Point is Available**
```bash
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "backup.earliestRestoreDate"

# Ensure RECOVERY_TIME is after earliestRestoreDate
```

**Step 3: Create Restored Server**
```bash
# Create new server from point-in-time
az postgres flexible-server restore \
  --resource-group rideflow-prod \
  --name rideflow-db-prod-restored \
  --source-server rideflow-db-prod \
  --restore-time "$RECOVERY_TIME"

# Monitor restoration progress
az postgres flexible-server show \
  --resource-group rideflow-prod \
  --name rideflow-db-prod-restored \
  --query "state"
```

**Step 4: Verify Restored Data**
```bash
# Connect to restored server
psql "host=rideflow-db-prod-restored.postgres.database.azure.com \
      user=rideflow_admin \
      dbname=rideflow_core \
      sslmode=require"

# Verify data integrity
SELECT COUNT(*) FROM rides WHERE created_at < '2024-12-28 14:25:00';
SELECT COUNT(*) FROM users;
```

**Step 5: Extract Required Data**
```bash
# Export specific data from restored server
pg_dump \
  -h rideflow-db-prod-restored.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -t affected_table \
  -F p \
  > recovered_data.sql

# Import into production
psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -f recovered_data.sql
```

**Step 6: Cleanup**
```bash
# Delete restored server when done
az postgres flexible-server delete \
  --resource-group rideflow-prod \
  --name rideflow-db-prod-restored \
  --yes
```

### Recovery Decision Matrix

| Scenario | Recovery Method | Estimated Time |
|----------|----------------|----------------|
| Single row deleted | PITR + selective restore | 30-60 minutes |
| Table truncated | PITR + table export | 1-2 hours |
| Database corruption | Full PITR restore | 2-4 hours |
| Complete server failure | Geo-restore | 4-8 hours |

---

## Cross-Region Replication

### Geo-Replication Setup

**Create Geo-Replica**:
```bash
# Create read replica in DR region
az postgres flexible-server replica create \
  --resource-group rideflow-dr \
  --source-server /subscriptions/<sub-id>/resourceGroups/rideflow-prod/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod \
  --replica-name rideflow-db-dr \
  --location westus2 \
  --sku-name GP_Standard_D4s_v3 \
  --storage-size 512
```

### Monitoring Replication

**Check Replication Status**:
```bash
# Check replica lag
az postgres flexible-server replica list \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --query "[].{name:name, state:state, replicationRole:replicationRole}"

# Query replication metrics
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-dr/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --metric "physical_replication_delay_in_seconds" \
  --interval PT1M
```

**Replication Lag Alerting**:
```bash
# Create alert for replication lag > 60 seconds
az monitor metrics alert create \
  --name "PostgreSQL-Replication-Lag" \
  --resource-group rideflow-dr \
  --scopes /subscriptions/<sub-id>/resourceGroups/rideflow-dr/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-dr \
  --condition "avg physical_replication_delay_in_seconds > 60" \
  --action-group rideflow-critical-alerts \
  --description "PostgreSQL geo-replica lag exceeds 60 seconds"
```

### Promoting Replica to Primary

**Planned Promotion (Maintenance)**:
```bash
# 1. Stop writes to primary (application level)
kubectl scale deployment --all -n production --replicas=0

# 2. Wait for replication to catch up
# Monitor: physical_replication_delay_in_seconds = 0

# 3. Promote replica
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr \
  --name rideflow-db-dr

# 4. Update application connection strings
kubectl set env deployment --all -n production \
  DB_HOST=rideflow-db-dr.postgres.database.azure.com

# 5. Restart applications
kubectl scale deployment --all -n production --replicas=<original-count>
```

**Emergency Promotion (Failover)**:
```bash
# 1. Assess primary status (may be unavailable)

# 2. Force promote replica (may lose recent transactions)
az postgres flexible-server replica stop-replication \
  --resource-group rideflow-dr \
  --name rideflow-db-dr

# 3. Update DNS or connection strings
# See Disaster Recovery runbook for full procedure
```

---

## Restore Testing Procedures

### Monthly Restore Test

**Schedule**: First Saturday of each month at 2:00 AM UTC

**Procedure**:
```bash
#!/bin/bash
# restore-test.sh

set -e

TEST_DATE=$(date +%Y%m%d)
RESTORE_SERVER="rideflow-db-restore-test-${TEST_DATE}"
REPORT_FILE="/tmp/restore-test-report-${TEST_DATE}.txt"

echo "=== Database Restore Test Report ===" > "$REPORT_FILE"
echo "Date: $(date)" >> "$REPORT_FILE"
echo "" >> "$REPORT_FILE"

# 1. Record start time
START_TIME=$(date +%s)
echo "Start time: $(date)" >> "$REPORT_FILE"

# 2. Get latest backup timestamp
RESTORE_TIME=$(date -u -d "1 hour ago" +"%Y-%m-%dT%H:%M:%SZ")
echo "Restoring to: $RESTORE_TIME" >> "$REPORT_FILE"

# 3. Perform PITR restore
echo "Creating restored server..."
az postgres flexible-server restore \
  --resource-group rideflow-test \
  --name "$RESTORE_SERVER" \
  --source-server rideflow-db-prod \
  --restore-time "$RESTORE_TIME" \
  --location eastus

# 4. Wait for server to be ready
echo "Waiting for server to be ready..."
while true; do
  STATE=$(az postgres flexible-server show \
    --resource-group rideflow-test \
    --name "$RESTORE_SERVER" \
    --query "state" -o tsv)
  if [ "$STATE" == "Ready" ]; then
    break
  fi
  sleep 30
done

RESTORE_END_TIME=$(date +%s)
RESTORE_DURATION=$((RESTORE_END_TIME - START_TIME))
echo "Restore completed in: ${RESTORE_DURATION} seconds" >> "$REPORT_FILE"

# 5. Run verification queries
echo "Running verification queries..."

VERIFICATION_QUERIES=(
  "SELECT COUNT(*) as user_count FROM users;"
  "SELECT COUNT(*) as ride_count FROM rides;"
  "SELECT COUNT(*) as driver_count FROM drivers;"
  "SELECT MAX(created_at) as latest_ride FROM rides;"
  "SELECT pg_database_size('rideflow_core');"
)

for query in "${VERIFICATION_QUERIES[@]}"; do
  echo "Query: $query" >> "$REPORT_FILE"
  PGPASSWORD="$DB_PASSWORD" psql \
    -h "${RESTORE_SERVER}.postgres.database.azure.com" \
    -U rideflow_admin \
    -d rideflow_core \
    -c "$query" >> "$REPORT_FILE"
  echo "" >> "$REPORT_FILE"
done

# 6. Verify data integrity
echo "Verifying referential integrity..."
INTEGRITY_CHECK=$(PGPASSWORD="$DB_PASSWORD" psql \
  -h "${RESTORE_SERVER}.postgres.database.azure.com" \
  -U rideflow_admin \
  -d rideflow_core \
  -t -c "
    SELECT COUNT(*) FROM rides r
    LEFT JOIN users u ON r.user_id = u.id
    WHERE u.id IS NULL;
  ")

if [ "$INTEGRITY_CHECK" -eq 0 ]; then
  echo "Referential integrity: PASSED" >> "$REPORT_FILE"
else
  echo "Referential integrity: FAILED ($INTEGRITY_CHECK orphaned records)" >> "$REPORT_FILE"
fi

# 7. Calculate total test time
END_TIME=$(date +%s)
TOTAL_DURATION=$((END_TIME - START_TIME))
echo "" >> "$REPORT_FILE"
echo "Total test duration: ${TOTAL_DURATION} seconds" >> "$REPORT_FILE"
echo "Test completed: $(date)" >> "$REPORT_FILE"

# 8. Cleanup
echo "Cleaning up test server..."
az postgres flexible-server delete \
  --resource-group rideflow-test \
  --name "$RESTORE_SERVER" \
  --yes

# 9. Send report
cat "$REPORT_FILE"
# Upload to blob storage or send via email

echo "Restore test completed successfully."
```

### Restore Test Checklist

- [ ] PITR restore completes within RTO target
- [ ] All databases are accessible
- [ ] Row counts match expected values (within 1 hour of data)
- [ ] Referential integrity is maintained
- [ ] Application can connect to restored database
- [ ] Critical queries return expected results
- [ ] Test server cleaned up

### Annual DR Test

**Schedule**: Annually, during planned maintenance window

**Scope**:
1. Full PITR restore to new server
2. Application connectivity test
3. Performance benchmark comparison
4. Geo-replica failover test
5. Restore from archived backup (beyond 35 days)

---

## Data Verification

### Integrity Checks

**Run Weekly**:
```sql
-- Check for orphaned records
SELECT 'rides without users' as check_name, COUNT(*)
FROM rides r
LEFT JOIN users u ON r.user_id = u.id
WHERE u.id IS NULL

UNION ALL

SELECT 'payments without rides', COUNT(*)
FROM payments p
LEFT JOIN rides r ON p.ride_id = r.id
WHERE r.id IS NULL

UNION ALL

SELECT 'drivers without users', COUNT(*)
FROM drivers d
LEFT JOIN users u ON d.user_id = u.id
WHERE u.id IS NULL;

-- Check for data anomalies
SELECT 'rides with future dates', COUNT(*)
FROM rides
WHERE created_at > NOW()

UNION ALL

SELECT 'negative payment amounts', COUNT(*)
FROM payments
WHERE amount < 0

UNION ALL

SELECT 'rides with no driver assigned completed', COUNT(*)
FROM rides
WHERE status = 'completed' AND driver_id IS NULL;
```

### Consistency Verification

**Compare Production and Replica**:
```bash
#!/bin/bash
# verify-replica-consistency.sh

PRIMARY_HOST="rideflow-db-prod.postgres.database.azure.com"
REPLICA_HOST="rideflow-db-prod-replica.postgres.database.azure.com"

TABLES=("users" "rides" "drivers" "payments")

echo "Verifying replica consistency..."

for table in "${TABLES[@]}"; do
  PRIMARY_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$PRIMARY_HOST" -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM $table")
  REPLICA_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$REPLICA_HOST" -U rideflow_admin -d rideflow_core -t -c "SELECT COUNT(*) FROM $table")

  PRIMARY_COUNT=$(echo "$PRIMARY_COUNT" | tr -d ' ')
  REPLICA_COUNT=$(echo "$REPLICA_COUNT" | tr -d ' ')

  if [ "$PRIMARY_COUNT" -eq "$REPLICA_COUNT" ]; then
    echo "✓ $table: Primary=$PRIMARY_COUNT, Replica=$REPLICA_COUNT (match)"
  else
    DIFF=$((PRIMARY_COUNT - REPLICA_COUNT))
    echo "✗ $table: Primary=$PRIMARY_COUNT, Replica=$REPLICA_COUNT (diff: $DIFF)"
  fi
done
```

### Backup Verification

**Verify Backup Integrity**:
```bash
# Download and verify backup
BACKUP_FILE="rideflow_core_20241228_030000.dump"

# Download from storage
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/$BACKUP_FILE" \
  --file "/tmp/$BACKUP_FILE"

# Download checksum
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/${BACKUP_FILE}.sha256" \
  --file "/tmp/${BACKUP_FILE}.sha256"

# Verify checksum
cd /tmp
sha256sum -c "${BACKUP_FILE}.sha256"

# Verify backup is readable
pg_restore --list "/tmp/$BACKUP_FILE" > /dev/null

echo "Backup verification successful"
```

---

## Maintenance Operations

### Vacuum and Analyze

**Automated Configuration**:
```sql
-- View autovacuum settings
SELECT name, setting, unit, short_desc
FROM pg_settings
WHERE name LIKE '%autovacuum%'
ORDER BY name;

-- Recommended settings (update via Azure portal or CLI)
-- autovacuum_vacuum_scale_factor = 0.1
-- autovacuum_analyze_scale_factor = 0.05
-- autovacuum_vacuum_cost_limit = 2000
```

**Manual Vacuum for Large Tables**:
```sql
-- Check tables needing vacuum
SELECT
  schemaname,
  relname,
  n_dead_tup,
  n_live_tup,
  round(n_dead_tup * 100.0 / nullif(n_live_tup, 0), 2) as dead_ratio,
  last_vacuum,
  last_autovacuum
FROM pg_stat_user_tables
WHERE n_dead_tup > 10000
ORDER BY n_dead_tup DESC;

-- Manual vacuum for specific table (run during low traffic)
VACUUM (VERBOSE, ANALYZE) rides;
```

### Index Maintenance

**Identify Unused Indexes**:
```sql
SELECT
  schemaname,
  relname as table_name,
  indexrelname as index_name,
  idx_scan as index_scans,
  pg_size_pretty(pg_relation_size(indexrelid)) as index_size
FROM pg_stat_user_indexes
WHERE idx_scan = 0
  AND indexrelname NOT LIKE '%_pkey'
ORDER BY pg_relation_size(indexrelid) DESC;
```

**Identify Missing Indexes**:
```sql
SELECT
  schemaname,
  relname,
  seq_scan,
  seq_tup_read,
  idx_scan,
  seq_tup_read / seq_scan as avg_seq_tup_read
FROM pg_stat_user_tables
WHERE seq_scan > 100
  AND seq_tup_read / seq_scan > 10000
ORDER BY seq_tup_read DESC
LIMIT 20;
```

**Reindex Bloated Indexes**:
```sql
-- Check index bloat
SELECT
  current_database() as db,
  schemaname,
  tablename,
  indexname,
  pg_size_pretty(pg_relation_size(indexrelid)) as index_size,
  round(100 * pg_relation_size(indexrelid) / pg_table_size(relid)) as index_table_ratio
FROM pg_stat_user_indexes
JOIN pg_index ON indexrelid = pg_index.indexrelid
WHERE pg_relation_size(indexrelid) > 100000000  -- > 100MB
ORDER BY pg_relation_size(indexrelid) DESC;

-- Reindex concurrently (doesn't lock table)
REINDEX INDEX CONCURRENTLY idx_rides_created_at;
```

### Statistics Update

```sql
-- Update statistics for query optimizer
ANALYZE rides;
ANALYZE users;
ANALYZE payments;

-- View table statistics
SELECT
  schemaname,
  relname,
  n_live_tup,
  n_dead_tup,
  last_vacuum,
  last_analyze,
  last_autoanalyze
FROM pg_stat_user_tables
ORDER BY n_live_tup DESC;
```

### Connection Management

**Monitor Connections**:
```sql
-- Current connections by state
SELECT
  state,
  COUNT(*) as connections,
  MAX(now() - state_change) as max_duration
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY state;

-- Long-running queries
SELECT
  pid,
  now() - query_start as duration,
  state,
  query
FROM pg_stat_activity
WHERE state != 'idle'
  AND now() - query_start > interval '5 minutes'
ORDER BY duration DESC;

-- Kill long-running query (if needed)
SELECT pg_terminate_backend(<pid>);
```

---

## Emergency Procedures

### Database Corruption Recovery

**Symptoms**:
- PostgreSQL error logs showing corruption
- Queries returning inconsistent results
- Checksum verification failures

**Immediate Actions**:
```bash
# 1. Stop application writes
kubectl scale deployment --all -n production --replicas=0

# 2. Assess corruption extent
PGPASSWORD="$DB_PASSWORD" psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -c "SELECT datname, checksum_failures FROM pg_stat_database;"

# 3. Create immediate backup of current state (even if corrupted)
pg_dump -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -F c \
  -f emergency_backup_$(date +%Y%m%d_%H%M%S).dump

# 4. Initiate PITR to last known good state
# (Refer to Point-in-Time Recovery section)
```

### Accidental Data Deletion

**Scenario**: Critical data accidentally deleted

**Response Time**: Act within minutes to minimize data loss

```bash
# 1. IMMEDIATELY stop the application that performed the delete
# to prevent further issues

# 2. Identify the exact time of deletion
# Check application logs for the DELETE statement timestamp

# 3. Initiate PITR restore to 1-5 minutes before deletion
# (Refer to Point-in-Time Recovery section)

# 4. Extract deleted data from restored server

# 5. Re-insert data into production
```

### Runaway Query Response

**Symptoms**:
- CPU at 100%
- Connection pool exhausted
- Application timeouts

**Response**:
```sql
-- 1. Identify the problematic query
SELECT
  pid,
  now() - query_start as duration,
  state,
  wait_event_type,
  wait_event,
  query
FROM pg_stat_activity
WHERE state != 'idle'
ORDER BY duration DESC
LIMIT 10;

-- 2. Terminate the query
SELECT pg_terminate_backend(<pid>);

-- 3. If multiple queries, terminate all long-running
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state != 'idle'
  AND now() - query_start > interval '10 minutes';

-- 4. Investigate and add missing indexes or optimize query
```

### Full Disk Recovery

**Symptoms**:
- PostgreSQL refusing writes
- "No space left on device" errors

**Response**:
```bash
# 1. Increase storage (Azure)
az postgres flexible-server update \
  --resource-group rideflow-prod \
  --name rideflow-db-prod \
  --storage-size 1024  # New size in GB

# 2. Clean up old WAL files (if applicable)
# Caution: Only if you have confirmed backups

# 3. Clean up temporary tables
psql -c "DROP TABLE IF EXISTS temp_import_staging;"
psql -c "VACUUM FULL;"  # Caution: Locks tables

# 4. Archive and delete old data
# (Follow data retention policies)
```

---

## Appendix: Quick Reference

### Connection Strings

```bash
# Production Primary
psql "host=rideflow-db-prod.postgres.database.azure.com port=5432 dbname=rideflow_core user=rideflow_admin sslmode=require"

# Production Replica (read-only)
psql "host=rideflow-db-prod-replica.postgres.database.azure.com port=5432 dbname=rideflow_core user=rideflow_admin sslmode=require"

# DR Region
psql "host=rideflow-db-dr.postgres.database.azure.com port=5432 dbname=rideflow_core user=rideflow_admin sslmode=require"
```

### Useful Commands

```bash
# Check database size
az postgres flexible-server db show \
  --resource-group rideflow-prod \
  --server-name rideflow-db-prod \
  --database-name rideflow_core

# Monitor server metrics
az monitor metrics list \
  --resource /subscriptions/<sub-id>/resourceGroups/rideflow-prod/providers/Microsoft.DBforPostgreSQL/flexibleServers/rideflow-db-prod \
  --metric "cpu_percent,memory_percent,storage_percent,connections_failed"
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
