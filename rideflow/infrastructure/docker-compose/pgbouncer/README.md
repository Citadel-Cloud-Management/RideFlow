# PgBouncer Configuration for RideFlow

This directory contains the PgBouncer connection pooler configuration for RideFlow's PostgreSQL databases.

## What is PgBouncer?

PgBouncer is a lightweight connection pooler for PostgreSQL that:
- Reduces connection overhead by reusing database connections
- Allows thousands of client connections with minimal database connections
- Improves application performance and reduces resource usage
- Provides transaction-level connection pooling

## Files

- **pgbouncer.ini**: Main PgBouncer configuration file
- **userlist.txt**: Database user credentials (MD5 hashed)
- **entrypoint.sh**: Docker entrypoint script that dynamically configures PgBouncer
- **Dockerfile**: Custom PgBouncer Docker image with Alpine Linux

## Quick Start

### 1. Environment Variables

Set these variables in your `.env` file:

```bash
# PostgreSQL credentials
POSTGRES_USER=rideflow
POSTGRES_PASSWORD=your_secure_password

# PgBouncer pool settings (optional, defaults provided)
PGBOUNCER_POOL_MODE=transaction
PGBOUNCER_MAX_CLIENT_CONN=1000
PGBOUNCER_DEFAULT_POOL_SIZE=50
PGBOUNCER_MIN_POOL_SIZE=10
PGBOUNCER_RESERVE_POOL_SIZE=10
```

### 2. Start PgBouncer

```bash
# Start with docker-compose
cd infrastructure/docker-compose
docker-compose up -d pgbouncer

# Verify it's running
docker-compose ps pgbouncer
docker-compose logs pgbouncer
```

### 3. Connect via PgBouncer

Update your application's `DATABASE_URL`:

```bash
# Before (direct connection)
DATABASE_URL=postgresql://rideflow:password@postgres:5432/rideflow

# After (via PgBouncer)
DATABASE_URL=postgresql://rideflow:password@pgbouncer:6432/rideflow
```

## Configuration Details

### Pool Modes

PgBouncer supports three pool modes:

1. **transaction** (recommended for RideFlow)
   - Server connection released after each transaction
   - Best for microservices with short-lived transactions
   - Default mode

2. **session**
   - Server connection released when client disconnects
   - Required for features like prepared statements
   - Higher resource usage

3. **statement**
   - Server connection released after each statement
   - Most aggressive pooling
   - May break multi-statement transactions

### Pool Sizing

Default configuration:
- **max_client_conn**: 1000 - Maximum client connections to PgBouncer
- **default_pool_size**: 50 - Target number of server connections per user/database
- **min_pool_size**: 10 - Minimum server connections kept open
- **reserve_pool_size**: 10 - Additional connections for emergency

#### Calculating Pool Size

Formula: `pool_size = (expected_concurrent_queries / services) * 1.2`

Example:
- 5 microservices
- Each service handles ~20 concurrent queries
- Pool size: (20 / 5) * 1.2 = ~5 connections per service

### Connection Timeouts

- **server_idle_timeout**: 600s - Idle server connections are closed after 10 minutes
- **server_lifetime**: 3600s - Server connections are recycled after 1 hour
- **server_connect_timeout**: 15s - Timeout for establishing server connection
- **query_wait_timeout**: 120s - Maximum time query can wait in queue

## Administration

### Access PgBouncer Admin Console

```bash
# Via psql
psql -h localhost -p 6432 -U postgres pgbouncer

# Or via Docker
docker-compose exec pgbouncer psql -h 127.0.0.1 -p 6432 -U postgres pgbouncer
```

### Useful Admin Commands

```sql
-- Show connection pools
SHOW POOLS;

-- Show databases
SHOW DATABASES;

-- Show client connections
SHOW CLIENTS;

-- Show server connections
SHOW SERVERS;

-- Show statistics
SHOW STATS;

-- Reload configuration
RELOAD;

-- Pause all database connections
PAUSE;

-- Resume all database connections
RESUME;

-- Wait for all queries to complete, then pause
SUSPEND;

-- Shut down PgBouncer
SHUTDOWN;
```

