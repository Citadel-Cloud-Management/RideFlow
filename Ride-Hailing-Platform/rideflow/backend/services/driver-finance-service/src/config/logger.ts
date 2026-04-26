const isDev = process.env.NODE_ENV !== 'production';

// Simple logger implementation that doesn't require external dependencies
interface LogFn {
  (msg: string, ...args: unknown[]): void;
  (obj: object, msg?: string, ...args: unknown[]): void;
}

interface Logger {
  info: LogFn;
  error: LogFn;
  warn: LogFn;
  debug: LogFn;
}

const createLogFn = (level: string): LogFn => {
  const logFn = (objOrMsg: string | object, msgOrArg?: string, ...args: unknown[]) => {
    const timestamp = new Date().toISOString();
    if (typeof objOrMsg === 'string') {
      console.log(`[${timestamp}] [${level.toUpperCase()}] ${objOrMsg}`, msgOrArg, ...args);
    } else {
      console.log(`[${timestamp}] [${level.toUpperCase()}]`, objOrMsg, msgOrArg, ...args);
    }
  };
  return logFn as LogFn;
};

export const logger: Logger = {
  info: createLogFn('info'),
  error: createLogFn('error'),
  warn: createLogFn('warn'),
  debug: isDev ? createLogFn('debug') : () => {},
};
