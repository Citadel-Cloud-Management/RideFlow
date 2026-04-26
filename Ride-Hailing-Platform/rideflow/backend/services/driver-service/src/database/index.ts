import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';

export const prisma = new PrismaClient({
  log: config.isDev ? ['query', 'error', 'warn'] : ['error'],
});

export const redis = new Redis(config.database.redisUrl);

redis.on('connect', () => logger.info('Redis connected'));
redis.on('error', (err: Error) => logger.error({ err }, 'Redis error'));

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
  logger.info('PostgreSQL connected');
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  await redis.quit();
  logger.info('Databases disconnected');
}
