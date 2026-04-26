# Database Migrations and Connection Pooling Guide

This document explains the database migration strategy and connection pooling implementation for RideFlow.

## Table of Contents

1. [Overview](#overview)
2. [Database Migrations](#database-migrations)
3. [Connection Pooling with PgBouncer](#connection-pooling-with-pgbouncer)
4. [CI/CD Integration](#cicd-integration)
5. [Local Development](#local-development)
6. [Troubleshooting](#troubleshooting)

## Overview

RideFlow uses a multi-service architecture where each service has its own database schema managed by Prisma. To ensure consistency and reliability:

- **Migrations** are run automatically in the CI/CD pipeline before deployment
- **Connection pooling** via PgBouncer optimizes database connections
- **Health checks** verify database connectivity

## Database Migrations

### Migration Strategy

1. **Development**: Create migrations locally using `prisma migrate dev`
2. **CI/CD**: Apply migrations automatically before deployment using `prisma migrate deploy`
3. **Rollback**: Manual intervention required (documented below)

### Services with Database Migrations

The following services have Prisma schemas and require migrations:

- `user-service`
- `driver-service`
- `ride-service`
- `payment-service`
- `safety-service`
- `pooling-service`
- `driver-finance-service`
- `sustainability-service`

### Creating a New Migration

```bash
# Navigate to your service
cd backend/services/user-service

# Create a new migration
npx prisma migrate dev --name add_user_preferences

# This will:
# 1. Generate SQL migration files
# 2. Apply the migration to your local database
# 3. Regenerate Prisma Client
```

### Running Migrations Manually

#### Using the Helper Script

```bash
# Run migrations for all services
./scripts/run-migrations.sh

# Run migrations for specific environment
./scripts/run-migrations.sh production
```

#### Running Migrations for a Single Service

```bash
cd backend/services/user-service
npx prisma migrate deploy
```

#### Running Migrations for All Services

```bash
# From project root
for service in user-service driver-service ride-service payment-service safety-service pooling-service driver-finance-service sustainability-service; do
  echo "Running migrations for $service"
  cd backend/services/$service
  npx prisma migrate deploy
  cd ../../..
done
```

### Migration Best Practices

1. **Always test migrations locally first**
2. **Keep migrations small and focused**
3. **Never edit applied migrations** - create a new one instead
4. **Use descriptive migration names**
5. **Document breaking changes** in migration comments
6. **Backup database before major migrations**

### Rollback Strategy

Prisma doesn't support automatic rollbacks. For rollback:

1. **Identify the problem migration**:
   ```bash
   npx prisma migrate status
   ```

2. **Create a rollback migration**:
   ```bash
   # Manually create a migration that reverses the changes
   npx prisma migrate dev --name rollback_previous_migration
   ```

3. **For emergency rollback**:
   ```bash
   # Restore from database backup
   # OR manually execute rollback SQL
   ```

## Connection Pooling with PgBouncer

### Why PgBouncer?

- **Reduces connection overhead**: Reuses existing connections
- **Handles connection limits**: Manages thousands of client connections with fewer database connections
- **Improves performance**: Faster connection establishment
- **Resource efficiency**: Lower memory usage

### Configuration

PgBouncer configuration is located at:
```
infrastructure/docker-compose/pgbouncer/
├── Dockerfile
├── pgbouncer.ini
├── userlist.txt
└── entrypoint.sh
```

#### Key Settings

**Pool Mode**: `transaction` (recommended)
- Connection released after each transaction
- Best for microservices with short-lived transactions

**Connection Limits**:
- Max client connections: 1000
- Default pool size per database: 50
- Min pool size: 10
- Reserve pool size: 10

### Database Connection Strings

#### For Application Services (Use PgBouncer)
```bash
DATABASE_URL=postgresql://user:password@pgbouncer:6432/rideflow
```

#### For Migrations (Use Direct Connection)
```bash
DATABASE_URL=postgresql://user:password@postgres:5432/rideflow
```

### Updating Environment Variables

Update your `.env` files to use PgBouncer:

```bash
# Direct connection to PostgreSQL (for migrations)
DATABASE_URL=postgresql://rideflow:password@postgres:5432/rideflow

# Connection via PgBouncer (for application)
DATABASE_URL_POOLED=postgresql://rideflow:password@pgbouncer:6432/rideflow
```

Then update your service code to use `DATABASE_URL_POOLED` or just change `DATABASE_URL` to point to PgBouncer.

### PgBouncer Management

#### Start PgBouncer
```bash
docker-compose up -d pgbouncer
```

#### Check PgBouncer Status
```bash
# Access PgBouncer admin console
psql -h localhost -p 6432 -U postgres pgbouncer

# Show pools
SHOW POOLS;

# Show databases
SHOW DATABASES;

# Show clients
SHOW CLIENTS;

# Show servers
SHOW SERVERS;
```

#### Reload Configuration
```bash
docker-compose exec pgbouncer pkill -HUP pgbouncer
```

## CI/CD Integration

### Migration Job in CD Pipeline

The `run-migrations` job in `.github/workflows/cd.yml`:

1. **Runs after**: Build & push Docker images
2. **Runs before**: Deployment to staging/production
3. **Environment-specific**: Uses appropriate DATABASE_URL secret
4. **Failure handling**: Stops deployment if migrations fail
5. **Logging**: Uploads migration logs as artifacts

### Workflow

```
Setup → Build Images → Run Migrations → Deploy
```

If migrations fail, deployment is blocked and manual intervention is required.

### Environment Secrets

Set these secrets in GitHub Actions:

- `DATABASE_URL`: Direct PostgreSQL connection for migrations
- `DATABASE_URL_POOLED`: PgBouncer connection for applications (optional)

## Local Development

### Docker Compose Setup

1. **Start all services including PgBouncer**:
   ```bash
   docker-compose up -d
   ```

2. **Verify PgBouncer is running**:
   ```bash
   docker-compose ps pgbouncer
   ```

3. **Run migrations**:
   ```bash
   ./scripts/run-migrations.sh
   ```

### Connection Verification

Test both connection types:

```bash
# Test direct PostgreSQL connection
psql postgresql://rideflow:password@localhost:5432/rideflow -c "SELECT 1"

# Test PgBouncer connection
psql postgresql://rideflow:password@localhost:6432/rideflow -c "SELECT 1"
```

## Monitoring and Observability

### Health Checks

All services should implement database health checks:

```typescript
GET /health/ready
```

This endpoint verifies:
- Database connectivity (via PgBouncer)
- Redis connectivity
- Other critical dependencies

### Metrics to Monitor

1. **PgBouncer Metrics**:
   - Pool utilization
   - Connection wait time
   - Active queries
   - Query duration

2. **Database Metrics**:
   - Connection count
   - Query performance
   - Lock waits
   - Transaction throughput

3. **Migration Metrics**:
   - Migration duration
   - Success/failure rate
   - Rollback frequency

## Troubleshooting

### Issue: Migration Fails in CI/CD

**Diagnosis**:
```bash
# Check migration status
npx prisma migrate status

# View migration logs from CI/CD artifacts
```

**Solutions**:
1. Review migration SQL for syntax errors
2. Check DATABASE_URL secret is correct
3. Verify database permissions
4. Check for conflicting schema changes

### Issue: Connection Pool Exhausted

**Symptoms**: `FATAL: sorry, too many clients already`

**Solutions**:
1. Increase `max_client_conn` in pgbouncer.ini
2. Increase `default_pool_size`
3. Review application connection handling
4. Check for connection leaks

### Issue: Slow Queries with PgBouncer

**Diagnosis**:
```sql
-- In PgBouncer admin console
SHOW POOLS;
```

**Solutions**:
1. Switch pool mode from `transaction` to `session` if needed
2. Increase pool size for specific database
3. Optimize slow queries
4. Add database indexes

### Issue: Prepared Statement Not Available

**Cause**: PgBouncer in `transaction` mode doesn't support prepared statements

**Solutions**:
1. Use regular SQL queries instead of prepared statements
2. Switch to `session` pool mode (if acceptable)
3. Use direct PostgreSQL connection for that specific service

### Issue: Migration Succeeds but Service Can't Connect

**Diagnosis**:
```bash
# Check if using correct port
echo $DATABASE_URL

# Test connection
psql $DATABASE_URL -c "SELECT 1"
```

**Solutions**:
1. Verify DATABASE_URL points to PgBouncer (port 6432)
2. Check PgBouncer is running: `docker-compose ps pgbouncer`
3. Verify userlist.txt has correct credentials
4. Check network connectivity between service and PgBouncer

## Best Practices

### Migrations
1. Test migrations locally before committing
2. Keep migrations atomic and reversible
3. Avoid long-running migrations in production
4. Schedule large migrations during maintenance windows
5. Always backup before major schema changes

### Connection Pooling
1. Use pooled connections for application traffic
2. Use direct connections for migrations and admin tasks
3. Monitor pool utilization regularly
4. Adjust pool size based on actual usage patterns
5. Set appropriate timeouts

### CI/CD
1. Run migrations before deployment
2. Use environment-specific migration pipelines
3. Implement automated rollback procedures
4. Monitor migration duration trends
5. Alert on migration failures

## Additional Resources

- [Prisma Migrations Documentation](https://www.prisma.io/docs/concepts/components/prisma-migrate)
- [PgBouncer Documentation](https://www.pgbouncer.org/config.html)
- [PostgreSQL Connection Pooling Best Practices](https://www.postgresql.org/docs/current/runtime-config-connection.html)
- Migration Helper Script: `/scripts/run-migrations.sh`
- PgBouncer Configuration: `/infrastructure/docker-compose/pgbouncer/`
