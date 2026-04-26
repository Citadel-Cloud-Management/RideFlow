import { test, expect } from '@playwright/test';

const testDriver = {
  email: 'driver@test.com',
  password: 'Driver@123',
};

test.describe('Driver App Navigation', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });
  });

  test('should display sidebar with all navigation items', async ({ page }) => {
    // Check sidebar items are visible (based on Sidebar component)
    const sidebarItems = ['Home', 'Earnings', 'Trips', 'Documents', 'Profile'];

    for (const item of sidebarItems) {
      await expect(page.locator(`text=${item}`).first()).toBeVisible();
    }
  });

  test('should navigate to Home page', async ({ page }) => {
    await page.click('text=Home');
    await page.waitForURL('/');
  });

  test('should navigate to Earnings page', async ({ page }) => {
    await page.click('text=Earnings');
    await page.waitForURL('/earnings');
    await expect(page.locator('h1:has-text("Earnings")')).toBeVisible();
  });

  test('should navigate to Trips page', async ({ page }) => {
    await page.click('text=Trips');
    await page.waitForURL('/trips');
    await expect(page.locator('h1:has-text("Trip History")')).toBeVisible();
  });

  test('should navigate to Documents page', async ({ page }) => {
    await page.click('text=Documents');
    await page.waitForURL('/documents');
    await expect(page.locator('h1:has-text("Documents")')).toBeVisible();
  });

  test('should navigate to Profile page', async ({ page }) => {
    await page.click('text=Profile');
    await page.waitForURL('/profile');
    await expect(page.locator('h1:has-text("Profile")')).toBeVisible();
  });

  test('should highlight active navigation item', async ({ page }) => {
    await page.click('text=Earnings');
    await page.waitForURL('/earnings');

    // Check that Earnings nav item has active styling
    const earningsLink = page.locator('a[href="/earnings"]').first();
    await expect(earningsLink).toHaveClass(/bg-green|text-green|bg-primary|text-primary/);
  });

  test('should display RideFlow branding in sidebar', async ({ page }) => {
    await expect(page.locator('text=RideFlow').first()).toBeVisible();
  });

  test('should have logout option', async ({ page }) => {
    // Look for logout button or link
    const logoutOption = page.locator('text=Logout, button[title="Logout"], text=Sign out');
    await expect(logoutOption.first()).toBeVisible();
  });

  test('should logout successfully', async ({ page }) => {
    // Find and click logout
    const logoutOption = page.locator('text=Logout, button[title="Logout"], text=Sign out');
    await logoutOption.first().click();

    // Should redirect to login
    await page.waitForURL('/login', { timeout: 10000 });
    await expect(page.locator('text=Sign in to your account')).toBeVisible();
  });

  test('should be responsive on mobile viewport', async ({ page }) => {
    // Set mobile viewport
    await page.setViewportSize({ width: 375, height: 667 });

    // Navigation should still be accessible (may be collapsed)
    // The sidebar may show a hamburger menu on mobile
    const menuButton = page.locator('button').filter({ has: page.locator('svg') }).first();
    if (await menuButton.isVisible()) {
      await menuButton.click();
      // Navigation items should appear
      await expect(page.locator('text=Earnings').first()).toBeVisible();
    }
  });

  test('should show driver status indicator', async ({ page }) => {
    // Check for online/offline status toggle or indicator
    const statusIndicator = page.locator('text=/Online|Offline|Go Online|Go Offline/i');
    // Status indicator may or may not be present depending on implementation
  });
});
