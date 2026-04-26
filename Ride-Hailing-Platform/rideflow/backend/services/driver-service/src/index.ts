import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { config } from './config/index';
import { logger } from './config/logger';
import { routes } from './routes/index';
import { connectDatabase, disconnectDatabase } from './database/index';
import { initializeProducer, disconnectProducer } from './events/publisher';

const app = express();

app.use(helmet());
app.use(cors({ origin: config.server.corsOrigins }));
app.use(express.json({ limit: '10mb' }));
app.use(pinoHttp({ logger }));

app.use('/api/v1', routes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  try {
    await connectDatabase();
    await initializeProducer();

    app.listen(config.server.port, () => {
      logger.info(`Driver Service running on port ${config.server.port}`);
    });
  } catch (error) {
    logger.error({ error }, 'Failed to start service');
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down...`);
  await disconnectProducer();
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
