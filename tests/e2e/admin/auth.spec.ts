import { test, expect } from '@playwright/test';
import { AdminLoginPage } from '../pages/admin/AdminLoginPage';
import { testCredentials, paths, timeouts, mockAuthState, storageKeys } from '../fixtures/test-data';

/**
 * Admin Authentication E2E Tests
 * Covers admin login flow
 */

test.describe('Admin Authentication', () => {
  test.describe('Login Page Display', () => {
    test('should display login page correctly', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.pageTitle).toBeVisible();
      await expect(loginPage.adminBadge).toBeVisible();
    });

    test('should display email input', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.emailInput).toBeVisible();
    });

    test('should display password input', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.passwordInput).toBeVisible();
    });

    test('should display Sign In button', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.signInButton).toBeVisible();
      const buttonText = await loginPage.getButtonText();
      expect(buttonText).toContain('Sign In');
    });

    test('should display forgot password link', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.forgotPasswordLink).toBeVisible();
    });

    test('should display reset link', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.resetLink).toBeVisible();
    });

    test('should have all form elements present', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      const hasFormElements = await loginPage.hasFormElements();
      expect(hasFormElements).toBeTruthy();
    });
  });

  test.describe('Form Validation', () => {
    test('should show error for empty fields', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.submitEmptyForm();

      await expect(loginPage.emptyFieldsError).toBeVisible({ timeout: timeouts.short });
    });

    test('should show error for invalid credentials', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginWithInvalidCredentials();

      await expect(loginPage.errorAlert).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Login Flow', () => {
    test('should show loading state while logging in', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.login(testCredentials.admin.email, testCredentials.admin.password);

      // Check for loading spinner or "Signing in..." text
      const hasLoading = await loginPage.isLoading() || await loginPage.hasSigningInText();
      expect(hasLoading).toBeTruthy();
    });

    test('should successfully login with valid credentials', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginAsTestAdmin();

      await expect(page).toHaveURL('/');
      await expect(page.locator('text=Dashboard').first()).toBeVisible();
    });

    test('should redirect to dashboard after login', async ({ page }) => {
      const loginPage = new AdminLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginAsTestAdmin();

      await page.waitForURL(paths.admin.dashboard, { timeout: timeouts.navigation });
    });
  });

  test.describe('Logout Flow', () => {
    test('should logout successfully', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.admin, key: storageKeys.admin }
      );

      await page.goto(paths.admin.dashboard);

      // Wait for dashboard to load
      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });

      // Find and click logout button
      const logoutButton = page.locator('button[title="Logout"]');
      await logoutButton.click();

      // Should redirect to login page
      await page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
      await expect(page.locator('text=Sign In')).toBeVisible();
    });
  });

  test.describe('Protected Routes', () => {
    test('should redirect to login when accessing protected route unauthenticated', async ({ page }) => {
      await page.goto('/users');

      await page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
      await expect(page.locator('text=Sign In')).toBeVisible();
    });

    test('should redirect to login when accessing drivers page unauthenticated', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
    });

    test('should redirect to login when accessing rides page unauthenticated', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
    });

    test('should allow access to protected route when authenticated', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.admin, key: storageKeys.admin }
      );

      await page.goto(paths.admin.dashboard);

      // Should not redirect to login
      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Session Management', () => {
    test('should persist session after page refresh', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.admin, key: storageKeys.admin }
      );

      await page.goto(paths.admin.dashboard);
      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });

      // Refresh page
      await page.reload();

      // Should still be authenticated
      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should clear session on logout', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.admin, key: storageKeys.admin }
      );

      await page.goto(paths.admin.dashboard);
      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });

      // Logout
      const logoutButton = page.locator('button[title="Logout"]');
      await logoutButton.click();

      await page.waitForURL(paths.admin.login);

      // Try to access protected route
      await page.goto(paths.admin.dashboard);

      // Should redirect to login
      await page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
    });
  });
});
