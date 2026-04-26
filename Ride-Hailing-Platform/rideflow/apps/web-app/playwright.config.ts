import { defineConfig, devices } from '@playwright/test';

/**
 * Shared Playwright configuration for RideFlow Web Applications
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
    ...(process.env.CI ? [['github' as const]] : []),
  ],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    // baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',

    /* Take screenshot on failure */
    screenshot: 'only-on-failure',

    /* Record video on failure */
    video: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    // Admin Dashboard Tests
    {
      name: 'admin-chromium',
      testDir: './admin/e2e',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:5173',
      },
    },
    {
      name: 'admin-firefox',
      testDir: './admin/e2e',
      use: {
        ...devices['Desktop Firefox'],
        baseURL: 'http://localhost:5173',
      },
    },
    {
      name: 'admin-webkit',
      testDir: './admin/e2e',
      use: {
        ...devices['Desktop Safari'],
        baseURL: 'http://localhost:5173',
      },
    },

    // Rider App Tests
    {
      name: 'rider-chromium',
      testDir: './rider/e2e',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:3000',
      },
    },
    {
      name: 'rider-firefox',
      testDir: './rider/e2e',
      use: {
        ...devices['Desktop Firefox'],
        baseURL: 'http://localhost:3000',
      },
    },
    {
      name: 'rider-webkit',
      testDir: './rider/e2e',
      use: {
        ...devices['Desktop Safari'],
        baseURL: 'http://localhost:3000',
      },
    },
    // Mobile viewport for rider
    {
      name: 'rider-mobile',
      testDir: './rider/e2e',
      use: {
        ...devices['iPhone 13'],
        baseURL: 'http://localhost:3000',
      },
    },

    // Driver App Tests
    {
      name: 'driver-chromium',
      testDir: './driver/e2e',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:3002',
      },
    },
    {
      name: 'driver-firefox',
      testDir: './driver/e2e',
      use: {
        ...devices['Desktop Firefox'],
        baseURL: 'http://localhost:3002',
      },
    },
    {
      name: 'driver-webkit',
      testDir: './driver/e2e',
      use: {
        ...devices['Desktop Safari'],
        baseURL: 'http://localhost:3002',
      },
    },
    // Mobile viewport for driver
    {
      name: 'driver-mobile',
      testDir: './driver/e2e',
      use: {
        ...devices['iPhone 13'],
        baseURL: 'http://localhost:3002',
      },
    },
  ],

  /* Run your local dev server before starting the tests */
  webServer: [
    {
      command: 'npm run dev',
      cwd: './admin',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
    {
      command: 'npm run dev',
      cwd: './rider',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
    {
      command: 'npm run dev',
      cwd: './driver',
      url: 'http://localhost:3002',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
  ],
});
