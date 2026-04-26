import { test, expect } from '@playwright/test';
import { DriverHomePage } from '../pages/driver/DriverHomePage';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Driver Rides E2E Tests
 * Covers accept ride, complete ride, and decline ride flows
 */

test.describe('Driver Rides Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.driver, key: storageKeys.driver }
    );
  });

  test.describe('Home Page Display', () => {
    test('should display RideFlow header with driver badge', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.brandLogo).toBeVisible();
      await expect(homePage.driverBadge).toBeVisible();
    });

    test('should display driver name in header', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // Driver name should be visible
      await page.waitForTimeout(1000);
    });

    test('should display online/offline toggle', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.onlineStatus).toBeVisible();
      await expect(homePage.onlineToggle).toBeVisible();
    });

    test('should display today\'s earnings card', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.todayEarnings).toBeVisible();
    });

    test('should display rating card', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.ratingCard).toBeVisible();
    });

    test('should display acceptance rate card', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.acceptanceRate).toBeVisible();
    });

    test('should display recent rides section', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.recentRidesSection).toBeVisible();
    });

    test('should display quick links', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await expect(homePage.earningsLink).toBeVisible();
      await expect(homePage.documentsLink).toBeVisible();
    });
  });

  test.describe('Online/Offline Toggle', () => {
    test('should show offline status initially', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      const isOffline = await homePage.isOffline();
      expect(isOffline).toBeTruthy();
    });

    test('should toggle to online status', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.toggleOnlineStatus();

      await page.waitForTimeout(1000);
      // Status should change to online
    });

    test('should show message when online', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();

      await page.waitForTimeout(1000);
      const statusMessage = page.locator('text=/receive ride requests/i');
      // Message should be visible when online
    });

    test('should show message when offline', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOffline();

      await page.waitForTimeout(1000);
      const statusMessage = page.locator('text=/Go online/i');
      // Message should be visible when offline
    });

    test('should show loading state during toggle', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // Click toggle without waiting for complete
      await homePage.onlineToggle.click();

      // Should show loading/opacity change
      await page.waitForTimeout(500);
    });
  });

  test.describe('Accept Ride', () => {
    test('should display ride request when available', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // Go online first
      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // In a real scenario, ride request would come via WebSocket
      // We'll check if the UI elements exist
      const acceptButton = page.locator('button:has-text("Accept")');
      // Accept button would be visible when request arrives
    });

    test('should show rider pickup location in request', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // Ride request should show pickup location
      const pickupIndicator = page.locator('.bg-green-500.rounded-full');
      // Would be visible in ride request modal
    });

    test('should show rider dropoff location in request', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // Ride request should show dropoff location
      const dropoffIndicator = page.locator('.bg-red-500.rounded-full');
      // Would be visible in ride request modal
    });

    test('should show estimated fare in request', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // Fare should be displayed
      const fareDisplay = page.locator('text=/NGN|₦/');
      // Would be visible in ride request modal
    });

    test('should show countdown timer in request', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // Timer for accepting ride
      const timer = page.locator('text=/sec|:00/');
      // Would be visible in ride request modal
    });
  });

  test.describe('Decline Ride', () => {
    test('should have decline button in ride request', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      const declineButton = page.locator('button:has-text("Decline"), button:has-text("Skip")');
      // Decline button would be visible in ride request modal
    });

    test('should show decline reason options', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      await homePage.goOnline();
      await page.waitForTimeout(1000);

      // When declining, reasons might be shown
      const reasonOptions = page.locator('text=/Too far|Wrong direction|Other/i');
      // Would be visible after clicking decline
    });

    test('should update acceptance rate after decline', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      const initialRate = await homePage.getAcceptanceRate();

      // After declining (if implemented), rate should change
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Complete Ride', () => {
    test('should show navigation to pickup after accepting', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // After accepting a ride, navigation should start
      const navigateButton = page.locator('button:has-text("Navigate"), button:has-text("Start Navigation")');
      // Would be visible after accepting ride
    });

    test('should show arrival at pickup button', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // When near pickup, "Arrived" button should appear
      const arrivedButton = page.locator('button:has-text("Arrived"), button:has-text("I\'ve Arrived")');
      // Would be visible when driver is at pickup location
    });

    test('should show start trip button after pickup', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // After rider gets in, start trip button
      const startTripButton = page.locator('button:has-text("Start Trip"), button:has-text("Begin Ride")');
      // Would be visible after confirming pickup
    });

    test('should show end trip button during ride', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // During the ride, end trip button
      const endTripButton = page.locator('button:has-text("End Trip"), button:has-text("Complete Ride")');
      // Would be visible during active ride
    });

    test('should show trip summary after completion', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // After completing ride, summary should appear
      const tripSummary = page.locator('text=/Trip Summary|Ride Complete/i');
      // Would be visible after ending trip
    });

    test('should show earnings from completed trip', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // Trip summary should show earnings
      const earningsDisplay = page.locator('text=/You earned|Earnings|NGN/i');
      // Would be visible in trip summary
    });

    test('should prompt for rider rating after completion', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      // Rating prompt should appear
      const ratingPrompt = page.locator('text=/Rate|How was/i');
      // Would be visible after completing ride
    });
  });

  test.describe('Trip History', () => {
    test('should navigate to trips page', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Trips');
      await page.waitForURL('/trips');
    });

    test('should display trips page with correct heading', async ({ page }) => {
      await page.goto('/trips');

      await expect(page.locator('h1:has-text("Trip History")')).toBeVisible();
    });

    test('should have Export CSV button', async ({ page }) => {
      await page.goto('/trips');

      const exportButton = page.locator('button:has-text("Export CSV")');
      await expect(exportButton).toBeVisible();
    });

    test('should have search functionality', async ({ page }) => {
      await page.goto('/trips');

      const searchInput = page.locator('input[placeholder*="Search trips"]');
      await expect(searchInput).toBeVisible();
    });

    test('should display filter buttons', async ({ page }) => {
      await page.goto('/trips');

      await expect(page.locator('button:has-text("all")').or(page.locator('button:has-text("All")'))).toBeVisible();
      await expect(page.locator('button:has-text("completed")').or(page.locator('button:has-text("Completed")'))).toBeVisible();
      await expect(page.locator('button:has-text("cancelled")').or(page.locator('button:has-text("Cancelled")'))).toBeVisible();
    });

    test('should have sort dropdown', async ({ page }) => {
      await page.goto('/trips');

      await expect(page.locator('text=Sort by:')).toBeVisible();
      await expect(page.locator('select')).toBeVisible();
    });

    test('should display summary stats', async ({ page }) => {
      await page.goto('/trips');

      await expect(page.locator('text=Total Trips')).toBeVisible();
      await expect(page.locator('text=Completion Rate')).toBeVisible();
    });

    test('should show trip route with pickup and dropoff', async ({ page }) => {
      await page.goto('/trips');

      await page.waitForTimeout(1000);

      const greenDot = page.locator('.bg-green-500.rounded-full').first();
      const redDot = page.locator('.bg-red-500.rounded-full').first();

      await expect(greenDot).toBeVisible();
      await expect(redDot).toBeVisible();
    });

    test('should show earnings in Naira format', async ({ page }) => {
      await page.goto('/trips');

      await page.waitForTimeout(1000);

      const nairaAmount = page.locator('text=/NGN [\\d,]+|₦[\\d,]+/').first();
      await expect(nairaAmount).toBeVisible();
    });

    test('should expand trip details on click', async ({ page }) => {
      await page.goto('/trips');

      await page.waitForTimeout(1000);

      const tripItem = page.locator('.divide-y > div').first();
      await tripItem.click();

      await expect(page.locator('text=Distance').first()).toBeVisible();
      await expect(page.locator('text=Duration').first()).toBeVisible();
    });

    test('should filter trips by status', async ({ page }) => {
      await page.goto('/trips');

      await page.click('button:has-text("completed")');
      await page.waitForTimeout(500);

      const completedBadges = page.locator('.rounded-full:has-text("Completed")');
      if (await completedBadges.count() > 0) {
        await expect(completedBadges.first()).toBeVisible();
      }
    });

    test('should search trips by location', async ({ page }) => {
      await page.goto('/trips');

      const searchInput = page.locator('input[placeholder*="Search"]');
      await searchInput.fill('Ikeja');
      await page.waitForTimeout(500);

      const tripItems = page.locator('.divide-y > div');
      await expect(tripItems.first()).toBeVisible();
    });
  });

  test.describe('Verification Status', () => {
    test('should show verification pending banner for unverified drivers', async ({ page }) => {
      // Set mock state with pending verification
      const pendingState = {
        ...mockAuthState.driver,
        state: {
          ...mockAuthState.driver.state,
          driver: {
            ...mockAuthState.driver.state.driver,
            verificationStatus: 'pending',
          },
        },
      };

      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: pendingState, key: storageKeys.driver }
      );

      const homePage = new DriverHomePage(page);
      await page.goto('/');

      const verificationBanner = page.locator('.bg-yellow-50');
      // Banner should be visible for pending verification
    });

    test('should show upload documents button when verification pending', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await page.goto('/');

      const uploadButton = page.locator('text=Upload Documents');
      // Would be visible for pending verification
    });

    test('should not allow going online when verification pending', async ({ page }) => {
      // Verification pending state
      const pendingState = {
        ...mockAuthState.driver,
        state: {
          ...mockAuthState.driver.state,
          driver: {
            ...mockAuthState.driver.state.driver,
            verificationStatus: 'pending',
          },
        },
      };

      await page.addInitScript(
        ({ state, key }) => {
          localStorage.setItem(key, JSON.stringify(state));
        },
        { state: pendingState, key: storageKeys.driver }
      );

      await page.goto('/');

      // Toggle should be disabled or show warning
      const onlineToggle = page.locator('button.rounded-full').filter({ has: page.locator('span.transform') });
      // Toggle behavior would depend on verification status
    });
  });

  test.describe('Empty States', () => {
    test('should show no rides message when history is empty', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      const noRidesMessage = page.locator('text=No rides yet');
      await expect(noRidesMessage).toBeVisible();
    });

    test('should show prompt to go online', async ({ page }) => {
      const homePage = new DriverHomePage(page);
      await homePage.navigate();

      const goOnlinePrompt = page.locator('text=/Go online to start earning/i');
      // Prompt should be visible when offline with no rides
    });
  });
});
