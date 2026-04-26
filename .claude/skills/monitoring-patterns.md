# Observability Patterns

> Monitoring, logging, metrics, and tracing patterns for RideFlow services.

## Pino Structured Logging

### Logger Setup

```typescript
// src/logger.ts
import pino from 'pino';

export const logger = pino({
  name: process.env.SERVICE_NAME ?? 'rideflow',
  level: process.env.LOG_LEVEL ?? 'info',
  formatters: {
    level: (label) => ({ level: label }),
    bindings: (bindings) => ({
      pid: bindings.pid,
      host: bindings.hostname,
      service: process.env.SERVICE_NAME,
      version: process.env.npm_package_version,
      environment: process.env.NODE_ENV,
    }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'token',
      'refreshToken',
      'creditCard',
      'ssn',
      '*.password',
      '*.token',
      '*.secret',
    ],
    censor: '[REDACTED]',
  },
  serializers: {
    req: pino.stdSerializers.req,
    res: pino.stdSerializers.res,
    err: pino.stdSerializers.err,
  },
  // Pretty print in development only
  ...(process.env.NODE_ENV === 'development' && {
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'HH:MM:ss.l',
        ignore: 'pid,hostname',
      },
    },
  }),
});
```

### HTTP Request Logging

```typescript
// src/middleware/requestLogger.ts
import { pinoHttp } from 'pino-http';
import { logger } from '../logger';

export const requestLogger = pinoHttp({
  logger,
  autoLogging: {
    ignore: (req) => {
      // Skip health check noise
      return req.url === '/health' || req.url === '/health/ready';
    },
  },
  customLogLevel: (_req, res, err) => {
    if (err || (res.statusCode && res.statusCode >= 500)) return 'error';
    if (res.statusCode && res.statusCode >= 400) return 'warn';
    return 'info';
  },
  customSuccessMessage: (req, res) => {
    return `${req.method} ${req.url} ${res.statusCode}`;
  },
  customErrorMessage: (req, _res, err) => {
    return `${req.method} ${req.url} failed: ${err.message}`;
  },
  customProps: (req) => ({
    correlationId: (req as any).correlationId,
    userId: (req as any).user?.id,
  }),
});
```

## Correlation IDs

### End-to-End Request Tracing

```typescript
// src/middleware/correlationId.ts
import { randomUUID } from 'crypto';
import { AsyncLocalStorage } from 'async_hooks';

interface RequestContext {
  correlationId: string;
  userId?: string;
  traceId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const correlationId = (req.headers['x-correlation-id'] as string) ?? randomUUID();
  const traceId = (req.headers['x-trace-id'] as string) ?? randomUUID();

  (req as any).correlationId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-Trace-ID', traceId);

  const context: RequestContext = { correlationId, traceId };

  requestContext.run(context, () => {
    next();
  });
}

// Access correlation ID anywhere in the call stack
export function getCorrelationId(): string {
  return requestContext.getStore()?.correlationId ?? 'no-context';
}
```

### Propagating Between Services

```typescript
// src/lib/httpClient.ts
import axios from 'axios';
import { getCorrelationId } from '../middleware/correlationId';

export const serviceClient = axios.create({
  timeout: 10000,
});

serviceClient.interceptors.request.use((config) => {
  const correlationId = getCorrelationId();
  config.headers['X-Correlation-ID'] = correlationId;
  config.headers['X-Source-Service'] = process.env.SERVICE_NAME;
  return config;
});
```

## AWS CloudWatch Metrics (Primary)

### CloudWatch EMF (Embedded Metric Format) Setup

```typescript
// src/metrics.ts
import { createMetricsLogger, Unit } from 'aws-embedded-metrics';

export async function publishMetrics(
  service: string,
  metricName: string,
  value: number,
  unit: Unit,
  dimensions?: Record<string, string>
): Promise<void> {
  const metrics = createMetricsLogger();
  metrics.setNamespace('RideFlow');
  metrics.setDimensions({
    Service: service,
    Environment: process.env.NODE_ENV ?? 'development',
    ...dimensions,
  });
  metrics.putMetric(metricName, value, unit);
  await metrics.flush();
}
```

