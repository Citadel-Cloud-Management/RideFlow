import { vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Mock Prisma
vi.mock('../database/index', () => ({
  prisma: {
    driver: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    vehicle: {
      upsert: vi.fn(),
    },
    rating: {
      create: vi.fn(),
      aggregate: vi.fn(),
    },
    earning: {
      create: vi.fn(),
      findMany: vi.fn(),
      aggregate: vi.fn(),
    },
  },
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
    hset: vi.fn(),
    hget: vi.fn(),
    hgetall: vi.fn(),
  },
}));

// Mock logger
vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock event publisher
vi.mock('../events/publisher', () => ({
  eventPublisher: {
    publishDriverStatusChanged: vi.fn(),
    publishDriverLocationUpdated: vi.fn(),
  },
}));

// Suppress console output during tests
beforeAll(() => {
  console.error = vi.fn();
  console.warn = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  vi.restoreAllMocks();
});
