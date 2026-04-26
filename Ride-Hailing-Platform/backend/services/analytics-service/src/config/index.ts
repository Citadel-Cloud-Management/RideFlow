// ===========================================
// CONFIGURATION
// ===========================================
export const config = {
  server: {
    port: parseInt(process.env.PORT || '3009', 10),
    env: process.env.NODE_ENV || 'development',
    jwtSecret: process.env.JWT_SECRET || 'analytics-service-jwt-secret-dev',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },
  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/analytics',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    prefix: 'analytics:',
    ttl: {
      short: 60, // 1 minute
      medium: 300, // 5 minutes
      long: 3600, // 1 hour
      day: 86400, // 24 hours
    },
  },
  kafka: {
    brokers: process.env.KAFKA_BROKERS?.split(',') || ['localhost:9092'],
    groupId: process.env.KAFKA_GROUP_ID || 'analytics-service',
    topics: {
      events: 'analytics.events',
      rideCompleted: 'ride.completed',
      rideCancelled: 'ride.cancelled',
      userRegistered: 'user.registered',
      driverRegistered: 'driver.registered',
      paymentCompleted: 'payment.completed',
    },
  },
  services: {
    auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    ride: process.env.RIDE_SERVICE_URL || 'http://localhost:3003',
    driver: process.env.DRIVER_SERVICE_URL || 'http://localhost:3004',
    payment: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3005',
  },
  analytics: {
    retentionDays: parseInt(process.env.ANALYTICS_RETENTION_DAYS || '365', 10),
    aggregationIntervalMs: parseInt(process.env.AGGREGATION_INTERVAL_MS || '60000', 10),
    maxEventsPerRequest: parseInt(process.env.MAX_EVENTS_PER_REQUEST || '1000', 10),
    maxReportDateRange: parseInt(process.env.MAX_REPORT_DATE_RANGE || '365', 10),
  },
  reports: {
    storageUrl: process.env.REPORT_STORAGE_URL || './reports',
    expirationDays: parseInt(process.env.REPORT_EXPIRATION_DAYS || '7', 10),
  },
};

export default config;
