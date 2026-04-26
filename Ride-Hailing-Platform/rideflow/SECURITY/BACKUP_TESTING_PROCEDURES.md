# RideFlow Backup Testing Procedures

**Document Version:** 1.0
**Last Updated:** January 4, 2026
**Document Owner:** DevOps Team Lead
**Classification:** Internal - Operations
**Review Cycle:** Annual

---

## Table of Contents

1. [Purpose and Scope](#1-purpose-and-scope)
2. [Backup Architecture Overview](#2-backup-architecture-overview)
3. [Monthly Backup Validation Schedule](#3-monthly-backup-validation-schedule)
4. [Restoration Test Procedures](#4-restoration-test-procedures)
5. [RTO/RPO Validation Checklist](#5-rtorpo-validation-checklist)
6. [Post-Restore Verification Steps](#6-post-restore-verification-steps)
7. [Reporting and Documentation](#7-reporting-and-documentation)
8. [Roles and Responsibilities](#8-roles-and-responsibilities)
9. [Document Control](#9-document-control)

---

## 1. Purpose and Scope

### 1.1 Purpose

This document establishes procedures for validating backup integrity and testing restoration capabilities to ensure RideFlow can recover from data loss scenarios. These procedures support compliance with:

- **GDPR Article 32(1)(c):** Ability to restore availability and access to personal data in a timely manner
- **PCI-DSS Requirement 12.10.1:** Incident response plan to be tested annually
- **SOC 2 CC7.5:** Recovery procedures tested and maintained
- **ISO 27001 A.12.3:** Information backup

### 1.2 Scope

These procedures apply to:

| System Category | Components |
|-----------------|------------|
| **Databases** | PostgreSQL (User, Driver, Ride, Payment, Analytics) |
| **Object Storage** | Azure Blob Storage (documents, images) |
| **Application State** | Redis clusters, session data |
| **Configuration** | Kubernetes configs, secrets, infrastructure code |
| **Logs** | Application logs, audit logs, security logs |

### 1.3 Objectives

| Objective | Target |
|-----------|--------|
| Verify backup integrity | 100% of backups validated monthly |
| Confirm restoration capability | Full restoration tested quarterly |
| Validate RTO compliance | Meet defined RTO targets |
| Validate RPO compliance | Meet defined RPO targets |
| Document test results | Complete records for audit |

### 1.4 Recovery Objectives

| Service | RTO (Recovery Time) | RPO (Recovery Point) | Tier |
|---------|---------------------|---------------------|------|
| Payment Service | 1 hour | 15 minutes | Critical |
| User/Auth Service | 2 hours | 15 minutes | Critical |
| Ride Service | 2 hours | 15 minutes | Critical |
| Driver Service | 4 hours | 1 hour | High |
| Notification Service | 4 hours | 1 hour | High |
| Analytics Service | 8 hours | 4 hours | Medium |
| Admin Portal | 8 hours | 4 hours | Medium |
| Reporting Systems | 24 hours | 24 hours | Low |

---

## 2. Backup Architecture Overview

### 2.1 Backup Infrastructure

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        RideFlow Production                               │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐    │
│  │ PostgreSQL  │  │ PostgreSQL  │  │ PostgreSQL  │  │ PostgreSQL  │    │
│  │ Primary     │  │ Primary     │  │ Primary     │  │ Primary     │    │
│  │ (Users)     │  │ (Drivers)   │  │ (Rides)     │  │ (Payments)  │    │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘    │
│         │                │                │                │            │
│         ▼                ▼                ▼                ▼            │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │                     Continuous Replication                       │   │
│  │                 (Azure PostgreSQL Flexible Server)               │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│         │                                                              │
└─────────┼──────────────────────────────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        Backup Storage                                    │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────────────┐  ┌─────────────────────┐                       │
│  │ Azure Backup Vault  │  │  Azure Storage      │                       │
│  │ (West Europe)       │  │  (Geo-redundant)    │                       │
│  │                     │  │                     │                       │
│  │ - Database backups  │  │ - Blob snapshots    │                       │
│  │ - Point-in-time     │  │ - Archive tier      │                       │
│  │ - 35-day retention  │  │ - 7-year retention  │                       │
│  └──────────┬──────────┘  └──────────┬──────────┘                       │
│             │                        │                                   │
│             ▼                        ▼                                   │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │                Geo-Replication (North Europe)                    │   │
│  │                    Secondary Region DR                           │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Backup Types and Schedules

| Backup Type | Frequency | Retention | Storage Location |
|-------------|-----------|-----------|------------------|
| **PostgreSQL Automated** | Continuous | 35 days | Azure Backup Vault |
| **PostgreSQL Point-in-Time** | 5-minute granularity | 35 days | Azure Backup Vault |
| **PostgreSQL Full Backup** | Daily (2:00 AM UTC) | 35 days | Azure Backup Vault |
| **PostgreSQL Weekly Backup** | Sunday 3:00 AM UTC | 90 days | Azure Storage Archive |
| **PostgreSQL Monthly Backup** | 1st of month | 1 year | Azure Storage Archive |
| **Blob Storage Snapshots** | Daily | 30 days | Azure Blob Snapshots |
| **Redis RDB Snapshots** | Every 6 hours | 7 days | Azure Cache for Redis |
| **Kubernetes Configs** | Per deployment | Indefinite | Git repository |
| **Secrets Backup** | Daily | 90 days | Azure Key Vault backup |

### 2.3 Backup Configuration

#### 2.3.1 PostgreSQL Backup Configuration

```hcl
# Terraform - PostgreSQL Flexible Server Backup
resource "azurerm_postgresql_flexible_server" "main" {
  name                = "rideflow-postgres"
  resource_group_name = var.resource_group_name
  location            = var.location

  # Backup configuration
  backup_retention_days        = 35
  geo_redundant_backup_enabled = true

  # Point-in-time recovery
  create_mode = "Default"

  storage_mb = 131072
  sku_name   = "GP_Standard_D4s_v3"
}
```

#### 2.3.2 Blob Storage Backup Configuration

```hcl
# Terraform - Blob Storage with Versioning and Soft Delete
resource "azurerm_storage_account" "documents" {
  name                     = "rideflowdocs"
  resource_group_name      = var.resource_group_name
  location                 = var.location
  account_tier             = "Standard"
  account_replication_type = "GRS"

  blob_properties {
    versioning_enabled = true

    delete_retention_policy {
      days = 30
    }

    container_delete_retention_policy {
      days = 30
    }
  }
}
```

---

## 3. Monthly Backup Validation Schedule

### 3.1 Monthly Testing Calendar

| Week | Day | Test Type | Target System | Owner |
|------|-----|-----------|---------------|-------|
| Week 1 | Monday | Backup Integrity | PostgreSQL - Users DB | DBA |
| Week 1 | Tuesday | Backup Integrity | PostgreSQL - Drivers DB | DBA |
| Week 1 | Wednesday | Backup Integrity | PostgreSQL - Rides DB | DBA |
| Week 1 | Thursday | Backup Integrity | PostgreSQL - Payments DB | DBA |
| Week 1 | Friday | Backup Integrity | PostgreSQL - Analytics DB | DBA |
| Week 2 | Monday | Blob Restore Test | Document Storage | DevOps |
| Week 2 | Tuesday | Blob Restore Test | Image Storage | DevOps |
| Week 2 | Wednesday | Redis Restore Test | Session Cache | DevOps |
| Week 2 | Thursday | Redis Restore Test | Rate Limiting Cache | DevOps |
| Week 2 | Friday | Config Restore Test | Kubernetes Configs | DevOps |
| Week 3 | Monday-Wednesday | Full Restoration Drill | Selected Service (Rotating) | DevOps + DBA |
| Week 4 | Monday | Monthly Report Compilation | All Systems | DevOps Lead |
| Week 4 | Tuesday | Review Meeting | All Stakeholders | DevOps Lead |

### 3.2 Quarterly Full Restoration Test Schedule

| Quarter | Month | Full Restoration Target | Environment |
|---------|-------|------------------------|-------------|
| Q1 | March | User Service + Auth Service | Staging |
| Q2 | June | Payment Service + Ride Service | Staging |
| Q3 | September | Driver Service + Notification Service | Staging |
| Q4 | December | Full Platform DR Test | DR Environment |

### 3.3 Backup Integrity Validation Procedure

#### 3.3.1 PostgreSQL Backup Integrity Check

```bash
#!/bin/bash
# Script: validate_postgres_backup.sh
# Purpose: Validate PostgreSQL backup integrity

set -e

# Variables
DB_NAME=$1
BACKUP_DATE=$(date -d "yesterday" +%Y-%m-%d)
RESTORE_SERVER="rideflow-postgres-restore-test"
RESOURCE_GROUP="rideflow-backup-test"
LOCATION="westeurope"

echo "=== PostgreSQL Backup Validation ==="
echo "Database: $DB_NAME"
echo "Backup Date: $BACKUP_DATE"
echo "Started: $(date)"

# Step 1: List available backups
echo "Step 1: Checking available backups..."
az postgres flexible-server backup list \
  --resource-group rideflow-prod \
  --server-name rideflow-postgres \
  --query "[?contains(name, '$BACKUP_DATE')]" \
  --output table

# Step 2: Restore to test server
echo "Step 2: Initiating restore to test server..."
az postgres flexible-server restore \
  --resource-group $RESOURCE_GROUP \
  --name $RESTORE_SERVER \
  --source-server rideflow-postgres \
  --restore-time "${BACKUP_DATE}T02:30:00Z" \
  --no-wait

# Step 3: Wait for restore completion
echo "Step 3: Waiting for restore completion..."
az postgres flexible-server wait \
  --resource-group $RESOURCE_GROUP \
  --name $RESTORE_SERVER \
  --created

# Step 4: Validate data integrity
echo "Step 4: Validating data integrity..."
PGPASSWORD=$DB_PASSWORD psql \
  -h "${RESTORE_SERVER}.postgres.database.azure.com" \
  -U $DB_USER \
  -d $DB_NAME \
  -c "SELECT schemaname, tablename, n_live_tup
      FROM pg_stat_user_tables
      ORDER BY n_live_tup DESC
      LIMIT 20;"

# Step 5: Run checksum validation
echo "Step 5: Running checksum validation..."
PGPASSWORD=$DB_PASSWORD psql \
  -h "${RESTORE_SERVER}.postgres.database.azure.com" \
  -U $DB_USER \
  -d $DB_NAME \
  -c "SELECT
        (SELECT COUNT(*) FROM users) as users_count,
        (SELECT COUNT(*) FROM trips) as trips_count,
        (SELECT COUNT(*) FROM payments) as payments_count,
        (SELECT MAX(created_at) FROM users) as latest_user,
        (SELECT MAX(created_at) FROM trips) as latest_trip;"

# Step 6: Cleanup test server
echo "Step 6: Cleaning up test server..."
az postgres flexible-server delete \
  --resource-group $RESOURCE_GROUP \
  --name $RESTORE_SERVER \
  --yes

echo "=== Validation Complete ==="
echo "Completed: $(date)"
```

#### 3.3.2 Blob Storage Integrity Check

```bash
#!/bin/bash
# Script: validate_blob_backup.sh
# Purpose: Validate Azure Blob Storage backup integrity

set -e

STORAGE_ACCOUNT="rideflowdocs"
CONTAINER="driver-documents"
TEST_CONTAINER="backup-test-$(date +%Y%m%d)"

echo "=== Blob Storage Backup Validation ==="
echo "Storage Account: $STORAGE_ACCOUNT"
echo "Container: $CONTAINER"
echo "Started: $(date)"

# Step 1: List blob versions
echo "Step 1: Checking blob versions..."
az storage blob list \
  --account-name $STORAGE_ACCOUNT \
  --container-name $CONTAINER \
  --include v \
  --query "[?properties.isCurrentVersion==\`true\`] | length(@)" \
  --output tsv

# Step 2: Create test container
echo "Step 2: Creating test container..."
az storage container create \
  --account-name $STORAGE_ACCOUNT \
  --name $TEST_CONTAINER

# Step 3: Restore sample blobs from previous version
echo "Step 3: Testing blob restore..."
# Get a sample blob and restore previous version
SAMPLE_BLOB=$(az storage blob list \
  --account-name $STORAGE_ACCOUNT \
  --container-name $CONTAINER \
  --query "[0].name" \
  --output tsv)

az storage blob copy start \
  --account-name $STORAGE_ACCOUNT \
  --destination-container $TEST_CONTAINER \
  --destination-blob "restored-$SAMPLE_BLOB" \
  --source-container $CONTAINER \
  --source-blob $SAMPLE_BLOB

# Step 4: Verify restored blob
echo "Step 4: Verifying restored blob..."
az storage blob show \
  --account-name $STORAGE_ACCOUNT \
  --container-name $TEST_CONTAINER \
  --name "restored-$SAMPLE_BLOB" \
  --query "{name:name, size:properties.contentLength, md5:properties.contentMd5}"

# Step 5: Cleanup
echo "Step 5: Cleaning up test container..."
az storage container delete \
  --account-name $STORAGE_ACCOUNT \
  --name $TEST_CONTAINER

echo "=== Validation Complete ==="
echo "Completed: $(date)"
```

### 3.4 Automated Backup Monitoring

```yaml
# Azure Monitor Alert Rules for Backup Monitoring
alerts:
  - name: PostgreSQL Backup Failed
    resource: /subscriptions/.../flexibleServers/rideflow-postgres
    condition:
      metricName: backup_storage_used
      operator: LessThan
      threshold: 1
      timeAggregation: Total
      windowSize: PT24H
    severity: 0  # Critical
    action: PagerDuty + Email

  - name: Backup Storage Approaching Limit
    resource: /subscriptions/.../backupVaults/rideflow-backup
    condition:
      metricName: storage_used_percent
      operator: GreaterThan
      threshold: 80
    severity: 2  # Warning
    action: Email + Slack

  - name: Blob Soft Delete Expiring
    description: Blobs in soft-deleted state approaching permanent deletion
    schedule: Daily
    query: |
      StorageBlobLogs
      | where OperationName == "SoftDeleteBlob"
      | where TimeGenerated > ago(25d)
      | summarize count() by bin(TimeGenerated, 1d)
```

---

## 4. Restoration Test Procedures

### 4.1 Database Restoration Procedure

#### 4.1.1 PostgreSQL Point-in-Time Restoration

```
POSTGRESQL POINT-IN-TIME RESTORATION PROCEDURE
═══════════════════════════════════════════════════════════════════════════════

Target Database:    [Database Name]
Target Time:        [YYYY-MM-DD HH:MM:SS UTC]
Test Environment:   [Staging / DR]
Performed By:       [Name]
Date:              [Date]

PRE-RESTORATION CHECKLIST
─────────────────────────────────────────────────────────────────────────────
□ 1. Verify target restoration point is available
□ 2. Confirm test environment has sufficient resources
□ 3. Notify relevant teams of restoration test
□ 4. Prepare validation queries
□ 5. Document expected record counts

RESTORATION STEPS
─────────────────────────────────────────────────────────────────────────────

Step 1: Verify Source Backup
────────────────────────────
Command:
az postgres flexible-server backup list \
  --resource-group rideflow-prod \
  --server-name rideflow-postgres \
  --query "[?earliestRestoreTime<='\${TARGET_TIME}']"

Expected: Backup available covering target time
Actual: _______________________________________________
Status: □ Pass  □ Fail

Step 2: Create Restoration Target
────────────────────────────────
Command:
az postgres flexible-server restore \
  --resource-group rideflow-staging \
  --name rideflow-postgres-restore \
  --source-server rideflow-postgres \
  --restore-time "[TARGET_TIME]"

Started: _______________
Completed: _______________
Duration: _______________ minutes
Status: □ Pass  □ Fail

Step 3: Verify Server Availability
────────────────────────────────
Command:
PGPASSWORD=$PASSWORD psql \
  -h rideflow-postgres-restore.postgres.database.azure.com \
  -U admin \
  -d postgres \
  -c "SELECT version();"

Result: _______________________________________________
Status: □ Pass  □ Fail

Step 4: Validate Schema Integrity
────────────────────────────────
Command:
PGPASSWORD=$PASSWORD psql \
  -h rideflow-postgres-restore.postgres.database.azure.com \
  -U admin \
  -d [database] \
  -c "SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public';"

Expected Tables: _______________
Actual Tables: _______________
Status: □ Pass  □ Fail

Step 5: Validate Data Integrity
────────────────────────────────
Record Count Validation:
| Table | Expected | Actual | Match |
|-------|----------|--------|-------|
| users |          |        | □     |
| drivers |        |        | □     |
| trips |          |        | □     |
| payments |       |        | □     |

Sample Data Validation:
□ Query recent user registrations
□ Query recent trip completions
□ Query payment transactions
□ Verify foreign key relationships

Status: □ Pass  □ Fail

Step 6: Application Connectivity Test
────────────────────────────────
□ Configure staging application to use restored database
□ Verify API endpoints respond correctly
□ Test authentication flow
□ Test sample ride booking flow
□ Verify no data corruption in application

Status: □ Pass  □ Fail

Step 7: Cleanup
────────────────────────────────
Command:
az postgres flexible-server delete \
  --resource-group rideflow-staging \
  --name rideflow-postgres-restore \
  --yes

Cleanup Completed: □ Yes  □ No

POST-RESTORATION SUMMARY
─────────────────────────────────────────────────────────────────────────────
Total Duration: _______________ minutes
RTO Target: _______________ minutes
RTO Met: □ Yes  □ No

Data Loss (if any): _______________________________________________
RPO Target: _______________ minutes
RPO Met: □ Yes  □ No

Issues Encountered:
_______________________________________________________________________
_______________________________________________________________________

Lessons Learned:
_______________________________________________________________________
_______________________________________________________________________

Sign-off:
Performed By: _________________________ Date: __________
Reviewed By:  _________________________ Date: __________
```

### 4.2 Blob Storage Restoration Procedure

```
AZURE BLOB STORAGE RESTORATION PROCEDURE
═══════════════════════════════════════════════════════════════════════════════

Storage Account:    [Account Name]
Container:          [Container Name]
Restoration Type:   [Full / Partial / Single Blob]
Performed By:       [Name]
Date:              [Date]

SCENARIO: Full Container Restoration from Previous Version
─────────────────────────────────────────────────────────────────────────────

PRE-RESTORATION CHECKLIST
□ 1. Identify target restoration point (date/time)
□ 2. Create destination container
□ 3. Prepare AzCopy or restoration script
□ 4. Verify sufficient storage quota

RESTORATION STEPS
─────────────────────────────────────────────────────────────────────────────

Step 1: List Available Versions
────────────────────────────────
Command:
az storage blob list \
  --account-name [account] \
  --container-name [container] \
  --include v \
  --query "[].{name:name, version:versionId, snapshot:snapshot}" \
  --output table

Versions Available: _______________
Status: □ Pass  □ Fail

Step 2: Create Restoration Container
────────────────────────────────
Command:
az storage container create \
  --account-name [account] \
  --name [container]-restored-$(date +%Y%m%d)

Status: □ Pass  □ Fail

Step 3: Restore Blobs
────────────────────────────────
Using AzCopy for bulk restoration:
azcopy copy \
  "https://[account].blob.core.windows.net/[container]?[SAS]" \
  "https://[account].blob.core.windows.net/[restored-container]?[SAS]" \
  --include-version-id [version-id]

Started: _______________
Completed: _______________
Blobs Restored: _______________
Status: □ Pass  □ Fail

Step 4: Validate Restoration
────────────────────────────────
□ Compare blob counts (source vs destination)
□ Verify sample blob content integrity
□ Check blob metadata preservation
□ Verify folder structure

Source Blob Count: _______________
Restored Blob Count: _______________
Match: □ Yes  □ No

Status: □ Pass  □ Fail

Step 5: Application Integration Test
────────────────────────────────
□ Update application configuration to point to restored container
□ Verify document access
□ Verify image loading
□ Test upload functionality

Status: □ Pass  □ Fail

POST-RESTORATION SUMMARY
─────────────────────────────────────────────────────────────────────────────
Total Duration: _______________ minutes
Data Restored: _______________ GB
Status: □ Success  □ Partial  □ Failed

Sign-off:
Performed By: _________________________ Date: __________
```

### 4.3 Redis Restoration Procedure

```
REDIS CACHE RESTORATION PROCEDURE
═══════════════════════════════════════════════════════════════════════════════

Redis Instance:     [Instance Name]
Restoration Type:   [RDB Snapshot / AOF]
Performed By:       [Name]
Date:              [Date]

RESTORATION STEPS
─────────────────────────────────────────────────────────────────────────────

Step 1: List Available Snapshots
────────────────────────────────
Portal Navigation:
Azure Portal > Redis Cache > [Instance] > Data persistence > Backup

Available Snapshots:
| Snapshot Time | Size | Status |
|---------------|------|--------|
|               |      |        |

Step 2: Create New Redis Instance for Restoration
────────────────────────────────
Command:
az redis create \
  --resource-group rideflow-staging \
  --name rideflow-redis-restore \
  --location westeurope \
  --sku Standard \
  --vm-size c1

Status: □ Pass  □ Fail

Step 3: Import RDB Snapshot
────────────────────────────────
Command:
az redis import \
  --resource-group rideflow-staging \
  --name rideflow-redis-restore \
  --files "https://[storage-account].blob.core.windows.net/redis-backups/[snapshot-file]" \
  --file-format RDB

Started: _______________
Completed: _______________
Status: □ Pass  □ Fail

Step 4: Validate Data
────────────────────────────────
Commands:
redis-cli -h [host] -a [key] INFO keyspace
redis-cli -h [host] -a [key] DBSIZE

Expected Keys: _______________
Actual Keys: _______________
Match: □ Yes  □ No

Step 5: Validate Session Data
────────────────────────────────
□ Check session key format
□ Verify session expiration
□ Test session retrieval

Status: □ Pass  □ Fail

Step 6: Cleanup
────────────────────────────────
□ Delete test Redis instance
□ Document results

POST-RESTORATION SUMMARY
─────────────────────────────────────────────────────────────────────────────
Total Duration: _______________ minutes
Keys Restored: _______________
Status: □ Success  □ Failed

Sign-off:
Performed By: _________________________ Date: __________
```

---

## 5. RTO/RPO Validation Checklist

### 5.1 RTO Validation Template

```
RTO VALIDATION CHECKLIST
═══════════════════════════════════════════════════════════════════════════════

Service:            [Service Name]
RTO Target:         [X] hours
Test Date:          [Date]
Performed By:       [Name]

TIMELINE TRACKING
─────────────────────────────────────────────────────────────────────────────
| Phase | Start Time | End Time | Duration | Target |
|-------|------------|----------|----------|--------|
| Detection | | | | 5 min |
| Assessment | | | | 10 min |
| Decision to Restore | | | | 15 min |
| Backup Location | | | | 5 min |
| Restoration Initiation | | | | 10 min |
| Restoration Completion | | | | [varies] |
| Verification | | | | 15 min |
| Service Restoration | | | | 10 min |
| User Verification | | | | 10 min |
| **TOTAL** | | | | **[RTO]** |

RTO COMPLIANCE
─────────────────────────────────────────────────────────────────────────────
Target RTO: _______________ minutes
Actual RTO: _______________ minutes
Variance: _______________ minutes
Compliance: □ Met  □ Exceeded

If RTO Exceeded:
Root Cause: _______________________________________________
Remediation: _______________________________________________

VALIDATION CHECKLIST
─────────────────────────────────────────────────────────────────────────────
Detection Phase:
□ Monitoring alert received
□ On-call engineer notified
□ Incident ticket created

Assessment Phase:
□ Impact assessment completed
□ Affected systems identified
□ Restoration decision made

Restoration Phase:
□ Backup identified and validated
□ Restoration environment prepared
□ Restoration command executed
□ Restoration completed successfully

Verification Phase:
□ Database connectivity verified
□ Application connectivity verified
□ Data integrity confirmed
□ Functionality tests passed

Service Restoration Phase:
□ DNS/Traffic cutover (if applicable)
□ User access restored
□ Monitoring confirmed healthy
□ Incident closed

SIGN-OFF
─────────────────────────────────────────────────────────────────────────────
Performed By: _________________________ Date: __________
Reviewed By:  _________________________ Date: __________
Approved By:  _________________________ Date: __________
```

### 5.2 RPO Validation Template

```
RPO VALIDATION CHECKLIST
═══════════════════════════════════════════════════════════════════════════════

Service:            [Service Name]
RPO Target:         [X] minutes
Test Date:          [Date]
Performed By:       [Name]

DATA POINT ANALYSIS
─────────────────────────────────────────────────────────────────────────────
Last Backup Time: _______________
Simulated Failure Time: _______________
Time Delta: _______________ minutes

Latest Record in Backup:
| Table | Latest Record Timestamp | Record ID |
|-------|------------------------|-----------|
| users | | |
| trips | | |
| payments | | |
| drivers | | |

Latest Record at Failure:
| Table | Latest Record Timestamp | Record ID |
|-------|------------------------|-----------|
| users | | |
| trips | | |
| payments | | |
| drivers | | |

DATA LOSS ASSESSMENT
─────────────────────────────────────────────────────────────────────────────
| Table | Records in Backup | Records at Failure | Records Lost |
|-------|-------------------|--------------------|--------------|
| users | | | |
| trips | | | |
| payments | | | |
| drivers | | | |

Maximum Data Age: _______________ minutes
RPO Target: _______________ minutes
Compliance: □ Met  □ Exceeded

If RPO Exceeded:
Root Cause: _______________________________________________
Records Lost: _______________
Business Impact: _______________________________________________
Remediation: _______________________________________________

BACKUP MECHANISM VALIDATION
─────────────────────────────────────────────────────────────────────────────
□ Continuous backup enabled and verified
□ Backup frequency meets RPO requirement
□ Backup lag monitoring in place
□ No backup failures in last 30 days

Current Backup Configuration:
Backup Type: _______________
Backup Frequency: _______________
Point-in-Time Granularity: _______________

SIGN-OFF
─────────────────────────────────────────────────────────────────────────────
Performed By: _________________________ Date: __________
Reviewed By:  _________________________ Date: __________
```

### 5.3 RTO/RPO Summary Dashboard

```
═══════════════════════════════════════════════════════════════════════════════
                    RTO/RPO VALIDATION SUMMARY
═══════════════════════════════════════════════════════════════════════════════

Report Period: [Month/Year]
Report Date: [Date]

SERVICE STATUS SUMMARY
─────────────────────────────────────────────────────────────────────────────
| Service | RTO Target | RTO Actual | RTO Met | RPO Target | RPO Actual | RPO Met |
|---------|------------|------------|---------|------------|------------|---------|
| Payment | 1 hr | | □ | 15 min | | □ |
| User/Auth | 2 hr | | □ | 15 min | | □ |
| Ride | 2 hr | | □ | 15 min | | □ |
| Driver | 4 hr | | □ | 1 hr | | □ |
| Notification | 4 hr | | □ | 1 hr | | □ |
| Analytics | 8 hr | | □ | 4 hr | | □ |

TREND ANALYSIS
─────────────────────────────────────────────────────────────────────────────
| Metric | 3 Months Ago | 2 Months Ago | Last Month | This Month |
|--------|--------------|--------------|------------|------------|
| Average RTO | | | | |
| Average RPO | | | | |
| Tests Passed | | | | |
| Tests Failed | | | | |

ISSUES AND REMEDIATION
─────────────────────────────────────────────────────────────────────────────
| Issue | Impact | Status | Remediation |
|-------|--------|--------|-------------|
| | | | |

RECOMMENDATIONS
─────────────────────────────────────────────────────────────────────────────
1. [Recommendation 1]
2. [Recommendation 2]

═══════════════════════════════════════════════════════════════════════════════
```

---

## 6. Post-Restore Verification Steps

### 6.1 Database Verification Checklist

```
POST-RESTORE DATABASE VERIFICATION
═══════════════════════════════════════════════════════════════════════════════

Database:           [Database Name]
Restore Type:       [Full / Point-in-Time / Partial]
Restore Date/Time:  [Date/Time]
Verified By:        [Name]

STRUCTURAL INTEGRITY
─────────────────────────────────────────────────────────────────────────────
□ 1. Schema Validation
     Query: SELECT table_name, column_name, data_type
            FROM information_schema.columns
            WHERE table_schema = 'public';
     Result: _______________ tables verified

□ 2. Index Verification
     Query: SELECT indexname, tablename FROM pg_indexes
            WHERE schemaname = 'public';
     Result: _______________ indexes verified

□ 3. Constraint Verification
     Query: SELECT conname, contype, conrelid::regclass
            FROM pg_constraint;
     Result: _______________ constraints verified

□ 4. Foreign Key Integrity
     Query: [Run FK validation for each relationship]
     Result: □ All FK relationships valid

DATA INTEGRITY
─────────────────────────────────────────────────────────────────────────────
□ 5. Record Count Validation
     | Table | Expected Count | Actual Count | Match |
     |-------|----------------|--------------|-------|
     | users | | | □ |
     | drivers | | | □ |
     | trips | | | □ |
     | payments | | | □ |
     | vehicles | | | □ |

□ 6. Data Freshness Check
     Query: SELECT MAX(created_at), MAX(updated_at) FROM [table];
     Latest Record: _______________
     Expected: _______________
     Match: □ Yes  □ No

□ 7. Sample Data Validation
     □ Retrieve random sample of 10 records
     □ Verify data accuracy manually
     □ Check calculated fields

□ 8. Checksum Validation (if applicable)
     Pre-backup checksum: _______________
     Post-restore checksum: _______________
     Match: □ Yes  □ No

FUNCTIONAL INTEGRITY
─────────────────────────────────────────────────────────────────────────────
□ 9. Query Performance
     □ Run typical queries
     □ Response time acceptable: □ Yes  □ No

□ 10. Stored Procedures/Functions
      □ List all procedures
      □ Test execution of critical procedures
      Result: _______________

□ 11. Triggers
      □ Verify triggers are active
      □ Test trigger functionality
      Result: _______________

□ 12. Views
      □ Verify view definitions
      □ Query views for accuracy
      Result: _______________

APPLICATION CONNECTIVITY
─────────────────────────────────────────────────────────────────────────────
□ 13. Connection Pool
      □ Application connects successfully
      □ Connection pool healthy

□ 14. ORM Mapping
      □ Entities map correctly
      □ No schema mismatch errors

□ 15. Migration Status
      □ Check migration version table
      □ All migrations applied: □ Yes  □ No

SECURITY VALIDATION
─────────────────────────────────────────────────────────────────────────────
□ 16. User Permissions
      □ Verify database users exist
      □ Verify role assignments
      □ Test application user access

□ 17. Encryption
      □ TDE enabled and verified
      □ Connection encryption working

□ 18. Audit Logging
      □ Audit logging active
      □ Test audit log entries

VERIFICATION SUMMARY
─────────────────────────────────────────────────────────────────────────────
Total Checks: 18
Passed: ___
Failed: ___
N/A: ___

Overall Status: □ Verified  □ Issues Found

Issues Found:
_______________________________________________________________________
_______________________________________________________________________

Resolution:
_______________________________________________________________________
_______________________________________________________________________

SIGN-OFF
─────────────────────────────────────────────────────────────────────────────
Verified By:  _________________________ Date: __________
Approved By:  _________________________ Date: __________
```

### 6.2 Application Verification Checklist

```
POST-RESTORE APPLICATION VERIFICATION
═══════════════════════════════════════════════════════════════════════════════

Application:        [Service Name]
Environment:        [Staging / Production]
Verified By:        [Name]
Date:              [Date]

API ENDPOINT VERIFICATION
─────────────────────────────────────────────────────────────────────────────
| Endpoint | Method | Expected Status | Actual Status | Pass |
|----------|--------|-----------------|---------------|------|
| /health | GET | 200 | | □ |
| /api/v1/users | GET | 200 | | □ |
| /api/v1/auth/login | POST | 200 | | □ |
| /api/v1/rides | GET | 200 | | □ |
| /api/v1/payments | GET | 200 | | □ |

FUNCTIONAL TEST CASES
─────────────────────────────────────────────────────────────────────────────
□ 1. User Authentication
     - Login with valid credentials: □ Pass □ Fail
     - Token generation: □ Pass □ Fail
     - Token refresh: □ Pass □ Fail

□ 2. User Registration
     - New user creation: □ Pass □ Fail
     - Email verification: □ Pass □ Fail
     - Profile creation: □ Pass □ Fail

□ 3. Ride Booking
     - Create ride request: □ Pass □ Fail
     - Driver matching: □ Pass □ Fail
     - Trip status updates: □ Pass □ Fail

□ 4. Payment Processing
     - Add payment method: □ Pass □ Fail
     - Process payment: □ Pass □ Fail
     - Refund (test): □ Pass □ Fail

□ 5. Data Consistency
     - User data matches expected: □ Pass □ Fail
     - Trip history accurate: □ Pass □ Fail
     - Payment history accurate: □ Pass □ Fail

INTEGRATION VERIFICATION
─────────────────────────────────────────────────────────────────────────────
□ 6. Database Connectivity
     - Primary DB connection: □ Pass □ Fail
     - Read replica (if applicable): □ Pass □ Fail

□ 7. Cache Connectivity
     - Redis connection: □ Pass □ Fail
     - Cache operations: □ Pass □ Fail

□ 8. External Services
     - Payment provider: □ Pass □ Fail
     - SMS provider: □ Pass □ Fail
     - Email provider: □ Pass □ Fail
     - Maps API: □ Pass □ Fail

PERFORMANCE VERIFICATION
─────────────────────────────────────────────────────────────────────────────
□ 9. Response Times
     - API average response: ___ ms (target: <200ms)
     - Database query time: ___ ms (target: <100ms)

□ 10. Throughput
      - Requests/second: ___ (baseline: ___)
      - Error rate: ___% (target: <1%)

MONITORING VERIFICATION
─────────────────────────────────────────────────────────────────────────────
□ 11. Metrics Collection
      - Prometheus metrics: □ Active
      - Application logs: □ Flowing
      - Error tracking: □ Active

□ 12. Alerting
      - Test alert fired: □ Yes □ No
      - Alert received: □ Yes □ No

VERIFICATION SUMMARY
─────────────────────────────────────────────────────────────────────────────
Total Checks: ___
Passed: ___
Failed: ___

Overall Status: □ Ready for Use  □ Issues Require Resolution

Issues Found:
_______________________________________________________________________

Resolution Required:
_______________________________________________________________________

SIGN-OFF
─────────────────────────────────────────────────────────────────────────────
Verified By:  _________________________ Date: __________
Service Owner: ________________________ Date: __________
```

### 6.3 Data Reconciliation Procedure

```
DATA RECONCILIATION AFTER RESTORATION
═══════════════════════════════════════════════════════════════════════════════

Purpose: Identify and reconcile any data discrepancies after restoration

RECONCILIATION STEPS
─────────────────────────────────────────────────────────────────────────────

Step 1: Transaction Log Analysis
────────────────────────────────
□ Obtain transaction logs from restoration point to failure
□ Identify in-flight transactions
□ Catalog uncommitted changes

Transactions to Reconcile:
| Transaction ID | Type | Status | Data Affected |
|----------------|------|--------|---------------|
| | | | |

Step 2: Payment Reconciliation
────────────────────────────────
□ Compare payment processor records with database
□ Identify missing or duplicate payments
□ Reconcile with financial systems

Discrepancies Found:
| Transaction | Database Status | Processor Status | Resolution |
|-------------|-----------------|------------------|------------|
| | | | |

Step 3: Trip Reconciliation
────────────────────────────────
□ Compare GPS logs with trip records
□ Verify trip completion status
□ Reconcile driver earnings

Discrepancies Found:
| Trip ID | Issue | Resolution |
|---------|-------|------------|
| | | |

Step 4: User Data Reconciliation
────────────────────────────────
□ Compare user registration logs with user table
□ Verify email verification status
□ Check profile completeness

Discrepancies Found:
| User ID | Issue | Resolution |
|---------|-------|------------|
| | | |

Step 5: Resolution Actions
────────────────────────────────
| Action | Owner | Status | Completed |
|--------|-------|--------|-----------|
| | | | □ |

SIGN-OFF
─────────────────────────────────────────────────────────────────────────────
Reconciled By: _________________________ Date: __________
Approved By:   _________________________ Date: __________
```

---

## 7. Reporting and Documentation

### 7.1 Monthly Backup Test Report Template

```
═══════════════════════════════════════════════════════════════════════════════
                 MONTHLY BACKUP TESTING REPORT
═══════════════════════════════════════════════════════════════════════════════

Report Period:      [Month Year]
Report Date:        [Date]
Prepared By:        [Name]
Reviewed By:        [Name]

EXECUTIVE SUMMARY
─────────────────────────────────────────────────────────────────────────────
Overall Status:     □ Satisfactory  □ Needs Attention  □ Critical Issues

Key Metrics:
| Metric | Target | Actual | Status |
|--------|--------|--------|--------|
| Backup Success Rate | 100% | | |
| Integrity Tests Passed | 100% | | |
| Restoration Tests Passed | 100% | | |
| RTO Compliance | 100% | | |
| RPO Compliance | 100% | | |

BACKUP STATUS SUMMARY
─────────────────────────────────────────────────────────────────────────────
| System | Backups Taken | Backups Verified | Success Rate |
|--------|---------------|------------------|--------------|
| PostgreSQL - Users | | | |
| PostgreSQL - Drivers | | | |
| PostgreSQL - Rides | | | |
| PostgreSQL - Payments | | | |
| PostgreSQL - Analytics | | | |
| Blob Storage | | | |
| Redis Cache | | | |

Total Backups: _______________
Successful: _______________
Failed: _______________

INTEGRITY VALIDATION RESULTS
─────────────────────────────────────────────────────────────────────────────
| Test Date | System | Test Type | Result | Issues |
|-----------|--------|-----------|--------|--------|
| | | | □ Pass □ Fail | |
| | | | □ Pass □ Fail | |

RESTORATION TEST RESULTS
─────────────────────────────────────────────────────────────────────────────
| Test Date | System | Scenario | RTO Actual | RPO Actual | Result |
|-----------|--------|----------|------------|------------|--------|
| | | | | | □ Pass □ Fail |

ISSUES AND INCIDENTS
─────────────────────────────────────────────────────────────────────────────
| Date | Issue | Impact | Resolution | Status |
|------|-------|--------|------------|--------|
| | | | | □ Open □ Closed |

REMEDIATION ACTIONS
─────────────────────────────────────────────────────────────────────────────
| Action | Owner | Due Date | Status |
|--------|-------|----------|--------|
| | | | |

RECOMMENDATIONS
─────────────────────────────────────────────────────────────────────────────
1. _______________________________________________________________
2. _______________________________________________________________

NEXT MONTH SCHEDULE
─────────────────────────────────────────────────────────────────────────────
| Week | Test | Target System |
|------|------|---------------|
| 1 | | |
| 2 | | |
| 3 | | |
| 4 | | |

APPENDICES
─────────────────────────────────────────────────────────────────────────────
□ A: Detailed Test Logs
□ B: Alert History
□ C: Backup Storage Metrics

APPROVAL
─────────────────────────────────────────────────────────────────────────────
Prepared By:  _________________________ Date: __________
Reviewed By:  _________________________ Date: __________
Approved By:  _________________________ Date: __________

═══════════════════════════════════════════════════════════════════════════════
```

### 7.2 Quarterly DR Test Report

```
═══════════════════════════════════════════════════════════════════════════════
              QUARTERLY DISASTER RECOVERY TEST REPORT
═══════════════════════════════════════════════════════════════════════════════

Quarter:            [Q# YYYY]
Test Date:          [Date]
Test Type:          [Tabletop / Functional / Full]
Prepared By:        [Name]

TEST SCENARIO
─────────────────────────────────────────────────────────────────────────────
Scenario Description:
_______________________________________________________________________
_______________________________________________________________________

Systems Tested:
□ Payment Service
□ User/Auth Service
□ Ride Service
□ Driver Service
□ All Core Services

TEST RESULTS SUMMARY
─────────────────────────────────────────────────────────────────────────────
| Objective | Target | Actual | Result |
|-----------|--------|--------|--------|
| Detect failure | 5 min | | □ Pass □ Fail |
| Initiate DR | 15 min | | □ Pass □ Fail |
| Restore services | [RTO] | | □ Pass □ Fail |
| Data recovery | [RPO] | | □ Pass □ Fail |
| User verification | 30 min | | □ Pass □ Fail |

Overall Test Result: □ Pass  □ Partial  □ Fail

DETAILED TIMELINE
─────────────────────────────────────────────────────────────────────────────
| Time | Event | Personnel | Notes |
|------|-------|-----------|-------|
| T+0 | Simulated failure | | |
| | | | |

LESSONS LEARNED
─────────────────────────────────────────────────────────────────────────────
What Worked Well:
1. _______________________________________________________________
2. _______________________________________________________________

Areas for Improvement:
1. _______________________________________________________________
2. _______________________________________________________________

ACTION ITEMS
─────────────────────────────────────────────────────────────────────────────
| Action | Owner | Due Date | Priority |
|--------|-------|----------|----------|
| | | | |

NEXT QUARTER PLAN
─────────────────────────────────────────────────────────────────────────────
Planned Test: _______________
Target Date: _______________
Scope: _______________

APPROVAL
─────────────────────────────────────────────────────────────────────────────
Prepared By:  _________________________ Date: __________
IT Manager:   _________________________ Date: __________
CISO:         _________________________ Date: __________

═══════════════════════════════════════════════════════════════════════════════
```

### 7.3 Backup Metrics Dashboard

```
═══════════════════════════════════════════════════════════════════════════════
                    BACKUP METRICS DASHBOARD
═══════════════════════════════════════════════════════════════════════════════

As of: [Date]

KEY PERFORMANCE INDICATORS
─────────────────────────────────────────────────────────────────────────────

                    ┌─────────────────┐
                    │  Backup Health  │
                    │      98%        │
                    │    ████████░░   │
                    └─────────────────┘

┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  RTO Compliance │  │  RPO Compliance │  │   Test Success  │
│       95%       │  │       99%       │  │       100%      │
│   █████████░░   │  │   ██████████░   │  │   ███████████   │
└─────────────────┘  └─────────────────┘  └─────────────────┘

BACKUP STORAGE TREND (Last 6 Months)
─────────────────────────────────────────────────────────────────────────────
  TB
  5 │                                          ╭────
  4 │                              ╭───────────╯
  3 │                  ╭───────────╯
  2 │      ╭───────────╯
  1 │──────╯
  0 └──────┬──────┬──────┬──────┬──────┬──────┬──────
        Jul    Aug    Sep    Oct    Nov    Dec    Jan

SYSTEM STATUS
─────────────────────────────────────────────────────────────────────────────
PostgreSQL Backups:    [██████████] 100% - Last backup: 2 hours ago
Blob Storage:          [██████████] 100% - Last snapshot: 4 hours ago
Redis Snapshots:       [█████████░]  95% - Last snapshot: 6 hours ago
Config Backups:        [██████████] 100% - Last commit: 1 hour ago

ALERTS (Last 30 Days)
─────────────────────────────────────────────────────────────────────────────
Critical: 0
Warning:  2
Info:     8

═══════════════════════════════════════════════════════════════════════════════
```

---

## 8. Roles and Responsibilities

### 8.1 RACI Matrix

| Activity | DevOps Lead | DBA | Security | IT Manager | CISO |
|----------|-------------|-----|----------|------------|------|
| Define backup policy | C | C | C | R | A |
| Configure backups | I | R | C | A | I |
| Monitor backups | R | R | I | A | I |
| Execute integrity tests | R | R | I | A | I |
| Execute restoration tests | R | R | C | A | C |
| Document results | R | R | I | A | I |
| Remediate issues | R | R | C | A | I |
| Approve reports | C | C | C | R | A |
| Report to leadership | I | I | C | R | A |

**R** = Responsible, **A** = Accountable, **C** = Consulted, **I** = Informed

### 8.2 Contact Information

| Role | Primary | Backup | Contact |
|------|---------|--------|---------|
| DevOps Lead | [Name] | [Name] | devops@rideflow.com |
| DBA | [Name] | [Name] | dba@rideflow.com |
| IT Manager | [Name] | [Name] | it-manager@rideflow.com |
| Security Team | [Name] | [Name] | security@rideflow.com |
| CISO | [Name] | [Name] | ciso@rideflow.com |

### 8.3 Escalation Path

```
Issue Detected
      │
      ▼
DevOps On-Call
      │
      ├── Routine Issue ──► Self-remediate, document
      │
      ├── Complex Issue ──► Escalate to DevOps Lead
      │                           │
      │                           ├── Resolved ──► Document
      │                           │
      │                           └── Unresolved ──► IT Manager
      │                                                   │
      └── Critical Issue ──────────────────────────────────┘
                                                           │
                                                           ▼
                                                    CISO + CTO
```

---

## 9. Document Control

### 9.1 Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-04 | DevOps Lead | Initial document |

### 9.2 Review and Approval

| Action | Name | Date |
|--------|------|------|
| Prepared by | [Name] | [Date] |
| Reviewed by | [Name] | [Date] |
| Approved by | [Name] | [Date] |

### 9.3 Related Documents

| Document | Location |
|----------|----------|
| Disaster Recovery Plan | iac/DISASTER-RECOVERY.md |
| Incident Response Plan | SECURITY/INCIDENT_RESPONSE_PLAN.md |
| Audit Procedures | SECURITY/AUDIT_PROCEDURES.md |
| Operations Runbook | iac/OPERATIONS.md |

### 9.4 Review Schedule

| Review Type | Frequency | Reviewer |
|-------------|-----------|----------|
| Procedure review | Annual | DevOps Lead |
| RTO/RPO validation | Quarterly | IT Manager |
| Full document review | Annual | CISO |

---

**INTERNAL - OPERATIONS**

*This document is for internal use by RideFlow operations and security teams.*
