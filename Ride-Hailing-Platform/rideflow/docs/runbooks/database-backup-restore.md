# Database Backup and Restore Runbook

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
2. [Backup Schedules and Retention](#backup-schedules-and-retention)
3. [Point-in-Time Recovery Procedures](#point-in-time-recovery-procedures)
4. [Full Database Restore Steps](#full-database-restore-steps)
5. [Table-Level Recovery](#table-level-recovery)
6. [Testing Backup Integrity](#testing-backup-integrity)
7. [Related Documentation](#related-documentation)

---

## Overview

This runbook covers database backup, restore, and recovery operations for the RideFlow platform. Our primary database is PostgreSQL running on Azure Database for PostgreSQL Flexible Server.

### Database Architecture

```
+----------------------------------------------------------+
|                 PRIMARY REGION (East US)                  |
+----------------------------------------------------------+
|                                                           |
|  +---------------------------------------------------+   |
|  |           PostgreSQL Primary Server                |   |
|  |           rideflow-db-prod                         |   |
|  |   +-------------------------------------------+   |   |
|  |   |  Databases:                               |   |   |
|  |   |  - rideflow_core (users, rides, drivers)  |   |   |
|  |   |  - rideflow_analytics (metrics, reports)  |   |   |
|  |   |  - rideflow_auth (sessions, tokens)       |   |   |
|  |   +-------------------------------------------+   |   |
|  +---------------------------------------------------+   |
|                          |                                |
|                   Replication                             |
|                          |                                |
|  +---------------------------------------------------+   |
|  |           Read Replica (Same Region)               |   |
|  |           rideflow-db-prod-replica                 |   |
|  +---------------------------------------------------+   |
|                                                           |
+----------------------------------------------------------+
                           |
                    Geo-Replication
                           |
                           v
+----------------------------------------------------------+
|                    DR REGION (West US 2)                  |
+----------------------------------------------------------+
|  +---------------------------------------------------+   |
|  |           Geo-Replica Server                       |   |
|  |           rideflow-db-dr                           |   |
|  +---------------------------------------------------+   |
+----------------------------------------------------------+
```

### Key Databases

| Database | Purpose | Size (Est.) | RPO | RTO |
|----------|---------|-------------|-----|-----|
| rideflow_core | Rides, Users, Drivers | 500 GB | 1 hour | 4 hours |
| rideflow_analytics | Analytics, Reports | 1 TB | 24 hours | 8 hours |
| rideflow_auth | Authentication, Sessions | 50 GB | 15 min | 1 hour |

---

## Backup Schedules and Retention

### Automated Backup Configuration (Azure)

| Setting | Value |
|---------|-------|
| Backup Retention | 35 days |
| Backup Window | 2:00 AM - 4:00 AM UTC |
| Backup Redundancy | Geo-redundant (GRS) |
| Backup Frequency | Daily full + continuous WAL |

### Verify Backup Configuration

```bash
# Check current backup configuration
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{
    backupRetentionDays: backup.backupRetentionDays,
    geoRedundantBackup: backup.geoRedundantBackup,
    earliestRestoreDate: backup.earliestRestoreDate
  }"
```

**Expected Output**:
```json
{
  "backupRetentionDays": 35,
  "geoRedundantBackup": "Enabled",
  "earliestRestoreDate": "2024-11-23T02:00:00Z"
}
```

### Manual Backup Procedures

#### Full Database Dump

**When to Use**:
- Before major migrations
- Creating test/staging environments
- Long-term archival beyond 35 days
- Before risky schema changes

**Step 1: Create Backup Pod**
```bash
kubectl run db-backup \
  --image=postgres:15 \
  --rm -it \
  --restart=Never \
  --namespace=rideflow \
  --env="PGPASSWORD=$(kubectl get secret db-credentials -n rideflow -o jsonpath='{.data.password}' | base64 -d)" \
  -- bash
```

**Step 2: Run pg_dump**
```bash
# Inside the pod
pg_dump \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -F c \
  -Z 9 \
  -f /tmp/rideflow_core_$(date +%Y%m%d_%H%M%S).dump
```

**Step 3: Upload to Azure Blob Storage**
```bash
az storage blob upload \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core_$(date +%Y%m%d_%H%M%S).dump" \
  --file /tmp/rideflow_core_*.dump
```

#### Automated Backup Script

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

### Backup Verification (Daily)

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
BACKUP_TIMESTAMP=$(az storage blob show \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "$LATEST_BACKUP" \
  --query "properties.creationTime" -o tsv)

echo "Backup timestamp: $BACKUP_TIMESTAMP"
```

---

## Point-in-Time Recovery Procedures

### Understanding PITR

Azure Database for PostgreSQL Flexible Server supports Point-in-Time Recovery (PITR) using continuous WAL archiving.

| Parameter | Value |
|-----------|-------|
| Earliest Restore Point | Backup retention start (35 days) |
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
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "backup.earliestRestoreDate"

# Ensure RECOVERY_TIME is after earliestRestoreDate
```

**Expected Output**: Date should be before your desired recovery point.

**Step 3: Create Restored Server**
```bash
# Create new server from point-in-time
az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-restored \
  --source-server rideflow-db-prod \
  --restore-time "$RECOVERY_TIME"

# Monitor restoration progress (takes 15-60 minutes depending on size)
watch -n 30 "az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod-restored \
  --query 'state'"
```

**Expected Output**: State changes from "Creating" to "Ready".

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
SELECT MAX(created_at) FROM rides;  -- Should be before incident time
```

**Step 5: Extract Required Data**
```bash
# Export specific tables from restored server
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
# Delete restored server when done (to save costs)
az postgres flexible-server delete \
  --resource-group rideflow-prod-rg \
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

## Full Database Restore Steps

### Restore from Azure Automated Backup

**Step 1: List Available Restore Points**
```bash
az postgres flexible-server show \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-prod \
  --query "{
    earliestRestoreDate: backup.earliestRestoreDate,
    backupRetentionDays: backup.backupRetentionDays
  }"
```

**Step 2: Create New Server from Backup**
```bash
# Restore to latest available point
az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-restored \
  --source-server rideflow-db-prod \
  --restore-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
```

**Step 3: Wait for Restore to Complete**
```bash
# Monitor progress
while true; do
  STATE=$(az postgres flexible-server show \
    --resource-group rideflow-prod-rg \
    --name rideflow-db-restored \
    --query "state" -o tsv)
  echo "Current state: $STATE"
  if [ "$STATE" == "Ready" ]; then
    break
  fi
  sleep 30
done
echo "Restore complete!"
```

**Step 4: Validate Restored Database**
```bash
# Connect and verify
psql "host=rideflow-db-restored.postgres.database.azure.com \
      user=rideflow_admin \
      dbname=rideflow_core \
      sslmode=require" \
  -c "SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM rides;"
```

### Restore from Manual Backup (pg_dump)

**Step 1: Download Backup**
```bash
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/rideflow_core_20241228_030000.dump" \
  --file /tmp/rideflow_core.dump
```

**Step 2: Verify Checksum**
```bash
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/rideflow_core_20241228_030000.dump.sha256" \
  --file /tmp/rideflow_core.dump.sha256

cd /tmp
sha256sum -c rideflow_core.dump.sha256
```

**Expected Output**: `rideflow_core.dump: OK`

**Step 3: Restore Database**
```bash
# Create fresh database if needed
psql -h $DB_HOST -U rideflow_admin -c "CREATE DATABASE rideflow_core_restored;"

# Restore from dump
pg_restore \
  -h $DB_HOST \
  -U rideflow_admin \
  -d rideflow_core_restored \
  -j 4 \
  --no-owner \
  --no-privileges \
  /tmp/rideflow_core.dump
```

**Step 4: Verify Restore**
```bash
psql -h $DB_HOST -U rideflow_admin -d rideflow_core_restored \
  -c "SELECT COUNT(*) as users FROM users; SELECT COUNT(*) as rides FROM rides;"
```

---

## Table-Level Recovery

### Recover Single Table from PITR

**Step 1: Create PITR Server**
```bash
RECOVERY_TIME="2024-12-28T14:25:00Z"

az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-pitr-temp \
  --source-server rideflow-db-prod \
  --restore-time "$RECOVERY_TIME"
```

**Step 2: Export Specific Table**
```bash
# Wait for server to be ready
# Export only the needed table
pg_dump \
  -h rideflow-db-pitr-temp.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -t <table_name> \
  --data-only \
  -F p \
  > recovered_table.sql
```

**Step 3: Review and Import Data**
```bash
# Review the SQL before importing
head -100 recovered_table.sql

# Import to production (careful!)
psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -f recovered_table.sql
```

**Step 4: Cleanup**
```bash
az postgres flexible-server delete \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-pitr-temp \
  --yes
```

### Recover Specific Rows

**Step 1: Create PITR Server**
```bash
az postgres flexible-server restore \
  --resource-group rideflow-prod-rg \
  --name rideflow-db-pitr-temp \
  --source-server rideflow-db-prod \
  --restore-time "2024-12-28T14:25:00Z"
```

**Step 2: Export Specific Rows**
```bash
psql \
  -h rideflow-db-pitr-temp.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -c "COPY (SELECT * FROM users WHERE id IN (123, 456, 789)) TO STDOUT WITH CSV HEADER" \
  > recovered_users.csv
```

**Step 3: Import Rows to Production**
```bash
# Using COPY or INSERT
psql \
  -h rideflow-db-prod.postgres.database.azure.com \
  -U rideflow_admin \
  -d rideflow_core \
  -c "\COPY users FROM 'recovered_users.csv' WITH CSV HEADER"
```

---

## Testing Backup Integrity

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

# 2. Get restore point (1 hour ago)
RESTORE_TIME=$(date -u -d "1 hour ago" +"%Y-%m-%dT%H:%M:%SZ")
echo "Restoring to: $RESTORE_TIME" >> "$REPORT_FILE"

# 3. Perform PITR restore
echo "Creating restored server..."
az postgres flexible-server restore \
  --resource-group rideflow-test-rg \
  --name "$RESTORE_SERVER" \
  --source-server rideflow-db-prod \
  --restore-time "$RESTORE_TIME" \
  --location eastus

# 4. Wait for server to be ready
echo "Waiting for server to be ready..."
while true; do
  STATE=$(az postgres flexible-server show \
    --resource-group rideflow-test-rg \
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
echo "Running verification queries..." >> "$REPORT_FILE"

PGPASSWORD="$DB_PASSWORD" psql \
  -h "${RESTORE_SERVER}.postgres.database.azure.com" \
  -U rideflow_admin \
  -d rideflow_core \
  -c "SELECT 'users' as table_name, COUNT(*) as count FROM users
      UNION ALL
      SELECT 'rides', COUNT(*) FROM rides
      UNION ALL
      SELECT 'drivers', COUNT(*) FROM drivers
      UNION ALL
      SELECT 'payments', COUNT(*) FROM payments;" >> "$REPORT_FILE"

# 6. Verify data integrity
echo "Verifying referential integrity..." >> "$REPORT_FILE"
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
  --resource-group rideflow-test-rg \
  --name "$RESTORE_SERVER" \
  --yes

# 9. Output report
cat "$REPORT_FILE"

echo "Restore test completed successfully."
```

### Restore Test Checklist

- [ ] PITR restore completes within RTO target (4 hours)
- [ ] All databases are accessible
- [ ] Row counts match expected values (within 1 hour of data)
- [ ] Referential integrity is maintained
- [ ] Application can connect to restored database
- [ ] Critical queries return expected results
- [ ] Test server cleaned up after test

### Backup Integrity Verification

```bash
# Verify backup file integrity
BACKUP_FILE="rideflow_core_20241228_030000.dump"

# Download backup and checksum
az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/$BACKUP_FILE" \
  --file "/tmp/$BACKUP_FILE"

az storage blob download \
  --account-name rideflowbackups \
  --container-name database-backups \
  --name "manual/rideflow_core/${BACKUP_FILE}.sha256" \
  --file "/tmp/${BACKUP_FILE}.sha256"

# Verify checksum
cd /tmp
sha256sum -c "${BACKUP_FILE}.sha256"
# Expected: rideflow_core_20241228_030000.dump: OK

# Verify backup is readable
pg_restore --list "/tmp/$BACKUP_FILE" > /dev/null
echo "Backup file is valid and readable"
```

### Weekly Integrity Checks

```sql
-- Run weekly to verify data integrity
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

SELECT 'completed rides without driver', COUNT(*)
FROM rides
WHERE status = 'completed' AND driver_id IS NULL;
```

---

## Troubleshooting

### Restore Takes Too Long

**Check**:
- Server size and tier
- Database size
- Network bandwidth

**Resolution**:
- Use higher tier for restore server
- Consider partial restore if only specific tables needed

### Connection Issues After Restore

**Check**:
```bash
# Verify firewall rules
az postgres flexible-server firewall-rule list \
  --resource-group rideflow-prod-rg \
  --name <restored-server>

# Add firewall rule if needed
az postgres flexible-server firewall-rule create \
  --resource-group rideflow-prod-rg \
  --name <restored-server> \
  --rule-name AllowKubernetes \
  --start-ip-address <ip> \
  --end-ip-address <ip>
```

### Backup File Corrupted

**Resolution**:
1. Try downloading backup again
2. Use Azure PITR instead of manual backup
3. Contact Azure support if automated backups are affected

---

## Related Documentation

- [Disaster Recovery Runbook](./disaster-recovery.md)
- [Database Operations (detailed)](./DATABASE_OPERATIONS.md)
- [Incident Response Runbook](./incident-response.md)
- [Azure PostgreSQL Flexible Server Documentation](https://docs.microsoft.com/azure/postgresql/flexible-server/)

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-28 | Platform Team | Initial version |
