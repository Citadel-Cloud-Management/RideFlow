import dotenv from 'dotenv';
dotenv.config();

function requireEnv(name: string, fallback?: string, minLength = 0): string {
  const value = process.env[name];
  if (!value?.trim()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Environment variable ${name} is required`);
    }
    if (fallback !== undefined) {
      return fallback;
    }
    throw new Error(`Environment variable ${name} is required`);
  }
  if (process.env.NODE_ENV === 'production' && value.length < minLength) {
    throw new Error(`${name} must be at least ${minLength} characters in production`);
  }
  return value;
}

export const config = {
  port: parseInt(process.env.TENANT_SERVICE_PORT || '3020', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  serviceName: 'tenant-service',
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],

  database: {
    url: requireEnv('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/rideflow_tenant_dev'),
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  jwt: {
    secret: requireEnv('JWT_SECRET', 'dev-jwt-secret-change-me-in-production', 32),
  },

  tenant: {
    trialDurationDays: parseInt(process.env.TRIAL_DURATION_DAYS || '14', 10),
    defaultPlan: 'STARTER' as const,
    maxTenantsPerUser: parseInt(process.env.MAX_TENANTS_PER_USER || '3', 10),
  },

  apiKey: {
    prefix: 'rf_',
    defaultRateLimit: parseInt(process.env.API_KEY_DEFAULT_RATE_LIMIT || '100', 10),
  },
} as const;

export default config;
