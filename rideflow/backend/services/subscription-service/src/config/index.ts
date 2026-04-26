import pino from 'pino';

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Use a minimal logger for config initialization to avoid circular dependencies
const configLogger = pino({
  name: 'subscription-service-config',
  level: isProduction ? 'warn' : 'debug',
});

// SECURITY: Helper functions to ensure critical secrets are set in production
const getRequiredSecret = (envVar: string, defaultValue: string, minLength = 32): string => {
  const value = process.env[envVar];
  if (!value) {
    if (isProduction) {
      throw new Error(`FATAL: ${envVar} environment variable is required in production`);
    }
    configLogger.warn({ envVar }, 'Using default value for environment variable - NOT SAFE FOR PRODUCTION');
    return defaultValue;
  }
  if (minLength > 0 && value.length < minLength) {
    throw new Error(`FATAL: ${envVar} must be at least ${minLength} characters long`);
  }
  return value;
};

const getStripeKey = (envVar: string, prefix: string): string => {
  const value = process.env[envVar];
  if (!value) {
    if (isProduction) {
      throw new Error(`FATAL: ${envVar} environment variable is required in production`);
    }
    configLogger.warn({ envVar }, 'Stripe key not set - Stripe functionality will not work');
    return '';
  }
  // Validate Stripe key format
  const livePrefix = prefix.replace('test', 'live');
  if (!value.startsWith(`${prefix}_`) && !value.startsWith(`${livePrefix}_`)) {
    throw new Error(`FATAL: ${envVar} must be a valid Stripe key starting with ${prefix}_ or ${livePrefix}_`);
  }
  return value;
};

export const config = {
  server: {
    port: parseInt(process.env.PORT || '3011', 10),
    env: nodeEnv,
    isProduction,
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || (isProduction ? [] : ['http://localhost:3000']),
  },

  jwt: {
    secret: getRequiredSecret('JWT_SECRET', 'dev-only-secret-do-not-use-in-production', 32),
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    clientId: 'subscription-service',
  },

  stripe: {
    // SECURITY: Stripe keys are required in production - no fallbacks
    secretKey: getStripeKey('STRIPE_SECRET_KEY', 'sk_test'),
    webhookSecret: getRequiredSecret('STRIPE_WEBHOOK_SECRET', '', 0),
    publishableKey: getStripeKey('STRIPE_PUBLISHABLE_KEY', 'pk_test'),
  },

  services: {
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004',
    payment: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3006',
  },

  subscription: {
    // Trial period in days
    trialDays: parseInt(process.env.TRIAL_DAYS || '7', 10),

    // Grace period for past due subscriptions before cancellation (days)
    gracePeriodDays: parseInt(process.env.GRACE_PERIOD_DAYS || '3', 10),

    // Enable yearly plans discount
    yearlyDiscountPercent: parseInt(process.env.YEARLY_DISCOUNT_PERCENT || '17', 10), // ~2 months free
  },
};