### Metrics Middleware (CloudWatch)

```typescript
// src/middleware/metricsMiddleware.ts
import { publishMetrics } from '../metrics';
import { Unit } from 'aws-embedded-metrics';

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const route = req.route?.path ?? req.path;

    publishMetrics(
      process.env.SERVICE_NAME ?? 'unknown',
      'RequestLatency',
      durationMs,
      Unit.Milliseconds,
      { Method: req.method, Route: route, StatusCode: String(res.statusCode) }
    );

    if (res.statusCode >= 500) {
      publishMetrics(
        process.env.SERVICE_NAME ?? 'unknown',
        'ServerErrors',
        1,
        Unit.Count,
        { Route: route }
      );
    }
  });

  next();
}
```

### Business Metrics

```typescript
// Ride metrics
await publishMetrics('ride-service', 'ActiveRides', count, Unit.Count);
await publishMetrics('ride-service', 'RideRequests', 1, Unit.Count, { VehicleType: type });
await publishMetrics('matching-service', 'DriverMatchTime', matchMs, Unit.Milliseconds);

// Payment metrics
await publishMetrics('payment-service', 'PaymentProcessingTime', durationMs, Unit.Milliseconds, {
  PaymentMethod: method, Status: status
});
await publishMetrics('payment-service', 'PaymentFailures', 1, Unit.Count, {
  Gateway: gateway, ErrorCode: code
});
```

## AWS CloudWatch Dashboards

### Key Dashboard Widgets (CloudWatch Metrics Insights)

```sql
-- Request Rate (per service)
SELECT AVG(RequestLatency) FROM RideFlow WHERE Service = 'api-gateway' GROUP BY Route

-- Error Rate
SELECT SUM(ServerErrors) FROM RideFlow GROUP BY Service ORDER BY SUM() DESC

-- P95 Latency
SELECT p95(RequestLatency) FROM RideFlow WHERE Service = 'ride-service'

-- Active Rides
SELECT MAX(ActiveRides) FROM RideFlow WHERE Service = 'ride-service'

-- Driver Match Time P99
SELECT p99(DriverMatchTime) FROM RideFlow WHERE Service = 'matching-service'

-- Payment Failures
SELECT SUM(PaymentFailures) FROM RideFlow WHERE Service = 'payment-service' GROUP BY Gateway
```

## AWS X-Ray Tracing

```typescript
// src/xray.ts
import AWSXRay from 'aws-xray-sdk-core';
import AWSXRayExpress from 'aws-xray-sdk-express';

// Capture all AWS SDK calls
AWSXRay.captureAWS(require('aws-sdk'));

// Capture HTTP(s) calls
AWSXRay.captureHTTPsGlobal(require('http'));
AWSXRay.captureHTTPsGlobal(require('https'));

// Express middleware (add FIRST and LAST)
app.use(AWSXRayExpress.openSegment(process.env.SERVICE_NAME ?? 'rideflow'));
// ... routes ...
app.use(AWSXRayExpress.closeSegment());

// Custom subsegments for business logic
const subsegment = AWSXRay.getSegment()?.addNewSubsegment('driver-matching');
try {
  const result = await matchDriver(rideRequest);
  subsegment?.addAnnotation('driverId', result.driverId);
  subsegment?.addMetadata('matchDetails', result);
} catch (err) {
  subsegment?.addError(err as Error);
  throw err;
} finally {
  subsegment?.close();
}
```

## AWS CloudWatch Container Insights

EKS Container Insights provides automatic collection of:
- CPU/memory utilization per pod
- Network I/O per pod
- Disk I/O per pod
- Pod restart counts
- Cluster-level metrics

Enable via:
```bash
# Enable Container Insights on EKS cluster
aws eks update-cluster-config \
  --name rideflow-production \
  --logging '{"clusterLogging":[{"types":["api","audit","authenticator","controllerManager","scheduler"],"enabled":true}]}'

# Install CloudWatch agent as DaemonSet
kubectl apply -f https://raw.githubusercontent.com/aws-samples/amazon-cloudwatch-container-insights/latest/k8s-deployment-manifest-templates/deployment-mode/daemonSet/container-insights-monitoring/quickstart/cwagent-fluentd-quickstart.yaml
```

