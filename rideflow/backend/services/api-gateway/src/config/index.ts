import dotenv from 'dotenv';
import winston from 'winston';

dotenv.config();

// Early logger for config initialization (can't use main logger due to circular dependency)
const configLogger = winston.createLogger({
  level: 'warn',
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  defaultMeta: { service: 'api-gateway', context: 'config' },
  transports: [new winston.transports.Console()],
});

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Security: JWT_SECRET is required in production - no defaults allowed
const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (isProduction) {
      throw new Error('FATAL: JWT_SECRET environment variable is required in production');
    }
    configLogger.warn('Using default JWT secret - NOT SAFE FOR PRODUCTION');
    return 'dev-only-secret-do-not-use-in-production';
  }
  if (secret.length < 32) {
    throw new Error('FATAL: JWT_SECRET must be at least 32 characters long');
  }
  return secret;
};

// Security: CORS origins must be explicitly configured in production
const getCorsOrigins = (): string[] => {
  const origins = process.env.CORS_ORIGINS;
  if (!origins) {
    if (isProduction) {
      throw new Error('FATAL: CORS_ORIGINS environment variable is required in production');
    }
    configLogger.warn('Using default CORS origins - NOT SAFE FOR PRODUCTION');
    return ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175'];
  }
  return origins.split(',').map(origin => origin.trim());
};

// Security: Internal service secret for service-to-service communication
const getInternalServiceSecret = (): string | undefined => {
  const secret = process.env.INTERNAL_SERVICE_SECRET;
  if (!secret) {
    if (isProduction) {
      configLogger.warn('INTERNAL_SERVICE_SECRET not set - service-to-service rate limit bypass disabled');
    }
    return undefined;
  }
  if (secret.length < 32) {
    throw new Error('FATAL: INTERNAL_SERVICE_SECRET must be at least 32 characters long');
  }
  return secret;
};

// Read version from package.json at startup
const packageJson = require('../../package.json');

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv,
  isProduction,
  jwtSecret: getJwtSecret(),
  corsOrigins: getCorsOrigins(),
  internalServiceSecret: getInternalServiceSecret(),

  // Version and build info
  version: {
    api: packageJson.version || '1.0.0',
    build: process.env.BUILD_NUMBER || 'local',
    commit: process.env.GIT_COMMIT_SHA || 'unknown',
    buildDate: process.env.BUILD_DATE || new Date().toISOString(),
  },

  // Public configuration (safe to expose to clients)
  publicConfig: {
    apiVersion: 'v1',
    supportedPaymentProviders: ['stripe', 'paypal', 'flutterwave', 'paystack'],
    supportedVehicleTypes: ['economy', 'comfort', 'premium', 'suv', 'xl'],
    supportedCurrencies: ['NGN', 'USD', 'EUR', 'GBP'],
    maxStopsPerRide: parseInt(process.env.MAX_STOPS_PER_RIDE || '3', 10),
    maxScheduleAheadDays: parseInt(process.env.MAX_SCHEDULE_AHEAD_DAYS || '7', 10),
    minFare: parseFloat(process.env.MIN_FARE || '500'),
    features: {
      ridePooling: process.env.FEATURE_POOLING === 'true',
      fareNegotiation: process.env.FEATURE_NEGOTIATION === 'true',
      scheduledRides: process.env.FEATURE_SCHEDULED_RIDES !== 'false',
      cashPayments: process.env.FEATURE_CASH_PAYMENTS !== 'false',
      wallet: process.env.FEATURE_WALLET !== 'false',
      loyalty: process.env.FEATURE_LOYALTY !== 'false',
      referrals: process.env.FEATURE_REFERRALS !== 'false',
    },
    contact: {
      supportEmail: process.env.SUPPORT_EMAIL || 'support@rideflow.com',
      supportPhone: process.env.SUPPORT_PHONE || '+234-800-RIDE-FLOW',
    },
    legal: {
      termsUrl: process.env.TERMS_URL || 'https://rideflow.com/terms',
      privacyUrl: process.env.PRIVACY_URL || 'https://rideflow.com/privacy',
    },
  },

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
