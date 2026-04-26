import pino from 'pino';
import { config } from './index';

export const logger = pino({
  name: config.server.serviceName,
  level: config.isDev ? 'debug' : 'info',
  transport: config.isDev
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  formatters: {
    level: (label) => ({ level: label }),
  },
  base: {
    service: config.server.serviceName,
    env: config.env,
  },
});

export const createChildLogger = (context: Record<string, unknown>) => {
  return logger.child(context);
};
