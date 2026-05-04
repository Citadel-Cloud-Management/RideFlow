import express, { Application, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { createServer, Server } from 'http';
import pino from 'pino';

// ===========================================
// TYPES
// ===========================================

export interface ServiceConfig {
  /** Service name used in logging and tracing */
  readonly name: string;
  /** Port to listen on */
  readonly port: number;
  /** Function to register service-specific routes */
  readonly routes: (app: Application) => void;
  /** Optional readiness check functions returning health status per dependency */
  readonly readinessChecks?: () => Promise<Record<string, boolean>>;
  /** Optional cleanup function called during graceful shutdown */
  readonly onShutdown?: () => Promise<void>;
  /** Allowed CORS origins (defaults to env CORS_ORIGINS or localhost) */
  readonly corsOrigins?: string[];
  /** Max request body size (default: '1mb') */
  readonly bodyLimit?: string;
  /** Enable gzip compression (default: true) */
  readonly enableCompression?: boolean;
}

// ===========================================
// BOOTSTRAP
// ===========================================

/**
 * Standardized Express service bootstrap.
 *
 * Sets up security headers, CORS, compression, health endpoints,
 * error handling, and graceful shutdown for any RideFlow microservice.
 *
 * @example
 * ```typescript
 * bootstrapService({
 *   name: 'ride-service',
 *   port: 3004,
 *   routes: (app) => {
 *     app.use('/api/v1/rides', rideRoutes);
 *   },
 *   readinessChecks: async () => ({
 *     database: await checkDb(),
 *     redis: await checkRedis(),
 *   }),
 * });
 * ```
 */
export async function bootstrapService(config: ServiceConfig): Promise<Server> {
  const logger = pino({
    level: process.env.LOG_LEVEL ?? 'info',
    name: config.name,
    formatters: {
      level: (label) => ({ level: label }),
    },
  });

  const app = express();

  // --- Security ---
  app.use(helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
  }));

  // --- CORS ---
  const origins = config.corsOrigins
    ?? process.env.CORS_ORIGINS?.split(',')
    ?? ['http://localhost:3000', 'http://localhost:5173'];

  app.use(cors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    maxAge: 86400,
  }));

  // --- Compression ---
  if (config.enableCompression !== false) {
    app.use(compression({ threshold: 1024 }));
  }

  // --- Body parsing ---
  app.use(express.json({ limit: config.bodyLimit ?? '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: config.bodyLimit ?? '1mb' }));

  // --- Request ID ---
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const requestId = (req.headers['x-request-id'] as string) ?? crypto.randomUUID();
    req.headers['x-request-id'] = requestId;
    next();
  });

  // --- Health endpoints (no auth) ---
  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: config.name,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  app.get('/ready', async (_req: Request, res: Response) => {
    if (!config.readinessChecks) {
      return res.status(200).json({ status: 'ready', checks: {} });
    }

    try {
      const checks = await config.readinessChecks();
      const healthy = Object.values(checks).every(Boolean);
      res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ready' : 'degraded',
        checks,
      });
    } catch (error) {
      res.status(503).json({
        status: 'error',
        checks: { readinessCheck: false },
      });
    }
  });

  // --- Service routes ---
  config.routes(app);

  // --- Global error handler ---
  app.use((err: Error & { statusCode?: number; code?: string; details?: unknown },
           req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err.statusCode ?? 500;
    const isOperational = statusCode < 500;

    if (!isOperational) {
      logger.error({ err, requestId: req.headers['x-request-id'] }, err.message);
    }

    res.status(statusCode).json({
      success: false,
      data: null,
      error: {
        code: err.code ?? 'INTERNAL_ERROR',
        message: isOperational ? err.message : 'An unexpected error occurred',
        ...(err.details && isOperational ? { details: err.details } : {}),
      },
    });
  });

  // --- 404 handler ---
  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      data: null,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  // --- Start server ---
  const server = createServer(app);

  return new Promise<Server>((resolve) => {
    server.listen(config.port, () => {
      logger.info({ service: config.name, port: config.port }, 'Service started');
      resolve(server);
    });
  });
}

/**
 * Set up graceful shutdown handlers for a running server.
 */
export function setupGracefulShutdown(
  server: Server,
  config: Pick<ServiceConfig, 'name' | 'onShutdown'>
): void {
  const logger = pino({ name: config.name });
  let isShuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info({ signal, service: config.name }, 'Graceful shutdown initiated');

    // Stop accepting new connections
    server.close(async () => {
      try {
        if (config.onShutdown) {
          await config.onShutdown();
        }
        logger.info({ service: config.name }, 'Graceful shutdown complete');
        process.exit(0);
      } catch (error) {
        logger.error({ error, service: config.name }, 'Error during shutdown');
        process.exit(1);
      }
    });

    // Force exit after 30s
    setTimeout(() => {
      logger.error({ service: config.name }, 'Forced shutdown after timeout');
      process.exit(1);
    }, 30000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
