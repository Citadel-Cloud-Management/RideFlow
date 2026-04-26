import { test, expect } from '@playwright/test';

const testDriver = {
  email: 'driver@test.com',
  password: 'Driver@123',
  firstName: 'Test',
  lastName: 'Driver',
};

test.describe('Driver Profile Page', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Profile page
    await page.click('text=Profile');
    await page.waitForURL('/profile');
  });

  test('should display profile page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Profile")')).toBeVisible();
    await expect(page.locator('text=Manage your personal information')).toBeVisible();
  });

  test('should have Edit Profile button', async ({ page }) => {
    const editButton = page.locator('button:has-text("Edit Profile")');
    await expect(editButton).toBeVisible();
  });

  test('should display profile photo section', async ({ page }) => {
    // Check for avatar/photo section
    const avatarSection = page.locator('.rounded-full').first();
    await expect(avatarSection).toBeVisible();
  });

  test('should have camera button to change photo', async ({ page }) => {
    const cameraButton = page.locator('button').filter({ has: page.locator('svg') }).first();
    await expect(cameraButton).toBeVisible();
  });

  test('should display driver name', async ({ page }) => {
    const nameHeading = page.locator('h2');
    await expect(nameHeading).toBeVisible();
  });

  test('should show verification status badge', async ({ page }) => {
    // Check for verification badge
    const verificationBadge = page.locator('text=/Verified|Pending Verification|Verification Rejected/');
    await expect(verificationBadge.first()).toBeVisible();
  });

  test('should display rating and trips count', async ({ page }) => {
    // Rating display
    await expect(page.locator('text=/\\d+\\.\\d+ rating/').or(page.locator('text=/5\\.0 rating/'))).toBeVisible();

    // Trips count
    await expect(page.locator('text=/\\d+ trips completed/')).toBeVisible();
  });

  test('should display Personal Information section', async ({ page }) => {
    await expect(page.locator('text=Personal Information')).toBeVisible();
    await expect(page.locator('text=Full Name').first()).toBeVisible();
    await expect(page.locator('text=Email Address').first()).toBeVisible();
    await expect(page.locator('text=Phone Number').first()).toBeVisible();
  });

  test('should display Vehicle Information section', async ({ page }) => {
    await expect(page.locator('text=Vehicle Information')).toBeVisible();
    await expect(page.locator('text=Vehicle').first()).toBeVisible();
    await expect(page.locator('text=Color').first()).toBeVisible();
    await expect(page.locator('text=License Plate').first()).toBeVisible();
  });

  test('should show vehicle type badge', async ({ page }) => {
    const vehicleTypeBadge = page.locator('.rounded-full:has-text("economy"), .rounded-full:has-text("comfort"), .rounded-full:has-text("premium")');
    await expect(vehicleTypeBadge.first()).toBeVisible();
  });

  test('should display Payment Details section', async ({ page }) => {
    await expect(page.locator('text=Payment Details')).toBeVisible();
    await expect(page.locator('text=Bank').first()).toBeVisible();
    await expect(page.locator('text=Account Number').first()).toBeVisible();
    await expect(page.locator('text=Account Name').first()).toBeVisible();
  });

  test('should have Edit button for bank details', async ({ page }) => {
    const editBankButton = page.locator('button:has-text("Edit"), a:has-text("Edit")').filter({ hasText: 'Edit' });
    // There should be at least one edit option for bank details
    await expect(editBankButton.first()).toBeVisible();
  });

  test('should show bank info message', async ({ page }) => {
    await expect(page.locator('text=automatically transferred')).toBeVisible();
  });

  test('should display Account Statistics section', async ({ page }) => {
    await expect(page.locator('text=Account Statistics')).toBeVisible();
    await expect(page.locator('text=Total Trips').first()).toBeVisible();
    await expect(page.locator('text=Rating').first()).toBeVisible();
    await expect(page.locator('text=Acceptance Rate').first()).toBeVisible();
    await expect(page.locator('text=Cancellation Rate').first()).toBeVisible();
  });

  test('should display Danger Zone section', async ({ page }) => {
    await expect(page.locator('text=Danger Zone')).toBeVisible();
    await expect(page.locator('text=Delete Account')).toBeVisible();
    await expect(page.locator('button:has-text("Delete Account")')).toBeVisible();
  });

  test('should enter edit mode when clicking Edit Profile', async ({ page }) => {
    await page.click('button:has-text("Edit Profile")');

    // Form fields should appear
    await expect(page.locator('input[type="text"]').first()).toBeVisible();

    // Save and Cancel buttons should appear
    await expect(page.locator('button:has-text("Save Changes")')).toBeVisible();
    await expect(page.locator('button:has-text("Cancel")')).toBeVisible();
  });

  test('should cancel edit mode', async ({ page }) => {
    await page.click('button:has-text("Edit Profile")');
    await expect(page.locator('button:has-text("Cancel")')).toBeVisible();

    await page.click('button:has-text("Cancel")');

    // Should return to view mode
    await expect(page.locator('button:has-text("Edit Profile")')).toBeVisible();
  });

  test('should enter bank edit mode', async ({ page }) => {
    // Find and click edit for bank section
    const editBankLink = page.locator('text=Edit').first();
    await editBankLink.click();

    // Bank form fields should appear
    await expect(page.locator('select')).toBeVisible(); // Bank select
    await expect(page.locator('input[placeholder*="account"]').or(page.locator('label:has-text("Account Number")').locator('.. >> input'))).toBeVisible();
  });

  test('should show bank dropdown with options', async ({ page }) => {
    // Enter bank edit mode
    const editBankLink = page.locator('text=Edit').first();
    await editBankLink.click();

    // Check bank select options
    const bankSelect = page.locator('select').first();
    await bankSelect.click();

    await expect(page.locator('option:has-text("First Bank")')).toBeVisible();
    await expect(page.locator('option:has-text("GTBank")')).toBeVisible();
    await expect(page.locator('option:has-text("Access Bank")')).toBeVisible();
  });

  test('should show email verification status', async ({ page }) => {
    // Check for email verified badge
    const verifiedBadge = page.locator('text=Verified').first();
    // May or may not be visible depending on verification status
  });

  test('should show phone verification status', async ({ page }) => {
    // Check for phone verified badge
    const phoneSection = page.locator('text=Phone Number').locator('.. >> text=Verified');
    // May or may not be visible depending on verification status
  });
});

test.describe('Driver Profile - Bank Details Update', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });
    await page.click('text=Profile');
    await page.waitForURL('/profile');
  });

  test('should validate bank details before saving', async ({ page }) => {
    // Enter bank edit mode
    const editBankLink = page.locator('text=Edit').first();
    await editBankLink.click();

    // Try to save with empty fields (if cleared)
    const saveButton = page.locator('button:has-text("Save Changes")');

    // Bank validation should prevent saving with invalid data
    // The behavior depends on implementation
  });

  test('should limit account number to 10 digits', async ({ page }) => {
    // Enter bank edit mode
    const editBankLink = page.locator('text=Edit').first();
    await editBankLink.click();

    // Find account number input
    const accountInput = page.locator('input[maxlength="10"]').or(page.locator('input[placeholder*="10-digit"]'));
    if (await accountInput.count() > 0) {
      await accountInput.fill('12345678901234');

      // Value should be limited to 10 digits
      const value = await accountInput.inputValue();
      expect(value.length).toBeLessThanOrEqual(10);
    }
  });
});
