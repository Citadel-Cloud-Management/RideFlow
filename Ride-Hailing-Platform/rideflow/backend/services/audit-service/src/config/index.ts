import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

export const config = {
  port: parseInt(process.env.PORT || '3020', 10),
  nodeEnv,
  isProduction,

  // JWT for internal service auth
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-secret'),
  internalApiKey: process.env.INTERNAL_API_KEY,

  // Database
  databaseUrl: process.env.DATABASE_URL,

  // Redis for caching
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  // Retention defaults (days)
  retention: {
    security: parseInt(process.env.AUDIT_RETENTION_SECURITY_DAYS || '730', 10),
    financial: parseInt(process.env.AUDIT_RETENTION_FINANCIAL_DAYS || '2555', 10),
    operational: parseInt(process.env.AUDIT_RETENTION_OPERATIONAL_DAYS || '365', 10),
    system: parseInt(process.env.AUDIT_RETENTION_SYSTEM_DAYS || '90', 10),
    // Retention enforcement schedule (cron expression)
    enforcementSchedule: process.env.AUDIT_RETENTION_ENFORCEMENT_SCHEDULE || '0 2 * * *', // Daily at 2 AM
  },

  // S3 Archival Configuration for audit log immutability (COMP-001)
  s3Archival: {
    enabled: process.env.AUDIT_ARCHIVE_S3_ENABLED === 'true',
    bucket: process.env.AUDIT_ARCHIVE_S3_BUCKET || '',
    region: process.env.AUDIT_ARCHIVE_S3_REGION || 'us-east-1',
    endpoint: process.env.AUDIT_ARCHIVE_S3_ENDPOINT,
    forcePathStyle: process.env.AUDIT_ARCHIVE_S3_FORCE_PATH_STYLE === 'true',
    // Object Lock settings for immutability
    objectLock: {
      enabled: process.env.AUDIT_ARCHIVE_S3_OBJECT_LOCK_ENABLED !== 'false', // Default to enabled
      mode: (process.env.AUDIT_ARCHIVE_S3_OBJECT_LOCK_MODE || 'GOVERNANCE') as 'GOVERNANCE' | 'COMPLIANCE',
      retentionDays: parseInt(process.env.AUDIT_ARCHIVE_S3_OBJECT_LOCK_RETENTION_DAYS || '365', 10),
    },
  },

  // Rate limiting
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },

  // Pagination
  pagination: {
    defaultLimit: 50,
    maxLimit: 1000,
  },

  // CORS
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],

  // Immutability settings (COMP-001)
  immutability: {
    // Enable/disable immutability enforcement (should always be true in production)
    enforced: process.env.AUDIT_IMMUTABILITY_ENFORCED !== 'false',
    // Enable violation logging
    logViolations: process.env.AUDIT_IMMUTABILITY_LOG_VIOLATIONS !== 'false',
  },
};
