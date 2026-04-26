import { test, expect } from '@playwright/test';

// Test driver credentials - loaded from environment variables
// See .env.test.example for required environment variables
const testDriver = {
  email: process.env.E2E_DRIVER_EMAIL || '',
  password: process.env.E2E_DRIVER_PASSWORD || '',
  phone: process.env.E2E_DRIVER_PHONE || '',
};

test.describe('Driver Authentication', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('should display login page with driver branding', async ({ page }) => {
    // Check page branding
    await expect(page.locator('h1:has-text("RideFlow")')).toBeVisible();
    await expect(page.locator('text=Driver Portal')).toBeVisible();
    await expect(page.locator('text=Sign in to your account')).toBeVisible();
  });

  test('should have green gradient background', async ({ page }) => {
    // Check for green gradient styling (driver-specific)
    const container = page.locator('.bg-gradient-to-br');
    await expect(container).toBeVisible();
  });

  test('should have login method toggle (Email/Phone)', async ({ page }) => {
    await expect(page.locator('button:has-text("Email")')).toBeVisible();
    await expect(page.locator('button:has-text("Phone")')).toBeVisible();
  });

  test('should show email login form by default', async ({ page }) => {
    await expect(page.locator('input#email')).toBeVisible();
    await expect(page.locator('input#password')).toBeVisible();
    await expect(page.locator('button:has-text("Sign in")')).toBeVisible();
  });

  test('should switch to phone login form', async ({ page }) => {
    await page.click('button:has-text("Phone")');

    await expect(page.locator('input#phone')).toBeVisible();
    await expect(page.locator('text=+234')).toBeVisible();
    await expect(page.locator('button:has-text("Send OTP")')).toBeVisible();
    await expect(page.locator('input#password')).not.toBeVisible();
  });

  test('should show remember me checkbox', async ({ page }) => {
    await expect(page.locator('input#remember-me')).toBeVisible();
    await expect(page.locator('text=Remember me')).toBeVisible();
  });

  test('should have forgot password link', async ({ page }) => {
    await expect(page.locator('text=Forgot password?')).toBeVisible();
  });

  test('should have link to become a driver partner', async ({ page }) => {
    await expect(page.locator('text=become a driver partner')).toBeVisible();
  });

  test('should navigate to registration page', async ({ page }) => {
    await page.click('text=become a driver partner');
    await page.waitForURL('/register');
  });

  test('should show loading state during login', async ({ page }) => {
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');

    await expect(page.locator('svg.animate-spin')).toBeVisible();
  });

  test('should successfully login with valid credentials', async ({ page }) => {
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');

    // Wait for navigation to home page
    await page.waitForURL('/', { timeout: 10000 });
  });

  test('should redirect to login when accessing protected route', async ({ page }) => {
    await page.goto('/earnings');
    await page.waitForURL('/login', { timeout: 10000 });
  });

  test('should require phone to be 10 digits before enabling Send OTP', async ({ page }) => {
    await page.click('button:has-text("Phone")');
    await page.fill('input#phone', '801234');

    const sendOtpButton = page.locator('button:has-text("Send OTP")');
    await expect(sendOtpButton).toBeDisabled();
  });

  test('should enable Send OTP with valid 10-digit phone', async ({ page }) => {
    await page.click('button:has-text("Phone")');
    await page.fill('input#phone', testDriver.phone);

    const sendOtpButton = page.locator('button:has-text("Send OTP")');
    await expect(sendOtpButton).toBeEnabled();
  });
});
