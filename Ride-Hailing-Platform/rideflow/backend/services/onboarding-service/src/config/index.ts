/**
 * Onboarding Service Configuration
 *
 * Validates required environment variables at startup and exports
 * a frozen config object used throughout the service.
 */

import dotenv from 'dotenv';

dotenv.config();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Environment variable ${name} is required but not set`);
  }
  return value;
}

function optionalEnv(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

// Validate critical secrets at startup (allow dev fallback)
const JWT_SECRET = optionalEnv('JWT_SECRET', '') || (
  optionalEnv('NODE_ENV', 'development') === 'development'
    ? 'dev-only-secret-do-not-use-in-production'
    : (() => { throw new Error('JWT_SECRET is required in non-development environments'); })()
);

export const config = {
  // Server
  port: parseInt(optionalEnv('ONBOARDING_SERVICE_PORT', '3022'), 10),
  nodeEnv: optionalEnv('NODE_ENV', 'development'),

  // CORS
  corsOrigins: optionalEnv('CORS_ORIGINS', 'http://localhost:3000').split(','),

  // JWT
  jwt: {
    secret: JWT_SECRET,
  },

  // Upstream service URLs
  services: {
    authService: optionalEnv('AUTH_SERVICE_URL', 'http://localhost:3001'),
    tenantService: optionalEnv('TENANT_SERVICE_URL', 'http://localhost:3020'),
    billingService: optionalEnv('BILLING_SERVICE_URL', 'http://localhost:3021'),
    notificationService: optionalEnv('NOTIFICATION_SERVICE_URL', 'http://localhost:3010'),
  },

  // Redis
  redis: {
    url: optionalEnv('REDIS_URL', 'redis://localhost:6379'),
  },

  // Onboarding settings
  onboarding: {
    stateTtlSeconds: 30 * 24 * 60 * 60, // 30 days
    trialDays: 14,
    frontendUrl: optionalEnv('FRONTEND_URL', 'http://localhost:3000'),
  },

  // Rate limiting
  rateLimit: {
    windowMs: parseInt(optionalEnv('RATE_LIMIT_WINDOW_MS', '60000'), 10),
    maxRequests: parseInt(optionalEnv('RATE_LIMIT_MAX_REQUESTS', '30'), 10),
  },
} as const;

export default config;
