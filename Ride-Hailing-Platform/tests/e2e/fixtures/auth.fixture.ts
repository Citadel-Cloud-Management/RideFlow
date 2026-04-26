import { test as base, expect, Page } from '@playwright/test';
import { testCredentials, mockAuthState, storageKeys, paths, timeouts } from './test-data';

/**
 * Custom test fixtures for authenticated sessions
 * Provides pre-authenticated pages for different user types
 */

// Types for our custom fixtures
type AuthFixtures = {
  authenticatedRiderPage: Page;
  authenticatedDriverPage: Page;
  authenticatedAdminPage: Page;
};

/**
 * Helper to set mock authentication state in localStorage
 */
async function setMockAuth(page: Page, authState: object, storageKey: string) {
  await page.addInitScript(
    ({ state, key }) => {
      localStorage.setItem(key, JSON.stringify(state));
    },
    { state: authState, key: storageKey }
  );
}

/**
 * Helper to perform actual login
 */
async function performLogin(
  page: Page,
  credentials: { email: string; password: string },
  loginPath: string,
  expectedPath: string
) {
  await page.goto(loginPath);

  // Fill login form
  await page.fill('input[type="email"], input#email', credentials.email);
  await page.fill('input[type="password"], input#password', credentials.password);

  // Submit form
  await page.click('button[type="submit"]');

  // Wait for navigation
  await page.waitForURL(expectedPath, { timeout: timeouts.navigation });
}

/**
 * Extended test with authentication fixtures
 */
export const test = base.extend<AuthFixtures>({
  /**
   * Provides a page with an authenticated rider session
   */
  authenticatedRiderPage: async ({ page }, use) => {
    // Set mock authentication state
    await setMockAuth(page, mockAuthState.rider, storageKeys.rider);

    // Navigate to home page
    await page.goto(paths.rider.home);

    // Verify authentication by checking for user greeting or authenticated UI
    await expect(page.locator('text=/Hello|Sign out|Logout/i').first()).toBeVisible({
      timeout: timeouts.medium,
    });

    await use(page);
  },

  /**
   * Provides a page with an authenticated driver session
   */
  authenticatedDriverPage: async ({ page }, use) => {
    // Set mock authentication state
    await setMockAuth(page, mockAuthState.driver, storageKeys.driver);

    // Navigate to home page
    await page.goto(paths.driver.home);

    // Verify authentication
    await expect(
      page.locator('text=/Online|Offline|Sign out|Logout/i').first()
    ).toBeVisible({
      timeout: timeouts.medium,
    });

    await use(page);
  },

  /**
   * Provides a page with an authenticated admin session
   */
  authenticatedAdminPage: async ({ page }, use) => {
    // Set mock authentication state
    await setMockAuth(page, mockAuthState.admin, storageKeys.admin);

    // Navigate to dashboard
    await page.goto(paths.admin.dashboard);

    // Verify authentication by checking for dashboard content
    await expect(page.locator('text=/Dashboard|Users|Logout/i').first()).toBeVisible({
      timeout: timeouts.medium,
    });

    await use(page);
  },
});

/**
 * Helper functions for authentication operations
 */
export const authHelpers = {
  /**
   * Login as rider using UI
   */
  async loginAsRider(page: Page) {
    await performLogin(
      page,
      { email: testCredentials.rider.email, password: testCredentials.rider.password },
      paths.rider.login,
      paths.rider.home
    );
  },

  /**
   * Login as driver using UI
   */
  async loginAsDriver(page: Page) {
    await performLogin(
      page,
      { email: testCredentials.driver.email, password: testCredentials.driver.password },
      paths.driver.login,
      paths.driver.home
    );
  },

  /**
   * Login as admin using UI
   */
  async loginAsAdmin(page: Page) {
    await performLogin(
      page,
      { email: testCredentials.admin.email, password: testCredentials.admin.password },
      paths.admin.login,
      paths.admin.dashboard
    );
  },

  /**
   * Logout the current user
   */
  async logout(page: Page) {
    const logoutButton = page.locator(
      'button:has-text("Sign out"), button:has-text("Logout"), button[title="Logout"]'
    );
    await logoutButton.click();
    await page.waitForURL(/login/);
  },

  /**
   * Clear authentication state
   */
  async clearAuth(page: Page) {
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  },

  /**
   * Set mock auth state directly
   */
  async setMockRiderAuth(page: Page) {
    await setMockAuth(page, mockAuthState.rider, storageKeys.rider);
  },

  async setMockDriverAuth(page: Page) {
    await setMockAuth(page, mockAuthState.driver, storageKeys.driver);
  },

  async setMockAdminAuth(page: Page) {
    await setMockAuth(page, mockAuthState.admin, storageKeys.admin);
  },
};

export { expect };
