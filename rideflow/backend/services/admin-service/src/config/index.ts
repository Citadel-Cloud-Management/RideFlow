export const config = {
  server: {
    port: parseInt(process.env.PORT || '3013', 10),
    env: process.env.NODE_ENV || 'development',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
    adminSecret: process.env.ADMIN_JWT_SECRET || 'admin-super-secret-jwt-key-change-in-production',
    expiresIn: '24h',
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  services: {
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    driver: process.env.DRIVER_SERVICE_URL || 'http://localhost:3003',
    ride: process.env.RIDE_SERVICE_URL || 'http://localhost:3010',
    payment: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3006',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004',
    subscription: process.env.SUBSCRIPTION_SERVICE_URL || 'http://localhost:3011',
    loyalty: process.env.LOYALTY_SERVICE_URL || 'http://localhost:3012',
    analytics: process.env.ANALYTICS_SERVICE_URL || 'http://localhost:3014',
  },

  pagination: {
    defaultLimit: 20,
    maxLimit: 100,
  },
};
