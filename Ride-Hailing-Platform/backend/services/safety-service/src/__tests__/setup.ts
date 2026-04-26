// Test setup for Safety Service
import { jest } from '@jest/globals';

// Suppress console output during tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_db';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.APP_URL = 'http://localhost:3000';

// Clear all mocks after each test
afterEach(() => {
  jest.clearAllMocks();
});

// Restore all mocks after all tests
afterAll(() => {
  jest.restoreAllMocks();
});
