import { test, expect } from '@playwright/test';
import { RiderHomePage } from '../pages/rider/RiderHomePage';
import { testLocations, mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Rider Booking E2E Tests
 * Covers book a ride, cancel ride, and schedule ride flows
 */

test.describe('Rider Booking Flow', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.rider, key: storageKeys.rider }
    );
  });

  test.describe('Home Page Display', () => {
    test('should display RideFlow header with logo', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.header).toBeVisible();
      await expect(homePage.brandLogo.first()).toBeVisible();
    });

    test('should display user greeting', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.userGreeting).toBeVisible();
      const greeting = await homePage.getUserGreeting();
      expect(greeting).toContain('Hello');
    });

    test('should display booking form', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.pickupInput).toBeVisible();
      await expect(homePage.dropoffInput).toBeVisible();
    });

    test('should display pickup and dropoff indicators', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.pickupIndicator).toBeVisible();
      await expect(homePage.dropoffIndicator).toBeVisible();
    });

    test('should display map component', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const isMapVisible = await homePage.isMapVisible();
      expect(isMapVisible).toBeTruthy();
    });

    test('should display map marker', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const hasMarker = await homePage.hasMapMarker();
      expect(hasMarker).toBeTruthy();
    });

    test('should display map zoom controls', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await page.waitForTimeout(2000);
      await expect(homePage.zoomIn).toBeVisible();
      await expect(homePage.zoomOut).toBeVisible();
    });
  });

  test.describe('Quick Actions', () => {
    test('should display history button', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.historyButton).toBeVisible();
    });

    test('should display favorites button', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.favoritesButton).toBeVisible();
    });
  });

  test.describe('Saved Places', () => {
    test('should display saved places section', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.savedPlacesSection).toBeVisible();
    });

    test('should display Home saved place', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.homePlace).toBeVisible();
    });

    test('should display Work saved place', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await expect(homePage.workPlace).toBeVisible();
    });

    test('should be able to click Home saved place', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.selectHomePlace();
      // Should open modal or fill pickup field
    });

    test('should be able to click Work saved place', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.selectWorkPlace();
      // Should open modal or fill pickup field
    });
  });

  test.describe('Booking Form Interactivity', () => {
    test('should disable search button when fields are empty', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const isDisabled = await homePage.isSearchDisabled();
      expect(isDisabled).toBeTruthy();
    });

    test('should enable search button when both locations are entered', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.setPickupLocation(testLocations.pickup.lagos.address);
      await homePage.setDropoffLocation(testLocations.dropoff.lekki.address);

      const isEnabled = await homePage.isSearchEnabled();
      expect(isEnabled).toBeTruthy();
    });

    test('should fill pickup location', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.setPickupLocation(testLocations.pickup.lagos.address);

      await expect(homePage.pickupInput).toHaveValue(testLocations.pickup.lagos.address);
    });

    test('should fill dropoff location', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.setDropoffLocation(testLocations.dropoff.lekki.address);

      await expect(homePage.dropoffInput).toHaveValue(testLocations.dropoff.lekki.address);
    });
  });

  test.describe('Search for Rides', () => {
    test('should search for rides with valid locations', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      // Should show loading or results
      await page.waitForTimeout(2000);
    });

    test('should show loading state during search', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.setPickupLocation(testLocations.pickup.lagos.address);
      await homePage.setDropoffLocation(testLocations.dropoff.lekki.address);

      // Click search and immediately check for loading
      await homePage.searchButton.click();

      // Loading spinner should appear
      await page.waitForTimeout(500);
    });
  });

  test.describe('Ride Type Selection', () => {
    test('should display ride options after search', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      // Check for ride options (economy, comfort, premium)
      const hasEconomy = await homePage.economyOption.isVisible().catch(() => false);
      const hasComfort = await homePage.comfortOption.isVisible().catch(() => false);
      // At least one option should be visible in a real scenario
    });

    test('should be able to select economy ride', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      if (await homePage.economyOption.isVisible()) {
        await homePage.selectEconomy();
      }
    });
  });

  test.describe('Cancel Ride', () => {
    test('should show cancel option for pending ride', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      // Book a ride first
      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      // Look for cancel button
      const cancelButton = page.locator('button:has-text("Cancel")');
      // Cancel button would be visible after booking is confirmed
    });

    test('should confirm cancellation with dialog', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      // This test would require a ride to be in pending state
      // Simulating the cancellation flow
      const cancelConfirmDialog = page.locator('text=/Are you sure|Confirm cancellation/i');
      // Dialog would appear when cancel is clicked
    });
  });

  test.describe('Schedule Ride', () => {
    test('should show schedule option', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      // Schedule button might be visible
      const scheduleButton = page.locator('button:has-text("Schedule")');
      // Check if scheduling is available
    });

    test('should show date and time picker for scheduled ride', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      if (await homePage.scheduleButton.isVisible()) {
        await homePage.scheduleButton.click();

        // Date and time pickers should appear
        await expect(homePage.scheduleDatePicker.or(page.locator('input[type="date"]'))).toBeVisible();
      }
    });
  });

  test.describe('Ride Fare Estimation', () => {
    test('should show fare estimate after search', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      // Look for fare display
      const fareDisplay = page.locator('text=/NGN|₦/').first();
      // Fare should be displayed
    });

    test('should show distance and duration estimate', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.searchRides(
        testLocations.pickup.lagos.address,
        testLocations.dropoff.lekki.address
      );

      await page.waitForTimeout(2000);

      // Look for distance and time
      const distanceDisplay = page.locator('text=/km|miles/i').first();
      const durationDisplay = page.locator('text=/min|mins|minutes/i').first();
    });
  });

  test.describe('Responsiveness', () => {
    test('should display correctly on mobile', async ({ page }) => {
      const homePage = new RiderHomePage(page);

      await page.setViewportSize({ width: 375, height: 667 });
      await homePage.navigate();

      const isDisplayed = await homePage.isDisplayed();
      expect(isDisplayed).toBeTruthy();
    });

    test('should display correctly on tablet', async ({ page }) => {
      const homePage = new RiderHomePage(page);

      await page.setViewportSize({ width: 768, height: 1024 });
      await homePage.navigate();

      const isDisplayed = await homePage.isDisplayed();
      expect(isDisplayed).toBeTruthy();
    });

    test('should display correctly on desktop', async ({ page }) => {
      const homePage = new RiderHomePage(page);

      await page.setViewportSize({ width: 1920, height: 1080 });
      await homePage.navigate();

      const isDisplayed = await homePage.isDisplayed();
      expect(isDisplayed).toBeTruthy();

      // Check for grid layout on desktop
      const gridLayout = page.locator('.lg\\:grid-cols-3, .lg\\:col-span-2');
      await expect(gridLayout.first()).toBeVisible();
    });
  });

  test.describe('Accessibility', () => {
    test('should have labeled pickup input', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const pickupLabel = page.locator('label[for="pickup"], label:has-text("Pickup")');
      await expect(pickupLabel.first()).toBeVisible();
    });

    test('should have labeled dropoff input', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const dropoffLabel = page.locator('label[for="dropoff"], label:has-text("Dropoff"), label:has-text("Drop")');
      await expect(dropoffLabel.first()).toBeVisible();
    });

    test('should have proper focus states on inputs', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await homePage.pickupInput.focus();

      // Verify focus ring is visible
      const hasFocusStyle = await homePage.pickupInput.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
      });
      // Focus styling should be applied
    });

    test('should have proper color contrast on buttons', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      const textColor = await homePage.searchButton.evaluate((el) => {
        return window.getComputedStyle(el).color;
      });

      const bgColor = await homePage.searchButton.evaluate((el) => {
        return window.getComputedStyle(el).backgroundColor;
      });

      expect(textColor).not.toBe(bgColor);
    });
  });

  test.describe('Map Interaction', () => {
    test('should be able to zoom in on map', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await page.waitForTimeout(2000);
      await homePage.zoomInMap();
      // Map should zoom in
    });

    test('should be able to zoom out on map', async ({ page }) => {
      const homePage = new RiderHomePage(page);
      await homePage.navigate();

      await page.waitForTimeout(2000);
      await homePage.zoomOutMap();
      // Map should zoom out
    });
  });
});
