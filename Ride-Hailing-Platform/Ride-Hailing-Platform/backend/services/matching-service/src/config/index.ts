import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.string().default('3007'),
  SERVICE_NAME: z.string().default('matching-service'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // Kafka
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('matching-service'),
  KAFKA_GROUP_ID: z.string().default('matching-service-group'),

  // Services
  DRIVER_SERVICE_URL: z.string().default('http://localhost:3003'),

  // JWT
  JWT_SECRET: z.string(),

  // Matching Configuration
  MAX_SEARCH_RADIUS_KM: z.string().default('10'),
  DEFAULT_SEARCH_RADIUS_KM: z.string().default('5'),
  MAX_DRIVERS_TO_NOTIFY: z.string().default('5'),
  DRIVER_ACCEPT_TIMEOUT_SECONDS: z.string().default('30'),
  MIN_DRIVER_RATING: z.string().default('3.5'),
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

  redis: {
    url: env.REDIS_URL,
  },

  kafka: {
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
    groupId: env.KAFKA_GROUP_ID,
  },

  services: {
    driver: env.DRIVER_SERVICE_URL,
  },

  matching: {
    maxSearchRadiusKm: parseFloat(env.MAX_SEARCH_RADIUS_KM),
    defaultSearchRadiusKm: parseFloat(env.DEFAULT_SEARCH_RADIUS_KM),
    maxDriversToNotify: parseInt(env.MAX_DRIVERS_TO_NOTIFY, 10),
    driverAcceptTimeoutMs: parseInt(env.DRIVER_ACCEPT_TIMEOUT_SECONDS, 10) * 1000,
    minDriverRating: parseFloat(env.MIN_DRIVER_RATING),
  },
} as const;

export type Config = typeof config;
