/**
 * Pino Logger Configuration for RideFlow Shared Library
 *
 * Provides structured logging with OpenTelemetry trace context integration.
 * Supports log levels: trace, debug, info, warn, error, fatal
 */

import pino, { Logger, LoggerOptions } from 'pino';

/**
 * Logger configuration options
 */
export interface LoggerConfig {
  /** Service name for log identification */
  serviceName?: string;
  /** Log level: trace, debug, info, warn, error, fatal */
  level?: string;
  /** Pretty print logs in development */
  prettyPrint?: boolean;
  /** Additional default metadata */
  defaultMeta?: Record<string, unknown>;
}

/**
 * Create logger configuration based on environment
 */
function createLoggerConfig(config: LoggerConfig = {}): LoggerOptions {
  const {
    serviceName = process.env.SERVICE_NAME || 'rideflow-service',
    level = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    prettyPrint = process.env.NODE_ENV !== 'production',
    defaultMeta = {},
  } = config;

  const baseConfig: LoggerOptions = {
    level,
    base: {
      service: serviceName,
      env: process.env.NODE_ENV || 'development',
      ...defaultMeta,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
      bindings: (bindings) => ({
        pid: bindings.pid,
        hostname: bindings.hostname,
      }),
    },
    // Redact sensitive fields
    redact: {
      paths: [
        'password',
        'secret',
        'token',
        'authorization',
        'cookie',
        'creditCard',
        'ssn',
        'apiKey',
        '*.password',
        '*.secret',
        '*.token',
        '*.authorization',
        '*.cookie',
        '*.creditCard',
        '*.ssn',
        '*.apiKey',
      ],
      censor: '[REDACTED]',
    },
  };

  // Add pretty printing for development
  if (prettyPrint) {
    return {
      ...baseConfig,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
          singleLine: false,
        },
      },
    };
  }

  return baseConfig;
}

/**
 * Create a configured pino logger instance
 */
export function createLogger(config: LoggerConfig = {}): Logger {
  return pino(createLoggerConfig(config));
}

/**
 * Default logger instance for shared library use
 * Uses environment variables for configuration
 */
export const logger: Logger = createLogger({
  serviceName: process.env.SERVICE_NAME || 'rideflow-shared',
});

/**
 * Create a child logger with additional context
 */
export function createChildLogger(
  bindings: Record<string, unknown>,
  parentLogger: Logger = logger
): Logger {
  return parentLogger.child(bindings);
}

/**
 * Create a request-scoped logger with trace context
 */
export function createRequestLogger(
  requestId: string,
  traceId?: string,
  spanId?: string,
  additionalContext?: Record<string, unknown>
): Logger {
  return logger.child({
    requestId,
    ...(traceId && { traceId }),
    ...(spanId && { spanId }),
    ...additionalContext,
  });
}

/**
 * Log levels enumeration
 */
export const LogLevel = {
  TRACE: 'trace',
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
  FATAL: 'fatal',
} as const;

export type LogLevelType = (typeof LogLevel)[keyof typeof LogLevel];

/**
 * Utility to set log level dynamically
 */
export function setLogLevel(level: LogLevelType): void {
  logger.level = level;
}

/**
 * Get current log level
 */
export function getLogLevel(): string {
  return logger.level;
}

export default logger;
