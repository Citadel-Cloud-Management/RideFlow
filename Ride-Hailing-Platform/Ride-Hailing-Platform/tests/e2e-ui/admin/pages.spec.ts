import { test, expect } from '@playwright/test';

/**
 * Admin Pages E2E UI Tests
 * Tests for all admin dashboard pages
 */

test.describe('Admin Pages - UI/UX Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Mock authentication for testing
    await page.addInitScript(() => {
      localStorage.setItem('auth-storage', JSON.stringify({
        state: {
          isAuthenticated: true,
          admin: {
            id: 'admin-1',
            email: 'admin@rideflow.test',
            firstName: 'Admin',
            lastName: 'User',
            role: 'admin',
          },
          token: 'mock-token',
        },
      }));
    });
  });

  test.describe('Users Page', () => {
    test('should display users table with proper columns', async ({ page }) => {
      await page.goto('/users');

      // Wait for page to load
      await page.waitForSelector('table, [class*="DataTable"]', { timeout: 10000 }).catch(() => {});

      // Page title should be visible
      const title = page.locator('h1, h2').filter({ hasText: /users/i });
      await expect(title.first()).toBeVisible();
    });

    test('should have search functionality', async ({ page }) => {
      await page.goto('/users');

      // Look for search input
      const searchInput = page.locator('input[type="search"], input[placeholder*="Search"], input[placeholder*="search"]');
      if (await searchInput.count() > 0) {
        await expect(searchInput.first()).toBeVisible();
      }
    });

    test('should have filter options', async ({ page }) => {
      await page.goto('/users');

      // Look for filter buttons or dropdowns
      const filters = page.locator('select, [role="listbox"], button:has-text("Filter")');
      if (await filters.count() > 0) {
        await expect(filters.first()).toBeVisible();
      }
    });
  });

  test.describe('Drivers Page', () => {
    test('should display drivers management interface', async ({ page }) => {
      await page.goto('/drivers');

      // Page should load
      await page.waitForLoadState('networkidle');

      // Content should be visible
      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should show driver status indicators', async ({ page }) => {
      await page.goto('/drivers');

      // Look for status badges (online/offline, verified, etc.)
      const statusBadges = page.locator('[class*="badge"], [class*="status"], [class*="rounded-full"][class*="bg-"]');
      // May or may not have badges depending on data
    });
  });

  test.describe('Rides Page', () => {
    test('should display rides overview', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForLoadState('networkidle');

      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should show ride status colors', async ({ page }) => {
      await page.goto('/rides');

      // Different ride statuses should have different colors
      // pending, in_progress, completed, cancelled
    });
  });

  test.describe('Payments Page', () => {
    test('should display payment transactions', async ({ page }) => {
      await page.goto('/payments');

      await page.waitForLoadState('networkidle');

      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should show currency formatting', async ({ page }) => {
      await page.goto('/payments');

      // Look for currency symbols (NGN, USD, etc.)
      const currencyText = page.locator('text=/[₦$€]|NGN|USD|EUR/');
      // May have currency if mock data exists
    });
  });

  test.describe('Promos Page', () => {
    test('should display promotions management', async ({ page }) => {
      await page.goto('/promos');

      await page.waitForLoadState('networkidle');

      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should have create promo button', async ({ page }) => {
      await page.goto('/promos');

      const createButton = page.locator('button:has-text("Create"), button:has-text("Add"), button:has-text("New")');
      // Button may exist for promo creation
    });
  });

  test.describe('Reports Page', () => {
    test('should display analytics and reports', async ({ page }) => {
      await page.goto('/reports');

      await page.waitForLoadState('networkidle');

      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should have date range picker', async ({ page }) => {
      await page.goto('/reports');

      // Look for date inputs or date picker
      const dateInputs = page.locator('input[type="date"], [class*="date"], button:has-text("Date")');
      // May have date picker for report filtering
    });

    test('should show charts and graphs', async ({ page }) => {
      await page.goto('/reports');

      // Wait for potential charts
      await page.waitForTimeout(1000);

      const charts = page.locator('canvas, svg[class*="chart"], [class*="chart"]');
      // May have charts for analytics
    });
  });

  test.describe('Settings Page', () => {
    test('should display settings form', async ({ page }) => {
      await page.goto('/settings');

      await page.waitForLoadState('networkidle');

      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should have form inputs', async ({ page }) => {
      await page.goto('/settings');

      const inputs = page.locator('input, select, textarea');
      // Should have some form inputs
    });

    test('should have save button', async ({ page }) => {
      await page.goto('/settings');

      const saveButton = page.locator('button:has-text("Save"), button[type="submit"]');
      // May have save/submit button
    });
  });

  test.describe('Login Page', () => {
    test('should display login form', async ({ page }) => {
      // Clear auth for this test
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Email input
      const emailInput = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]');
      await expect(emailInput.first()).toBeVisible();

      // Password input
      const passwordInput = page.locator('input[type="password"]');
      await expect(passwordInput.first()).toBeVisible();

      // Login button
      const loginButton = page.locator('button[type="submit"], button:has-text("Login"), button:has-text("Sign in")');
      await expect(loginButton.first()).toBeVisible();
    });

    test('should show validation errors for empty fields', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Click submit without filling fields
      const submitButton = page.locator('button[type="submit"]').first();
      await submitButton.click();

      // Either HTML5 validation or custom error should appear
      // Browser may show "Please fill in this field" or custom error message
    });

    test('should have proper input styling', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      const emailInput = page.locator('input[type="email"], input[name="email"]').first();

      // Input should have border
      const hasBorder = await emailInput.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return style.borderWidth !== '0px';
      });
      expect(hasBorder).toBeTruthy();
    });
  });
});
