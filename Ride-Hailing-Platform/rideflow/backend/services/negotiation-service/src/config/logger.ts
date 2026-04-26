import pino from 'pino';
import { config } from './index';

export const logger = pino({
  level: config.server.env === 'production' ? 'info' : 'debug',
  transport: config.server.env !== 'production' ? {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname',
    },
  } : undefined,
  base: {
    service: 'negotiation-service',
  },
});
