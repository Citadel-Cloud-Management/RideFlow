import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config/index';
import { logger } from './config/logger';
import { adminAuthMiddleware } from './middleware/auth';
import adminRoutes from './routes/index';
import { redis } from './database/redis';

// ===========================================
// EXPRESS APP SETUP
// ===========================================
const app = express();

// Middleware
app.use(helmet());
app.use(cors({
  origin: config.server.corsOrigins,
  credentials: true,
}));
app.use(express.json());
app.use(pinoHttp({ logger }));

// ===========================================
// ROUTES
// ===========================================

// Health check (no auth)
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'admin-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Public auth routes
app.post('/api/v1/admin/auth/login', adminRoutes);

// Protected routes
app.use('/api/v1/admin', adminAuthMiddleware, adminRoutes);

// ===========================================
// ERROR HANDLING
// ===========================================
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ err, path: req.path }, 'Unhandled error');

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';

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
    // Wait for Redis connection
    await new Promise<void>((resolve) => {
      if (redis.status === 'ready') {
        resolve();
      } else {
        redis.once('ready', resolve);
      }
    });

    // Start HTTP server
    const server = app.listen(config.server.port, () => {
      logger.info(`Admin Service running on port ${config.server.port}`);
      logger.info(`Environment: ${config.server.env}`);
      logger.info('Default admin: admin@rideflow.com / admin123!');
    });

    // Graceful shutdown
    const shutdown = async () => {
      logger.info('Shutting down...');

      server.close(async () => {
        redis.disconnect();
        logger.info('Server shut down');
        process.exit(0);
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);

  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
}

startServer();

export default app;
