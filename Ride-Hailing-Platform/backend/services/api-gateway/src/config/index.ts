import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'your-secret-key',
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175'],
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
  services: {
    auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    driver: process.env.DRIVER_SERVICE_URL || 'http://localhost:3003',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004',
    pricing: process.env.PRICING_SERVICE_URL || 'http://localhost:3005',
    payment: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3006',
    matching: process.env.MATCHING_SERVICE_URL || 'http://localhost:3007',
    ride: process.env.RIDE_SERVICE_URL || 'http://localhost:3010',
    negotiation: process.env.NEGOTIATION_SERVICE_URL || 'http://localhost:3011',
    loyalty: process.env.LOYALTY_SERVICE_URL || 'http://localhost:3012',
    admin: process.env.ADMIN_SERVICE_URL || 'http://localhost:3013',
    safety: process.env.SAFETY_SERVICE_URL || 'http://localhost:3014',
    subscription: process.env.SUBSCRIPTION_SERVICE_URL || 'http://localhost:3015',
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    max: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
  },
};
