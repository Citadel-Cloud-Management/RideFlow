import { z } from 'zod';

const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.string().default('3010'),
  WS_PORT: z.string().default('3011'),
  SERVICE_NAME: z.string().default('ride-service'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  // Database
  DATABASE_URL: z.string(),
  MONGODB_URL: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // Kafka
  KAFKA_ENABLED: z.string().default('false'),
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('ride-service'),
  KAFKA_GROUP_ID: z.string().default('ride-service-group'),

  // Services
  AUTH_SERVICE_URL: z.string().default('http://localhost:3001'),
  USER_SERVICE_URL: z.string().default('http://localhost:3002'),
  DRIVER_SERVICE_URL: z.string().default('http://localhost:3003'),
  PAYMENT_SERVICE_URL: z.string().default('http://localhost:3004'),
  NOTIFICATION_SERVICE_URL: z.string().default('http://localhost:3005'),
  MATCHING_SERVICE_URL: z.string().default('http://localhost:3007'),
  PRICING_SERVICE_URL: z.string().default('http://localhost:3008'),

  // External APIs
  GOOGLE_MAPS_API_KEY: z.string().optional(),

  // JWT
  JWT_SECRET: z.string(),

  // Feature flags
  FEATURE_SURGE_PRICING: z.string().default('true'),
  FEATURE_SCHEDULED_RIDES: z.string().default('true'),
  FEATURE_MULTI_STOP: z.string().default('false'),

  // Timeouts (in seconds)
  DRIVER_MATCH_TIMEOUT: z.string().default('60'),
  DRIVER_ACCEPT_TIMEOUT: z.string().default('30'),
  RIDE_IDLE_TIMEOUT: z.string().default('300'),

  // Subscription service
  SUBSCRIPTION_SERVICE_URL: z.string().default('http://localhost:3006'),

  // Cancellation fee (in NGN)
  CANCELLATION_FEE: z.string().default('500'),

  // Platform Commission Rate (percentage as decimal, e.g., 0.20 = 20%)
  PLATFORM_COMMISSION_RATE: z.string().default('0.20'),
});

const env = envSchema.parse(process.env);

export const config = {
  env: env.NODE_ENV,
  isDev: env.NODE_ENV === 'development',
  isProd: env.NODE_ENV === 'production',

  server: {
    port: parseInt(env.PORT, 10),
    wsPort: parseInt(env.WS_PORT, 10),
    serviceName: env.SERVICE_NAME,
    corsOrigins: env.CORS_ORIGINS.split(','),
    jwtSecret: env.JWT_SECRET,
  },

  database: {
    postgresUrl: env.DATABASE_URL,
    mongoUrl: env.MONGODB_URL,
    redisUrl: env.REDIS_URL,
  },

  kafka: {
    enabled: env.KAFKA_ENABLED === "true",
    brokers: env.KAFKA_BROKERS.split(','),
    clientId: env.KAFKA_CLIENT_ID,
    groupId: env.KAFKA_GROUP_ID,
  },

  services: {
    auth: env.AUTH_SERVICE_URL,
    user: env.USER_SERVICE_URL,
    driver: env.DRIVER_SERVICE_URL,
    payment: env.PAYMENT_SERVICE_URL,
    notification: env.NOTIFICATION_SERVICE_URL,
    matching: env.MATCHING_SERVICE_URL,
    pricing: env.PRICING_SERVICE_URL,
    subscription: env.SUBSCRIPTION_SERVICE_URL,
  },

  maps: {
    googleApiKey: env.GOOGLE_MAPS_API_KEY,
  },

  jwt: {
    secret: env.JWT_SECRET,
  },

  features: {
    surgePricing: env.FEATURE_SURGE_PRICING === 'true',
    scheduledRides: env.FEATURE_SCHEDULED_RIDES === 'true',
    multiStop: env.FEATURE_MULTI_STOP === 'true',
  },

  timeouts: {
    driverMatch: parseInt(env.DRIVER_MATCH_TIMEOUT, 10) * 1000,
    driverAccept: parseInt(env.DRIVER_ACCEPT_TIMEOUT, 10) * 1000,
    rideIdle: parseInt(env.RIDE_IDLE_TIMEOUT, 10) * 1000,
  },

  cancellationFee: parseFloat(env.CANCELLATION_FEE),

  // Platform Commission Rate (default 20%)
  platformCommissionRate: parseFloat(env.PLATFORM_COMMISSION_RATE),
} as const;

export type Config = typeof config;