## Sentry Integration

```typescript
// src/sentry.ts
import * as Sentry from '@sentry/node';
import { ProfilingIntegration } from '@sentry/profiling-node';

export function initSentry(): void {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    release: process.env.npm_package_version,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    profilesSampleRate: 0.1,
    integrations: [
      new Sentry.Integrations.Http({ tracing: true }),
      new Sentry.Integrations.Express({ app }),
      new Sentry.Integrations.Prisma({ client: prisma }),
      new ProfilingIntegration(),
    ],
    beforeSend(event) {
      // Scrub sensitive data
      if (event.request?.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
      }
      return event;
    },
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'Network request failed',
      'AbortError',
    ],
  });
}

// Express middleware order:
// 1. Sentry.Handlers.requestHandler() - FIRST
// 2. Sentry.Handlers.tracingHandler()
// 3. ... your routes ...
// 4. Sentry.Handlers.errorHandler() - BEFORE your error handler
// 5. Your error handler - LAST
```

### Custom Sentry Context

```typescript
// Add context to Sentry events
Sentry.setUser({ id: user.id, email: user.email });
Sentry.setTag('service', process.env.SERVICE_NAME);
Sentry.setContext('ride', { rideId, status, driverId });

// Capture with extra context
Sentry.captureException(error, {
  extra: {
    correlationId,
    rideId,
    input: sanitizedInput,
  },
  tags: {
    feature: 'ride-matching',
    severity: 'high',
  },
});
```

## Alerting Rules

| Alert | Condition | Severity | Channel |
|-------|-----------|----------|---------|
| High Error Rate | 5xx rate > 5% for 5 min | Critical | PagerDuty + Slack |
| High Latency | P95 > 2s for 5 min | Warning | Slack |
| Service Down | Health check fails 3x | Critical | PagerDuty |
| Memory Leak | RSS growing > 100MB/hr | Warning | Slack |
| DB Connection Pool | > 80% utilized | Warning | Slack |
| Driver Match Slow | P99 > 120s | Critical | PagerDuty + Slack |
| Payment Failures | > 10 failures in 5 min | Critical | PagerDuty |
| Pod Restarts | > 3 restarts in 15 min | Warning | Slack |

## AWS CloudWatch Alarms

```bash
# Create CloudWatch Alarm for high error rate
aws cloudwatch put-metric-alarm \
  --alarm-name "RideFlow-HighErrorRate" \
  --namespace "RideFlow" \
  --metric-name "ServerErrors" \
  --dimensions Name=Service,Value=api-gateway \
  --statistic Sum \
  --period 300 \
  --threshold 50 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 2 \
  --alarm-actions "arn:aws:sns:us-east-1:ACCOUNT:rideflow-alerts" \
  --treat-missing-data notBreaching

# Create CloudWatch Alarm for high latency
aws cloudwatch put-metric-alarm \
  --alarm-name "RideFlow-HighLatency-P95" \
  --namespace "RideFlow" \
  --metric-name "RequestLatency" \
  --extended-statistic "p95" \
  --period 300 \
  --threshold 2000 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 2 \
  --alarm-actions "arn:aws:sns:us-east-1:ACCOUNT:rideflow-alerts"
```

## AWS CloudWatch Logs Insights

```sql
-- Find all errors in ride-service
fields @timestamp, @message
| filter @logStream like /ride-service/
| filter level = 'error'
| sort @timestamp desc
| limit 50

-- Slow requests (>1000ms)
fields @timestamp, method, url, duration
| filter duration > 1000
| sort duration desc
| limit 20

-- Payment failures by gateway
fields @timestamp, gateway, errorCode, message
| filter @logStream like /payment-service/
| filter level = 'error'
| stats count() as failures by gateway, errorCode
| sort failures desc
```
