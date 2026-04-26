const isDev = process.env.NODE_ENV !== 'production';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface Logger {
  debug: (obj: object, msg?: string) => void;
  info: (obj: object, msg?: string) => void;
  warn: (obj: object, msg?: string) => void;
  error: (obj: object, msg?: string) => void;
}

function createLogger(name: string, level: LogLevel): Logger {
  const levels: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
  };

  const currentLevel = levels[level];

  const log = (logLevel: LogLevel, obj: object, msg?: string): void => {
    if (levels[logLevel] >= currentLevel) {
      const timestamp = new Date().toISOString();
      const message = msg || '';
      const data = JSON.stringify(obj);
      console.log(`[${timestamp}] [${name}] [${logLevel.toUpperCase()}] ${message} ${data}`);
    }
  };

  return {
    debug: (obj: object, msg?: string) => log('debug', obj, msg),
    info: (obj: object, msg?: string) => log('info', obj, msg),
    warn: (obj: object, msg?: string) => log('warn', obj, msg),
    error: (obj: object, msg?: string) => log('error', obj, msg),
  };
}

export const logger = createLogger('maps-service', isDev ? 'debug' : 'info');
