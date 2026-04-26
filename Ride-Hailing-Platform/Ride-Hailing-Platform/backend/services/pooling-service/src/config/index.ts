import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform(Number).default('3017'),

  // Database
  DATABASE_URL: z.string().default('postgresql://postgres:postgres@localhost:5432/rideflow'),

  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // Kafka
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('pooling-service'),

  // JWT
  JWT_SECRET: z.string().default('development-secret'),

  // CORS
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  // Pooling Settings
  MAX_POOL_SIZE: z.string().transform(Number).default('4'),
  MAX_DETOUR_MINUTES: z.string().transform(Number).default('15'),
  MAX_PICKUP_DISTANCE_KM: z.string().transform(Number).default('2'),
  DISCOUNT_PERCENTAGE: z.string().transform(Number).default('30'),
});

const env = envSchema.parse(process.env);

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
