/**
 * RideFlow Onboarding Service
 *
 * Manages the signup-to-first-ride flow for new SaaS tenants.
 * Port 3022 by default.
 */

import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import pino from 'pino';
import { ZodError } from 'zod';
import { config } from './config';
import { onboardingRoutes } from './api/routes';
import { getRedisClient } from './services/onboardingService';

const logger = pino({ name: 'onboarding-service' });

const app: Application = express();

// --- Security middleware ---
app.use(helmet());
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
}));
app.use(compression());

// --- Body parsing ---
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// --- Request logging ---
app.use((req: Request, _res: Response, next: NextFunction) => {
  logger.info({ method: req.method, url: req.url }, 'Incoming request');
  next();
});

// --- Health checks ---
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'onboarding-service',
    timestamp: new Date().toISOString(),
  });
});

app.get('/ready', async (_req: Request, res: Response) => {
  try {
    const redis = getRedisClient();
    await redis.ping();
    res.status(200).json({
      status: 'ready',
      checks: { redis: true },
    });
  } catch {
    res.status(503).json({
      status: 'degraded',
      checks: { redis: false },
    });
  }
});

// --- API routes ---
app.use('/api/v1/onboarding', onboardingRoutes);

// --- 404 handler ---
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    data: null,
    error: { code: 'NOT_FOUND', message: 'The requested resource was not found' },
  });
});

// --- Global error handler ---
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  // Zod validation errors -> 400
  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    logger.warn({ path: req.url, details }, 'Validation failed');
    return res.status(400).json({
      success: false,
      data: null,
      error: { code: 'VALIDATION_FAILED', message: 'Request validation failed', details },
    });
  }

  // Axios upstream errors -> forward status or 502
  if (err && 'isAxiosError' in err && (err as any).isAxiosError) {
    const axiosErr = err as any;
    const status = axiosErr.response?.status ?? 502;
    const upstream = axiosErr.response?.data?.error ?? { code: 'UPSTREAM_ERROR', message: 'Upstream service error' };
    logger.error({ path: req.url, status, upstream }, 'Upstream call failed');
    return res.status(status).json({
      success: false,
      data: null,
      error: upstream,
    });
  }

  // Generic internal error
  logger.error({ err, path: req.url }, 'Unhandled error');
  return res.status(500).json({
    success: false,
    data: null,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
});

// --- Graceful shutdown ---
let server: ReturnType<typeof app.listen>;

function gracefulShutdown(signal: string): void {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  if (server) {
    server.close(() => {
      getRedisClient()
        .quit()
        .then(() => {
          logger.info('Redis disconnected');
          process.exit(0);
        })
        .catch(() => process.exit(1));
    });
  } else {
    process.exit(0);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// --- Start ---
server = app.listen(config.port, () => {
  logger.info(`Onboarding service running on port ${config.port}`);
  logger.info(`Environment: ${config.nodeEnv}`);
});

export default app;
