import { test, expect } from '@playwright/test';

// Test admin credentials - loaded from environment variables
// See .env.test.example for required environment variables
const testAdmin = {
  email: process.env.E2E_ADMIN_EMAIL || '',
  password: process.env.E2E_ADMIN_PASSWORD || '',
};

test.describe('Admin Authentication', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('should display login page correctly', async ({ page }) => {
    // Check page title and heading
    await expect(page.locator('h1')).toContainText('RideFlow');
    await expect(page.locator('text=Admin Dashboard')).toBeVisible();

    // Check form elements are present
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toContainText('Sign In');
  });

  test('should show error for empty fields', async ({ page }) => {
    // Click submit without filling fields
    await page.click('button[type="submit"]');

    // Check for error message
    await expect(page.locator('text=Please fill in all fields')).toBeVisible({ timeout: 5000 });
  });

  test('should show error for invalid credentials', async ({ page }) => {
    // Fill in with invalid credentials
    await page.fill('input[type="email"]', 'wrong@email.com');
    await page.fill('input[type="password"]', 'wrongpassword');

    // Submit form
    await page.click('button[type="submit"]');

    // Wait for error toast or message
    await expect(page.locator('text=Invalid credentials').or(page.locator('text=Login failed'))).toBeVisible({
      timeout: 10000,
    });
  });

  test('should successfully login with valid credentials', async ({ page }) => {
    // Fill in valid credentials
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);

    // Submit form
    await page.click('button[type="submit"]');

    // Wait for navigation to dashboard (mock auth should redirect)
    await page.waitForURL('/', { timeout: 10000 });

    // Verify we're on the dashboard
    await expect(page.locator('text=Dashboard').first()).toBeVisible();
  });

  test('should show loading state while logging in', async ({ page }) => {
    // Fill in credentials
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);

    // Submit form
    await page.click('button[type="submit"]');

    // Check for loading spinner or "Signing in..." text
    await expect(
      page.locator('text=Signing in...').or(page.locator('svg.animate-spin'))
    ).toBeVisible();
  });

  test('should show forgot password link', async ({ page }) => {
    await expect(page.locator('text=Forgot your password?')).toBeVisible();
    await expect(page.locator('text=Reset it here')).toBeVisible();
  });

  test('should logout successfully', async ({ page }) => {
    // First, login
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);
    await page.click('button[type="submit"]');

    // Wait for dashboard
    await page.waitForURL('/', { timeout: 10000 });

    // Find and click logout button
    const logoutButton = page.locator('button[title="Logout"]');
    await logoutButton.click();

    // Should redirect to login page
    await page.waitForURL('/login', { timeout: 10000 });
    await expect(page.locator('text=Sign In')).toBeVisible();
  });

  test('should redirect to login when accessing protected route', async ({ page }) => {
    // Try to access a protected route directly
    await page.goto('/users');

    // Should redirect to login
    await page.waitForURL('/login', { timeout: 10000 });
    await expect(page.locator('text=Sign In')).toBeVisible();
  });
});
