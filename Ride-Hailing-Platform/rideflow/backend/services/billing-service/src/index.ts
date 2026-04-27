import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { config } from './config';
import { billingRoutes } from './api/routes';
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  formatters: { level: (label) => ({ level: label }) },
  redact: ['req.headers.authorization', '*.password', '*.token', '*.stripeSecretKey'],
});

const app = express();

// Security
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(compression());

// Stripe webhook needs raw body — mount before json parser
app.use('/api/v1/webhooks/stripe', express.raw({ type: 'application/json' }));

// Parsing (for all other routes)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Health checks
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: config.serviceName, timestamp: new Date().toISOString() });
});

app.get('/ready', (_req, res) => {
  res.json({ status: 'ready', service: config.serviceName });
});

// Routes
app.use('/api/v1', billingRoutes);

// 404
app.use((_req, res) => {
  res.status(404).json({ success: false, data: null, error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

// Error handler
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const isAppError = err instanceof Error && 'statusCode' in err;
  const statusCode = isAppError ? (err as { statusCode: number }).statusCode : 500;
  const code = isAppError && 'code' in err ? (err as { code: string }).code : 'INTERNAL_ERROR';
  const message = statusCode === 500 ? 'An unexpected error occurred' : (err instanceof Error ? err.message : 'Unknown error');
  const details = isAppError && 'details' in err ? (err as { details: unknown }).details : undefined;

  if (statusCode >= 500) {
    logger.error({ err }, 'Unhandled error');
  }

  res.status(statusCode).json({
    success: false,
    data: null,
    error: { code, message, details },
  });
});

// Start
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, `${config.serviceName} started`);
});

// Graceful shutdown
function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down gracefully');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
