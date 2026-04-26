import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

export const config = {
  port: parseInt(process.env.PORT || '3021', 10),
  nodeEnv,
  isProduction,

  // JWT for auth
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-secret'),

  // AWS S3 Configuration
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    bucket: process.env.AWS_S3_BUCKET || 'rideflow-uploads',
    cdnDomain: process.env.AWS_CLOUDFRONT_DOMAIN, // Optional CDN domain
  },

  // Redis for metadata caching
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  // Upload limits
  upload: {
    maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10),
    presignedUrlExpirySeconds: parseInt(process.env.PRESIGNED_URL_EXPIRY_SECONDS || '3600', 10),
    allowedMimeTypes: (process.env.ALLOWED_MIME_TYPES || 'image/jpeg,image/png,image/gif,image/webp,application/pdf').split(','),
    allowedExtensions: (process.env.ALLOWED_EXTENSIONS || '.jpg,.jpeg,.png,.gif,.webp,.pdf').split(','),
  },

  // File paths
  paths: {
    avatars: 'avatars',
    documents: 'documents',
    vehicles: 'vehicles',
    receipts: 'receipts',
    support: 'support',
  },

  // CORS
  corsOrigins: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
};
