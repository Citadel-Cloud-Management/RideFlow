import { test, expect } from '@playwright/test';

// Test rider credentials - loaded from environment variables
// See .env.test.example for required environment variables
const testRider = {
  email: process.env.E2E_RIDER_EMAIL || '',
  password: process.env.E2E_RIDER_PASSWORD || '',
  phone: process.env.E2E_RIDER_PHONE || '',
};

test.describe('Rider Authentication', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('should display login page correctly', async ({ page }) => {
    // Check page title and heading
    await expect(page.locator('h1:has-text("RideFlow")')).toBeVisible();
    await expect(page.locator('text=Sign in to your account')).toBeVisible();
  });

  test('should have login method toggle (Email/Phone)', async ({ page }) => {
    // Check for method toggle buttons
    await expect(page.locator('button:has-text("Email")')).toBeVisible();
    await expect(page.locator('button:has-text("Phone")')).toBeVisible();
  });

  test('should show email login form by default', async ({ page }) => {
    // Email form elements should be visible
    await expect(page.locator('input#email')).toBeVisible();
    await expect(page.locator('input#password')).toBeVisible();
    await expect(page.locator('button:has-text("Sign in")')).toBeVisible();
  });

  test('should switch to phone login form', async ({ page }) => {
    // Click on Phone tab
    await page.click('button:has-text("Phone")');

    // Phone form should be visible
    await expect(page.locator('input#phone')).toBeVisible();
    await expect(page.locator('text=+234')).toBeVisible();
    await expect(page.locator('button:has-text("Send OTP")')).toBeVisible();

    // Email/password fields should not be visible
    await expect(page.locator('input#password')).not.toBeVisible();
  });

  test('should show remember me checkbox', async ({ page }) => {
    await expect(page.locator('input#remember-me')).toBeVisible();
    await expect(page.locator('text=Remember me')).toBeVisible();
  });

  test('should have forgot password link', async ({ page }) => {
    await expect(page.locator('text=Forgot your password?')).toBeVisible();
  });

  test('should have link to registration page', async ({ page }) => {
    await expect(page.locator('text=create a new account')).toBeVisible();
  });

  test('should navigate to registration page', async ({ page }) => {
    await page.click('text=create a new account');
    await page.waitForURL('/register');
    await expect(page.locator('text=Create your account')).toBeVisible();
  });

  test('should show loading state during email login', async ({ page }) => {
    // Fill in credentials
    await page.fill('input#email', testRider.email);
    await page.fill('input#password', testRider.password);

    // Submit form
    await page.click('button:has-text("Sign in")');

    // Check for loading spinner
    await expect(page.locator('svg.animate-spin')).toBeVisible();
  });

  test('should show loading state during phone login', async ({ page }) => {
    // Switch to phone login
    await page.click('button:has-text("Phone")');

    // Fill in phone number
    await page.fill('input#phone', testRider.phone);

    // Submit form
    await page.click('button:has-text("Send OTP")');

    // Check for loading spinner
    await expect(page.locator('svg.animate-spin')).toBeVisible();
  });

  test('should require valid email format', async ({ page }) => {
    // Fill invalid email
    await page.fill('input#email', 'invalid-email');
    await page.fill('input#password', 'password');

    // Try to submit
    await page.click('button:has-text("Sign in")');

    // Form should show validation error (browser validation)
    const emailInput = page.locator('input#email');
    await expect(emailInput).toHaveAttribute('type', 'email');
  });

  test('should require phone number to be at least 10 digits', async ({ page }) => {
    // Switch to phone login
    await page.click('button:has-text("Phone")');

    // Fill short phone number
    await page.fill('input#phone', '801');

    // Send OTP button should be disabled
    const sendOtpButton = page.locator('button:has-text("Send OTP")');
    await expect(sendOtpButton).toBeDisabled();
  });

  test('should enable Send OTP button with valid phone', async ({ page }) => {
    // Switch to phone login
    await page.click('button:has-text("Phone")');

    // Fill valid phone number
    await page.fill('input#phone', testRider.phone);

    // Send OTP button should be enabled
    const sendOtpButton = page.locator('button:has-text("Send OTP")');
    await expect(sendOtpButton).toBeEnabled();
  });

  test('should successfully login with valid credentials', async ({ page }) => {
    // Fill in credentials
    await page.fill('input#email', testRider.email);
    await page.fill('input#password', testRider.password);

    // Submit form
    await page.click('button:has-text("Sign in")');

    // Wait for navigation to home page
    await page.waitForURL('/', { timeout: 10000 });

    // Should see the home page content
    await expect(page.locator('text=RideFlow').first()).toBeVisible();
  });

  test('should redirect to login when accessing protected route', async ({ page }) => {
    // Try to access protected route
    await page.goto('/ride/123');

    // Should redirect to login
    await page.waitForURL('/login', { timeout: 10000 });
  });
});
