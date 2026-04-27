import dotenv from 'dotenv';
dotenv.config();

function requireEnv(name: string, minLength = 0): string {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error(`Environment variable ${name} is required`);
  }
  if (process.env.NODE_ENV === 'production' && value.length < minLength) {
    throw new Error(`${name} must be at least ${minLength} characters in production`);
  }
  return value;
}

export const config = {
  port: parseInt(process.env.BILLING_SERVICE_PORT || '3021', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  serviceName: 'billing-service',
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],

  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/rideflow_billing_dev',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  jwt: {
    secret: process.env.NODE_ENV === 'production'
      ? requireEnv('JWT_SECRET', 32)
      : (process.env.JWT_SECRET || 'dev-jwt-secret-minimum-32-chars!!'),
  },

  stripe: {
    secretKey: requireEnv('STRIPE_SECRET_KEY'),
    webhookSecret: process.env.NODE_ENV === 'production'
      ? requireEnv('STRIPE_WEBHOOK_SECRET')
      : (process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret'),
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
    prices: {
      starter: {
        monthly: process.env.STRIPE_PRICE_STARTER_MONTHLY || '',
        annual: process.env.STRIPE_PRICE_STARTER_ANNUAL || '',
      },
      growth: {
        monthly: process.env.STRIPE_PRICE_GROWTH_MONTHLY || '',
        annual: process.env.STRIPE_PRICE_GROWTH_ANNUAL || '',
      },
      enterprise: {
        monthly: process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY || '',
        annual: process.env.STRIPE_PRICE_ENTERPRISE_ANNUAL || '',
      },
    },
    trialDays: parseInt(process.env.STRIPE_TRIAL_DAYS || '14', 10),
  },

  dunning: {
    maxRetries: parseInt(process.env.DUNNING_MAX_RETRIES || '3', 10),
    gracePeriodDays: parseInt(process.env.DUNNING_GRACE_PERIOD_DAYS || '7', 10),
  },
} as const;

export default config;
