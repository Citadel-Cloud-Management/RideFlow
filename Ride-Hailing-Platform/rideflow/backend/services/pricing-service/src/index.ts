import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { config } from './config/index';
import { logger } from './config/logger';
import { routes } from './routes/index';
import { redis } from './services/pricingService';

const app = express();

app.use(helmet());
app.use(cors({ origin: config.server.corsOrigins }));
app.use(express.json());
app.use(pinoHttp({ logger }));

app.use('/api/v1', routes);

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  app.listen(config.server.port, () => {
    logger.info(`Pricing Service running on port ${config.server.port}`);
  });
}

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down...`);
  await redis.quit();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
