export const config = {
  server: {
    port: parseInt(process.env.PORT || '3011', 10),
    env: process.env.NODE_ENV || 'development',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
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
    secretKey: process.env.STRIPE_SECRET_KEY || 'sk_test_your_stripe_secret_key',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || 'whsec_your_webhook_secret',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_your_publishable_key',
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
