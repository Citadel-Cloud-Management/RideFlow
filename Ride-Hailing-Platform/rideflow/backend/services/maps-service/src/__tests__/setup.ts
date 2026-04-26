// Test setup for Maps Service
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
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.GOOGLE_MAPS_API_KEY = 'test-google-key';
process.env.MAPBOX_ACCESS_TOKEN = 'test-mapbox-token';
process.env.HERE_API_KEY = 'test-here-key';

// Clear all mocks after each test
afterEach(() => {
  jest.clearAllMocks();
});

// Restore all mocks after all tests
afterAll(() => {
  jest.restoreAllMocks();
});
