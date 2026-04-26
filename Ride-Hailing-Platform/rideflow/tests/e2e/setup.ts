/**
 * Jest Setup - Runs before each test file
 */

// Increase timeout for E2E tests
jest.setTimeout(30000);

// Custom matchers
expect.extend({
  toBeValidUUID(received: string) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const pass = uuidRegex.test(received);
    return {
      message: () =>
        pass
          ? `expected ${received} not to be a valid UUID`
          : `expected ${received} to be a valid UUID`,
      pass,
    };
  },

  toBeValidPhoneNumber(received: string) {
    const phoneRegex = /^\+234\d{10}$/;
    const pass = phoneRegex.test(received);
    return {
      message: () =>
        pass
          ? `expected ${received} not to be a valid Nigerian phone number`
          : `expected ${received} to be a valid Nigerian phone number`,
      pass,
    };
  },

  toBeWithinRange(received: number, floor: number, ceiling: number) {
    const pass = received >= floor && received <= ceiling;
    return {
      message: () =>
        pass
          ? `expected ${received} not to be within range ${floor} - ${ceiling}`
          : `expected ${received} to be within range ${floor} - ${ceiling}`,
      pass,
    };
  },
});

// Extend Jest's expect types
declare global {
  namespace jest {
    interface Matchers<R> {
      toBeValidUUID(): R;
      toBeValidPhoneNumber(): R;
      toBeWithinRange(floor: number, ceiling: number): R;
    }
  }
}

// Global error handler
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Cleanup after each test
afterEach(() => {
  // Reset any global state if needed
});

// Global cleanup
afterAll(() => {
  // Final cleanup
});
