import { test, expect } from '@playwright/test';

const testAdmin = {
  email: 'admin@rideflow.app',
  password: 'Admin@123',
};

test.describe('Admin Dashboard Navigation', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 10000 });
  });

  test('should display sidebar with all navigation items', async ({ page }) => {
    // Check sidebar items are visible
    const sidebarItems = [
      'Dashboard',
      'Users',
      'Drivers',
      'Rides',
      'Payments',
      'Promos',
      'Reports',
      'Settings',
    ];

    for (const item of sidebarItems) {
      await expect(page.locator(`text=${item}`).first()).toBeVisible();
    }
  });

  test('should navigate to Dashboard page', async ({ page }) => {
    await page.click('text=Dashboard');
    await page.waitForURL('/');
    await expect(page.locator('h1:has-text("Dashboard")')).toBeVisible();
  });

  test('should navigate to Users page', async ({ page }) => {
    await page.click('text=Users');
    await page.waitForURL('/users');
    await expect(page.locator('h1:has-text("Users")')).toBeVisible();
  });

  test('should navigate to Drivers page', async ({ page }) => {
    await page.click('text=Drivers');
    await page.waitForURL('/drivers');
    await expect(page.locator('h1:has-text("Drivers")')).toBeVisible();
  });

  test('should navigate to Rides page', async ({ page }) => {
    await page.click('text=Rides');
    await page.waitForURL('/rides');
    await expect(page.locator('h1:has-text("Rides")')).toBeVisible();
  });

  test('should navigate to Payments page', async ({ page }) => {
    await page.click('text=Payments');
    await page.waitForURL('/payments');
  });

  test('should navigate to Promos page', async ({ page }) => {
    await page.click('text=Promos');
    await page.waitForURL('/promos');
  });

  test('should navigate to Reports page', async ({ page }) => {
    await page.click('text=Reports');
    await page.waitForURL('/reports');
  });

  test('should navigate to Settings page', async ({ page }) => {
    await page.click('text=Settings');
    await page.waitForURL('/settings');
  });

  test('should highlight active navigation item', async ({ page }) => {
    await page.click('text=Users');
    await page.waitForURL('/users');

    // Check that Users nav item has active styling
    const usersLink = page.locator('a[href="/users"]').first();
    await expect(usersLink).toHaveClass(/bg-primary-50|text-primary-600/);
  });

  test('should show notification bell with indicator', async ({ page }) => {
    const bellButton = page.locator('button').filter({ has: page.locator('svg') }).nth(0);
    await expect(bellButton).toBeVisible();
  });

  test('should display admin user info in sidebar', async ({ page }) => {
    // Check for user avatar/initials area in sidebar
    const sidebarUserSection = page.locator('.border-t').last();
    await expect(sidebarUserSection).toBeVisible();
  });

  test('should toggle mobile sidebar on small screens', async ({ page }) => {
    // Set viewport to mobile size
    await page.setViewportSize({ width: 375, height: 667 });

    // Mobile menu button should be visible
    const menuButton = page.locator('button').filter({ has: page.locator('svg') }).first();
    await menuButton.click();

    // Sidebar should become visible
    await expect(page.locator('text=RideFlow').first()).toBeVisible();
  });
});
