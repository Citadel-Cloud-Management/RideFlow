// Simple logger implementation without pino dependency
const isDev = process.env.NODE_ENV !== 'production';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const logLevels: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLevel = isDev ? 'debug' : 'info';

const formatMessage = (level: LogLevel, message: string, data?: unknown): string => {
  const timestamp = new Date().toISOString();
  const dataStr = data ? ` ${JSON.stringify(data)}` : '';
  return `[${timestamp}] [safety-service] ${level.toUpperCase()}: ${message}${dataStr}`;
};

const shouldLog = (level: LogLevel): boolean => {
  return logLevels[level] >= logLevels[currentLevel];
};

export const logger = {
  debug: (message: string, data?: unknown): void => {
    if (shouldLog('debug')) {
      console.debug(formatMessage('debug', message, data));
    }
  },
  info: (message: string, data?: unknown): void => {
    if (shouldLog('info')) {
      console.info(formatMessage('info', message, data));
    }
  },
  warn: (message: string, data?: unknown): void => {
    if (shouldLog('warn')) {
      console.warn(formatMessage('warn', message, data));
    }
  },
  error: (message: string, data?: unknown): void => {
    if (shouldLog('error')) {
      console.error(formatMessage('error', message, data));
    }
  },
};
