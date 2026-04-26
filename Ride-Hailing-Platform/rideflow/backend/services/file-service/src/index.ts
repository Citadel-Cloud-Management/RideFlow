import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './config/logger';
import { fileRoutes } from './routes';

const app = express();

// Middleware
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json());
app.use(pinoHttp({ logger }));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'file-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Readiness probe
app.get('/ready', (req, res) => {
  // Could add S3 connectivity check here
  res.json({ status: 'ready' });
});

// Liveness probe
app.get('/live', (req, res) => {
  res.json({ status: 'live' });
});

// API routes
app.use('/api/v1/files', fileRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ error: err.message, stack: err.stack, path: req.path }, 'Unhandled error');

  res.status(500).json({
    success: false,
    error: config.isProduction ? 'Internal server error' : err.message,
  });
});

// Start server
const server = app.listen(config.port, () => {
  logger.info(`File Service running on port ${config.port}`);
  logger.info(`Environment: ${config.nodeEnv}`);
  logger.info(`S3 Bucket: ${config.aws.bucket}`);
});

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}, starting graceful shutdown...`);

  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });

  setTimeout(() => {
    logger.warn('Forced shutdown after timeout');
    process.exit(1);
  }, 30000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;
