# RideFlow Troubleshooting Guide

## Overview

This guide provides solutions for common issues encountered while developing, deploying, and operating the RideFlow platform.

## Table of Contents

1. [Development Issues](#development-issues)
2. [Service Startup Problems](#service-startup-problems)
3. [Database Issues](#database-issues)
4. [Authentication Problems](#authentication-problems)
5. [Real-time Communication Issues](#real-time-communication-issues)
6. [Payment Processing Issues](#payment-processing-issues)
7. [Performance Troubleshooting](#performance-troubleshooting)
8. [Kubernetes Issues](#kubernetes-issues)
9. [Log Analysis](#log-analysis)
10. [Common Error Codes](#common-error-codes)

---

## Development Issues

### Docker Compose Fails to Start

**Symptoms:**
- Services fail to start with Docker Compose
- Port conflicts or container errors

**Solutions:**

1. **Check for port conflicts:**
   ```bash
   # Check if ports are in use
   netstat -an | grep -E "3000|3001|5432|6379|27017|9092"

   # Kill processes using required ports
   lsof -ti:3000 | xargs kill -9
   ```

2. **Clean Docker environment:**
   ```bash
   # Stop all containers
   docker-compose down -v

   # Remove all containers and volumes
   docker system prune -af --volumes

   # Rebuild and start
   docker-compose up --build
   ```

3. **Check Docker resources:**
   ```bash
   # Increase Docker memory (Docker Desktop settings)
   # Recommended: 8GB RAM, 4 CPUs
   ```

### Node Modules Issues

**Symptoms:**
- `Module not found` errors
- Package version conflicts

**Solutions:**

1. **Clean install:**
   ```bash
   # Remove node_modules and lock files
   rm -rf node_modules package-lock.json

   # Reinstall
   npm install
   ```

2. **Check Node version:**
   ```bash
   # Verify Node.js version (should be 20.x)
   node -v

   # Use nvm to switch versions
   nvm use 20
   ```

3. **Clear npm cache:**
   ```bash
   npm cache clean --force
   ```

### TypeScript Compilation Errors

**Symptoms:**
- Type errors on build
- `Cannot find module` for types

**Solutions:**

1. **Rebuild TypeScript:**
   ```bash
   # Clean and rebuild
   npm run build -- --clean

   # Check tsconfig.json paths
   ```

2. **Update type definitions:**
   ```bash
   npm install @types/node@latest
   ```

---

## Service Startup Problems

### Service Fails to Connect to Database

**Symptoms:**
- `ECONNREFUSED` errors
- `Connection timeout` to PostgreSQL/MongoDB

**Diagnosis:**

```bash
# Check if database is running
docker ps | grep postgres

# Test database connection
docker exec -it rideflow-postgres psql -U postgres -c "\l"

# Check logs
docker logs rideflow-postgres
```

**Solutions:**

1. **Wait for database health check:**
   ```yaml
   # In docker-compose.yml, services depend on healthy database
   depends_on:
     postgres:
       condition: service_healthy
   ```

2. **Verify connection string:**
   ```bash
   # Check DATABASE_URL format
   postgresql://user:password@host:port/database
   ```

3. **Reset database:**
   ```bash
   docker-compose down -v
   docker volume rm rideflow_postgres_data
   docker-compose up -d postgres
   ```

### Redis Connection Failures

**Symptoms:**
- `Redis connection to localhost:6379 failed`
- Rate limiting not working

**Solutions:**

1. **Check Redis status:**
   ```bash
   docker exec -it rideflow-redis redis-cli ping
   # Should return: PONG
   ```

2. **Verify Redis URL:**
   ```bash
   # Should be redis://localhost:6379 or redis://redis:6379 in Docker
   ```

3. **Check memory:**
   ```bash
   docker exec -it rideflow-redis redis-cli info memory
   ```

### Kafka Connection Issues

**Symptoms:**
- `KafkaJSConnectionError`
- Events not being published/consumed

**Solutions:**

1. **Check Kafka broker status:**
   ```bash
   docker exec -it rideflow-kafka kafka-broker-api-versions \
     --bootstrap-server localhost:9092
   ```

2. **List topics:**
   ```bash
   docker exec -it rideflow-kafka kafka-topics \
     --bootstrap-server localhost:9092 --list
   ```

3. **Check Zookeeper:**
   ```bash
   docker exec -it rideflow-zookeeper zkCli.sh -server localhost:2181 stat /
   ```

4. **Recreate topics:**
   ```bash
   docker exec -it rideflow-kafka kafka-topics \
     --bootstrap-server localhost:9092 \
     --create --topic ride-events --partitions 3 --replication-factor 1
   ```

---

## Database Issues

### Prisma Migration Failures

**Symptoms:**
- `P3009: migrate found failed migrations`
- Schema out of sync

**Solutions:**

1. **Reset migrations (development only):**
   ```bash
   npx prisma migrate reset
   ```

2. **Resolve failed migrations:**
   ```bash
   # Mark migration as applied
   npx prisma migrate resolve --applied "migration_name"

   # Or mark as rolled back
   npx prisma migrate resolve --rolled-back "migration_name"
   ```

3. **Generate fresh migration:**
   ```bash
   npx prisma migrate dev --name fix_schema
   ```

### Database Connection Pool Exhaustion

**Symptoms:**
- `too many connections`
- Slow queries, timeouts

**Solutions:**

1. **Check active connections:**
   ```sql
   SELECT count(*) FROM pg_stat_activity;
   ```

2. **Configure connection pool:**
   ```typescript
   // In Prisma schema
   datasource db {
     url = env("DATABASE_URL")
     // Add connection pool settings
     // ?connection_limit=10&pool_timeout=30
   }
   ```

3. **Kill idle connections:**
   ```sql
   SELECT pg_terminate_backend(pid)
   FROM pg_stat_activity
   WHERE state = 'idle'
   AND query_start < now() - interval '1 hour';
   ```

### MongoDB Query Performance

**Symptoms:**
- Slow location queries
- High CPU on MongoDB

**Solutions:**

1. **Check indexes:**
   ```javascript
   db.ride_locations.getIndexes()
   ```

2. **Create missing indexes:**
   ```javascript
   db.ride_locations.createIndex({ rideId: 1, timestamp: -1 })
   db.ride_locations.createIndex({ location: "2dsphere" })
   ```

3. **Explain slow queries:**
   ```javascript
   db.ride_locations.find({ rideId: "..." }).explain("executionStats")
   ```

---

## Authentication Problems

### JWT Token Invalid

**Symptoms:**
- `JsonWebTokenError: invalid signature`
- `TokenExpiredError`

**Solutions:**

1. **Check JWT_SECRET consistency:**
   ```bash
   # Ensure same secret across all services
   echo $JWT_SECRET
   ```

2. **Verify token format:**
   ```bash
   # Decode token (use jwt.io or)
   echo "eyJ..." | cut -d. -f2 | base64 -d
   ```

3. **Check clock synchronization:**
   ```bash
   # Ensure server clocks are synchronized
   date
   ```

### OTP Not Received

**Symptoms:**
- SMS not delivered
- OTP verification fails

**Solutions:**

1. **Check Twilio configuration:**
   ```bash
   # Verify Twilio credentials
   curl -X GET "https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID" \
     -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN"
   ```

2. **Verify phone number format:**
   ```javascript
   // Should be E.164 format: +2341234567890
   ```

3. **Check OTP in Redis:**
   ```bash
   docker exec -it rideflow-redis redis-cli GET "otp:+2341234567890"
   ```

4. **Review notification service logs:**
   ```bash
   docker logs rideflow-notification-service --tail 100
   ```

### OAuth Login Failures

**Symptoms:**
- `invalid_grant` error
- Social login redirect fails

**Solutions:**

1. **Verify OAuth credentials:**
   - Check Google/Apple/Facebook developer console
   - Ensure redirect URIs match

2. **Check callback URLs:**
   ```
   Development: http://localhost:3000/auth/callback
   Production: https://api.rideflow.com/auth/callback
   ```

3. **Review token exchange:**
   ```bash
   # Check auth service logs for OAuth errors
   docker logs rideflow-auth-service | grep -i oauth
   ```

---

## Real-time Communication Issues

### WebSocket Connection Drops

**Symptoms:**
- Location updates stop
- Riders don't see driver movement

**Solutions:**

1. **Check SignalR/WebSocket status:**
   ```bash
   # Test WebSocket connection
   wscat -c "ws://localhost:3000/socket"
   ```

2. **Verify network configuration:**
   - Check firewall allows WebSocket (port 443/80)
   - Verify load balancer sticky sessions or SignalR backplane

3. **Review connection logs:**
   ```bash
   docker logs rideflow-api-gateway | grep -i socket
   ```

4. **Check Redis pub/sub:**
   ```bash
   docker exec -it rideflow-redis redis-cli monitor
   ```

### Location Updates Not Broadcasting

**Symptoms:**
- Driver location not updating for rider
- Stale location data

**Solutions:**

1. **Verify Kafka topic:**
   ```bash
   docker exec -it rideflow-kafka kafka-console-consumer \
     --bootstrap-server localhost:9092 \
     --topic location-events --from-beginning
   ```

2. **Check ride service processing:**
   ```bash
   docker logs rideflow-ride-service | grep -i location
   ```

3. **Verify Redis geospatial data:**
   ```bash
   docker exec -it rideflow-redis redis-cli \
     GEOPOS driver:locations driver_123
   ```

---

## Payment Processing Issues

### Payment Fails

**Symptoms:**
- `Card declined` errors
- Payment stuck in pending

**Solutions:**

1. **Check payment provider status:**
   - Paystack: https://status.paystack.com
   - Stripe: https://status.stripe.com

2. **Verify API keys:**
   ```bash
   # Test Paystack connection
   curl -H "Authorization: Bearer $PAYSTACK_SECRET_KEY" \
     https://api.paystack.co/bank
   ```

3. **Review payment logs:**
   ```bash
   docker logs rideflow-payment-service | grep -i error
   ```

4. **Check webhook delivery:**
   - Verify webhook URL is accessible
   - Check webhook signature validation

### Refund Processing Stuck

**Solutions:**

1. **Check refund status:**
   ```sql
   SELECT * FROM refunds WHERE status = 'pending' AND created_at < now() - interval '1 hour';
   ```

2. **Manually trigger retry:**
   ```bash
   curl -X POST http://localhost:3006/internal/refunds/retry
   ```

---

## Performance Troubleshooting

### High API Latency

**Diagnosis:**

```bash
# Check response times
curl -w "@curl-format.txt" -o /dev/null -s "http://localhost:3000/api/health"

# curl-format.txt content:
#     time_namelookup:  %{time_namelookup}\n
#     time_connect:  %{time_connect}\n
#     time_starttransfer:  %{time_starttransfer}\n
#     time_total:  %{time_total}\n
```

**Solutions:**

1. **Check database query times:**
   ```sql
   SELECT query, calls, total_time, mean_time
   FROM pg_stat_statements
   ORDER BY mean_time DESC LIMIT 10;
   ```

2. **Review Redis latency:**
   ```bash
   docker exec -it rideflow-redis redis-cli --latency
   ```

3. **Check service CPU/memory:**
   ```bash
   docker stats
   ```

4. **Enable query logging:**
   ```typescript
   // Prisma query logging
   const prisma = new PrismaClient({
     log: ['query', 'info', 'warn', 'error'],
   });
   ```

### Memory Leaks

**Symptoms:**
- Service restarts frequently
- Memory usage grows over time

**Solutions:**

1. **Monitor memory usage:**
   ```bash
   docker stats --format "table {{.Name}}\t{{.MemUsage}}"
   ```

2. **Generate heap snapshot:**
   ```javascript
   // Add to service
   const v8 = require('v8');
   const fs = require('fs');

   function createHeapSnapshot() {
     const snapshotFile = `/tmp/heap-${Date.now()}.heapsnapshot`;
     v8.writeHeapSnapshot(snapshotFile);
   }
   ```

3. **Check for event listener leaks:**
   ```javascript
   process.on('warning', (warning) => {
     console.warn(warning.name);
     console.warn(warning.message);
     console.warn(warning.stack);
   });
   ```

---

## Kubernetes Issues

### Pod CrashLoopBackOff

**Diagnosis:**

```bash
# Check pod status
kubectl get pods -n rideflow

# View pod events
kubectl describe pod <pod-name> -n rideflow

# Check logs
kubectl logs <pod-name> -n rideflow --previous
```

**Solutions:**

1. **Check resource limits:**
   ```yaml
   resources:
     limits:
       memory: "512Mi"
       cpu: "500m"
     requests:
       memory: "256Mi"
       cpu: "250m"
   ```

2. **Verify environment variables:**
   ```bash
   kubectl exec -it <pod-name> -n rideflow -- env | grep DATABASE
   ```

3. **Check liveness/readiness probes:**
   ```yaml
   livenessProbe:
     httpGet:
       path: /health
       port: 3000
     initialDelaySeconds: 30
     periodSeconds: 10
   ```

### Service Not Reachable

**Solutions:**

1. **Check service endpoints:**
   ```bash
   kubectl get endpoints <service-name> -n rideflow
   ```

2. **Test internal DNS:**
   ```bash
   kubectl run -it --rm debug --image=busybox -- nslookup auth-service.rideflow.svc.cluster.local
   ```

3. **Verify network policies:**
   ```bash
   kubectl get networkpolicies -n rideflow
   ```

---

## Log Analysis

### Centralized Logging

Access logs in Azure Log Analytics:

```kusto
// Find errors in last hour
ContainerLog
| where TimeGenerated > ago(1h)
| where LogEntry contains "error" or LogEntry contains "Error"
| project TimeGenerated, ContainerName, LogEntry
| order by TimeGenerated desc
```

### Service-Specific Logs

**Auth Service:**
```bash
docker logs rideflow-auth-service 2>&1 | grep -E "(ERROR|WARN|login|token)"
```

**Ride Service:**
```bash
docker logs rideflow-ride-service 2>&1 | grep -E "(ride|match|driver)"
```

**Payment Service:**
```bash
docker logs rideflow-payment-service 2>&1 | grep -E "(payment|charge|refund)"
```

### Log Levels

Set log level via environment:
```bash
LOG_LEVEL=debug  # debug, info, warn, error
```

---

## Common Error Codes

| Code | Meaning | Solution |
|------|---------|----------|
| `AUTH001` | Invalid credentials | Check phone/password |
| `AUTH002` | Token expired | Refresh token |
| `AUTH003` | Invalid OTP | Request new OTP |
| `RIDE001` | No drivers available | Wait or expand radius |
| `RIDE002` | Ride already cancelled | Refresh ride status |
| `RIDE003` | Invalid ride state | Check ride lifecycle |
| `PAY001` | Payment method declined | Try different card |
| `PAY002` | Insufficient funds | Top up wallet |
| `PAY003` | Payment timeout | Retry payment |
| `MATCH001` | Matching timeout | Retry request |
| `LOC001` | Location unavailable | Enable location services |

---

## Getting Help

If you cannot resolve an issue:

1. **Check existing issues:** Search GitHub issues
2. **Collect information:**
   - Service logs
   - Request/response details
   - Environment configuration
   - Steps to reproduce
3. **Create issue:** Use the issue template with collected information
4. **Contact team:** Reach out on Slack #platform-support

---

## Related Documentation

- [Development Setup](./DEVELOPMENT_SETUP.md)
- [Environment Variables](./ENVIRONMENT_VARIABLES.md)
- [Architecture Overview](../architecture/ARCHITECTURE.md)
