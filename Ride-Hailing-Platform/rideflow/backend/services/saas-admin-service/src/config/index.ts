import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(3023),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  JWT_SECRET: z.string().min(1),
  IMPERSONATION_SECRET: z.string().min(1).optional(),

  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  TENANT_SERVICE_URL: z.string().url().default('http://localhost:3020'),
  BILLING_SERVICE_URL: z.string().url().default('http://localhost:3021'),
  AUTH_SERVICE_URL: z.string().url().default('http://localhost:3001'),
  RIDE_SERVICE_URL: z.string().url().default('http://localhost:3010'),
});

function loadConfig() {
  const env = process.env.NODE_ENV || 'development';
  const isDev = env === 'development';

  const parsed = envSchema.safeParse({
    ...process.env,
    JWT_SECRET: process.env.JWT_SECRET || (isDev ? 'dev-only-secret-do-not-use-in-production' : undefined),
  });

  if (!parsed.success) {
    const formatted = parsed.error.errors
      .map((e) => `  ${e.path.join('.')}: ${e.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  return parsed.data;
}

const env = loadConfig();

export const config = {
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  serviceName: 'saas-admin-service' as const,
  corsOrigins: env.CORS_ORIGINS.split(','),

  jwt: {
    secret: env.JWT_SECRET,
    impersonationSecret: env.IMPERSONATION_SECRET ?? env.JWT_SECRET,
    impersonationExpiresIn: '1h' as const,
  },

  redis: {
    url: env.REDIS_URL,
  },

  services: {
    tenant: env.TENANT_SERVICE_URL,
    billing: env.BILLING_SERVICE_URL,
    auth: env.AUTH_SERVICE_URL,
    ride: env.RIDE_SERVICE_URL,
  },

  cache: {
    metricsTtlSeconds: 300,
    flagsTtlSeconds: 600,
  },

  pagination: {
    defaultLimit: 20,
    maxLimit: 100,
  },
} as const;

export type Config = typeof config;
