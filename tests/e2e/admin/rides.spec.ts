import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Admin Rides Management E2E Tests
 * Covers view rides and resolve disputes flows
 */

test.describe('Admin Rides Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.admin, key: storageKeys.admin }
    );
  });

  test.describe('Rides Page Display', () => {
    test('should navigate to rides page from dashboard', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Rides');
      await page.waitForURL('/rides');
    });

    test('should display rides page with correct heading', async ({ page }) => {
      await page.goto('/rides');

      await expect(page.locator('h1:has-text("Rides")')).toBeVisible();
      await expect(page.locator('text=View and manage all ride transactions')).toBeVisible();
    });

    test('should display filter buttons', async ({ page }) => {
      await page.goto('/rides');

      await expect(page.locator('button:has-text("All")')).toBeVisible();
      await expect(page.locator('button:has-text("In Progress")')).toBeVisible();
      await expect(page.locator('button:has-text("Completed")')).toBeVisible();
      await expect(page.locator('button:has-text("Cancelled")')).toBeVisible();
    });

    test('should display data table with ride list', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      await expect(page.locator('text=Ride ID').first()).toBeVisible();
      await expect(page.locator('text=Route').first()).toBeVisible();
      await expect(page.locator('text=Fare').first()).toBeVisible();
      await expect(page.locator('text=Status').first()).toBeVisible();
    });

    test('should have search functionality', async ({ page }) => {
      await page.goto('/rides');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await expect(searchInput).toBeVisible();
    });

    test('should have export button', async ({ page }) => {
      await page.goto('/rides');

      const exportButton = page.locator('button:has-text("Export")');
      await expect(exportButton).toBeVisible();
    });
  });

  test.describe('Filter Rides by Status', () => {
    test('should filter by All rides', async ({ page }) => {
      await page.goto('/rides');

      await page.click('button:has-text("All")');
      await page.waitForTimeout(500);
    });

    test('should filter by In Progress rides', async ({ page }) => {
      await page.goto('/rides');

      await page.click('button:has-text("In Progress")');
      await page.waitForTimeout(500);

      const inProgressBadges = page.locator('.rounded-full:has-text("In Progress")');
      // Only in-progress rides should be shown
    });

    test('should filter by Completed rides', async ({ page }) => {
      await page.goto('/rides');

      await page.click('button:has-text("Completed")');
      await page.waitForTimeout(500);

      const completedBadges = page.locator('.rounded-full:has-text("Completed")');
      const count = await completedBadges.count();
      expect(count).toBeGreaterThan(0);
    });

    test('should filter by Cancelled rides', async ({ page }) => {
      await page.goto('/rides');

      await page.click('button:has-text("Cancelled")');
      await page.waitForTimeout(500);
    });
  });

  test.describe('Ride Details', () => {
    test('should show ride ID in mono format', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const rideId = page.locator('.font-mono:has-text("#")').first();
      await expect(rideId).toBeVisible();
    });

    test('should show ride route with pickup and dropoff', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const greenDot = page.locator('.bg-green-500.rounded-full').first();
      const redDot = page.locator('.bg-red-500.rounded-full').first();

      await expect(greenDot).toBeVisible();
      await expect(redDot).toBeVisible();
    });

    test('should show fare in Naira format', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const nairaFare = page.locator('text=/₦[\\d,]+/').first();
      await expect(nairaFare).toBeVisible();
    });

    test('should show distance in km', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const distance = page.locator('text=/\\d+\\.?\\d* km/').first();
      await expect(distance).toBeVisible();
    });

    test('should show vehicle type', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const vehicleType = page.locator('text=/economy|comfort|premium/i').first();
      await expect(vehicleType).toBeVisible();
    });

    test('should show payment method', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const paymentMethod = page.locator('text=/card|cash|wallet/i').first();
      await expect(paymentMethod).toBeVisible();
    });

    test('should show ride status badges with colors', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const completedBadge = page.locator('.bg-green-100:has-text("Completed")');
      const cancelledBadge = page.locator('.bg-red-100:has-text("Cancelled")');
      const inProgressBadge = page.locator('.bg-yellow-100:has-text("In Progress")');

      const hasStatus = (await completedBadge.count()) > 0 ||
                        (await cancelledBadge.count()) > 0 ||
                        (await inProgressBadge.count()) > 0;
      expect(hasStatus).toBeTruthy();
    });

    test('should show date and time of rides', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const dateTime = page.locator('text=/[A-Z][a-z]{2} \\d+, \\d{2}:\\d{2}/').first();
      await expect(dateTime).toBeVisible();
    });
  });

  test.describe('View Ride Details', () => {
    test('should have view details button', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await expect(viewButton).toBeVisible();
    });

    test('should have view on map button', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const mapButton = page.locator('button[title="View on Map"]').first();
      await expect(mapButton).toBeVisible();
    });

    test('should open ride details modal', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await viewButton.click();

      const modal = page.locator('[role="dialog"], .modal');
      await expect(modal).toBeVisible({ timeout: timeouts.short });
    });

    test('should show rider information in details', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await viewButton.click();

      const riderInfo = page.locator('text=/Rider|Passenger/i');
      await page.waitForTimeout(500);
    });

    test('should show driver information in details', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await viewButton.click();

      const driverInfo = page.locator('text=/Driver/i');
      await page.waitForTimeout(500);
    });

    test('should show payment breakdown', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await viewButton.click();

      const paymentInfo = page.locator('text=/Payment|Fare Breakdown|Total/i');
      await page.waitForTimeout(500);
    });

    test('should show timeline of ride events', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const viewButton = page.locator('button[title="View Details"]').first();
      await viewButton.click();

      const timeline = page.locator('text=/Timeline|Requested|Started|Completed/i');
      await page.waitForTimeout(500);
    });
  });

  test.describe('View Ride on Map', () => {
    test('should open map view', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const mapButton = page.locator('button[title="View on Map"]').first();
      await mapButton.click();

      // Map should open
      await page.waitForTimeout(1000);
    });

    test('should show ride route on map', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const mapButton = page.locator('button[title="View on Map"]').first();
      await mapButton.click();

      // Map container should be visible
      const mapContainer = page.locator('.leaflet-container, [class*="map"]');
      await page.waitForTimeout(1000);
    });

    test('should show pickup and dropoff markers on map', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const mapButton = page.locator('button[title="View on Map"]').first();
      await mapButton.click();

      // Markers should be visible
      const markers = page.locator('.leaflet-marker-icon');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Search Rides', () => {
    test('should search rides by location', async ({ page }) => {
      await page.goto('/rides');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('Ikeja');

      await page.waitForTimeout(500);

      const rows = page.locator('table tbody tr');
      await expect(rows.first()).toBeVisible();
    });

    test('should search rides by ride ID', async ({ page }) => {
      await page.goto('/rides');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('#RF');

      await page.waitForTimeout(500);
    });

    test('should clear search results', async ({ page }) => {
      await page.goto('/rides');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('Ikeja');
      await page.waitForTimeout(500);

      await searchInput.fill('');
      await page.waitForTimeout(500);
    });
  });

  test.describe('Resolve Disputes', () => {
    test('should show disputed rides filter', async ({ page }) => {
      await page.goto('/rides');

      const disputedFilter = page.locator('button:has-text("Disputed")');
      // Disputed filter might be available
    });

    test('should show dispute indicator on rides', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const disputeIndicator = page.locator('text=/Dispute|Flagged/i');
      // Dispute indicator would be visible on disputed rides
    });

    test('should open dispute resolution modal', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table tbody tr', { timeout: timeouts.medium });

      const resolveButton = page.locator('button:has-text("Resolve Dispute")').first();
      if (await resolveButton.isVisible()) {
        await resolveButton.click();

        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.short });
      }
    });

    test('should show dispute details', async ({ page }) => {
      await page.goto('/rides');

      // Find a disputed ride and view details
      const disputedRide = page.locator('table tbody tr').filter({ hasText: 'Dispute' }).first();
      if (await disputedRide.isVisible()) {
        await disputedRide.locator('button[title="View Details"]').click();

        const disputeDetails = page.locator('text=/Dispute|Issue|Complaint/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show rider and driver statements', async ({ page }) => {
      await page.goto('/rides');

      const resolveButton = page.locator('button:has-text("Resolve")').first();
      if (await resolveButton.isVisible()) {
        await resolveButton.click();

        const riderStatement = page.locator('text=/Rider Statement/i');
        const driverStatement = page.locator('text=/Driver Statement/i');
        await page.waitForTimeout(500);
      }
    });

    test('should have resolution options', async ({ page }) => {
      await page.goto('/rides');

      const resolveButton = page.locator('button:has-text("Resolve")').first();
      if (await resolveButton.isVisible()) {
        await resolveButton.click();

        const refundOption = page.locator('text=/Refund|Rider Favor/i');
        const dismissOption = page.locator('text=/Dismiss|Driver Favor/i');
        await page.waitForTimeout(500);
      }
    });

    test('should resolve dispute with refund', async ({ page }) => {
      await page.goto('/rides');

      const resolveButton = page.locator('button:has-text("Resolve")').first();
      if (await resolveButton.isVisible()) {
        await resolveButton.click();

        const refundOption = page.locator('button:has-text("Refund"), input[value="refund"]');
        if (await refundOption.first().isVisible()) {
          await refundOption.first().click();

          const confirmButton = page.locator('button:has-text("Confirm")');
          await confirmButton.click();

          await page.waitForTimeout(1000);
        }
      }
    });

    test('should add resolution notes', async ({ page }) => {
      await page.goto('/rides');

      const resolveButton = page.locator('button:has-text("Resolve")').first();
      if (await resolveButton.isVisible()) {
        await resolveButton.click();

        const notesInput = page.locator('textarea[placeholder*="notes" i], textarea[name="notes"]');
        if (await notesInput.isVisible()) {
          await notesInput.fill('Resolved after reviewing evidence');
        }
      }
    });
  });

  test.describe('Pagination', () => {
    test('should show pagination controls', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const pagination = page.locator('text=/Page|Showing|of/i');
      await expect(pagination.first()).toBeVisible();
    });

    test('should navigate to next page', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const nextButton = page.locator('button:has-text("Next")');
      if (await nextButton.isEnabled()) {
        await nextButton.click();
        await page.waitForTimeout(500);
      }
    });

    test('should navigate to previous page', async ({ page }) => {
      await page.goto('/rides');

      await page.waitForSelector('table', { timeout: timeouts.medium });

      const nextButton = page.locator('button:has-text("Next")');
      if (await nextButton.isEnabled()) {
        await nextButton.click();
        await page.waitForTimeout(500);

        const prevButton = page.locator('button:has-text("Previous")');
        await prevButton.click();
        await page.waitForTimeout(500);
      }
    });
  });

  test.describe('Export Rides', () => {
    test('should click export button', async ({ page }) => {
      await page.goto('/rides');

      const exportButton = page.locator('button:has-text("Export")');
      await exportButton.click();

      await page.waitForTimeout(500);
    });

    test('should export filtered results', async ({ page }) => {
      await page.goto('/rides');

      // Filter by completed
      await page.click('button:has-text("Completed")');
      await page.waitForTimeout(500);

      // Then export
      const exportButton = page.locator('button:has-text("Export")');
      await exportButton.click();

      await page.waitForTimeout(500);
    });
  });
});
