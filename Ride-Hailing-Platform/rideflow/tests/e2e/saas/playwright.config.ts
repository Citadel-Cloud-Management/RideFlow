import { defineConfig, devices } from '@playwright/test';

/**
 * RideFlow SaaS E2E Testing Configuration
 *
 * Covers: landing page, signup, tenant creation, billing, admin dashboard, API keys
 * Backend services: auth (3001), tenant (3020), billing (3021), onboarding (3022)
 */
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: '../../../playwright-report/saas' }],
    ['json', { outputFile: '../../../test-results/saas-results.json' }],
    ...(process.env.CI ? [['github' as const]] : []),
  ],
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: process.env.SAAS_BASE_URL ?? 'http://localhost:3000',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
    locale: 'en-US',
    timezoneId: 'America/New_York',
  },

  projects: [
    {
      name: 'saas-chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
});
