import pino from 'pino';
import { config } from './index';

export const logger = pino({
  level: config.server.env === 'development' ? 'debug' : 'info',
  transport: config.server.env === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  base: {
    service: 'analytics-service',
  },
});

export default logger;
