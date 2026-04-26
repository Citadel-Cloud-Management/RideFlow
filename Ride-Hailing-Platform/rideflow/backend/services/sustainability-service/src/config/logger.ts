import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

// Using ReturnType to infer the logger type
type PinoLogger = ReturnType<typeof pino>;

export const logger: PinoLogger = pino({
  name: 'sustainability-service',
  level: isDev ? 'debug' : 'info',
  transport: isDev
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
});
