// Jest setup file for API Gateway tests
import { jest } from '@jest/globals';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-purposes-only';
process.env.CORS_ORIGINS = 'http://localhost:3000,http://localhost:5173';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.RATE_LIMIT_WINDOW_MS = '60000';
process.env.RATE_LIMIT_MAX = '100';

// Service URLs for testing
process.env.AUTH_SERVICE_URL = 'http://localhost:3001';
process.env.USER_SERVICE_URL = 'http://localhost:3002';
process.env.DRIVER_SERVICE_URL = 'http://localhost:3003';
process.env.NOTIFICATION_SERVICE_URL = 'http://localhost:3004';
process.env.PRICING_SERVICE_URL = 'http://localhost:3005';
process.env.PAYMENT_SERVICE_URL = 'http://localhost:3006';
process.env.MATCHING_SERVICE_URL = 'http://localhost:3007';
process.env.RIDE_SERVICE_URL = 'http://localhost:3010';
process.env.NEGOTIATION_SERVICE_URL = 'http://localhost:3011';
process.env.LOYALTY_SERVICE_URL = 'http://localhost:3012';
process.env.ADMIN_SERVICE_URL = 'http://localhost:3013';
process.env.SAFETY_SERVICE_URL = 'http://localhost:3014';
process.env.SUBSCRIPTION_SERVICE_URL = 'http://localhost:3015';

// Global test timeout
jest.setTimeout(10000);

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
