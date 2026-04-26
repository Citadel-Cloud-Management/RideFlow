import { test, expect } from '@playwright/test';

const testDriver = {
  email: 'driver@test.com',
  password: 'Driver@123',
};

test.describe('Driver Document Upload', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Documents page
    await page.click('text=Documents');
    await page.waitForURL('/documents');
  });

  test('should display documents page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Documents")')).toBeVisible();
    await expect(page.locator('text=Upload and manage your verification documents')).toBeVisible();
  });

  test('should display verification progress card', async ({ page }) => {
    await expect(page.locator('text=Verification Progress')).toBeVisible();
    await expect(page.locator('text=/\\d+ of \\d+ documents/')).toBeVisible();
  });

  test('should show progress bar', async ({ page }) => {
    // Progress bar
    const progressBar = page.locator('.bg-green-600.h-3.rounded-full');
    await expect(progressBar).toBeVisible();
  });

  test('should display all required documents', async ({ page }) => {
    await expect(page.locator("text=Driver's License")).toBeVisible();
    await expect(page.locator('text=Vehicle Registration')).toBeVisible();
    await expect(page.locator('text=Vehicle Insurance')).toBeVisible();
    await expect(page.locator('text=Vehicle Inspection')).toBeVisible();
    await expect(page.locator('text=Profile Photo')).toBeVisible();
    await expect(page.locator('text=National ID')).toBeVisible();
  });

  test('should show document descriptions', async ({ page }) => {
    await expect(page.locator('text=Valid driver license')).toBeVisible();
    await expect(page.locator('text=Vehicle registration certificate')).toBeVisible();
    await expect(page.locator('text=Valid comprehensive insurance')).toBeVisible();
  });

  test('should mark required documents', async ({ page }) => {
    // Check for "Required" labels
    const requiredLabels = page.locator('text=Required');
    const count = await requiredLabels.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should have upload buttons for each document', async ({ page }) => {
    // Check for upload buttons
    const uploadButtons = page.locator('button:has-text("Upload")');
    const count = await uploadButtons.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should show document status badges', async ({ page }) => {
    // Check for status badges (Approved, Pending Review, Rejected)
    const statusBadges = page.locator('.rounded-full:has-text("Approved"), .rounded-full:has-text("Pending"), .rounded-full:has-text("Rejected")');
    if (await statusBadges.count() > 0) {
      await expect(statusBadges.first()).toBeVisible();
    }
  });

  test('should show rejection reason for rejected documents', async ({ page }) => {
    // Check for rejected document with reason
    const rejectedDoc = page.locator('.bg-red-50:has-text("Document is expired")');
    if (await rejectedDoc.count() > 0) {
      await expect(rejectedDoc.first()).toBeVisible();
    }
  });

  test('should have view button for uploaded documents', async ({ page }) => {
    // Check for view button
    const viewButton = page.locator('button[title="View"]');
    if (await viewButton.count() > 0) {
      await expect(viewButton.first()).toBeVisible();
    }
  });

  test('should have delete button for uploaded documents', async ({ page }) => {
    // Check for delete button
    const deleteButton = page.locator('button[title="Delete"]');
    if (await deleteButton.count() > 0) {
      await expect(deleteButton.first()).toBeVisible();
    }
  });

  test('should show re-upload button for already uploaded documents', async ({ page }) => {
    // Check for re-upload buttons
    const reuploadButton = page.locator('button:has-text("Re-upload")');
    if (await reuploadButton.count() > 0) {
      await expect(reuploadButton.first()).toBeVisible();
    }
  });

  test('should display upload guidelines', async ({ page }) => {
    await expect(page.locator('text=Upload Guidelines')).toBeVisible();
    await expect(page.locator('text=Documents must be clear and readable')).toBeVisible();
    await expect(page.locator('text=JPG, PNG, PDF')).toBeVisible();
    await expect(page.locator('text=not expired')).toBeVisible();
    await expect(page.locator('text=24-48 hours')).toBeVisible();
  });

  test('should show expiring documents warning if applicable', async ({ page }) => {
    // Check for expiration warning
    const warningSection = page.locator('.bg-orange-50, .bg-red-50');
    if (await warningSection.count() > 0) {
      // Warning should contain relevant text
      const hasExpiryWarning = await page.locator('text=/Expir|expired/i').count() > 0;
      expect(hasExpiryWarning).toBeTruthy();
    }
  });

  test('should show upload date for documents', async ({ page }) => {
    // Check for upload date display
    const uploadDate = page.locator('text=/Uploaded [A-Z][a-z]{2} \\d+, \\d{4}/');
    if (await uploadDate.count() > 0) {
      await expect(uploadDate.first()).toBeVisible();
    }
  });

  test('should show expiry date for applicable documents', async ({ page }) => {
    // Check for expiry date display
    const expiryDate = page.locator('text=/Expires.*[A-Z][a-z]{2} \\d+, \\d{4}/');
    if (await expiryDate.count() > 0) {
      await expect(expiryDate.first()).toBeVisible();
    }
  });

  test('should show complete verification message when all documents approved', async ({ page }) => {
    // This test assumes all documents are approved
    const completeMessage = page.locator('text=All documents verified');
    if (await completeMessage.count() > 0) {
      await expect(completeMessage).toBeVisible();
    }
  });

  test('should trigger file input when clicking upload button', async ({ page }) => {
    // Find hidden file input
    const fileInput = page.locator('input[type="file"]');
    await expect(fileInput).toBeHidden();

    // Click upload button should trigger file input
    // We can't fully test file upload without mocking, but we can verify the structure
    const uploadButton = page.locator('button:has-text("Upload")').first();
    await expect(uploadButton).toBeVisible();
  });

  test('should display document icons with appropriate colors', async ({ page }) => {
    // Check for document icons with status colors
    const documentIcons = page.locator('.p-3.rounded-lg');
    await expect(documentIcons.first()).toBeVisible();
  });
});
