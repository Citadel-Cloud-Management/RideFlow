import { z } from 'zod';

const configSchema = z.object({
  // Service
  PORT: z.string().default('3000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.string().default('6379'),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_DB: z.string().default('0'),

  // Kafka
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('fraud-service'),

  // MongoDB (for storing cases and alerts long-term)
  MONGODB_URI: z.string().default('mongodb://localhost:27017/fraud'),

  // Notification Service
  NOTIFICATION_SERVICE_URL: z.string().default('http://notification-service:3000'),

  // ML Model
  ML_MODEL_PATH: z.string().default('./models'),
  ML_RETRAIN_INTERVAL: z.string().default('86400000'), // 24 hours

  // Fraud Detection Thresholds
  FRAUD_SCORE_THRESHOLD: z.string().default('60'),
  HIGH_RISK_THRESHOLD: z.string().default('80'),

  // Rate Limiting
  MAX_PAYMENT_VELOCITY: z.string().default('10'), // per hour
  MAX_SIGNUP_VELOCITY: z.string().default('5'), // per IP per hour
  MAX_PROMO_USAGE: z.string().default('3'), // per day

  // Alert Configuration
  ALERT_RETENTION_DAYS: z.string().default('30'),
  CASE_RETENTION_DAYS: z.string().default('90'),

  // Feature Flags
  ENABLE_ML_DETECTION: z.string().default('true'),
  ENABLE_RULE_ENGINE: z.string().default('true'),
  ENABLE_AUTO_BLOCK: z.string().default('false'),

  // Logging
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(): Config {
  const config = configSchema.parse(process.env);
  return config;
}

export function getKafkaBrokers(config: Config): string[] {
  return config.KAFKA_BROKERS.split(',').map(broker => broker.trim());
}
