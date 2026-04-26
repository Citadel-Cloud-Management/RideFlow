// Jest setup file for Sustainability Service tests
import { jest } from '@jest/globals';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.PORT = '3019';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_sustainability';
process.env.REDIS_URL = 'redis://localhost:6379';

// Global test timeout
jest.setTimeout(10000);

// Mock Prisma Client
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    eVVehicle: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    chargingStation: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    chargingSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    stationReview: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    carbonFootprint: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    greenCredits: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    greenTransaction: {
      create: jest.fn(),
    },
    greenReward: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    redeemedReward: {
      create: jest.fn(),
    },
    greenCampaign: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    $connect: jest.fn(),
    $disconnect: jest.fn(),
  })),
  UserType: {
    RIDER: 'RIDER',
    DRIVER: 'DRIVER',
  },
  PeriodType: {
    DAILY: 'DAILY',
    WEEKLY: 'WEEKLY',
    MONTHLY: 'MONTHLY',
    YEARLY: 'YEARLY',
  },
  GreenLevel: {
    SEEDLING: 'SEEDLING',
    SPROUT: 'SPROUT',
    SAPLING: 'SAPLING',
    TREE: 'TREE',
    FOREST: 'FOREST',
  },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    EARNED_REFERRAL: 'EARNED_REFERRAL',
    EARNED_BONUS: 'EARNED_BONUS',
    REDEEMED: 'REDEEMED',
    EXPIRED: 'EXPIRED',
    ADJUSTED: 'ADJUSTED',
  },
  StationStatus: {
    OPERATIONAL: 'OPERATIONAL',
    PARTIAL: 'PARTIAL',
    OFFLINE: 'OFFLINE',
    MAINTENANCE: 'MAINTENANCE',
  },
  SessionStatus: {
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED',
  },
}));

// Mock Redis
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    setex: jest.fn(),
  }));
});

// Mock UUID
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

// Mock geolib
jest.mock('geolib', () => ({
  getDistance: jest.fn(() => 1000), // 1km default
}));

// Mock console methods to reduce noise during tests
const originalError = console.error;
const originalWarn = console.warn;
const originalLog = console.log;

beforeAll(() => {
  console.error = jest.fn();
  console.warn = jest.fn();
  console.log = jest.fn();
});

afterAll(() => {
  console.error = originalError;
  console.warn = originalWarn;
  console.log = originalLog;
});

// Clean up after each test
afterEach(() => {
  jest.clearAllMocks();
});