## Monitoring

### Key Metrics to Monitor

1. **Pool Utilization**
   ```sql
   SHOW POOLS;
   ```
   Watch: `cl_active`, `cl_waiting`, `sv_active`, `sv_idle`

2. **Wait Times**
   ```sql
   SHOW STATS;
   ```
   Watch: `avg_query_time`, `avg_wait_time`

3. **Connection Counts**
   - If `cl_waiting > 0`: Increase pool size
   - If `sv_idle > pool_size`: Reduce pool size
   - If `avg_wait_time > 100ms`: Increase pool size or optimize queries

### Health Check

```bash
# Check if PgBouncer is responding
nc -zv localhost 6432

# Or via SQL
psql postgresql://rideflow:password@localhost:6432/rideflow -c "SELECT 1"
```

## Troubleshooting

### Issue: "FATAL: sorry, too many clients already"

**Cause**: `max_client_conn` limit reached

**Solutions**:
1. Increase `PGBOUNCER_MAX_CLIENT_CONN` environment variable
2. Fix connection leaks in application code
3. Reduce connection pool size in application clients

### Issue: "ERROR: prepared statement does not exist"

**Cause**: Using prepared statements with `transaction` pool mode

**Solutions**:
1. Use regular SQL queries instead
2. Switch to `session` pool mode (not recommended)
3. Use direct PostgreSQL connection for that service

### Issue: Slow queries after adding PgBouncer

**Diagnosis**:
```sql
-- Check pool status
SHOW POOLS;

-- Check query times
SHOW STATS;
```

**Solutions**:
1. Increase pool size
2. Switch to `session` mode if needed
3. Optimize application queries
4. Check for connection queuing (`cl_waiting`)

### Issue: Cannot connect to PgBouncer

**Diagnosis**:
```bash
# Check if PgBouncer is running
docker-compose ps pgbouncer

# Check logs
docker-compose logs pgbouncer

# Verify port is open
nc -zv localhost 6432
```

**Solutions**:
1. Verify PgBouncer container is running
2. Check `userlist.txt` has correct credentials
3. Verify PostgreSQL is accessible from PgBouncer
4. Check network configuration

## Security Considerations

1. **Credentials**: Never commit `userlist.txt` with real passwords to version control
2. **MD5 Hashing**: Generate password hashes using:
   ```bash
   echo -n "passwordusername" | md5sum
   # Then prepend "md5" to the hash
   ```
3. **TLS/SSL**: Enable SSL in production by uncommenting SSL settings in `pgbouncer.ini`
4. **Admin Access**: Restrict admin console access in production
5. **Network**: Use private networks in Docker Compose

## Performance Tuning

### For High-Traffic Services

```ini
# Increase pool sizes
default_pool_size = 100
max_client_conn = 2000
reserve_pool_size = 20

# Reduce idle timeout for faster turnover
server_idle_timeout = 300
```

### For Low-Traffic Services

```ini
# Reduce pool sizes to save resources
default_pool_size = 20
max_client_conn = 500
min_pool_size = 5

# Increase idle timeout for stability
server_idle_timeout = 900
```

### For Long-Running Queries

```ini
# Use session mode
pool_mode = session

# Increase timeouts
query_timeout = 0
query_wait_timeout = 300
```

## Migration Considerations

⚠️ **Important**: Always use direct PostgreSQL connection (port 5432) for migrations, not PgBouncer.

```bash
# Migrations (direct)
DATABASE_URL=postgresql://rideflow:password@postgres:5432/rideflow
npx prisma migrate deploy

# Application (pooled)
DATABASE_URL=postgresql://rideflow:password@pgbouncer:6432/rideflow
npm start
```

## References

- [PgBouncer Official Documentation](https://www.pgbouncer.org/)
- [PgBouncer Configuration](https://www.pgbouncer.org/config.html)
- [PostgreSQL Connection Pooling](https://www.postgresql.org/docs/current/runtime-config-connection.html)
- [Docker Hub: PgBouncer](https://hub.docker.com/r/edoburu/pgbouncer)
