import { defineConfig, devices } from '@playwright/test';

/**
 * RideFlow Comprehensive E2E Testing Configuration
 * Tests for Rider, Driver, and Admin web applications
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['list'],
    ...(process.env.CI ? [['github' as const]] : []),
  ],

  /* Global timeout settings */
  timeout: 60000,
  expect: {
    timeout: 10000,
  },

  use: {
    /* Base URL defaults - overridden per project */
    baseURL: process.env.BASE_URL || 'http://localhost:5173',

    /* Collect trace when retrying failed tests */
    trace: 'on-first-retry',

    /* Screenshots on failure */
    screenshot: 'only-on-failure',

    /* Video recording on failure */
    video: 'retain-on-failure',

    /* Action timeout */
    actionTimeout: 15000,

    /* Navigation timeout */
    navigationTimeout: 30000,
  },

  projects: [
    /* ======================= */
    /* RIDER APP TESTS         */
    /* ======================= */
    {
      name: 'rider-chromium',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.RIDER_URL || 'http://localhost:5174',
      },
    },
    {
      name: 'rider-firefox',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['Desktop Firefox'],
        baseURL: process.env.RIDER_URL || 'http://localhost:5174',
      },
    },
    {
      name: 'rider-webkit',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['Desktop Safari'],
        baseURL: process.env.RIDER_URL || 'http://localhost:5174',
      },
    },
    {
      name: 'rider-mobile',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['Pixel 5'],
        baseURL: process.env.RIDER_URL || 'http://localhost:5174',
      },
    },
    {
      name: 'rider-tablet',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['iPad Pro'],
        baseURL: process.env.RIDER_URL || 'http://localhost:5174',
      },
    },

    /* ======================= */
    /* DRIVER APP TESTS        */
    /* ======================= */
    {
      name: 'driver-chromium',
      testMatch: /driver\/.*.spec.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.DRIVER_URL || 'http://localhost:5175',
      },
    },
    {
      name: 'driver-firefox',
      testMatch: /driver\/.*.spec.ts/,
      use: {
        ...devices['Desktop Firefox'],
        baseURL: process.env.DRIVER_URL || 'http://localhost:5175',
      },
    },
    {
      name: 'driver-webkit',
      testMatch: /driver\/.*.spec.ts/,
      use: {
        ...devices['Desktop Safari'],
        baseURL: process.env.DRIVER_URL || 'http://localhost:5175',
      },
    },
    {
      name: 'driver-mobile',
      testMatch: /driver\/.*.spec.ts/,
      use: {
        ...devices['Pixel 5'],
        baseURL: process.env.DRIVER_URL || 'http://localhost:5175',
      },
    },

    /* ======================= */
    /* ADMIN DASHBOARD TESTS   */
    /* ======================= */
    {
      name: 'admin-chromium',
      testMatch: /admin\/.*.spec.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.ADMIN_URL || 'http://localhost:5173',
      },
    },
    {
      name: 'admin-firefox',
      testMatch: /admin\/.*.spec.ts/,
      use: {
        ...devices['Desktop Firefox'],
        baseURL: process.env.ADMIN_URL || 'http://localhost:5173',
      },
    },
    {
      name: 'admin-webkit',
      testMatch: /admin\/.*.spec.ts/,
      use: {
        ...devices['Desktop Safari'],
        baseURL: process.env.ADMIN_URL || 'http://localhost:5173',
      },
    },
  ],

  /* Web server configuration for local development */
  webServer: [
    {
      command: 'cd ../../apps/web-app/admin && npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: 'cd ../../apps/web-app/rider && npm run dev',
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: 'cd ../../apps/web-app/driver && npm run dev',
      url: 'http://localhost:5175',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
