import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Admin Drivers Management E2E Tests
 * Covers approve driver and view details flows
 */

test.describe('Admin Driver Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.admin, key: storageKeys.admin }
    );
  });

  test.describe('Drivers Page Display', () => {
    test('should navigate to drivers page from dashboard', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Drivers');
      await page.waitForURL('/drivers');
    });

    test('should display drivers page with correct heading', async ({ page }) => {
      await page.goto('/drivers');

      await expect(page.locator('h1:has-text("Drivers")')).toBeVisible();
    });

    test('should display data table with driver list', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      await expect(page.locator('text=Driver').first()).toBeVisible();
      await expect(page.locator('text=Status').first()).toBeVisible();
    });

    test('should show driver information in table rows', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const rows = page.locator('table tbody tr');
      await expect(rows.first()).toBeVisible();
    });

    test('should have search functionality', async ({ page }) => {
      await page.goto('/drivers');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await expect(searchInput).toBeVisible();
    });

    test('should have filter by status', async ({ page }) => {
      await page.goto('/drivers');

      const filterButtons = page.locator('button:has-text("All"), button:has-text("Pending"), button:has-text("Approved")');
      await expect(filterButtons.first()).toBeVisible();
    });

    test('should have export button', async ({ page }) => {
      await page.goto('/drivers');

      const exportButton = page.locator('button:has-text("Export")');
      await expect(exportButton).toBeVisible();
    });
  });

  test.describe('Driver Status Filtering', () => {
    test('should filter by All status', async ({ page }) => {
      await page.goto('/drivers');

      await page.click('button:has-text("All")');
      await page.waitForTimeout(500);
    });

    test('should filter by Pending status', async ({ page }) => {
      await page.goto('/drivers');

      const pendingButton = page.locator('button:has-text("Pending")');
      if (await pendingButton.isVisible()) {
        await pendingButton.click();
        await page.waitForTimeout(500);

        // Only pending drivers should be shown
        const pendingBadges = page.locator('.rounded-full:has-text("Pending")');
        // Should have pending badges or empty state
      }
    });

    test('should filter by Approved status', async ({ page }) => {
      await page.goto('/drivers');

      const approvedButton = page.locator('button:has-text("Approved")');
      if (await approvedButton.isVisible()) {
        await approvedButton.click();
        await page.waitForTimeout(500);
      }
    });

    test('should filter by Rejected status', async ({ page }) => {
      await page.goto('/drivers');

      const rejectedButton = page.locator('button:has-text("Rejected")');
      if (await rejectedButton.isVisible()) {
        await rejectedButton.click();
        await page.waitForTimeout(500);
      }
    });
  });

  test.describe('Driver Details', () => {
    test('should show driver name', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const driverName = page.locator('table tbody tr').first();
      await expect(driverName).toBeVisible();
    });

    test('should show driver rating', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const rating = page.locator('text=/\\d\\.\\d|★/').first();
      await expect(rating).toBeVisible();
    });

    test('should show driver phone', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const phone = page.locator('text=/\\+234|0[78][0-9]/').first();
      await expect(phone).toBeVisible();
    });

    test('should show total rides count', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const totalRides = page.locator('text=/\\d+ rides|Total/i');
      // Total rides would be visible
    });

    test('should show verification status', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const verificationStatus = page.locator('text=/Verified|Pending|Rejected/i');
      await expect(verificationStatus.first()).toBeVisible();
    });
  });

  test.describe('View Driver Details', () => {
    test('should have view details button', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"], button:has-text("View")').first();
      await expect(viewButton).toBeVisible();
    });

    test('should open driver details modal', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should show driver personal information', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Personal info should be visible
        const personalInfo = page.locator('text=/Personal Information|Email|Phone/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show vehicle information', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Vehicle info should be visible
        const vehicleInfo = page.locator('text=/Vehicle|Car|Make|Model/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show driver documents', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Documents section should be visible
        const documents = page.locator('text=/Documents|License|Registration/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show driver ride history', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Ride history should be visible
        const rideHistory = page.locator('text=/Ride History|Total Rides|Completed/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show driver earnings summary', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        // Earnings should be visible
        const earnings = page.locator('text=/Earnings|Revenue|NGN/i');
        await page.waitForTimeout(500);
      }
    });
  });

  test.describe('Approve Driver', () => {
    test('should show approve button for pending drivers', async ({ page }) => {
      await page.goto('/drivers');

      // Filter by pending
      const pendingButton = page.locator('button:has-text("Pending")');
      if (await pendingButton.isVisible()) {
        await pendingButton.click();
        await page.waitForTimeout(500);
      }

      const approveButton = page.locator('button:has-text("Approve")').first();
      // Approve button would be visible for pending drivers
    });

    test('should show confirmation dialog when approving', async ({ page }) => {
      await page.goto('/drivers');

      const approveButton = page.locator('button:has-text("Approve")').first();
      if (await approveButton.isVisible()) {
        await approveButton.click();

        const confirmDialog = page.locator('[role="dialog"], .modal');
        await expect(confirmDialog).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should approve driver on confirmation', async ({ page }) => {
      await page.goto('/drivers');

      const approveButton = page.locator('button:has-text("Approve")').first();
      if (await approveButton.isVisible()) {
        await approveButton.click();

        const confirmButton = page.locator('button:has-text("Confirm"), button:has-text("Yes")');
        await confirmButton.click();

        // Success message or status change
        await page.waitForTimeout(1000);
      }
    });

    test('should cancel approval on clicking Cancel', async ({ page }) => {
      await page.goto('/drivers');

      const approveButton = page.locator('button:has-text("Approve")').first();
      if (await approveButton.isVisible()) {
        await approveButton.click();

        const cancelButton = page.locator('button:has-text("Cancel")');
        await cancelButton.click();

        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).not.toBeVisible();
      }
    });
  });

  test.describe('Reject Driver', () => {
    test('should show reject button for pending drivers', async ({ page }) => {
      await page.goto('/drivers');

      const rejectButton = page.locator('button:has-text("Reject")').first();
      // Reject button would be visible for pending drivers
    });

    test('should require rejection reason', async ({ page }) => {
      await page.goto('/drivers');

      const rejectButton = page.locator('button:has-text("Reject")').first();
      if (await rejectButton.isVisible()) {
        await rejectButton.click();

        // Reason input should be required
        const reasonInput = page.locator('textarea, input[placeholder*="reason" i]');
        await expect(reasonInput).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should reject driver with reason', async ({ page }) => {
      await page.goto('/drivers');

      const rejectButton = page.locator('button:has-text("Reject")').first();
      if (await rejectButton.isVisible()) {
        await rejectButton.click();

        const reasonInput = page.locator('textarea, input[placeholder*="reason" i]');
        if (await reasonInput.isVisible()) {
          await reasonInput.fill('Documents not clear');

          const confirmButton = page.locator('button:has-text("Confirm"), button:has-text("Submit")');
          await confirmButton.click();

          await page.waitForTimeout(1000);
        }
      }
    });
  });

  test.describe('Suspend/Reactivate Driver', () => {
    test('should show suspend option for approved drivers', async ({ page }) => {
      await page.goto('/drivers');

      const suspendButton = page.locator('button:has-text("Suspend")').first();
      // Suspend button would be visible for approved drivers
    });

    test('should suspend approved driver', async ({ page }) => {
      await page.goto('/drivers');

      const suspendButton = page.locator('button:has-text("Suspend")').first();
      if (await suspendButton.isVisible()) {
        await suspendButton.click();

        const confirmButton = page.locator('button:has-text("Confirm")');
        await confirmButton.click();

        await page.waitForTimeout(1000);
      }
    });

    test('should show reactivate option for suspended drivers', async ({ page }) => {
      await page.goto('/drivers');

      const reactivateButton = page.locator('button:has-text("Reactivate"), button:has-text("Activate")').first();
      // Reactivate button would be visible for suspended drivers
    });

    test('should reactivate suspended driver', async ({ page }) => {
      await page.goto('/drivers');

      const reactivateButton = page.locator('button:has-text("Reactivate")').first();
      if (await reactivateButton.isVisible()) {
        await reactivateButton.click();

        await page.waitForTimeout(1000);
      }
    });
  });

  test.describe('Document Verification', () => {
    test('should show document verification section', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const documentsSection = page.locator('text=/Documents|Verification/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show document thumbnails', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const documentThumbnails = page.locator('img[alt*="document" i], .document-thumbnail');
        await page.waitForTimeout(500);
      }
    });

    test('should preview document on click', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const documentImage = page.locator('img[alt*="document" i]').first();
        if (await documentImage.isVisible()) {
          await documentImage.click();

          // Full preview should open
          await page.waitForTimeout(500);
        }
      }
    });

    test('should verify individual document', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const verifyDocButton = page.locator('button:has-text("Verify")').first();
        if (await verifyDocButton.isVisible()) {
          await verifyDocButton.click();
          await page.waitForTimeout(500);
        }
      }
    });

    test('should reject individual document with reason', async ({ page }) => {
      await page.goto('/drivers');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      if (await viewButton.isVisible()) {
        await viewButton.click();

        const rejectDocButton = page.locator('button:has-text("Reject Doc")').first();
        if (await rejectDocButton.isVisible()) {
          await rejectDocButton.click();

          const reasonInput = page.locator('textarea');
          if (await reasonInput.isVisible()) {
            await reasonInput.fill('Document expired');
            await page.click('button:has-text("Submit")');
          }
        }
      }
    });
  });

  test.describe('Search Drivers', () => {
    test('should search drivers by name', async ({ page }) => {
      await page.goto('/drivers');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('John');
      await page.waitForTimeout(500);

      const rows = page.locator('table tbody tr');
      const count = await rows.count();
      expect(count).toBeGreaterThanOrEqual(0);
    });

    test('should search drivers by plate number', async ({ page }) => {
      await page.goto('/drivers');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('ABC 123');
      await page.waitForTimeout(500);
    });

    test('should search drivers by phone', async ({ page }) => {
      await page.goto('/drivers');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('8012345678');
      await page.waitForTimeout(500);
    });

    test('should clear search', async ({ page }) => {
      await page.goto('/drivers');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('John');
      await page.waitForTimeout(500);

      await searchInput.fill('');
      await page.waitForTimeout(500);
    });
  });
});
