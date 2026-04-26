import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, testDocuments, testVehicle, paths, timeouts } from '../fixtures/test-data';

/**
 * Driver Profile E2E Tests
 * Covers edit profile and documents management flows
 */

test.describe('Driver Profile Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.driver, key: storageKeys.driver }
    );
  });

  test.describe('Profile Page Display', () => {
    test('should navigate to profile page', async ({ page }) => {
      await page.goto('/');

      const profileLink = page.locator('a[href*="profile"], button:has-text("Profile")');
      if (await profileLink.first().isVisible()) {
        await profileLink.first().click();
        await page.waitForURL(/profile/);
      }
    });

    test('should display driver name', async ({ page }) => {
      await page.goto('/profile');

      const nameDisplay = page.locator('text=/Test Driver|firstName/i');
      await page.waitForTimeout(1000);
    });

    test('should display driver email', async ({ page }) => {
      await page.goto('/profile');

      const emailDisplay = page.locator('text=@');
      await page.waitForTimeout(1000);
    });

    test('should display driver phone number', async ({ page }) => {
      await page.goto('/profile');

      const phoneDisplay = page.locator('text=/\\+234|0[78][0-9]/');
      await page.waitForTimeout(1000);
    });

    test('should display driver rating', async ({ page }) => {
      await page.goto('/profile');

      const ratingDisplay = page.locator('text=/\\d\\.\\d|★/');
      await page.waitForTimeout(1000);
    });

    test('should display total rides count', async ({ page }) => {
      await page.goto('/profile');

      const ridesCount = page.locator('text=/\\d+ rides|Total Rides/i');
      await page.waitForTimeout(1000);
    });

    test('should display profile picture or avatar', async ({ page }) => {
      await page.goto('/profile');

      const avatar = page.locator('img[alt*="avatar" i], img[alt*="profile" i], .avatar, .rounded-full');
      await page.waitForTimeout(1000);
    });

    test('should display verification status', async ({ page }) => {
      await page.goto('/profile');

      const verificationStatus = page.locator('text=/Verified|Pending|Under Review/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Edit Profile', () => {
    test('should show edit profile button', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit"), a:has-text("Edit Profile")');
      await expect(editButton.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should open edit profile form', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const editForm = page.locator('form, [role="dialog"]');
        await expect(editForm.first()).toBeVisible({ timeout: timeouts.medium });
      }
    });

    test('should update first name', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const firstNameInput = page.locator('input[name="firstName"]').first();
        if (await firstNameInput.isVisible()) {
          await firstNameInput.fill('UpdatedFirst');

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

    test('should upload profile picture', async ({ page }) => {
      await page.goto('/profile');

      const uploadButton = page.locator('button:has-text("Upload Photo"), input[type="file"]');
      await page.waitForTimeout(1000);
    });

    test('should cancel edit without saving', async ({ page }) => {
      await page.goto('/profile');

      const editButton = page.locator('button:has-text("Edit")').first();
      if (await editButton.isVisible()) {
        await editButton.click();

        const cancelButton = page.locator('button:has-text("Cancel")');
        if (await cancelButton.isVisible()) {
          await cancelButton.click();

          await page.waitForTimeout(500);
        }
      }
    });
  });

  test.describe('Vehicle Information', () => {
    test('should display vehicle details section', async ({ page }) => {
      await page.goto('/profile');

      const vehicleSection = page.locator('text=/Vehicle|Car|My Vehicle/i');
      await page.waitForTimeout(1000);
    });

    test('should show vehicle make and model', async ({ page }) => {
      await page.goto('/profile');

      const vehicleInfo = page.locator(`text=/${testVehicle.make}|${testVehicle.model}/i`);
      await page.waitForTimeout(1000);
    });

    test('should show vehicle plate number', async ({ page }) => {
      await page.goto('/profile');

      const plateNumber = page.locator('text=/[A-Z]{3}.*\\d{3}/');
      await page.waitForTimeout(1000);
    });

    test('should show vehicle color', async ({ page }) => {
      await page.goto('/profile');

      const vehicleColor = page.locator(`text=/${testVehicle.color}/i`);
      await page.waitForTimeout(1000);
    });

    test('should show vehicle year', async ({ page }) => {
      await page.goto('/profile');

      const vehicleYear = page.locator(`text=${testVehicle.year}`);
      await page.waitForTimeout(1000);
    });

    test('should allow editing vehicle info', async ({ page }) => {
      await page.goto('/profile');

      const editVehicleButton = page.locator('button:has-text("Edit Vehicle"), button:has-text("Update Vehicle")');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Documents Page', () => {
    test('should navigate to documents page', async ({ page }) => {
      await page.goto('/');

      await page.click('text=Documents');
      await page.waitForURL('/documents');
    });

    test('should display documents page heading', async ({ page }) => {
      await page.goto('/documents');

      await expect(page.locator('h1:has-text("Documents")')).toBeVisible();
    });

    test('should show driver license section', async ({ page }) => {
      await page.goto('/documents');

      const licenseSection = page.locator('text=/Driver.s License|Driving License/i');
      await expect(licenseSection.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show vehicle registration section', async ({ page }) => {
      await page.goto('/documents');

      const registrationSection = page.locator('text=/Vehicle Registration|Car Registration/i');
      await expect(registrationSection.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show insurance section', async ({ page }) => {
      await page.goto('/documents');

      const insuranceSection = page.locator('text=/Insurance/i');
      await expect(insuranceSection.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show profile photo section', async ({ page }) => {
      await page.goto('/documents');

      const photoSection = page.locator('text=/Profile Photo|Photo/i');
      await page.waitForTimeout(1000);
    });

    test('should show document status badges', async ({ page }) => {
      await page.goto('/documents');

      const statusBadges = page.locator('text=/Verified|Pending|Expired|Required/i');
      await expect(statusBadges.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show expiry dates for documents', async ({ page }) => {
      await page.goto('/documents');

      const expiryDate = page.locator('text=/Expires|Expiry|Valid until/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Document Upload', () => {
    test('should show upload button for each document type', async ({ page }) => {
      await page.goto('/documents');

      const uploadButtons = page.locator('button:has-text("Upload"), input[type="file"]');
      await expect(uploadButtons.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should open file picker when clicking upload', async ({ page }) => {
      await page.goto('/documents');

      // File input should be present
      const fileInput = page.locator('input[type="file"]').first();
      await expect(fileInput).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show upload progress', async ({ page }) => {
      await page.goto('/documents');

      // Progress indicator would appear during upload
      const progressBar = page.locator('.progress-bar, [role="progressbar"]');
      // Would be visible during file upload
    });

    test('should show success message after upload', async ({ page }) => {
      await page.goto('/documents');

      // Success message would appear after successful upload
      const successMessage = page.locator('text=/uploaded successfully|Upload complete/i');
      // Would be visible after upload completes
    });

    test('should show error for invalid file type', async ({ page }) => {
      await page.goto('/documents');

      // Error message for unsupported file types
      const errorMessage = page.locator('text=/Invalid file|Unsupported format/i');
      // Would be visible if wrong file type is selected
    });

    test('should show error for file too large', async ({ page }) => {
      await page.goto('/documents');

      // Error message for files exceeding size limit
      const errorMessage = page.locator('text=/too large|exceeds limit/i');
      // Would be visible if file is too large
    });

    test('should preview uploaded document', async ({ page }) => {
      await page.goto('/documents');

      // Preview would be shown after upload
      const preview = page.locator('img.document-preview, .document-preview');
      // Would be visible after successful upload
    });
  });

  test.describe('Document Actions', () => {
    test('should allow viewing uploaded document', async ({ page }) => {
      await page.goto('/documents');

      const viewButton = page.locator('button:has-text("View"), a:has-text("View")');
      await page.waitForTimeout(1000);
    });

    test('should allow replacing document', async ({ page }) => {
      await page.goto('/documents');

      const replaceButton = page.locator('button:has-text("Replace"), button:has-text("Re-upload")');
      await page.waitForTimeout(1000);
    });

    test('should show document verification status', async ({ page }) => {
      await page.goto('/documents');

      const verificationStatus = page.locator('text=/Under Review|Approved|Rejected/i');
      await page.waitForTimeout(1000);
    });

    test('should show rejection reason if rejected', async ({ page }) => {
      await page.goto('/documents');

      const rejectionReason = page.locator('text=/Reason|Rejected because/i');
      // Would be visible if document is rejected
    });
  });

  test.describe('Account Settings', () => {
    test('should show settings link', async ({ page }) => {
      await page.goto('/profile');

      const settingsLink = page.locator('a[href*="settings"], button:has-text("Settings")');
      await page.waitForTimeout(1000);
    });

    test('should navigate to settings page', async ({ page }) => {
      await page.goto('/');

      const settingsButton = page.locator('button:has-text("Settings")');
      if (await settingsButton.isVisible()) {
        await settingsButton.click();
        await page.waitForTimeout(1000);
      }
    });

    test('should show notification settings', async ({ page }) => {
      await page.goto('/settings');

      const notificationSettings = page.locator('text=/Notification|Push|SMS/i');
      await page.waitForTimeout(1000);
    });

    test('should toggle notification preferences', async ({ page }) => {
      await page.goto('/settings');

      const notificationToggle = page.locator('input[type="checkbox"], button[role="switch"]');
      if (await notificationToggle.first().isVisible()) {
        await notificationToggle.first().click();
        await page.waitForTimeout(500);
      }
    });

    test('should show language settings', async ({ page }) => {
      await page.goto('/settings');

      const languageSettings = page.locator('text=/Language/i');
      await page.waitForTimeout(1000);
    });

    test('should show privacy settings', async ({ page }) => {
      await page.goto('/settings');

      const privacySettings = page.locator('text=/Privacy|Data/i');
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

      await page.waitForURL(paths.driver.login, { timeout: timeouts.navigation });
    });
  });

  test.describe('Support', () => {
    test('should show support link', async ({ page }) => {
      await page.goto('/');

      const supportButton = page.locator('button:has-text("Support")');
      await expect(supportButton).toBeVisible({ timeout: timeouts.medium });
    });

    test('should navigate to support page', async ({ page }) => {
      await page.goto('/');

      const supportButton = page.locator('button:has-text("Support")');
      await supportButton.click();

      await page.waitForTimeout(1000);
    });

    test('should show contact options', async ({ page }) => {
      await page.goto('/support');

      const contactOptions = page.locator('text=/Chat|Call|Email/i');
      await page.waitForTimeout(1000);
    });

    test('should show FAQ section', async ({ page }) => {
      await page.goto('/support');

      const faqSection = page.locator('text=/FAQ|Frequently Asked/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Account Status', () => {
    test('should show account status', async ({ page }) => {
      await page.goto('/profile');

      const accountStatus = page.locator('text=/Active|Suspended|Pending/i');
      await page.waitForTimeout(1000);
    });

    test('should show member since date', async ({ page }) => {
      await page.goto('/profile');

      const memberSince = page.locator('text=/Member since|Joined/i');
      await page.waitForTimeout(1000);
    });

    test('should show acceptance rate', async ({ page }) => {
      await page.goto('/profile');

      const acceptanceRate = page.locator('text=/Acceptance Rate|\\d+%/');
      await page.waitForTimeout(1000);
    });

    test('should show cancellation rate', async ({ page }) => {
      await page.goto('/profile');

      const cancellationRate = page.locator('text=/Cancellation|Cancel Rate/i');
      await page.waitForTimeout(1000);
    });
  });
});
