# Health Check Module

Comprehensive health check system for RideFlow microservices.

## Features

- Database connectivity checks (PostgreSQL via Prisma)
- Redis connectivity checks
- MongoDB connectivity checks
- Kafka connectivity checks
- Memory usage monitoring
- HTTP service checks
- Kubernetes-compatible probes (liveness, readiness, startup)
- Configurable timeout and retry logic
- Detailed health status reporting

## Usage

### Basic Setup

```typescript
import { HealthChecker, createHealthCheckFunctions } from '@rideflow/shared/utils/health';
import { prisma } from './database/prisma';
import { redisClient } from './cache/redis';

// Create health checker instance
const healthChecker = new HealthChecker({
  serviceName: 'user-service',
  version: '1.0.0',
  checks: {
    database: createHealthCheckFunctions.database(prisma),
    redis: createHealthCheckFunctions.redis(redisClient),
    custom: {
      memory: createHealthCheckFunctions.memory(90), // 90% threshold
    },
  },
});
```

### Express Integration

```typescript
import express from 'express';
import { registerHealthRoutes } from '@rideflow/shared/utils/health';

const app = express();

// Register all health check routes
registerHealthRoutes(app, healthChecker);

// Or register individual endpoints
import { createHealthEndpoints } from '@rideflow/shared/utils/health';
const healthEndpoints = createHealthEndpoints(healthChecker);

app.get('/health', healthEndpoints.health);
app.get('/health/live', healthEndpoints.liveness);
app.get('/health/ready', healthEndpoints.readiness);
```

### Custom Health Checks

```typescript
// Register a custom health check
healthChecker.registerCheck('external-api', async () => {
  try {
    const response = await fetch('https://api.example.com/health');
    if (response.ok) {
      return { status: 'pass', message: 'External API is reachable' };
    }
    return { status: 'fail', message: 'External API returned error' };
  } catch (error) {
    return { status: 'fail', message: error.message };
  }
});
```

## Health Check Endpoints

### `/health`
Full health check including all registered dependencies.

**Response (200 OK - Healthy):**
```json
{
  "status": "healthy",
  "service": "user-service",
  "timestamp": "2025-12-02T10:30:00.000Z",
  "uptime": 3600,
  "checks": {
    "database": {
      "status": "pass",
      "responseTime": 15,
      "message": "Database connection is healthy"
    },
    "redis": {
      "status": "pass",
      "responseTime": 8,
      "message": "Redis connection is healthy"
    }
  },
  "version": "1.0.0",
  "environment": "production"
}
```

**Response (503 Service Unavailable - Unhealthy):**
```json
{
  "status": "unhealthy",
  "service": "user-service",
  "timestamp": "2025-12-02T10:30:00.000Z",
  "uptime": 3600,
  "checks": {
    "database": {
      "status": "fail",
      "responseTime": 5000,
      "message": "Database connection failed",
      "details": "Connection timeout"
    }
  }
}
```

### `/health/live`
Liveness probe - checks if the service is running (for Kubernetes).

**Response (200 OK):**
```json
{
  "status": "alive",
  "timestamp": "2025-12-02T10:30:00.000Z"
}
```

### `/health/ready`
Readiness probe - checks if the service is ready to accept traffic (for Kubernetes).

**Response (200 OK):**
```json
{
  "status": "ready",
  "timestamp": "2025-12-02T10:30:00.000Z"
}
```

**Response (503 Service Unavailable):**
```json
{
  "status": "not ready",
  "timestamp": "2025-12-02T10:30:00.000Z"
}
```

### `/health/startup`
Startup probe - checks if the service has started successfully (for Kubernetes).

## Kubernetes Integration

### Deployment Configuration

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: user-service
spec:
  template:
    spec:
      containers:
      - name: user-service
        image: user-service:latest
        ports:
        - containerPort: 3000
        livenessProbe:
          httpGet:
            path: /health/live
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 3000
          initialDelaySeconds: 10
          periodSeconds: 5
          timeoutSeconds: 3
          failureThreshold: 3
        startupProbe:
          httpGet:
            path: /health/startup
            port: 3000
          initialDelaySeconds: 0
          periodSeconds: 10
          timeoutSeconds: 3
          failureThreshold: 30
```

## Health Status Levels

- **healthy**: All checks passed
- **degraded**: Some checks have warnings but service is operational
- **unhealthy**: One or more critical checks failed

## Check Result Status

- **pass**: Check completed successfully
- **warn**: Check completed with warnings (non-critical)
- **fail**: Check failed (critical issue)

## Best Practices

1. **Keep checks lightweight**: Health checks run frequently, avoid expensive operations
2. **Set appropriate timeouts**: Default is 5 seconds per check
3. **Use readiness for dependencies**: Mark service as not ready if critical dependencies are down
4. **Use liveness sparingly**: Only fail liveness if the service needs to be restarted
5. **Monitor check performance**: Use the responseTime field to identify slow checks
6. **Cache results for high-traffic**: Consider caching health check results for 1-5 seconds

## Connection Pooling Considerations

When using PgBouncer:
- Health checks should use the pooled connection (port 6432)
- Migrations should use direct connection (port 5432)
- Set appropriate pool sizes based on health check frequency
