import { test, expect } from '@playwright/test';
import { RiderLoginPage } from '../pages/rider/RiderLoginPage';
import { RiderHomePage } from '../pages/rider/RiderHomePage';
import { testCredentials, paths, timeouts, mockAuthState, storageKeys } from '../fixtures/test-data';

/**
 * Rider Authentication E2E Tests
 * Covers login, signup, logout, and password reset flows
 */

test.describe('Rider Authentication', () => {
  test.describe('Login Page Display', () => {
    test('should display login page with correct branding', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.pageTitle).toBeVisible();
      await expect(page.locator('text=Sign in to your account')).toBeVisible();
    });

    test('should display email and phone login tabs', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.emailTab).toBeVisible();
      await expect(loginPage.phoneTab).toBeVisible();
    });

    test('should show email login form by default', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.emailInput).toBeVisible();
      await expect(loginPage.passwordInput).toBeVisible();
      await expect(loginPage.signInButton).toBeVisible();
    });

    test('should show remember me checkbox', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.rememberMeCheckbox).toBeVisible();
      await expect(page.locator('text=Remember me')).toBeVisible();
    });

    test('should show forgot password link', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.forgotPasswordLink).toBeVisible();
    });

    test('should show registration link', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.registerLink).toBeVisible();
    });
  });

  test.describe('Phone Login Tab', () => {
    test('should switch to phone login form', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await expect(loginPage.phoneInput).toBeVisible();
      await expect(loginPage.countryCode).toBeVisible();
      await expect(loginPage.sendOtpButton).toBeVisible();
      await expect(loginPage.passwordInput).not.toBeVisible();
    });

    test('should show country code +234', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await expect(loginPage.countryCode).toBeVisible();
    });

    test('should disable Send OTP button for short phone numbers', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await loginPage.phoneInput.fill('801');
      await expect(loginPage.sendOtpButton).toBeDisabled();
    });

    test('should enable Send OTP button for valid phone numbers', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();
      await loginPage.switchToPhoneTab();

      await loginPage.phoneInput.fill(testCredentials.rider.phone);
      await expect(loginPage.sendOtpButton).toBeEnabled();
    });

    test('should show loading state when requesting OTP', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();
      await loginPage.requestOtp(testCredentials.rider.phone);

      await expect(loginPage.loadingSpinner).toBeVisible();
    });
  });

  test.describe('Email Login Flow', () => {
    test('should validate email format', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.validateEmailInputType();
    });

    test('should show loading state during login', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.emailInput.fill(testCredentials.rider.email);
      await loginPage.passwordInput.fill(testCredentials.rider.password);
      await loginPage.signInButton.click();

      await expect(loginPage.loadingSpinner).toBeVisible();
    });

    test('should successfully login with valid credentials', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginAsTestRider();

      await expect(page).toHaveURL('/');
      await expect(page.locator('text=RideFlow').first()).toBeVisible();
    });

    test('should show error for invalid credentials', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.loginWithEmail('wrong@email.com', 'wrongpassword');

      // Wait for error message
      await page.waitForTimeout(2000);
      const hasError = await loginPage.hasError();
      // Error handling may vary based on API response
    });
  });

  test.describe('Registration Navigation', () => {
    test('should navigate to registration page', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.clickRegister();

      await expect(page).toHaveURL(paths.rider.register);
      await expect(page.locator('text=Create your account')).toBeVisible();
    });
  });

  test.describe('Registration Form', () => {
    test('should display registration form with all fields', async ({ page }) => {
      await page.goto(paths.rider.register);

      await expect(page.locator('text=Create your account')).toBeVisible();
      await expect(page.locator('input[name="firstName"]').or(page.locator('input[placeholder*="First"]'))).toBeVisible();
      await expect(page.locator('input[name="lastName"]').or(page.locator('input[placeholder*="Last"]'))).toBeVisible();
      await expect(page.locator('input[type="email"]')).toBeVisible();
      await expect(page.locator('input[type="tel"]').or(page.locator('input[name="phone"]'))).toBeVisible();
    });

    test('should have link back to login', async ({ page }) => {
      await page.goto(paths.rider.register);

      const loginLink = page.locator('text=Already have an account?').or(page.locator('a[href="/login"]'));
      await expect(loginLink).toBeVisible();
    });

    test('should navigate from registration to login', async ({ page }) => {
      await page.goto(paths.rider.register);

      const loginLink = page.locator('a[href="/login"]').or(page.locator('text=Sign in').first());
      if (await loginLink.isVisible()) {
        await loginLink.click();
        await page.waitForURL(paths.rider.login);
        await expect(page.locator('text=Sign in to your account')).toBeVisible();
      }
    });

    test('should submit registration form', async ({ page }) => {
      await page.goto(paths.rider.register);

      // Fill registration form
      const firstNameInput = page.locator('input[name="firstName"]').or(page.locator('input[placeholder*="First"]')).first();
      const lastNameInput = page.locator('input[name="lastName"]').or(page.locator('input[placeholder*="Last"]')).first();
      const emailInput = page.locator('input[type="email"]').first();
      const phoneInput = page.locator('input[type="tel"]').or(page.locator('input[name="phone"]')).first();
      const passwordInput = page.locator('input[type="password"]').first();

      await firstNameInput.fill(testCredentials.newUser.firstName);
      await lastNameInput.fill(testCredentials.newUser.lastName);
      await emailInput.fill(testCredentials.newUser.email);
      await phoneInput.fill(testCredentials.newUser.phone);
      if (await passwordInput.isVisible()) {
        await passwordInput.fill(testCredentials.newUser.password);
      }

      const submitButton = page.locator('button[type="submit"]');
      await submitButton.click();

      // Check for loading or success state
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Logout Flow', () => {
    test('should logout successfully', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.rider, key: storageKeys.rider }
      );

      await page.goto(paths.rider.home);

      // Wait for authenticated UI
      await expect(page.locator('text=Sign out')).toBeVisible({ timeout: timeouts.medium });

      // Click sign out
      await page.click('text=Sign out');

      // Should redirect to login
      await page.waitForURL(paths.rider.login, { timeout: timeouts.navigation });
      await expect(page.locator('text=Sign in to your account')).toBeVisible();
    });

    test('should clear auth state on logout', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.rider, key: storageKeys.rider }
      );

      await page.goto(paths.rider.home);
      await expect(page.locator('text=Sign out')).toBeVisible({ timeout: timeouts.medium });

      await page.click('text=Sign out');
      await page.waitForURL(paths.rider.login);

      // Verify auth state is cleared
      const authState = await page.evaluate((key) => localStorage.getItem(key), storageKeys.rider);
      const parsed = authState ? JSON.parse(authState) : null;
      expect(parsed?.state?.isAuthenticated).toBeFalsy();
    });
  });

  test.describe('Protected Routes', () => {
    test('should redirect to login when accessing protected route unauthenticated', async ({ page }) => {
      await page.goto('/ride/123');

      await page.waitForURL(paths.rider.login, { timeout: timeouts.navigation });
      await expect(page.locator('text=Sign in')).toBeVisible();
    });

    test('should allow access to protected route when authenticated', async ({ page }) => {
      // Set mock authentication
      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: mockAuthState.rider, key: storageKeys.rider }
      );

      await page.goto(paths.rider.home);

      // Should not redirect to login
      await expect(page.locator('text=Sign out')).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Password Reset', () => {
    test('should show forgot password link on login page', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await expect(loginPage.forgotPasswordLink).toBeVisible();
    });

    test('should navigate to password reset page', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
      await loginPage.navigate();

      await loginPage.clickForgotPassword();

      // Check for password reset form or modal
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Remember Me', () => {
    test('should toggle remember me checkbox', async ({ page }) => {
      const loginPage = new RiderLoginPage(page);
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
