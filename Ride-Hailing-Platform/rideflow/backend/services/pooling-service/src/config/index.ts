import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).optional(),
  PORT: z.string().optional(),

  // Database
  DATABASE_URL: z.string().optional(),

  // Redis
  REDIS_URL: z.string().optional(),

  // Kafka
  KAFKA_BROKERS: z.string().optional(),
  KAFKA_CLIENT_ID: z.string().optional(),

  // JWT
  JWT_SECRET: z.string().optional(),

  // CORS
  CORS_ORIGINS: z.string().optional(),

  // Pooling Settings
  MAX_POOL_SIZE: z.string().optional(),
  MAX_DETOUR_MINUTES: z.string().optional(),
  MAX_PICKUP_DISTANCE_KM: z.string().optional(),
  DISCOUNT_PERCENTAGE: z.string().optional(),
});

const parsed = envSchema.parse(process.env);

// Apply defaults
const env = {
  NODE_ENV: parsed.NODE_ENV ?? 'development',
  PORT: Number(parsed.PORT ?? '3017'),
  DATABASE_URL: parsed.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/rideflow',
  REDIS_URL: parsed.REDIS_URL ?? 'redis://localhost:6379',
  KAFKA_BROKERS: parsed.KAFKA_BROKERS ?? 'localhost:9092',
  KAFKA_CLIENT_ID: parsed.KAFKA_CLIENT_ID ?? 'pooling-service',
  JWT_SECRET: parsed.JWT_SECRET ?? 'development-secret',
  CORS_ORIGINS: parsed.CORS_ORIGINS ?? 'http://localhost:3000',
  MAX_POOL_SIZE: Number(parsed.MAX_POOL_SIZE ?? '4'),
  MAX_DETOUR_MINUTES: Number(parsed.MAX_DETOUR_MINUTES ?? '15'),
  MAX_PICKUP_DISTANCE_KM: Number(parsed.MAX_PICKUP_DISTANCE_KM ?? '2'),
  DISCOUNT_PERCENTAGE: Number(parsed.DISCOUNT_PERCENTAGE ?? '30'),
};

export const config = {
  env: env.NODE_ENV,
  server: {
    port: env.PORT,
    corsOrigins: env.CORS_ORIGINS.split(','),
  },
  database: {
    url: env.DATABASE_URL,
  },
  redis: {
    url: env.REDIS_URL,
  },
  kafka: {
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
  },
  jwt: {
    secret: env.JWT_SECRET,
  },
  pooling: {
    maxPoolSize: env.MAX_POOL_SIZE,
    maxDetourMinutes: env.MAX_DETOUR_MINUTES,
    maxPickupDistanceKm: env.MAX_PICKUP_DISTANCE_KM,
    discountPercentage: env.DISCOUNT_PERCENTAGE,
  },
};
