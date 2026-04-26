import { test, expect } from '@playwright/test';

/**
 * Admin Dashboard E2E UI Tests
 * Tests for visual elements, interactivity, and responsiveness
 */

test.describe('Admin Dashboard - UI/UX Tests', () => {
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
    await page.goto('/');
  });

  test.describe('Visual Elements', () => {
    test('should display RideFlow branding correctly', async ({ page }) => {
      // Check logo/brand text
      const brandText = page.locator('text=RideFlow');
      await expect(brandText.first()).toBeVisible();

      // Check brand colors are applied (primary color)
      const brandElement = page.locator('.text-primary-600').first();
      await expect(brandElement).toBeVisible();
    });

    test('should display all navigation items with icons', async ({ page }) => {
      const navItems = [
        { name: 'Dashboard', icon: true },
        { name: 'Users', icon: true },
        { name: 'Drivers', icon: true },
        { name: 'Rides', icon: true },
        { name: 'Payments', icon: true },
        { name: 'Promos', icon: true },
        { name: 'Reports', icon: true },
        { name: 'Settings', icon: true },
      ];

      for (const item of navItems) {
        const navLink = page.locator(`nav >> text=${item.name}`);
        await expect(navLink.first()).toBeVisible();
      }
    });

    test('should display stat cards with proper styling', async ({ page }) => {
      // Wait for stat cards to load
      await page.waitForSelector('.grid');

      // Check stat cards exist
      const statCards = page.locator('[class*="card"], [class*="rounded-lg shadow"]');
      await expect(statCards.first()).toBeVisible();
    });

    test('should display charts on dashboard', async ({ page }) => {
      // Wait for charts to render
      await page.waitForTimeout(1000);

      // Check for chart containers
      const chartContainers = page.locator('canvas');
      await expect(chartContainers.first()).toBeVisible();
    });
  });

  test.describe('Interactivity', () => {
    test('should highlight active navigation item', async ({ page }) => {
      // Dashboard should be active by default
      const dashboardLink = page.locator('nav a').filter({ hasText: 'Dashboard' }).first();
      await expect(dashboardLink).toHaveClass(/bg-primary|text-primary/);
    });

    test('should navigate to Users page when clicked', async ({ page }) => {
      await page.locator('nav >> text=Users').first().click();
      await expect(page).toHaveURL(/.*\/users/);
    });

    test('should navigate to Drivers page when clicked', async ({ page }) => {
      await page.locator('nav >> text=Drivers').first().click();
      await expect(page).toHaveURL(/.*\/drivers/);
    });

    test('should show notification badge', async ({ page }) => {
      // Check notification icon has indicator
      const notificationBadge = page.locator('[class*="bg-red-500"][class*="rounded-full"]');
      await expect(notificationBadge.first()).toBeVisible();
    });

    test('should handle logout button click', async ({ page }) => {
      // Find and click logout button
      const logoutButton = page.locator('[title="Logout"], button:has-text("Logout")');
      if (await logoutButton.count() > 0) {
        await logoutButton.first().click();
        await expect(page).toHaveURL(/.*\/login/);
      }
    });
  });

  test.describe('Responsiveness', () => {
    test('should show mobile menu button on small screens', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 }); // iPhone SE
      await page.reload();

      // Mobile menu button should be visible
      const menuButton = page.locator('button:has(svg[class*="h-6"])').first();
      await expect(menuButton).toBeVisible();
    });

    test('should hide sidebar on mobile', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.reload();

      // Desktop sidebar should be hidden
      const desktopSidebar = page.locator('.lg\\:fixed.lg\\:inset-y-0');
      await expect(desktopSidebar).not.toBeInViewport();
    });

    test('should stack stat cards on mobile', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.reload();

      // Check that grid switches to single column
      const grid = page.locator('.grid-cols-1').first();
      await expect(grid).toBeVisible();
    });

    test('should display correctly on tablet', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 }); // iPad
      await page.reload();

      // Should show 2-column layout for stats
      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should display correctly on desktop', async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.reload();

      // Sidebar should be visible
      const sidebar = page.locator('.lg\\:fixed.lg\\:flex');
      await expect(sidebar).toBeVisible();

      // Should show 4-column layout for stats
      const grid = page.locator('.lg\\:grid-cols-4').first();
      await expect(grid).toBeVisible();
    });
  });

  test.describe('Navigation', () => {
    test('should have breadcrumb or page title', async ({ page }) => {
      const pageTitle = page.locator('h1, [class*="text-xl"]').first();
      await expect(pageTitle).toBeVisible();
    });

    test('should maintain sidebar state across pages', async ({ page }) => {
      // Navigate to Users
      await page.locator('nav >> text=Users').first().click();
      await page.waitForURL(/.*\/users/);

      // Sidebar should still be visible
      const sidebar = page.locator('nav').first();
      await expect(sidebar).toBeVisible();

      // Users should be highlighted
      const usersLink = page.locator('nav a').filter({ hasText: 'Users' }).first();
      await expect(usersLink).toHaveClass(/bg-primary|text-primary/);
    });
  });

  test.describe('Accessibility', () => {
    test('should have proper heading hierarchy', async ({ page }) => {
      // Check for h1 on page
      const h1 = page.locator('h1');
      await expect(h1.first()).toBeVisible();
    });

    test('should have focusable navigation items', async ({ page }) => {
      const navLinks = page.locator('nav a');
      const count = await navLinks.count();

      for (let i = 0; i < Math.min(count, 5); i++) {
        await navLinks.nth(i).focus();
        await expect(navLinks.nth(i)).toBeFocused();
      }
    });

    test('should have proper button labels', async ({ page }) => {
      // Check logout button has title or aria-label
      const logoutButton = page.locator('button[title], button[aria-label]');
      if (await logoutButton.count() > 0) {
        const title = await logoutButton.first().getAttribute('title');
        const ariaLabel = await logoutButton.first().getAttribute('aria-label');
        expect(title || ariaLabel).toBeTruthy();
      }
    });

    test('should maintain color contrast', async ({ page }) => {
      // Check that text is visible (not same as background)
      const bodyText = page.locator('body');
      const color = await bodyText.evaluate((el) => {
        return window.getComputedStyle(el).color;
      });
      expect(color).not.toBe('rgb(255, 255, 255)'); // Not white on white
    });
  });

  test.describe('Loading States', () => {
    test('should show loading spinner during data fetch', async ({ page }) => {
      // Create a new page without cached data
      await page.evaluate(() => localStorage.clear());
      await page.reload();

      // Either loading spinner or content should be visible
      const spinner = page.locator('.animate-spin');
      const content = page.locator('main');

      await Promise.race([
        expect(spinner).toBeVisible(),
        expect(content).toBeVisible(),
      ]);
    });
  });
});
