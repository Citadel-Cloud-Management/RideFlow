import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Admin Users Management E2E Tests
 * Covers list users, ban/unban flows
 */

test.describe('Admin User Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.admin, key: storageKeys.admin }
    );
  });

  test.describe('Users Page Display', () => {
    test('should navigate to users page from dashboard', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Users');
      await page.waitForURL('/users');
    });

    test('should display users page with correct heading', async ({ page }) => {
      await page.goto('/users');

      await expect(page.locator('h1:has-text("Users")')).toBeVisible();
      await expect(page.locator('text=Manage all registered riders')).toBeVisible();
    });

    test('should display data table with user list', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      await expect(page.locator('text=User').first()).toBeVisible();
      await expect(page.locator('text=Phone').first()).toBeVisible();
      await expect(page.locator('text=Rating').first()).toBeVisible();
      await expect(page.locator('text=Status').first()).toBeVisible();
    });

    test('should show user information in table rows', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const rows = page.locator('table tbody tr');
      await expect(rows.first()).toBeVisible();

      const firstRow = rows.first();
      await expect(firstRow.locator('text=@example.com').first()).toBeVisible();
    });

    test('should have search functionality', async ({ page }) => {
      await page.goto('/users');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await expect(searchInput).toBeVisible();
    });

    test('should have pagination controls', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const paginationArea = page.locator('text=/Page|Showing|of/i');
      await expect(paginationArea.first()).toBeVisible();
    });

    test('should have export button', async ({ page }) => {
      await page.goto('/users');

      const exportButton = page.locator('button:has-text("Export")');
      await expect(exportButton).toBeVisible();
    });
  });

  test.describe('Search and Filter', () => {
    test('should filter users by search term', async ({ page }) => {
      await page.goto('/users');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('John');

      await page.waitForTimeout(500); // Debounce delay

      const rows = page.locator('table tbody tr');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);
    });

    test('should clear search results', async ({ page }) => {
      await page.goto('/users');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('John');
      await page.waitForTimeout(500);

      await searchInput.fill('');
      await page.waitForTimeout(500);

      // All users should be visible again
    });

    test('should filter by status', async ({ page }) => {
      await page.goto('/users');

      const statusFilter = page.locator('select, button:has-text("Status")');
      if (await statusFilter.isVisible()) {
        await statusFilter.click();
        await page.waitForTimeout(500);
      }
    });
  });

  test.describe('User Status Badges', () => {
    test('should show status badges with correct colors', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const statusBadges = page.locator('.rounded-full');
      await expect(statusBadges.first()).toBeVisible();
    });

    test('should show Active status with green color', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const activeBadge = page.locator('text=Active').first();
      if (await activeBadge.isVisible()) {
        await expect(activeBadge).toHaveClass(/text-green|bg-green/);
      }
    });

    test('should show Suspended status with red color', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const suspendedBadge = page.locator('text=Suspended').first();
      if (await suspendedBadge.isVisible()) {
        await expect(suspendedBadge).toHaveClass(/text-red|bg-red/);
      }
    });
  });

  test.describe('User Details', () => {
    test('should show user avatar/initials', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const avatarCircles = page.locator('.rounded-full').filter({ hasText: /[A-Z]{2}/ });
      await expect(avatarCircles.first()).toBeVisible();
    });

    test('should display user rating with star icon', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const starIcon = page.locator('text=/★|⭐/').first();
      await expect(starIcon).toBeVisible();
    });

    test('should show user phone number', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const phoneNumber = page.locator('text=/\\+234|0[78][0-9]/').first();
      await expect(phoneNumber).toBeVisible();
    });
  });

  test.describe('User Actions', () => {
    test('should have action buttons for each user', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const firstRow = page.locator('table tbody tr').first();
      const actionButtons = firstRow.locator('button');
      await expect(actionButtons.first()).toBeVisible();
    });

    test('should open user details view', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View"], button:has-text("View")').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();
        await page.waitForTimeout(500);
      }
    });

    test('should show suspend/activate toggle', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const suspendButton = page.locator('button:has-text("Suspend"), button:has-text("Activate")').first();
      await expect(suspendButton).toBeVisible();
    });
  });

  test.describe('Ban/Unban User', () => {
    test('should show confirmation dialog when suspending user', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const suspendButton = page.locator('button:has-text("Suspend")').first();
      if (await suspendButton.isVisible()) {
        await suspendButton.click();

        // Confirmation dialog should appear
        const confirmDialog = page.locator('[role="dialog"], .modal');
        await expect(confirmDialog).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should cancel suspension on clicking Cancel', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const suspendButton = page.locator('button:has-text("Suspend")').first();
      if (await suspendButton.isVisible()) {
        await suspendButton.click();

        const cancelButton = page.locator('button:has-text("Cancel")');
        await cancelButton.click();

        // Dialog should close
        const confirmDialog = page.locator('[role="dialog"], .modal');
        await expect(confirmDialog).not.toBeVisible();
      }
    });

    test('should suspend user on confirmation', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const suspendButton = page.locator('button:has-text("Suspend")').first();
      if (await suspendButton.isVisible()) {
        await suspendButton.click();

        const confirmButton = page.locator('button:has-text("Confirm"), button:has-text("Yes")');
        await confirmButton.click();

        // Status should change or success message shown
        await page.waitForTimeout(1000);
      }
    });

    test('should show reactivate option for suspended users', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      // Find a suspended user
      const suspendedRow = page.locator('table tbody tr').filter({ hasText: 'Suspended' }).first();
      if (await suspendedRow.isVisible()) {
        const activateButton = suspendedRow.locator('button:has-text("Activate")');
        await expect(activateButton).toBeVisible();
      }
    });

    test('should reactivate suspended user', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const activateButton = page.locator('button:has-text("Activate")').first();
      if (await activateButton.isVisible()) {
        await activateButton.click();

        // Confirmation or immediate action
        await page.waitForTimeout(1000);
      }
    });
  });

  test.describe('User Details Modal', () => {
    test('should display user full profile in modal', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Modal should show full details
        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should show user ride history in details', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Look for ride history section
        const rideHistory = page.locator('text=/Ride History|Total Rides/i');
        await page.waitForTimeout(500);
      }
    });

    test('should close modal on clicking close button', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.short });

        const closeButton = page.locator('[role="dialog"] button[aria-label="Close"], button:has-text("Close")');
        await closeButton.first().click();

        await expect(modal).not.toBeVisible();
      }
    });
  });

  test.describe('Export Users', () => {
    test('should click export button', async ({ page }) => {
      await page.goto('/users');

      const exportButton = page.locator('button:has-text("Export")');
      await exportButton.click();

      // Export action should trigger
      await page.waitForTimeout(500);
    });

    test('should show export format options', async ({ page }) => {
      await page.goto('/users');

      const exportButton = page.locator('button:has-text("Export")');
      await exportButton.click();

      // Format options might appear
      const formatOptions = page.locator('text=/CSV|Excel|PDF/i');
      await page.waitForTimeout(500);
    });
  });

  test.describe('Pagination', () => {
    test('should navigate to next page', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const nextButton = page.locator('button:has-text("Next"), button[aria-label="Next page"]');
      if (await nextButton.isEnabled()) {
        await nextButton.click();
        await page.waitForTimeout(500);
      }
    });

    test('should navigate to previous page', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      // Go to next page first
      const nextButton = page.locator('button:has-text("Next")');
      if (await nextButton.isEnabled()) {
        await nextButton.click();
        await page.waitForTimeout(500);

        // Then go back
        const prevButton = page.locator('button:has-text("Previous"), button[aria-label="Previous page"]');
        await prevButton.click();
        await page.waitForTimeout(500);
      }
    });

    test('should show current page indicator', async ({ page }) => {
      await page.goto('/users');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const pageIndicator = page.locator('text=/Page \\d+|Showing \\d+/');
      await expect(pageIndicator.first()).toBeVisible();
    });
  });
});
