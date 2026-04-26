import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config/index';
import { logger } from './config/logger';
import { analyticsRoutes } from './routes/index';
import { AppError } from './types/index';

// ===========================================
// EXPRESS APP SETUP
// ===========================================
const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.server.corsOrigins,
  credentials: true,
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use(pinoHttp({ logger }));

// ===========================================
// ROUTES
// ===========================================

// Mount analytics routes
app.use('/api/v1/analytics', analyticsRoutes);

// Root health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'analytics-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ===========================================
// ERROR HANDLING
// ===========================================

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Not found',
    path: req.path,
  });
});

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');

  // Handle AppError
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      details: err.details,
    });
  }

  // Handle validation errors
  if (err.name === 'ValidationError' || err.name === 'ZodError') {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: err.errors || err.issues,
    });
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token',
    });
  }

  // Default error response
  const statusCode = err.statusCode || 500;
  const message = config.server.env === 'production' ? 'Internal server error' : err.message;

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(config.server.env === 'development' && { stack: err.stack }),
  });
});

// ===========================================
// SERVER STARTUP
// ===========================================
async function startServer() {
  try {
    // TODO: Initialize database connection
    // await initDatabase();

    // TODO: Initialize Redis connection
    // await initRedis();

    // TODO: Initialize Kafka consumer
    // await initKafkaConsumer();

    // Start HTTP server
    const server = app.listen(config.server.port, () => {
      logger.info(`Analytics Service running on port ${config.server.port}`);
      logger.info(`Environment: ${config.server.env}`);
      logger.info(`API Base URL: http://localhost:${config.server.port}/api/v1/analytics`);
    });

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      logger.info({ signal }, 'Shutdown signal received');

      server.close(async () => {
        // TODO: Close database connection
        // await closeDatabase();

        // TODO: Close Redis connection
        // await closeRedis();

        // TODO: Close Kafka consumer
        // await closeKafkaConsumer();

        logger.info('Server shut down gracefully');
        process.exit(0);
      });

      // Force shutdown after timeout
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 30000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
}

startServer();

export default app;
