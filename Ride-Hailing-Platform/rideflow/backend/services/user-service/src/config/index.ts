import dotenv from 'dotenv';

dotenv.config();

// Build database URL with connection pool settings for Prisma
const buildDatabaseUrl = (): string => {
  const baseUrl = process.env.DATABASE_URL || 'postgresql://localhost:5432/rideflow';
  
  // Handle URL parsing carefully
  try {
    const url = new URL(baseUrl);
    
    // Add connection pool settings if not already present
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set('connection_limit', process.env.DB_POOL_SIZE || '20');
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', process.env.DB_POOL_TIMEOUT || '30');
    }
    
    return url.toString();
  } catch {
    // If URL parsing fails, return as-is
    return baseUrl;
  }
};

export const config = {
  port: parseInt(process.env.PORT || '3002', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // Authentication configuration
  jwtSecret: process.env.JWT_SECRET,
  authServiceUrl: process.env.AUTH_SERVICE_URL || 'http://auth-service:3001',

  database: {
    url: buildDatabaseUrl(),
    poolSize: parseInt(process.env.DB_POOL_SIZE || '20', 10),
    poolTimeout: parseInt(process.env.DB_POOL_TIMEOUT || '30', 10),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    // Cache TTL settings in seconds
    cacheTtl: {
      userProfile: parseInt(process.env.CACHE_TTL_USER_PROFILE || '300', 10), // 5 minutes
      userPreferences: parseInt(process.env.CACHE_TTL_USER_PREFS || '600', 10), // 10 minutes
      userFavorites: parseInt(process.env.CACHE_TTL_USER_FAVORITES || '300', 10), // 5 minutes
    },
  },
  mongodb: {
    url: process.env.MONGODB_URL || 'mongodb://localhost:27017/rideflow',
  },
  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '5242880', 10), // 5MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  // Rate limiting configuration
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10), // 1 minute
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '60', 10), // 60 requests per minute
    profileMaxRequests: parseInt(process.env.RATE_LIMIT_PROFILE_MAX || '30', 10), // 30 profile requests per minute
  },
};
