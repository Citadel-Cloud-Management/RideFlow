export const config = {
  server: {
    port: parseInt(process.env.PORT || '3012', 10),
    env: process.env.NODE_ENV || 'development',
    corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  },

  jwt: {
    secret: (() => {
      const secret = process.env.JWT_SECRET;
      if (!secret && process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET environment variable is required in production');
      }
      return secret || 'dev-only-secret-not-for-production';
    })(),
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },

  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    clientId: 'loyalty-service',
  },

  services: {
    user: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004',
  },

  loyalty: {
    // Points earning rates
    pointsPerDollar: parseInt(process.env.POINTS_PER_DOLLAR || '10', 10),
    signupBonus: parseInt(process.env.SIGNUP_BONUS || '500', 10),
    referralBonusReferrer: parseInt(process.env.REFERRAL_BONUS_REFERRER || '1000', 10),
    referralBonusReferred: parseInt(process.env.REFERRAL_BONUS_REFERRED || '500', 10),

    // Streak bonuses
    streakBonusMultiplier: parseFloat(process.env.STREAK_BONUS_MULTIPLIER || '0.1'), // 10% per day
    maxStreakBonus: parseFloat(process.env.MAX_STREAK_BONUS || '2.0'), // 200% max

    // Points expiration
    pointsExpirationDays: parseInt(process.env.POINTS_EXPIRATION_DAYS || '365', 10),

    // Tier period (monthly/yearly)
    tierPeriodDays: parseInt(process.env.TIER_PERIOD_DAYS || '365', 10),

    // Streak reset (hours after last ride)
    streakResetHours: parseInt(process.env.STREAK_RESET_HOURS || '48', 10),
  },
};
