import { vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Mock Redis
vi.mock('ioredis', () => {
  const mockRedis = {
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
    hgetall: vi.fn(),
    hmset: vi.fn(),
    incr: vi.fn(),
    expire: vi.fn(),
    ttl: vi.fn(),
    del: vi.fn(),
  };

  return {
    default: vi.fn(() => mockRedis),
  };
});

// Mock config
vi.mock('../config/index', () => ({
  config: {
    redis: {
      url: 'redis://localhost:6379',
    },
    pricing: {
      baseFares: {
        economy: 300,
        comfort: 500,
        premium: 800,
        xl: 600,
        bike: 150,
        pool: 200,
      },
      perKmRates: {
        economy: 50,
        comfort: 70,
        premium: 100,
        xl: 80,
        bike: 30,
        pool: 40,
      },
      perMinuteRate: 10,
      bookingFee: 100,
      minFare: 500,
      maxSurgeMultiplier: 3.0,
      surgeThresholds: {
        high: 1.5,
        critical: 2.5,
      },
    },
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
