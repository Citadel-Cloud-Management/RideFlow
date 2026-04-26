import { PrismaClient } from '@prisma/client';
import mongoose from 'mongoose';
import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';

// ===========================================
// PRISMA (PostgreSQL)
// ===========================================
export const prisma = new PrismaClient({
  log: config.isDev ? ['query', 'error', 'warn'] : ['error'],
});

// ===========================================
// MONGOOSE (MongoDB)
// ===========================================
export const connectMongoDB = async () => {
  try {
    await mongoose.connect(config.database.mongoUrl);
    logger.info('MongoDB connected');
  } catch (error) {
    logger.error({ error }, 'MongoDB connection failed');
    throw error;
  }
};

// ===========================================
// REDIS
// ===========================================
export const redis = new Redis(config.database.redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => {
    if (times > 3) {
      logger.error('Redis connection failed after 3 retries');
      return null;
    }
    return Math.min(times * 200, 2000);
  },
});

redis.on('connect', () => logger.info('Redis connected'));
redis.on('error', (error) => logger.error({ error }, 'Redis error'));

// ===========================================
// CONNECTION MANAGEMENT
// ===========================================
export const connectDatabases = async () => {
  await Promise.all([
    prisma.$connect(),
    connectMongoDB(),
  ]);
};

export const disconnectDatabases = async () => {
  await Promise.all([
    prisma.$disconnect(),
    mongoose.disconnect(),
    redis.quit(),
  ]);
};
