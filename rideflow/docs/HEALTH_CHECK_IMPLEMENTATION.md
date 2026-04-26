# Health Check Implementation Guide

This guide explains how to implement enhanced health checks in RideFlow microservices.

## Overview

The enhanced health check system provides:
- Database connectivity monitoring
- Redis/Cache connectivity monitoring
- Memory usage monitoring
- Custom health checks
- Kubernetes-compatible probes (liveness, readiness, startup)

## Quick Start

### 1. Import the Health Check Module

```typescript
import {
  HealthChecker,
  createHealthCheckFunctions,
  registerHealthRoutes,
} from '../../shared/utils/health';
```

### 2. Update Your Service's `index.ts`

Replace the basic health check with the enhanced version:

**Before:**
```typescript
// Basic health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'user-service',
    timestamp: new Date().toISOString(),
  });
});
```

**After:**
```typescript
import { HealthChecker, createHealthCheckFunctions, registerHealthRoutes } from '../../shared/utils/health';
import { prisma } from './database/prisma';

// Create health checker
const healthChecker = new HealthChecker({
  serviceName: 'user-service',
  version: '1.0.0',
  checks: {
    database: createHealthCheckFunctions.database(prisma),
    // Add other checks as needed
  },
});

// Register health routes
registerHealthRoutes(app, healthChecker);
```

### 3. Services with Redis

If your service uses Redis:

```typescript
import { redisClient } from './cache/redis';

const healthChecker = new HealthChecker({
  serviceName: 'user-service',
  version: '1.0.0',
  checks: {
    database: createHealthCheckFunctions.database(prisma),
    redis: createHealthCheckFunctions.redis(redisClient),
  },
});
```

### 4. Services with MongoDB

If your service uses MongoDB:

```typescript
import { mongoClient } from './database/mongodb';

const healthChecker = new HealthChecker({
  serviceName: 'user-service',
  version: '1.0.0',
  checks: {
    database: createHealthCheckFunctions.database(prisma),
    mongodb: createHealthCheckFunctions.mongodb(mongoClient),
  },
});
```

### 5. Services with Kafka

If your service uses Kafka:

```typescript
import { kafkaProducer } from './messaging/kafka';

const healthChecker = new HealthChecker({
  serviceName: 'ride-service',
  version: '1.0.0',
  checks: {
    database: createHealthCheckFunctions.database(prisma),
    redis: createHealthCheckFunctions.redis(redisClient),
    kafka: createHealthCheckFunctions.kafka(kafkaProducer),
  },
});
```

## Services to Update

Update the following services with enhanced health checks:

### Priority 1 - Core Services (Database + Redis)
- [ ] user-service
- [ ] driver-service
- [ ] auth-service
- [ ] payment-service

### Priority 2 - Complex Services (Database + Redis + Kafka/MongoDB)
- [ ] ride-service (Prisma + Redis + Kafka + MongoDB)
- [ ] notification-service (Prisma + Redis + RabbitMQ)
- [ ] matching-service (Redis + Kafka)
- [ ] pricing-service (Prisma + Redis + Kafka)

### Priority 3 - Specialized Services
- [ ] safety-service (Prisma + Redis + MongoDB)
- [ ] pooling-service (Prisma + MongoDB)
- [ ] driver-finance-service (Prisma)
- [ ] sustainability-service (Prisma)
- [ ] loyalty-service
- [ ] subscription-service
- [ ] negotiation-service
- [ ] admin-service
- [ ] ai-service

### Priority 4 - Gateway
- [ ] api-gateway (Redis only, no Prisma)

## Testing Health Checks

After implementation, test each endpoint:

```bash
# Full health check
curl http://localhost:3002/health

# Liveness probe
curl http://localhost:3002/health/live

# Readiness probe
curl http://localhost:3002/health/ready

# Startup probe
curl http://localhost:3002/health/startup
```

## Kubernetes Configuration

Update your Kubernetes deployments to use the new health check endpoints:

```yaml
livenessProbe:
  httpGet:
    path: /health/live
    port: 3002
  initialDelaySeconds: 30
  periodSeconds: 10
  timeoutSeconds: 5
  failureThreshold: 3

readinessProbe:
  httpGet:
    path: /health/ready
    port: 3002
  initialDelaySeconds: 10
  periodSeconds: 5
  timeoutSeconds: 3
  failureThreshold: 3

startupProbe:
  httpGet:
    path: /health/startup
    port: 3002
  initialDelaySeconds: 0
  periodSeconds: 10
  timeoutSeconds: 3
  failureThreshold: 30
```

## Connection Pooling Notes

When using PgBouncer for connection pooling:

1. **Health checks** should use the pooled connection (port 6432)
2. **Migrations** should use the direct connection (port 5432)
3. Update your `DATABASE_URL` to point to PgBouncer: `postgresql://user:pass@pgbouncer:6432/db`
4. Keep a separate `DATABASE_URL_DIRECT` for migrations: `postgresql://user:pass@postgres:5432/db`

## Common Issues

### Issue: Health check times out
**Solution**: Increase timeout or optimize slow dependencies

### Issue: Redis check fails
**Solution**: Verify Redis connection string and that Redis is running

### Issue: Database check fails
**Solution**: Verify DATABASE_URL points to PgBouncer (port 6432) not direct PostgreSQL (port 5432)

## Additional Resources

- Full documentation: `/backend/shared/utils/health/README.md`
- Example implementation: `/backend/shared/utils/health/example.ts`
- PgBouncer configuration: `/infrastructure/docker-compose/pgbouncer/`
