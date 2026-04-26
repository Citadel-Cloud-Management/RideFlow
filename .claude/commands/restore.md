---
name: restore
description: Restore a database from a backup — download from S3, verify checksum, restore, and validate.
---

# Database Restore

## Arguments
- `--env` (required): `staging` or `production`
- `--backup-id` (required): S3 path or backup identifier (e.g., `user-service/2026-04-18/user-service-production-20260418.dump`)

## Steps

1. **Safety check**: If `--env` is `production`, require explicit confirmation. Display a warning about data overwrite.

2. **List available backups** (if `--backup-id` is not provided):
   - Run `aws s3 ls s3://rideflow-backups/<env>/ --recursive` to list available backups.
   - Display them sorted by date and let the user select.

3. **Download from S3**:
   - Download the backup file and its checksum:
     ```
     aws s3 cp s3://rideflow-backups/<env>/<backup-id> /tmp/
     aws s3 cp s3://rideflow-backups/<env>/<backup-id>.sha256 /tmp/
     ```

4. **Verify checksum**:
   - Run `sha256sum -c /tmp/<backup-file>.sha256`.
   - Abort if checksum does not match.

5. **Create pre-restore backup**: Before restoring, create a backup of the current database state (using the same process as the `backup` command) as a safety net.

6. **Restore**:
   - For PostgreSQL (`.dump` files):
     ```
     pg_restore --host=<host> --port=<port> --username=<user> --dbname=<db> --clean --if-exists /tmp/<backup-file>
     ```
   - For MongoDB (`.archive` files):
     ```
     mongorestore --uri="<mongodb-uri>" --archive=/tmp/<backup-file> --gzip --drop
     ```

7. **Verify data**:
   - Run count queries on key tables to confirm data was restored.
   - Hit the service health endpoint to confirm it can connect to the restored database.
   - Compare record counts with expected values from the backup metadata.

8. **Cleanup**: Remove local temporary files.

9. **Summary**: Print restore status, database, record counts, and any warnings.
