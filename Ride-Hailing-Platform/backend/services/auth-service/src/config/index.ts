/**
 * Auth Service Configuration
 */

import dotenv from 'dotenv';

dotenv.config();

// Validation helper
function validateSecret(value: string | undefined, name: string, minLength: number): string {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!value || value.trim() === '') {
    if (isProduction) {
      throw new Error(`${name} is required in production environment`);
    }
    throw new Error(`${name} must be set`);
  }

  if (isProduction && value.length < minLength) {
    throw new Error(`${name} must be at least ${minLength} characters in production (current: ${value.length})`);
  }

  return value;
}

// Validate critical secrets at startup
const JWT_SECRET = validateSecret(process.env.JWT_SECRET, 'JWT_SECRET', 32);
const JWT_REFRESH_SECRET = validateSecret(process.env.JWT_REFRESH_SECRET, 'JWT_REFRESH_SECRET', 32);

export const config = {
  // Server
  port: parseInt(process.env.AUTH_SERVICE_PORT || '3001', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // CORS
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],

  // Database (alias for postgres)
  database: {
    url: process.env.DATABASE_URL || 'postgresql://localhost:5432/rideflow',
  },

  // JWT
  jwt: {
    accessSecret: JWT_SECRET,
    refreshSecret: JWT_REFRESH_SECRET,
    accessExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  // OAuth
  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackUrl: process.env.GOOGLE_CALLBACK_URL || '/api/v1/auth/oauth/google/callback',
    },
    apple: {
      clientId: process.env.APPLE_CLIENT_ID,
      teamId: process.env.APPLE_TEAM_ID,
      keyId: process.env.APPLE_KEY_ID,
    },
    facebook: {
      appId: process.env.FACEBOOK_APP_ID,
      appSecret: process.env.FACEBOOK_APP_SECRET,
    },
  },

  // Twilio
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    verifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
  },

  // Redis
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
  },

  // PostgreSQL
  postgres: {
    url: process.env.POSTGRES_URL || process.env.DATABASE_URL,
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'rideflow',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'rideflow',
  },

  // Rate limiting
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 100,
    authMaxRequests: 5, // Stricter for auth endpoints
  },

  // Session
  session: {
    maxConcurrentSessions: 5,
    sessionTtlSeconds: 7 * 24 * 60 * 60, // 7 days
  },

  // OTP
  otp: {
    expirySeconds: 300, // 5 minutes
    length: 6,
  },

  // Security
  bcryptRounds: 12,
};

export default config;
