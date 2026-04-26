import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.string().default('3008'),
  SERVICE_NAME: z.string().default('pricing-service'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  REDIS_URL: z.string().default('redis://localhost:6379'),

  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('pricing-service'),

  JWT_SECRET: z.string(),

  // Pricing configuration
  BASE_FARE_ECONOMY: z.string().default('300'),
  BASE_FARE_COMFORT: z.string().default('500'),
  BASE_FARE_PREMIUM: z.string().default('1000'),
  BASE_FARE_XL: z.string().default('800'),
  BASE_FARE_BIKE: z.string().default('150'),
  BASE_FARE_POOL: z.string().default('200'),

  PER_KM_RATE_ECONOMY: z.string().default('50'),
  PER_KM_RATE_COMFORT: z.string().default('80'),
  PER_KM_RATE_PREMIUM: z.string().default('150'),
  PER_KM_RATE_XL: z.string().default('100'),
  PER_KM_RATE_BIKE: z.string().default('30'),
  PER_KM_RATE_POOL: z.string().default('35'),

  PER_MINUTE_RATE: z.string().default('10'),
  BOOKING_FEE: z.string().default('50'),
  MIN_FARE: z.string().default('500'),

  SURGE_THRESHOLD_HIGH: z.string().default('0.8'),
  SURGE_THRESHOLD_CRITICAL: z.string().default('0.9'),
  MAX_SURGE_MULTIPLIER: z.string().default('3.0'),

  // Platform Commission Rate (percentage as decimal, e.g., 0.20 = 20%)
  PLATFORM_COMMISSION_RATE: z.string().default('0.20'),

  GOOGLE_MAPS_API_KEY: z.string().optional(),
});

const env = envSchema.parse(process.env);

export const config = {
  env: env.NODE_ENV,
  isDev: env.NODE_ENV === 'development',

  server: {
    port: parseInt(env.PORT, 10),
    serviceName: env.SERVICE_NAME,
    corsOrigins: env.CORS_ORIGINS.split(','),
    jwtSecret: env.JWT_SECRET,
  },

  redis: { url: env.REDIS_URL },
  kafka: {
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
  },

  pricing: {
    baseFares: {
      economy: parseFloat(env.BASE_FARE_ECONOMY),
      comfort: parseFloat(env.BASE_FARE_COMFORT),
      premium: parseFloat(env.BASE_FARE_PREMIUM),
      xl: parseFloat(env.BASE_FARE_XL),
      bike: parseFloat(env.BASE_FARE_BIKE),
      pool: parseFloat(env.BASE_FARE_POOL),
    },
    perKmRates: {
      economy: parseFloat(env.PER_KM_RATE_ECONOMY),
      comfort: parseFloat(env.PER_KM_RATE_COMFORT),
      premium: parseFloat(env.PER_KM_RATE_PREMIUM),
      xl: parseFloat(env.PER_KM_RATE_XL),
      bike: parseFloat(env.PER_KM_RATE_BIKE),
      pool: parseFloat(env.PER_KM_RATE_POOL),
    },
    perMinuteRate: parseFloat(env.PER_MINUTE_RATE),
    bookingFee: parseFloat(env.BOOKING_FEE),
    minFare: parseFloat(env.MIN_FARE),
    surgeThresholds: {
      high: parseFloat(env.SURGE_THRESHOLD_HIGH),
      critical: parseFloat(env.SURGE_THRESHOLD_CRITICAL),
    },
    maxSurgeMultiplier: parseFloat(env.MAX_SURGE_MULTIPLIER),
    platformCommissionRate: parseFloat(env.PLATFORM_COMMISSION_RATE),
  },

  maps: {
    googleApiKey: env.GOOGLE_MAPS_API_KEY,
  },
} as const;
