---
name: backup
description: Backup databases — PostgreSQL and MongoDB — and upload to S3 with integrity verification.
---

# Database Backup

## Arguments
- `--env` (required): `staging` or `production`
- `--service` (optional): specific service name, or all services with databases

## Steps

1. **Identify databases**:
   - Scan service directories for `prisma/schema.prisma` files to identify PostgreSQL databases.
   - Scan for MongoDB connection configs (e.g., `MONGODB_URI` in config files) to identify MongoDB databases.
   - If `--service` is provided, scope to that service only.

2. **PostgreSQL backup**:
   - For each PostgreSQL database, run:
     ```
     pg_dump --host=<host> --port=<port> --username=<user> --dbname=<db> --format=custom --file=/tmp/<service>-<env>-<timestamp>.dump
     ```
   - Load connection details from environment or AWS Secrets Manager for the target `--env`.

3. **MongoDB backup**:
   - For each MongoDB database, run:
     ```
     mongodump --uri="<mongodb-uri>" --archive=/tmp/<service>-<env>-<timestamp>.archive --gzip
     ```

4. **Verify backup integrity**:
   - For PostgreSQL: `pg_restore --list /tmp/<service>-<env>-<timestamp>.dump` to verify the dump is readable.
   - For MongoDB: check file size is non-zero and `mongodump` exit code was 0.
   - Generate SHA256 checksum: `sha256sum /tmp/<backup-file> > /tmp/<backup-file>.sha256`.

5. **Upload to S3**:
   - Upload backup and checksum:
     ```
     aws s3 cp /tmp/<backup-file> s3://rideflow-backups/<env>/<service>/<date>/
     aws s3 cp /tmp/<backup-file>.sha256 s3://rideflow-backups/<env>/<service>/<date>/
     ```

6. **Cleanup**: Remove local temporary backup files.

7. **Summary**: Print a table of backed-up databases, file sizes, S3 paths, and checksums.
