import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { config } from './config/index';
import { logger } from './config/logger';
import { routes, webhookRoutes } from './routes/index';
import { connectDatabase, disconnectDatabase } from './database/index';
import {
  initializeReconciliationJob,
  shutdownReconciliationJob,
} from './jobs/reconciliationJob';

const app = express();

app.use(helmet());
app.use(cors({ origin: config.server.corsOrigins }));

// Webhook routes need raw body for signature verification
// Must be before express.json({ limit: '10mb' }) middleware
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }));

// Regular JSON parsing for other routes
app.use(express.json({ limit: '10mb' }));
app.use(pinoHttp({ logger }));

// Mount webhook routes (at /api/webhooks)
app.use('/api/webhooks', webhookRoutes);

// Mount API routes (at /api/v1)
app.use('/api/v1', routes);

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  try {
    await connectDatabase();

    // Initialize the reconciliation job scheduler
    initializeReconciliationJob();

    app.listen(config.server.port, () => {
      logger.info(`Payment Service running on port ${config.server.port}`);
    });
  } catch (error) {
    logger.error({ error }, 'Failed to start service');
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down...`);

  // Shutdown reconciliation job gracefully
  shutdownReconciliationJob();

  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
