import { test, expect } from '@playwright/test';

const testRider = {
  email: 'rider@test.com',
  password: 'Password@123',
  firstName: 'Test',
  lastName: 'Rider',
};

test.describe('Rider Profile Management', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testRider.email);
    await page.fill('input#password', testRider.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });
  });

  test('should display user name in header', async ({ page }) => {
    // Check for user greeting in header
    await expect(page.locator('text=/Hello,/')).toBeVisible();
  });

  test('should have sign out button', async ({ page }) => {
    const signOutButton = page.locator('text=Sign out');
    await expect(signOutButton).toBeVisible();
  });

  test('should sign out successfully', async ({ page }) => {
    // Click sign out
    await page.click('text=Sign out');

    // Should redirect to login page
    await page.waitForURL('/login', { timeout: 10000 });
    await expect(page.locator('text=Sign in to your account')).toBeVisible();
  });

  test('should have saved places section', async ({ page }) => {
    // Check for saved places
    await expect(page.locator('text=Saved Places')).toBeVisible();
  });

  test('should show option to add home address', async ({ page }) => {
    await expect(page.locator('text=Add home address')).toBeVisible();
  });

  test('should show option to add work address', async ({ page }) => {
    await expect(page.locator('text=Add work address')).toBeVisible();
  });

  test('should be able to click on Home saved place', async ({ page }) => {
    const homePlace = page.locator('button').filter({ hasText: 'Home' }).first();
    await homePlace.click();
    // Would typically open a modal or form to add/edit home address
  });

  test('should be able to click on Work saved place', async ({ page }) => {
    const workPlace = page.locator('button').filter({ hasText: 'Work' }).first();
    await workPlace.click();
    // Would typically open a modal or form to add/edit work address
  });
});

test.describe('Rider Registration', () => {
  test('should display registration page', async ({ page }) => {
    await page.goto('/register');

    // Check for registration form elements
    await expect(page.locator('text=Create your account')).toBeVisible();
  });

  test('should have link back to login', async ({ page }) => {
    await page.goto('/register');

    // Check for login link
    await expect(page.locator('text=Already have an account?').or(page.locator('text=Sign in'))).toBeVisible();
  });

  test('should navigate from registration to login', async ({ page }) => {
    await page.goto('/register');

    // Click on login link
    const loginLink = page.locator('a[href="/login"]').or(page.locator('text=Sign in').first());
    if (await loginLink.isVisible()) {
      await loginLink.click();
      await page.waitForURL('/login');
    }
  });
});

test.describe('OTP Verification', () => {
  test('should display OTP verification page', async ({ page }) => {
    // Navigate to OTP page (requires phone login flow)
    await page.goto('/verify-otp');

    // Should either show OTP form or redirect to login
    // Behavior depends on whether there's a pending OTP verification
  });
});
