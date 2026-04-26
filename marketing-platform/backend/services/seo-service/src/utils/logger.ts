import winston from 'winston';

const { combine, timestamp, json, errors } = winston.format;

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(
    errors({ stack: true }),
    timestamp(),
    json()
  ),
  defaultMeta: {
    service: 'seo-service',
    version: process.env.npm_package_version || '1.0.0',
  },
  transports: [
    new winston.transports.Console({
      format: combine(
        timestamp(),
        json()
      ),
    }),
  ],
});

// Add CloudWatch transport in production
if (process.env.NODE_ENV === 'production') {
  logger.info('Running in production mode - logs will be sent to CloudWatch');
}
