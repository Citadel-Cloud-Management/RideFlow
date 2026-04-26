import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.string().default('3003'),
  SERVICE_NAME: z.string().default('driver-service'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('driver-service'),
  KAFKA_GROUP_ID: z.string().default('driver-service-group'),

  MATCHING_SERVICE_URL: z.string().default('http://localhost:3007'),
  NOTIFICATION_SERVICE_URL: z.string().default('http://localhost:3005'),

  JWT_SECRET: z.string(),

  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_FILE_SIZE: z.string().default('5242880'), // 5MB
});

const env = envSchema.parse(process.env);

export const config = {
  env: env.NODE_ENV,
  isDev: env.NODE_ENV === 'development',
  isProd: env.NODE_ENV === 'production',

  server: {
    port: parseInt(env.PORT, 10),
    serviceName: env.SERVICE_NAME,
    corsOrigins: env.CORS_ORIGINS.split(','),
    jwtSecret: env.JWT_SECRET,
  },

  database: {
    url: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
  },

  kafka: {
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
    groupId: env.KAFKA_GROUP_ID,
  },

  services: {
    matching: env.MATCHING_SERVICE_URL,
    notification: env.NOTIFICATION_SERVICE_URL,
  },

  upload: {
    dir: env.UPLOAD_DIR,
    maxFileSize: parseInt(env.MAX_FILE_SIZE, 10),
  },
} as const;
