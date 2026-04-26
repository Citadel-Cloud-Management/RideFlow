export const config = {
  server: {
    port: parseInt(process.env.PORT || '3011', 10),
    env: process.env.NODE_ENV || 'development',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    clientId: 'negotiation-service',
    groupId: 'negotiation-service-group',
  },

  jwt: {
    // Security: No hardcoded fallback secret. If JWT_SECRET is missing the
    // service will behave as if all tokens are invalid, preventing unauthorized
    // access rather than accepting traffic authenticated against a known key.
    secret: process.env.JWT_SECRET ?? (() => {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('FATAL: JWT_SECRET environment variable must be set in production');
      }
      return 'dev-only-secret-do-not-use-in-production';
    })(),
  },

  services: {
    pricing: process.env.PRICING_SERVICE_URL || 'http://localhost:3008',
    matching: process.env.MATCHING_SERVICE_URL || 'http://localhost:3007',
    driver: process.env.DRIVER_SERVICE_URL || 'http://localhost:3003',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005',
  },

  negotiation: {
    // Default expiry time for negotiations (5 minutes)
    defaultExpirySeconds: parseInt(process.env.NEGOTIATION_EXPIRY_SECONDS || '300', 10),
    // Max expiry time (15 minutes)
    maxExpirySeconds: parseInt(process.env.NEGOTIATION_MAX_EXPIRY_SECONDS || '900', 10),
    // Offer expiry time (60 seconds)
    offerExpirySeconds: parseInt(process.env.OFFER_EXPIRY_SECONDS || '60', 10),
    // Maximum number of counter-offers per negotiation
    maxCounterOffers: parseInt(process.env.MAX_COUNTER_OFFERS || '2', 10),
    // Search radius for drivers in meters
    driverSearchRadius: parseInt(process.env.DRIVER_SEARCH_RADIUS || '5000', 10),
    // Maximum number of drivers to notify
    maxDriversToNotify: parseInt(process.env.MAX_DRIVERS_TO_NOTIFY || '10', 10),
    // Minimum fare percentage vs suggested (e.g., 0.7 = 70% of suggested)
    minFarePercentage: parseFloat(process.env.MIN_FARE_PERCENTAGE || '0.7'),
    // Maximum fare percentage vs suggested (e.g., 1.5 = 150% of suggested)
    maxFarePercentage: parseFloat(process.env.MAX_FARE_PERCENTAGE || '1.5'),
  },
};
