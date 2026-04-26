// Vitest setup file
import { beforeAll, afterAll, vi } from 'vitest';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.PORT = '3006';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_payments';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
process.env.PAYSTACK_SECRET_KEY = 'sk_test_mock';
process.env.FLUTTERWAVE_SECRET_KEY = 'FLWSECK_TEST_mock';
process.env.PLATFORM_FEE_PERCENT = '0.20';
// Test encryption key (32 bytes hex-encoded = 64 characters)
process.env.PAYMENT_ENCRYPTION_KEY = 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456';

// Mock console to reduce noise
const originalError = console.error;
const originalWarn = console.warn;

beforeAll(() => {
  console.error = vi.fn();
  console.warn = vi.fn();
});

afterAll(() => {
  console.error = originalError;
  console.warn = originalWarn;
});
