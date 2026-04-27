import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import pino from 'pino';
import pinoHttp from 'pino-http';
import Redis from 'ioredis';
import { config } from './config';
import { createRoutes } from './api/routes';
import { createSuperAdminGuard } from './middleware/auth';

// --- Logger ---

const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  formatters: { level: (label) => ({ level: label }) },
  redact: ['req.headers.authorization', '*.password', '*.token', '*.secret'],
});

// --- Redis ---

const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 3,
  retryStrategy: (times: number) => Math.min(times * 200, 5000),
  lazyConnect: true,
});

redis.on('connect', () => logger.info('Redis connected'));
redis.on('error', (err) => logger.error({ err }, 'Redis connection error'));

// --- Express app ---

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));

// Global rate limit
app.use(rateLimit({
  windowMs: 60_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    error: { code: 'RATE_LIMITED', message: 'Too many requests' },
  },
}));

// --- Health checks (no auth) ---

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: config.serviceName,
    timestamp: new Date().toISOString(),
  });
});

app.get('/ready', async (_req, res) => {
  const checks = {
    redis: redis.status === 'ready',
  };
  const healthy = Object.values(checks).every(Boolean);

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ready' : 'degraded',
    service: config.serviceName,
    checks,
  });
});

// --- Protected routes (SUPER_ADMIN only) ---

const superAdminGuard = createSuperAdminGuard(logger);
const adminRoutes = createRoutes(redis, logger);

app.use('/api/v1/admin', superAdminGuard, adminRoutes);

// --- 404 handler ---

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    data: null,
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  });
});

// --- Error handler ---

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const statusCode = err.statusCode ?? (err.response?.status ?? 500);
  const code = err.code ?? 'INTERNAL_ERROR';
  const message = statusCode >= 500 ? 'An unexpected error occurred' : (err.message ?? 'Request failed');

  if (statusCode >= 500) {
    logger.error({ err }, 'Unhandled error');
  }

  res.status(statusCode).json({
    success: false,
    data: null,
    error: { code, message, ...(err.details && { details: err.details }) },
  });
});

// --- Server startup ---

async function start(): Promise<void> {
  try {
    await redis.connect();
    logger.info('Redis connection established');
  } catch (error) {
    logger.warn({ error }, 'Redis not available at startup, will retry on demand');
  }

  const server = app.listen(config.port, () => {
    logger.info(
      { port: config.port, env: config.nodeEnv },
      `${config.serviceName} started`
    );
  });

  function shutdown(signal: string): void {
    logger.info({ signal }, 'Shutting down gracefully');
    server.close(() => {
      redis.disconnect();
      logger.info('Server shut down');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();

export default app;
