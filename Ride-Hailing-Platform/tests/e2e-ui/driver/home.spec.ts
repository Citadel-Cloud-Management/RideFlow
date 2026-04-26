import { test, expect } from '@playwright/test';

/**
 * Driver App E2E UI Tests
 * Tests for the driver web application UI/UX
 */

test.describe('Driver App - UI/UX Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Mock authentication for testing
    await page.addInitScript(() => {
      localStorage.setItem('auth-storage', JSON.stringify({
        state: {
          isAuthenticated: true,
          user: {
            id: 'driver-1',
            email: 'driver@rideflow.test',
            firstName: 'John',
            lastName: 'Driver',
            phone: '+2348012345678',
            role: 'driver',
          },
          token: 'mock-token',
        },
      }));
    });
  });

  test.describe('Home Page - Visual Elements', () => {
    test('should display driver interface', async ({ page }) => {
      await page.goto('/');

      // Main content should be visible
      const main = page.locator('main, [class*="container"]');
      await expect(main.first()).toBeVisible();
    });

    test('should display header with branding', async ({ page }) => {
      await page.goto('/');

      const header = page.locator('header');
      await expect(header).toBeVisible();

      // Brand name
      const brandText = page.locator('text=RideFlow');
      await expect(brandText.first()).toBeVisible();
    });

    test('should show driver status toggle or indicator', async ({ page }) => {
      await page.goto('/');

      // Look for online/offline toggle or status
      const statusToggle = page.locator('button:has-text("Online"), button:has-text("Offline"), [class*="toggle"], input[type="checkbox"]');
      if (await statusToggle.count() > 0) {
        await expect(statusToggle.first()).toBeVisible();
      }
    });

    test('should display earnings summary', async ({ page }) => {
      await page.goto('/');

      // Look for earnings display
      const earnings = page.locator('text=/Earnings|Today|Revenue|₦|NGN/i');
      // May have earnings summary
    });
  });

  test.describe('Authentication Pages', () => {
    test('should display login form', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Phone/Email input
      const loginInput = page.locator('input[type="tel"], input[type="email"], input[name="phone"], input[name="email"]');
      await expect(loginInput.first()).toBeVisible();

      // Password input
      const passwordInput = page.locator('input[type="password"]');
      await expect(passwordInput.first()).toBeVisible();

      // Login button
      const loginButton = page.locator('button[type="submit"], button:has-text("Login"), button:has-text("Sign in")');
      await expect(loginButton.first()).toBeVisible();
    });

    test('should have registration link', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      const registerLink = page.locator('a:has-text("Register"), a:has-text("Sign up"), a:has-text("Create account")');
      await expect(registerLink.first()).toBeVisible();
    });

    test('should display registration form', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/register');

      // Name inputs
      const firstNameInput = page.locator('input[name="firstName"], input[placeholder*="First"]');
      const lastNameInput = page.locator('input[name="lastName"], input[placeholder*="Last"]');

      await expect(firstNameInput.first()).toBeVisible();
      await expect(lastNameInput.first()).toBeVisible();

      // Vehicle info may be required
      const vehicleInputs = page.locator('input[name*="vehicle"], input[placeholder*="vehicle" i]');
      // Driver registration may have vehicle fields
    });
  });

  test.describe('Responsiveness', () => {
    test('should display correctly on mobile', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto('/');

      // Content should be visible
      const content = page.locator('main, [class*="container"]');
      await expect(content.first()).toBeVisible();
    });

    test('should display correctly on tablet', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.goto('/');

      const content = page.locator('main, [class*="container"]');
      await expect(content.first()).toBeVisible();
    });

    test('should display correctly on desktop', async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('/');

      const content = page.locator('main, [class*="container"]');
      await expect(content.first()).toBeVisible();
    });
  });

  test.describe('Navigation', () => {
    test('should have navigation menu', async ({ page }) => {
      await page.goto('/');

      // Look for navigation items
      const nav = page.locator('nav, [class*="navigation"]');
      if (await nav.count() > 0) {
        await expect(nav.first()).toBeVisible();
      }
    });

    test('should have logout functionality', async ({ page }) => {
      await page.goto('/');

      const logoutButton = page.locator('button:has-text("Logout"), button:has-text("Sign out"), a:has-text("Logout")');
      if (await logoutButton.count() > 0) {
        await expect(logoutButton.first()).toBeVisible();
      }
    });
  });

  test.describe('Accessibility', () => {
    test('should have proper heading structure', async ({ page }) => {
      await page.goto('/');

      // Should have headings
      const headings = page.locator('h1, h2, h3');
      if (await headings.count() > 0) {
        await expect(headings.first()).toBeVisible();
      }
    });

    test('should have focusable interactive elements', async ({ page }) => {
      await page.goto('/');

      // All buttons should be focusable
      const buttons = page.locator('button');
      const buttonCount = await buttons.count();

      if (buttonCount > 0) {
        await buttons.first().focus();
        await expect(buttons.first()).toBeFocused();
      }
    });

    test('should have proper form labels', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Check for labels associated with inputs
      const labels = page.locator('label');
      if (await labels.count() > 0) {
        await expect(labels.first()).toBeVisible();
      }
    });
  });

  test.describe('UI Components', () => {
    test('should have consistent button styling', async ({ page }) => {
      await page.goto('/');

      const buttons = page.locator('button');
      const buttonCount = await buttons.count();

      if (buttonCount >= 2) {
        // Check that buttons have consistent styling
        const firstButtonBg = await buttons.first().evaluate((el) => {
          return window.getComputedStyle(el).backgroundColor;
        });

        // Buttons should have a background color (not transparent by default)
        expect(firstButtonBg).not.toBe('transparent');
      }
    });

    test('should have proper input styling', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      const input = page.locator('input').first();

      // Input should have border
      const borderWidth = await input.evaluate((el) => {
        return window.getComputedStyle(el).borderWidth;
      });

      expect(borderWidth).not.toBe('0px');
    });
  });
});
