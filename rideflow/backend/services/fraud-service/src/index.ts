import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { Kafka } from 'kafkajs';
import { Redis } from 'ioredis';
import { loadConfig, getKafkaBrokers } from './utils/config';
import { createLogger } from './utils/logger';
import { createRoutes } from './api/routes';
import { EventProcessor } from './events/eventProcessor';
import { AlertManager } from './alerts/alertManager';
import { RiskScoringEngine } from './scoring/riskScoring';
import { RuleEngine } from './rules/ruleEngine';

// Load configuration
const config = loadConfig();
const logger = createLogger(config);

// Initialize Express app
const app: Application = express();

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(pinoHttp({ logger }));

// Initialize Redis
const redis = new Redis({
  host: config.REDIS_HOST,
  port: parseInt(config.REDIS_PORT),
  password: config.REDIS_PASSWORD,
  db: parseInt(config.REDIS_DB),
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
});

redis.on('error', (err) => {
  logger.error({ event: 'redis-error', error: err.message });
});

redis.on('connect', () => {
  logger.info('Redis connected');
});

// Initialize Kafka
const kafka = new Kafka({
  clientId: config.KAFKA_CLIENT_ID,
  brokers: getKafkaBrokers(config),
  retry: {
    initialRetryTime: 100,
    retries: 8,
  },
});

// Initialize services
const alertManager = new AlertManager(redis, config.NOTIFICATION_SERVICE_URL);
const riskScoring = new RiskScoringEngine(redis);
const ruleEngine = new RuleEngine(redis);
const eventProcessor = new EventProcessor(kafka, redis, alertManager);

// API Routes
app.use('/api', createRoutes(redis, alertManager, riskScoring, ruleEngine));

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'RideFlow Fraud Detection Service',
    version: '1.0.0',
    status: 'running',
    timestamp: new Date().toISOString(),
  });
});

// Health check endpoint (for Docker/K8s health probes)
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({
    event: 'unhandled-error',
    error: err.message,
    stack: err.stack,
    path: req.path,
  });

  res.status(err.status || 500).json({
    success: false,
    error: config.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// Graceful shutdown
async function gracefulShutdown(signal: string): Promise<void> {
  logger.info(`${signal} received, starting graceful shutdown...`);

  try {
    // Stop accepting new requests
    server.close(() => {
      logger.info('HTTP server closed');
    });

    // Stop event processor
    await eventProcessor.stop();

    // Close Redis connection
    await redis.quit();

    logger.info('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    logger.error({
      event: 'shutdown-error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Unhandled errors
process.on('unhandledRejection', (reason, promise) => {
  logger.error({
    event: 'unhandled-rejection',
    reason,
    promise,
  });
});

process.on('uncaughtException', (error) => {
  logger.error({
    event: 'uncaught-exception',
    error: error.message,
    stack: error.stack,
  });
  gracefulShutdown('uncaughtException');
});

// Start server
const PORT = parseInt(config.PORT);
const server = app.listen(PORT, async () => {
  logger.info(`Fraud Detection Service listening on port ${PORT}`);
  logger.info(`Environment: ${config.NODE_ENV}`);

  try {
    // Initialize event processor
    await eventProcessor.initialize();
    await eventProcessor.start();

    logger.info('Fraud Detection Service fully initialized and ready');
  } catch (error) {
    logger.error({
      event: 'initialization-error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    process.exit(1);
  }
});

export default app;
