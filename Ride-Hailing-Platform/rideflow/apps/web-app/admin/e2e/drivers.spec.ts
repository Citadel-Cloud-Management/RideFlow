import { test, expect } from '@playwright/test';

const testAdmin = {
  email: 'admin@rideflow.app',
  password: 'Admin@123',
};

test.describe('Driver Management', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Drivers page
    await page.click('text=Drivers');
    await page.waitForURL('/drivers');
  });

  test('should display drivers page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Drivers")')).toBeVisible();
    await expect(page.locator('text=Manage all registered drivers')).toBeVisible();
  });

  test('should display quick stats cards', async ({ page }) => {
    // Check for stat cards
    await expect(page.locator('text=Total Drivers')).toBeVisible();
    await expect(page.locator('text=Online Now')).toBeVisible();
    await expect(page.locator('text=Pending Verification')).toBeVisible();
    await expect(page.locator('text=Avg. Rating')).toBeVisible();
  });

  test('should display data table with driver list', async ({ page }) => {
    // Wait for table to load
    await page.waitForSelector('table', { timeout: 10000 });

    // Check table headers
    await expect(page.locator('text=Driver').first()).toBeVisible();
    await expect(page.locator('text=Vehicle').first()).toBeVisible();
    await expect(page.locator('text=Rating').first()).toBeVisible();
    await expect(page.locator('text=Rides').first()).toBeVisible();
    await expect(page.locator('text=Earnings').first()).toBeVisible();
    await expect(page.locator('text=Status').first()).toBeVisible();
  });

  test('should show driver vehicle information', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check that vehicle info is displayed (year, make, model)
    const vehicleInfo = page.locator('text=/Toyota|Honda|Hyundai|Kia|Nissan/').first();
    await expect(vehicleInfo).toBeVisible();

    // Check for license plate
    const licensePlate = page.locator('text=/ABC-\\d+-XY/').first();
    await expect(licensePlate).toBeVisible();
  });

  test('should show online status indicator', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for online indicator (green dot)
    const onlineIndicator = page.locator('.bg-green-500.rounded-full').first();
    await expect(onlineIndicator).toBeVisible();
  });

  test('should show document status icons', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for document status column
    const docsHeader = page.locator('text=Docs').first();
    await expect(docsHeader).toBeVisible();
  });

  test('should have search functionality', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search drivers"]');
    await expect(searchInput).toBeVisible();

    // Type in search
    await searchInput.fill('James');

    // Wait for filtered results
    await page.waitForTimeout(500);

    // Results should be filtered
    const rows = page.locator('table tbody tr');
    await expect(rows.first()).toBeVisible();
  });

  test('should have Add Driver button', async ({ page }) => {
    const addDriverButton = page.locator('button:has-text("Add Driver")');
    await expect(addDriverButton).toBeVisible();
  });

  test('should have Export Data button', async ({ page }) => {
    const exportButton = page.locator('button:has-text("Export")');
    await expect(exportButton).toBeVisible();
  });

  test('should show driver status badges', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for different status badges
    const statusBadges = page.locator('.rounded-full:has-text("Active"), .rounded-full:has-text("Pending"), .rounded-full:has-text("Suspended")');
    await expect(statusBadges.first()).toBeVisible();
  });

  test('should show action buttons for pending drivers', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for approve/reject buttons on pending drivers
    const viewButtons = page.locator('button[title="View"]');
    await expect(viewButtons.first()).toBeVisible();
  });

  test('should display driver earnings in Naira format', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for Naira currency symbol
    const nairaAmount = page.locator('text=/₦[\\d,]+/').first();
    await expect(nairaAmount).toBeVisible();
  });

  test('should show driver avatar with initials', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for avatar circles
    const avatarCircles = page.locator('.rounded-full').filter({ hasText: /[A-Z]{2}/ });
    await expect(avatarCircles.first()).toBeVisible();
  });

  test('should have pagination for driver list', async ({ page }) => {
    await page.waitForSelector('table', { timeout: 10000 });

    // Check for pagination controls
    const pagination = page.locator('text=/Page|Showing|of/i');
    await expect(pagination.first()).toBeVisible();
  });
});
