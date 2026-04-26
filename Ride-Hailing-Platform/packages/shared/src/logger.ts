import pino, { Logger, LoggerOptions } from 'pino';

export interface LoggerConfig {
  serviceName: string;
  level?: string;
  environment?: string;
}

/**
 * Create a standardized logger instance for RideFlow services
 */
export function createLogger(config: LoggerConfig): Logger {
  const { serviceName, level = 'info', environment = 'development' } = config;

  const options: LoggerOptions = {
    name: serviceName,
    level: environment === 'development' ? 'debug' : level,
    formatters: {
      level: (label) => ({ level: label }),
    },
    base: {
      service: serviceName,
      environment,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  // Pretty print in development
  if (environment === 'development') {
    return pino({
      ...options,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    });
  }

  return pino(options);
}

/**
 * Create a child logger with request context
 */
export function createRequestLogger(
  logger: Logger,
  requestId: string,
  userId?: string
): Logger {
  return logger.child({
    requestId,
    ...(userId && { userId }),
  });
}

export type { Logger };
