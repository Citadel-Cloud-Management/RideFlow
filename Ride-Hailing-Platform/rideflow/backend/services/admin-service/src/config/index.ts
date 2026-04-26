// Security: JWT secrets must be set as environment variables.
// Reject startup with a clear error if either secret is absent or too short,
// so the service fails closed rather than running with a known-weak key.
function requireSecret(envVar: string, minLength = 32): string {
  const value = process.env[envVar];
  if (!value || value.trim() === '') {
    throw new Error(`FATAL: ${envVar} environment variable must be set`);
  }
  if (value.length < minLength) {
    throw new Error(`FATAL: ${envVar} must be at least ${minLength} characters long (current: ${value.length})`);
  }
  return value;
}

const isProduction = (process.env.NODE_ENV || 'development') === 'production';

const jwtSecret = isProduction
  ? requireSecret('JWT_SECRET')
  : (process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-production');

const adminJwtSecret = isProduction
  ? requireSecret('ADMIN_JWT_SECRET')
  : (process.env.ADMIN_JWT_SECRET || 'dev-only-admin-secret-do-not-use-in-production');

export const config = {
  server: {
    port: parseInt(process.env.PORT || '3013', 10),
    env: process.env.NODE_ENV || 'development',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },

  jwt: {
    secret: jwtSecret,
    adminSecret: adminJwtSecret,
    // Security: 24h is acceptable for admin tokens only because the admin service
    // requires MFA and operates in a controlled environment. Reduce to 1h if
    // role-based token refresh is added.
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
