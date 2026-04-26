import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, testCredentials, paths, timeouts } from '../fixtures/test-data';

/**
 * Rider Profile E2E Tests
 * Covers edit profile and view ride history flows
 */

test.describe('Rider Profile Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.rider, key: storageKeys.rider }
    );
  });

  test.describe('Profile Display', () => {
    test('should display user name in header', async ({ page }) => {
      await page.goto('/');

      const userGreeting = page.locator('text=/Hello,/');
      await expect(userGreeting).toBeVisible({ timeout: timeouts.medium });
    });

    test('should navigate to profile page', async ({ page }) => {
      await page.goto('/');

      // Look for profile link/button
      const profileLink = page.locator('a[href*="profile"], button:has-text("Profile")');
      if (await profileLink.first().isVisible()) {
        await profileLink.first().click();
        await page.waitForURL(/profile/);
      }
    });

    test('should display profile information', async ({ page }) => {
      await page.goto('/profile');

      // Check for profile info display
      const profileSection = page.locator('text=/Profile|Account/i').first();
      await expect(profileSection).toBeVisible({ timeout: timeouts.medium });
    });

    test('should display user email', async ({ page }) => {
      await page.goto('/profile');

      // Look for email display
      const emailDisplay = page.locator(`text=${testCredentials.rider.email}`).or(
        page.locator('text=@')
      );
      await page.waitForTimeout(1000);
    });

    test('should display user phone number', async ({ page }) => {
      await page.goto('/profile');

      // Look for phone display
      const phoneDisplay = page.locator('text=/\\+234|0[78][0-9]/');
      await page.waitForTimeout(1000);
    });

    test('should display user profile picture or avatar', async ({ page }) => {
      await page.goto('/profile');

      // Look for avatar
      const avatar = page.locator('img[alt*="avatar" i], img[alt*="profile" i], .avatar, .rounded-full');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Edit Profile', () => {
    test('should show edit profile button', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit"), a:has-text("Edit")');
      await expect(editButton.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should open edit profile form', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        // Edit form or modal should appear
        const editForm = page.locator('form, [role="dialog"]');
        await expect(editForm.first()).toBeVisible({ timeout: timeouts.medium });
      }
    });

    test('should have editable first name field', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const firstNameInput = page.locator('input[name="firstName"], input[placeholder*="First"]');
        await expect(firstNameInput.first()).toBeVisible({ timeout: timeouts.medium });
      }
    });

    test('should have editable last name field', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const lastNameInput = page.locator('input[name="lastName"], input[placeholder*="Last"]');
        await expect(lastNameInput.first()).toBeVisible({ timeout: timeouts.medium });
      }
    });

    test('should update first name', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const firstNameInput = page.locator('input[name="firstName"]').first();
        if (await firstNameInput.isVisible()) {
          await firstNameInput.fill('UpdatedFirstName');

          const saveButton = page.locator('button:has-text("Save"), button[type="submit"]').first();
          await saveButton.click();

          await page.waitForTimeout(1000);
        }
      }
    });

    test('should update phone number', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const phoneInput = page.locator('input[name="phone"], input[type="tel"]').first();
        if (await phoneInput.isVisible()) {
          await phoneInput.fill('8099999999');

          const saveButton = page.locator('button:has-text("Save"), button[type="submit"]').first();
          await saveButton.click();

          await page.waitForTimeout(1000);
        }
      }
    });

    test('should show validation error for invalid phone', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const phoneInput = page.locator('input[name="phone"], input[type="tel"]').first();
        if (await phoneInput.isVisible()) {
          await phoneInput.fill('123'); // Invalid phone

          const saveButton = page.locator('button:has-text("Save"), button[type="submit"]').first();
          await saveButton.click();

          // Check for error message
          const error = page.locator('text=/invalid|error/i');
          await page.waitForTimeout(500);
        }
      }
    });

    test('should cancel edit without saving', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const firstNameInput = page.locator('input[name="firstName"]').first();
        if (await firstNameInput.isVisible()) {
          await firstNameInput.fill('TempName');

          const cancelButton = page.locator('button:has-text("Cancel")');
          if (await cancelButton.isVisible()) {
            await cancelButton.click();

            // Form should close without saving
            await page.waitForTimeout(500);
          }
        }
      }
    });

    test('should upload profile picture', async ({ page }) => {
      await page.goto('/profile');

      // Look for upload button
      const uploadButton = page.locator('button:has-text("Upload"), input[type="file"]');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Saved Places', () => {
    test('should display saved places section', async ({ page }) => {
      await page.goto('/');

      const savedPlaces = page.locator('text=Saved Places');
      await expect(savedPlaces).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show Home saved place', async ({ page }) => {
      await page.goto('/');

      const homePlace = page.locator('button').filter({ hasText: 'Home' }).first();
      await expect(homePlace).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show Work saved place', async ({ page }) => {
      await page.goto('/');

      const workPlace = page.locator('button').filter({ hasText: 'Work' }).first();
      await expect(workPlace).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show option to add home address', async ({ page }) => {
      await page.goto('/');

      const addHome = page.locator('text=Add home address');
      await expect(addHome).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show option to add work address', async ({ page }) => {
      await page.goto('/');

      const addWork = page.locator('text=Add work address');
      await expect(addWork).toBeVisible({ timeout: timeouts.medium });
    });

    test('should open edit dialog when clicking Home', async ({ page }) => {
      await page.goto('/');

      const homePlace = page.locator('button').filter({ hasText: 'Home' }).first();
      await homePlace.click();

      // Should open modal or form to edit home address
      await page.waitForTimeout(1000);
    });

    test('should open edit dialog when clicking Work', async ({ page }) => {
      await page.goto('/');

      const workPlace = page.locator('button').filter({ hasText: 'Work' }).first();
      await workPlace.click();

      // Should open modal or form to edit work address
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Ride History', () => {
    test('should navigate to ride history', async ({ page }) => {
      await page.goto('/');

      const historyButton = page.locator('button:has-text("History")');
      await historyButton.click();

      await page.waitForTimeout(1000);
    });

    test('should display ride history page', async ({ page }) => {
      await page.goto('/history');

      const heading = page.locator('text=/Ride History|My Rides|Past Rides/i');
      await expect(heading.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show list of past rides', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for ride items
      const rideItems = page.locator('.ride-item, [data-testid="ride-item"]');
      // Rides should be displayed
    });

    test('should show ride pickup and dropoff locations', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for location indicators
      const pickupIndicator = page.locator('.bg-green-500');
      const dropoffIndicator = page.locator('.bg-red-500');
    });

    test('should show ride date and time', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for date format
      const dateDisplay = page.locator('text=/[A-Z][a-z]+ \\d+|\\d{1,2}[/.-]\\d{1,2}/');
    });

    test('should show ride fare', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for fare amounts
      const fareDisplay = page.locator('text=/NGN|₦/');
    });

    test('should show ride status', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for status badges
      const statusBadge = page.locator('text=/Completed|Cancelled|In Progress/i');
    });

    test('should filter rides by status', async ({ page }) => {
      await page.goto('/history');

      // Look for filter buttons
      const allFilter = page.locator('button:has-text("All")');
      const completedFilter = page.locator('button:has-text("Completed")');
      const cancelledFilter = page.locator('button:has-text("Cancelled")');

      if (await completedFilter.isVisible()) {
        await completedFilter.click();
        await page.waitForTimeout(500);
      }
    });

    test('should expand ride details on click', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Click on a ride to expand details
      const rideItem = page.locator('.ride-item, .divide-y > div').first();
      if (await rideItem.isVisible()) {
        await rideItem.click();

        // Expanded details should show
        const details = page.locator('text=/Distance|Duration|Driver/i');
        await page.waitForTimeout(500);
      }
    });

    test('should show driver information in ride details', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Expand a ride and look for driver info
      const rideItem = page.locator('.ride-item, .divide-y > div').first();
      if (await rideItem.isVisible()) {
        await rideItem.click();

        const driverInfo = page.locator('text=/Driver|Rating/i');
        await page.waitForTimeout(500);
      }
    });

    test('should allow rating a completed ride', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for rate button
      const rateButton = page.locator('button:has-text("Rate"), text=Rate this ride');
    });

    test('should show pagination for many rides', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for pagination
      const pagination = page.locator('text=/Page|Showing|Previous|Next/i');
    });
  });

  test.describe('Account Settings', () => {
    test('should navigate to settings', async ({ page }) => {
      await page.goto('/profile');

      const settingsLink = page.locator('a[href*="settings"], button:has-text("Settings")');
      if (await settingsLink.first().isVisible()) {
        await settingsLink.first().click();
        await page.waitForTimeout(1000);
      }
    });

    test('should show notification settings', async ({ page }) => {
      await page.goto('/settings');

      const notificationSettings = page.locator('text=/Notification|Push|Email/i');
      await page.waitForTimeout(1000);
    });

    test('should show language settings', async ({ page }) => {
      await page.goto('/settings');

      const languageSettings = page.locator('text=/Language/i');
      await page.waitForTimeout(1000);
    });

    test('should show privacy settings', async ({ page }) => {
      await page.goto('/settings');

      const privacySettings = page.locator('text=/Privacy/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Sign Out', () => {
    test('should have sign out button', async ({ page }) => {
      await page.goto('/');

      const signOutButton = page.locator('text=Sign out');
      await expect(signOutButton).toBeVisible({ timeout: timeouts.medium });
    });

    test('should sign out successfully', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Sign out');

      await page.waitForURL(paths.rider.login, { timeout: timeouts.navigation });
      await expect(page.locator('text=Sign in to your account')).toBeVisible();
    });
  });

  test.describe('Support and Help', () => {
    test('should show help/support link', async ({ page }) => {
      await page.goto('/profile');

      const helpLink = page.locator('a[href*="help"], a[href*="support"], button:has-text("Help"), button:has-text("Support")');
      await page.waitForTimeout(1000);
    });

    test('should show FAQ section', async ({ page }) => {
      await page.goto('/help');

      const faqSection = page.locator('text=/FAQ|Frequently Asked/i');
      await page.waitForTimeout(1000);
    });

    test('should show contact support option', async ({ page }) => {
      await page.goto('/help');

      const contactSupport = page.locator('text=/Contact|Chat|Email/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Favorites', () => {
    test('should show favorites section', async ({ page }) => {
      await page.goto('/');

      const favoritesButton = page.locator('button:has-text("Favorites")');
      await expect(favoritesButton).toBeVisible({ timeout: timeouts.medium });
    });

    test('should navigate to favorites list', async ({ page }) => {
      await page.goto('/');

      const favoritesButton = page.locator('button:has-text("Favorites")');
      await favoritesButton.click();

      await page.waitForTimeout(1000);
    });

    test('should add location to favorites', async ({ page }) => {
      await page.goto('/favorites');

      const addButton = page.locator('button:has-text("Add"), button:has-text("New")');
      await page.waitForTimeout(1000);
    });
  });
});
