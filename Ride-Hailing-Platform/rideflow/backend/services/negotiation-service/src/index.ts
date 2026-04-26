import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config/index';
import { logger } from './config/logger';
import { authMiddleware, optionalAuth } from './middleware/auth';
import negotiationRoutes from './routes/index';
import { initializeProducer, disconnectProducer } from './events/publisher';
import { negotiationService } from './services/negotiationService';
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
    service: 'negotiation-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Fare suggestion (optional auth - can be used before login)
app.post('/api/v1/negotiations/fare-suggestion', optionalAuth, async (req, res, next) => {
  const { pickup, dropoff, vehicleType } = req.body;
  try {
    const suggestion = await negotiationService.getFareSuggestion(
      pickup,
      dropoff,
      vehicleType || 'economy'
    );
    res.json({ success: true, data: { fareSuggestion: suggestion } });
  } catch (error) {
    next(error);
  }
});

// Protected routes
app.use('/api/v1/negotiations', authMiddleware, negotiationRoutes);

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
// EXPIRY PROCESSOR
// ===========================================
let expiryInterval: NodeJS.Timeout;

function startExpiryProcessor() {
  // Process expired negotiations and offers every 10 seconds
  expiryInterval = setInterval(async () => {
    try {
      await negotiationService.processExpired();
    } catch (error) {
      logger.error({ error }, 'Error processing expired items');
    }
  }, 10000);

  logger.info('Expiry processor started');
}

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

    // Initialize Kafka producer
    await initializeProducer();

    // Start expiry processor
    startExpiryProcessor();

    // Start HTTP server
    const server = app.listen(config.server.port, () => {
      logger.info(`Negotiation Service running on port ${config.server.port}`);
      logger.info(`Environment: ${config.server.env}`);
    });

    // Graceful shutdown
    const shutdown = async () => {
      logger.info('Shutting down...');

      clearInterval(expiryInterval);

      server.close(async () => {
        await disconnectProducer();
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
