import pino from 'pino';
import { config } from './index';

export const logger = pino({
  level: config.server.env === 'production' ? 'info' : 'debug',
  transport:
    config.server.env === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
          },
        }
      : undefined,
});
