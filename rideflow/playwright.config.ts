import { defineConfig, devices } from '@playwright/test';

/**
 * RideFlow E2E UI Testing Configuration
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests/e2e-ui',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    // Admin Dashboard Tests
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

    // Rider Web Tests
    {
      name: 'rider-chromium',
      testMatch: /rider\/.*.spec.ts/,
      use: {
        ...devices['Desktop Chrome'],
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

    // Driver Web Tests
    {
      name: 'driver-chromium',
      testMatch: /driver\/.*.spec.ts/,
      use: {
        ...devices['Desktop Chrome'],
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
  ],

  // Local development server configuration
  webServer: [
    {
      command: 'cd apps/web-app/admin && npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: 'cd apps/web-app/rider && npm run dev',
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: 'cd apps/web-app/driver && npm run dev',
      url: 'http://localhost:5175',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
