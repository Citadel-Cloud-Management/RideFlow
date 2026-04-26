import express from 'express';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Routes
import sustainabilityRoutes from './routes/sustainabilityRoutes';
import enhancedRoutes from './routes/enhancedRoutes';

// Middleware
import { errorHandler, notFoundHandler, requestLogger } from './middleware/errorHandler';

// Kafka
import { initializeKafka, cleanupKafka } from './utils/kafka';

// Logger
import { logger } from './config/logger';

const app = express();
const PORT = process.env.PORT || 3019;

// Global middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'sustainability-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/sustainability', sustainabilityRoutes); // Original routes
app.use('/sustainability', enhancedRoutes);       // New enhanced routes

// 404 handler
app.use(notFoundHandler);

// Error handler (must be last)
app.use(errorHandler);

// Initialize Kafka on startup
const startServer = async () => {
  try {
    // Initialize Kafka (don't fail if Kafka is not available in dev)
    logger.info('Initializing Kafka...');
    await initializeKafka();
    logger.info('Kafka initialized');
  } catch (error) {
    logger.error({ error }, 'Kafka initialization failed');
    if (process.env.NODE_ENV === 'production') {
      logger.error('Kafka is required in production. Exiting...');
      process.exit(1);
    }
    logger.info('Continuing without Kafka in development mode');
  }

  // Start Express server
  app.listen(PORT, () => {
    logger.info({
      port: PORT,
      environment: process.env.NODE_ENV || 'development',
    }, 'Sustainability Service started - Ready to track carbon and award green credits');
  });
};

// Graceful shutdown
const shutdown = async () => {
  logger.info('Shutting down gracefully...');

  try {
    await cleanupKafka();
    logger.info('Kafka cleanup complete');
  } catch (error) {
    logger.error({ error }, 'Error during Kafka cleanup');
  }

  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Start the server
startServer().catch(error => {
  logger.error({ error }, 'Failed to start server');
  process.exit(1);
});

export default app;
