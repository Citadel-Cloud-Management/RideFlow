import { test as base, expect } from '@playwright/test';

// Test admin credentials - loaded from environment variables
// See .env.test.example for required environment variables
export const testAdmin = {
  email: process.env.E2E_ADMIN_EMAIL || '',
  password: process.env.E2E_ADMIN_PASSWORD || '',
  firstName: process.env.E2E_ADMIN_FIRST_NAME || 'Test',
  lastName: process.env.E2E_ADMIN_LAST_NAME || 'Admin',
};

// Validate required credentials are present
if (!testAdmin.email || !testAdmin.password) {
  console.warn(
    'Warning: E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD environment variables are required for E2E tests. ' +
    'See .env.test.example for configuration.'
  );
}

// Extend base test with authenticated context
export const test = base.extend<{
  authenticatedPage: ReturnType<typeof base['page']>;
}>({
  authenticatedPage: async ({ page }, use) => {
    // Navigate to login page
    await page.goto('/login');

    // Fill in login form
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);

    // Click sign in button
    await page.click('button[type="submit"]');

    // Wait for navigation to dashboard
    await page.waitForURL('/', { timeout: 10000 });

    // Use the authenticated page
    await use(page);
  },
});

export { expect };
