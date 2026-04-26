import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import { pinoHttp } from 'pino-http';

import { config } from './config/index';
import { logger } from './config/logger';
import { setupWebSocket } from './websocket/index';
import { initializeProducer, disconnectProducer } from './events/publisher';
import { initializeConsumer, disconnectConsumer } from './events/consumer';
import { connectDatabases, disconnectDatabases } from './database/index';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { routes } from './routes/index';
import {
  initializeTimeoutQueue,
  startTimeoutProcessor,
  shutdownTimeoutQueue,
} from './jobs/timeoutJob';
// Import rideService to ensure timeout handler is registered
import './services/rideService';

const app = express();
const httpServer = createServer(app);

// ===========================================
// MIDDLEWARE
// ===========================================
app.use(helmet());
app.use(cors({
  origin: config.server.corsOrigins,
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(pinoHttp({ logger }));

// ===========================================
// ROUTES
// ===========================================
app.use('/api/v1', routes);

// Not found handler
app.use(notFoundHandler);

// Error handler
app.use(errorHandler);

// ===========================================
// STARTUP
// ===========================================
async function start() {
  try {
    // Connect to databases
    logger.info('Connecting to databases...');
    await connectDatabases();
    logger.info('Databases connected');

    // Setup Kafka (optional in development)
    if (config.kafka.enabled) {
      logger.info('Setting up Kafka producer...');
      await initializeProducer();
      logger.info('Kafka producer connected');

      logger.info('Setting up Kafka consumer...');
      await initializeConsumer();
      logger.info('Kafka consumer connected');
    } else {
      logger.info('Kafka disabled - running without event streaming');
    }

    // Setup WebSocket
    logger.info('Setting up WebSocket server...');
    setupWebSocket(httpServer);
    logger.info('WebSocket server ready');

    // Initialize and start the driver timeout job queue
    logger.info('Initializing driver timeout queue...');
    initializeTimeoutQueue();
    startTimeoutProcessor();
    logger.info('Driver timeout queue ready');

    // Start HTTP server
    httpServer.listen(config.server.port, () => {
      logger.info(`Ride Service running on port ${config.server.port}`);
      logger.info(`WebSocket available on port ${config.server.port}`);
      logger.info(`Environment: ${config.env}`);
    });

  } catch (error) {
    logger.error({ error }, 'Failed to start service');
    process.exit(1);
  }
}

// ===========================================
// GRACEFUL SHUTDOWN
// ===========================================
async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);

  httpServer.close(async () => {
    logger.info('HTTP server closed');

    try {
      // Shutdown the driver timeout queue
      await shutdownTimeoutQueue();

      if (config.kafka.enabled) {
        await disconnectProducer();
        await disconnectConsumer();
      }
      await disconnectDatabases();
      logger.info('All connections closed');
      process.exit(0);
    } catch (error) {
      logger.error({ error }, 'Error during shutdown');
      process.exit(1);
    }
  });

  // Force close after 30 seconds
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 30000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  logger.fatal({ error }, 'Uncaught exception');
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ reason }, 'Unhandled rejection');
  process.exit(1);
});

// Start the service
start();
