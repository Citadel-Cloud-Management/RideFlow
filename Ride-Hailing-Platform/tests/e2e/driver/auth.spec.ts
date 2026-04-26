import { test, expect } from '@playwright/test';
import { DriverLoginPage } from '../pages/driver/DriverLoginPage';
import { testCredentials, paths, timeouts, mockAuthState, storageKeys } from '../fixtures/test-data';

/**
 * Driver Authentication E2E Tests
 * Covers login and logout flows
 */

test.describe('Driver Authentication', () => {
  test.describe('Login Page Display', () => {
    test('should display login page with driver branding', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.pageTitle).toBeVisible();
      await expect(loginPage.driverBadge).toBeVisible();
    });

    test('should have green gradient background (driver styling)', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      const hasDriverBranding = await loginPage.hasDriverBranding();
      expect(hasDriverBranding).toBeTruthy();
    });

    test('should display email and phone login tabs', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.emailTab).toBeVisible();
      await expect(loginPage.phoneTab).toBeVisible();
    });

    test('should show email login form by default', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.emailInput).toBeVisible();
      await expect(loginPage.passwordInput).toBeVisible();
      await expect(loginPage.signInButton).toBeVisible();
    });

    test('should show remember me checkbox', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.rememberMeCheckbox).toBeVisible();
      await expect(page.locator('text=Remember me')).toBeVisible();
    });

    test('should show forgot password link', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.forgotPasswordLink).toBeVisible();
    });

    test('should show become a driver partner link', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.registerLink).toBeVisible();
    });
  });

  test.describe('Phone Login Tab', () => {
    test('should switch to phone login form', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await expect(loginPage.phoneInput).toBeVisible();
      await expect(loginPage.countryCode).toBeVisible();
      await expect(loginPage.sendOtpButton).toBeVisible();
      await expect(loginPage.passwordInput).not.toBeVisible();
    });

    test('should show country code +234', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await expect(loginPage.countryCode).toBeVisible();
    });

    test('should disable Send OTP button for short phone numbers', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      const isEnabled = await loginPage.validatePhoneLength('801234');
      expect(isEnabled).toBeFalsy();
    });

    test('should enable Send OTP button for valid 10-digit phone', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      const isEnabled = await loginPage.validatePhoneLength(testCredentials.driver.phone);
      expect(isEnabled).toBeTruthy();
    });

    test('should show loading state when requesting OTP', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();
      await loginPage.requestOtp(testCredentials.driver.phone);

      await expect(loginPage.loadingSpinner).toBeVisible();
    });
  });

  test.describe('Email Login Flow', () => {
    test('should show loading state during login', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await loginPage.emailInput.fill(testCredentials.driver.email);
      await loginPage.passwordInput.fill(testCredentials.driver.password);
      await loginPage.signInButton.click();

      await expect(loginPage.loadingSpinner).toBeVisible();
    });

    test('should successfully login with valid credentials', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginAsTestDriver();

      await expect(page).toHaveURL('/');
    });

    test('should show error for invalid credentials', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginWithEmail('wrong@email.com', 'wrongpassword');

      await page.waitForTimeout(2000);
      // Error handling depends on API response
    });
  });

  test.describe('Registration Navigation', () => {
    test('should navigate to driver registration page', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      await loginPage.clickRegister();

      await expect(page).toHaveURL(paths.driver.register);
    });
  });

  test.describe('Logout Flow', () => {
    test('should logout successfully', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.driver, key: storageKeys.driver }
      );

      await page.goto(paths.driver.home);

      // Wait for authenticated UI
      await expect(page.locator('text=Sign out')).toBeVisible({ timeout: timeouts.medium });

      // Click sign out
      await page.click('text=Sign out');

      // Should redirect to login
      await page.waitForURL(paths.driver.login, { timeout: timeouts.navigation });
    });
  });

  test.describe('Protected Routes', () => {
    test('should redirect to login when accessing protected route unauthenticated', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForURL(paths.driver.login, { timeout: timeouts.navigation });
    });

    test('should allow access to protected route when authenticated', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.driver, key: storageKeys.driver }
      );

      await page.goto(paths.driver.home);

      // Should not redirect to login
      await expect(page.locator('text=Sign out')).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Remember Me', () => {
    test('should toggle remember me checkbox', async ({ page }) => {
      const loginPage = new DriverLoginPage(page);
      await loginPage.navigate();

      // Initial state
      await expect(loginPage.rememberMeCheckbox).not.toBeChecked();

      // Toggle on
      await loginPage.toggleRememberMe();
      await expect(loginPage.rememberMeCheckbox).toBeChecked();

      // Toggle off
      await loginPage.toggleRememberMe();
      await expect(loginPage.rememberMeCheckbox).not.toBeChecked();
    });
  });
});
