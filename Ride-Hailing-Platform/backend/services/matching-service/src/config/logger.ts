import pino from 'pino';
import { config } from './index';

export const logger = pino({
  name: config.server.serviceName,
  level: config.isDev ? 'debug' : 'info',
});
