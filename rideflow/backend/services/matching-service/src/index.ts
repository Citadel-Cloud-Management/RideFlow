import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { config } from './config/index';
import { logger } from './config/logger';
import { routes } from './routes/index';
import { initializeProducer, disconnectProducer } from './events/publisher';
import { initializeConsumer, disconnectConsumer } from './events/consumer';
import { disconnectRedis } from './database/redis';

const app = express();

// Middleware
app.use(helmet());
app.use(cors({ origin: config.server.corsOrigins }));
app.use(express.json());
app.use(pinoHttp({ logger }));

// Routes
app.use('/api/v1', routes);

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  try {
    await initializeProducer();
    await initializeConsumer();

    app.listen(config.server.port, () => {
      logger.info(`Matching Service running on port ${config.server.port}`);
    });
  } catch (error) {
    logger.error({ error }, 'Failed to start service');
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down...`);

  try {
    await disconnectProducer();
    await disconnectConsumer();
    await disconnectRedis();
    process.exit(0);
  } catch (error) {
    logger.error({ error }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
