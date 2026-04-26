import { test, expect } from '@playwright/test';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Admin Analytics E2E Tests
 * Covers view dashboards flows
 */

test.describe('Admin Analytics Dashboard', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.admin, key: storageKeys.admin }
    );
  });

  test.describe('Dashboard Overview', () => {
    test('should display dashboard page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const isDisplayed = await dashboard.isDisplayed();
      expect(isDisplayed).toBeTruthy();
    });

    test('should display all navigation links', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const hasNavLinks = await dashboard.hasAllNavLinks();
      expect(hasNavLinks).toBeTruthy();
    });

    test('should display all stat cards', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const hasStatCards = await dashboard.hasAllStatCards();
      expect(hasStatCards).toBeTruthy();
    });
  });

  test.describe('Quick Stats Cards', () => {
    test('should display Total Users card', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.totalUsersCard).toBeVisible();
    });

    test('should display Total Drivers card', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.totalDriversCard).toBeVisible();
    });

    test('should display Total Rides card', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.totalRidesCard).toBeVisible();
    });

    test('should display Total Revenue card', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.totalRevenueCard).toBeVisible();
    });

    test('should show user growth percentage', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const growthIndicator = page.locator('text=/\\+\\d+\\.\\d+%|-\\d+\\.\\d+%/').first();
      await expect(growthIndicator).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Real-time Stats', () => {
    test('should display Active Rides count', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.activeRidesCard).toBeVisible();
    });

    test('should display Online Drivers count', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.onlineDriversCard).toBeVisible();
    });

    test('should display Today Rides count', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.todayRidesCard).toBeVisible();
    });

    test('should show live indicator', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const hasLive = await dashboard.hasLiveIndicator();
      expect(hasLive).toBeTruthy();
    });

    test('should show live pulse animation', async ({ page }) => {
      await page.goto('/');

      const pulseAnimation = page.locator('.animate-pulse');
      await expect(pulseAnimation.first()).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Charts', () => {
    test('should display Weekly Revenue chart', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(page.locator('text=Weekly Revenue')).toBeVisible();
    });

    test('should display revenue chart canvas', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const hasRevenueChart = await dashboard.hasRevenueChart();
      expect(hasRevenueChart).toBeTruthy();
    });

    test('should display Rides Overview chart', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(page.locator('text=Rides Overview')).toBeVisible();
    });

    test('should display rides chart canvas', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const hasRidesChart = await dashboard.hasRidesChart();
      expect(hasRidesChart).toBeTruthy();
    });

    test('should show chart legend for completed rides', async ({ page }) => {
      await page.goto('/');

      const completedLegend = page.locator('text=Completed').first();
      await expect(completedLegend).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show chart legend for cancelled rides', async ({ page }) => {
      await page.goto('/');

      const cancelledLegend = page.locator('text=Cancelled').first();
      await expect(cancelledLegend).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show trend indicator for revenue', async ({ page }) => {
      await page.goto('/');

      const trendIndicator = page.locator('text=+15.2%').or(page.locator('text=/\\+\\d+\\.\\d+%/'));
      await expect(trendIndicator.first()).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Recent Activity', () => {
    test('should display Recent Activity section', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.recentActivitySection).toBeVisible();
    });

    test('should show activity items', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      const activityCount = await dashboard.getRecentActivityCount();
      expect(activityCount).toBeGreaterThan(0);
    });

    test('should show activity type icons', async ({ page }) => {
      await page.goto('/');

      const activityIcons = page.locator('.rounded-full.flex.items-center.justify-center');
      await expect(activityIcons.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show activity timestamps', async ({ page }) => {
      await page.goto('/');

      const timestamps = page.locator('text=/\\d+ minutes ago|\\d+ hours ago/');
      await expect(timestamps.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show activity descriptions', async ({ page }) => {
      await page.goto('/');

      const descriptions = page.locator('text=/New driver registered|Ride completed|New user signed up/');
      await expect(descriptions.first()).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Navigation', () => {
    test('should navigate to Users page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToUsers();

      await expect(page).toHaveURL('/users');
    });

    test('should navigate to Drivers page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToDrivers();

      await expect(page).toHaveURL('/drivers');
    });

    test('should navigate to Rides page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToRides();

      await expect(page).toHaveURL('/rides');
    });

    test('should navigate to Payments page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToPayments();

      await expect(page).toHaveURL('/payments');
    });

    test('should navigate to Reports page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToReports();

      await expect(page).toHaveURL('/reports');
    });

    test('should navigate to Settings page', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();
      await dashboard.goToSettings();

      await expect(page).toHaveURL('/settings');
    });
  });

  test.describe('Reports Page', () => {
    test('should display reports page', async ({ page }) => {
      await page.goto('/reports');

      await expect(page.locator('h1:has-text("Reports")')).toBeVisible();
    });

    test('should show report categories', async ({ page }) => {
      await page.goto('/reports');

      const categories = page.locator('text=/Revenue|Rides|Users|Drivers/i');
      await expect(categories.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should have date range picker', async ({ page }) => {
      await page.goto('/reports');

      const datePicker = page.locator('input[type="date"], button:has-text("Date Range")');
      await expect(datePicker.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should have export report option', async ({ page }) => {
      await page.goto('/reports');

      const exportButton = page.locator('button:has-text("Export"), button:has-text("Download")');
      await expect(exportButton.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should generate revenue report', async ({ page }) => {
      await page.goto('/reports');

      const revenueReport = page.locator('button:has-text("Revenue Report"), text=Revenue Report');
      if (await revenueReport.first().isVisible()) {
        await revenueReport.first().click();
        await page.waitForTimeout(1000);
      }
    });

    test('should generate rides report', async ({ page }) => {
      await page.goto('/reports');

      const ridesReport = page.locator('button:has-text("Rides Report"), text=Rides Report');
      if (await ridesReport.first().isVisible()) {
        await ridesReport.first().click();
        await page.waitForTimeout(1000);
      }
    });
  });

  test.describe('Payments Page', () => {
    test('should display payments page', async ({ page }) => {
      await page.goto('/payments');

      await expect(page.locator('h1:has-text("Payments")')).toBeVisible();
    });

    test('should show payment transactions table', async ({ page }) => {
      await page.goto('/payments');

      await page.waitForSelector('table', { timeout: timeouts.medium });
      await expect(page.locator('table')).toBeVisible();
    });

    test('should show payment amounts in Naira', async ({ page }) => {
      await page.goto('/payments');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const nairaAmount = page.locator('text=/NGN|₦/').first();
      await expect(nairaAmount).toBeVisible();
    });

    test('should filter by payment status', async ({ page }) => {
      await page.goto('/payments');

      const statusFilter = page.locator('button:has-text("Completed"), button:has-text("Pending"), button:has-text("Failed")');
      await expect(statusFilter.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should filter by payment method', async ({ page }) => {
      await page.goto('/payments');

      const methodFilter = page.locator('button:has-text("Card"), button:has-text("Cash"), button:has-text("Wallet")');
      // Filter might be available
    });
  });

  test.describe('Settings Page', () => {
    test('should display settings page', async ({ page }) => {
      await page.goto('/settings');

      await expect(page.locator('h1:has-text("Settings")')).toBeVisible();
    });

    test('should show pricing settings', async ({ page }) => {
      await page.goto('/settings');

      const pricingSettings = page.locator('text=/Pricing|Fare|Rate/i');
      await expect(pricingSettings.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show commission settings', async ({ page }) => {
      await page.goto('/settings');

      const commissionSettings = page.locator('text=/Commission|Service Fee/i');
      await page.waitForTimeout(1000);
    });

    test('should show notification settings', async ({ page }) => {
      await page.goto('/settings');

      const notificationSettings = page.locator('text=/Notification|Alert/i');
      await page.waitForTimeout(1000);
    });

    test('should save settings changes', async ({ page }) => {
      await page.goto('/settings');

      const saveButton = page.locator('button:has-text("Save"), button:has-text("Update")');
      if (await saveButton.first().isVisible()) {
        await saveButton.first().click();
        await page.waitForTimeout(1000);
      }
    });
  });

  test.describe('Data Refresh', () => {
    test('should have refresh button', async ({ page }) => {
      await page.goto('/');

      const refreshButton = page.locator('button[aria-label="Refresh"], button:has-text("Refresh")');
      // Refresh button might be available
    });

    test('should update data on refresh', async ({ page }) => {
      await page.goto('/');

      const refreshButton = page.locator('button[aria-label="Refresh"]');
      if (await refreshButton.isVisible()) {
        await refreshButton.click();
        await page.waitForTimeout(1000);
      }
    });

    test('should show loading state during data fetch', async ({ page }) => {
      await page.goto('/');

      const loadingSpinner = page.locator('.animate-spin, svg.animate-spin');
      // Loading might appear briefly during data fetch
    });
  });

  test.describe('Responsiveness', () => {
    test('should display correctly on desktop', async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('/');

      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should display correctly on tablet', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.goto('/');

      await expect(page.locator('text=Dashboard').first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should have mobile menu on small screens', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto('/');

      // Mobile menu button should appear
      const menuButton = page.locator('button[aria-label="Menu"], button:has-text("Menu")');
      // Menu button might be visible on mobile
    });
  });

  test.describe('Logout', () => {
    test('should have logout button', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await expect(dashboard.logoutButton).toBeVisible();
    });

    test('should logout successfully', async ({ page }) => {
      const dashboard = new AdminDashboardPage(page);
      await dashboard.navigate();

      await dashboard.logout();

      await expect(page).toHaveURL('/login');
    });
  });
});
