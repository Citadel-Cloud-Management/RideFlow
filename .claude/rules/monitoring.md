# Observability Rules

## Structured JSON Logging

Use pino for all backend services:

```typescript
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  formatters: {
    level: (label) => ({ level: label }),
  },
  serializers: {
    err: pino.stdSerializers.err,
    req: pino.stdSerializers.req,
    res: pino.stdSerializers.res,
  },
  redact: ['req.headers.authorization', '*.password', '*.token', '*.ssn'],
});
```

- Always log as structured JSON — never `console.log` in production
- Include context: `service`, `requestId`, `userId`, `traceId`
- Redact sensitive fields (auth headers, passwords, tokens, PII)
- Log levels: `error` (failures), `warn` (degraded), `info` (business events), `debug` (development)

## Correlation IDs

Every request gets a unique correlation ID:

```typescript
import { randomUUID } from 'crypto';

app.use((req, res, next) => {
  const requestId = req.headers['x-request-id'] as string ?? randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  req.log = logger.child({ requestId, service: config.serviceName });
  next();
});
```

- Propagate `X-Request-ID` across all inter-service HTTP calls
- Include `correlationId` in Kafka event headers
- Log the correlation ID in every log entry for trace correlation

## RED Metrics

Track these three signals for every service:

| Metric | What | How |
|--------|------|-----|
| **Rate** | Requests per second | Counter per endpoint |
| **Errors** | Error rate (4xx, 5xx) | Counter by status code |
| **Duration** | Response time (p50, p95, p99) | Histogram per endpoint |

```typescript
// Express middleware for RED metrics
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    metrics.httpRequestDuration.observe({ method: req.method, route: req.route?.path ?? 'unknown', status: res.statusCode }, durationMs);
    metrics.httpRequestTotal.inc({ method: req.method, route: req.route?.path ?? 'unknown', status: res.statusCode });
  });
  next();
});
```

## Health Check Endpoints

Every service exposes two endpoints (no auth required):

```typescript
// Liveness — is the process running?
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Readiness — can the service handle traffic?
app.get('/ready', async (req, res) => {
  const checks = {
    database: await checkDatabase(),
    redis: await checkRedis(),
    kafka: await checkKafka(),
  };
  const healthy = Object.values(checks).every(Boolean);
  res.status(healthy ? 200 : 503).json({ status: healthy ? 'ready' : 'degraded', checks });
});
```

- `/health` — Kubernetes liveness probe (restart if down)
- `/ready` — Kubernetes readiness probe (remove from load balancer if not ready)
- Check DB connection, Redis, Kafka connectivity in readiness

## Error Tracking (Sentry)

```typescript
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: config.sentryDsn,
  environment: config.env,
  tracesSampleRate: config.env === 'production' ? 0.1 : 1.0,
  beforeSend(event) {
    // Strip PII before sending
    return event;
  },
});
```

- Capture unhandled exceptions and rejections
- Set Sentry user context (userId, role) on authenticated requests
- Tag errors with service name, environment, and request ID
- Sample traces: 100% in staging, 10% in production

## CloudWatch and Grafana

- Push custom metrics to CloudWatch via `aws-embedded-metrics`
- Standard dashboards per service: request rate, error rate, latency percentiles, CPU/memory
- Alert on: error rate > 5%, p99 latency > 2s, pod restarts, disk usage > 80%
- Dashboard per critical flow: ride lifecycle, payment processing, driver matching

## Kafka Consumer Monitoring

- Track consumer lag per topic/partition
- Alert when lag exceeds threshold (configurable per topic)
- Log every consumed event with eventId, topic, partition, offset
- Track processing duration per event type
