import { vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Mock Redis
vi.mock('ioredis', () => {
  const mockRedis = {
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
    hset: vi.fn(),
    hdel: vi.fn(),
    hkeys: vi.fn(),
    hgetall: vi.fn(),
    hmset: vi.fn(),
    expire: vi.fn(),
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
    email: {
      from: 'noreply@rideflow.com',
    },
    sms: {
      provider: 'test',
    },
    push: {
      fcmKey: 'test-key',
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

// Mock providers
vi.mock('../services/providers/pushService', () => ({
  pushService: {
    send: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock('../services/providers/smsService', () => ({
  smsService: {
    send: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock('../services/providers/emailService', () => ({
  emailService: {
    send: vi.fn().mockResolvedValue(true),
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
