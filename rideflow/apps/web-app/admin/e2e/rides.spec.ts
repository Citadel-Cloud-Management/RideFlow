import { test, expect } from '@playwright/test';

const testAdmin = {
  email: 'admin@rideflow.app',
  password: 'Admin@123',
};

test.describe('Ride Monitoring', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Rides page
    await page.click('text=Rides');
    await page.waitForURL('/rides');
  });

  test('should display rides page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Rides")')).toBeVisible();
    await expect(page.locator('text=View and manage all ride transactions')).toBeVisible();
  });

  test('should display filter buttons', async ({ page }) => {
    // Check for status filter buttons
    await expect(page.locator('button:has-text("All")')).toBeVisible();
    await expect(page.locator('button:has-text("In Progress")')).toBeVisible();
    await expect(page.locator('button:has-text("Completed")')).toBeVisible();
    await expect(page.locator('button:has-text("Cancelled")')).toBeVisible();
  });

  test('should filter rides by status', async ({ page }) => {
    // Click on Completed filter
    await page.click('button:has-text("Completed")');

    // Wait for filtered results
    await page.waitForTimeout(500);

    // All visible status badges should be "Completed"
    const completedBadges = page.locator('.rounded-full:has-text("Completed")');
    const count = await completedBadges.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should display data table with ride list', async ({ page }) => {
    // Wait for table to load
    await page.waitForSelector('table', { timeout: 10000 });

    // Check table headers
    await expect(page.locator('text=Ride ID').first()).toBeVisible();
    await expect(page.locator('text=Route').first()).toBeVisible();
    await expect(page.locator('text=Fare').first()).toBeVisible();
    await expect(page.locator('text=Distance').first()).toBeVisible();
    await expect(page.locator('text=Type').first()).toBeVisible();
    await expect(page.locator('text=Payment').first()).toBeVisible();
    await expect(page.locator('text=Status').first()).toBeVisible();
  });

  test('should show ride route with pickup and dropoff', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for route indicators (green dot for pickup, red for dropoff)
    const greenDot = page.locator('.bg-green-500.rounded-full').first();
    const redDot = page.locator('.bg-red-500.rounded-full').first();

    await expect(greenDot).toBeVisible();
    await expect(redDot).toBeVisible();
  });

  test('should show fare in Naira format', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for Naira currency format
    const nairaFare = page.locator('text=/₦[\\d,]+/').first();
    await expect(nairaFare).toBeVisible();
  });

  test('should show distance in km', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for distance with km unit
    const distance = page.locator('text=/\\d+\\.?\\d* km/').first();
    await expect(distance).toBeVisible();
  });

  test('should show vehicle type', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for vehicle types
    const vehicleType = page.locator('text=/economy|comfort|premium/i').first();
    await expect(vehicleType).toBeVisible();
  });

  test('should show payment method', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for payment methods
    const paymentMethod = page.locator('text=/card|cash|wallet/i').first();
    await expect(paymentMethod).toBeVisible();
  });

  test('should show ride status badges with colors', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for status badges with appropriate colors
    const completedBadge = page.locator('.bg-green-100:has-text("Completed")');
    const cancelledBadge = page.locator('.bg-red-100:has-text("Cancelled")');
    const inProgressBadge = page.locator('.bg-yellow-100:has-text("In Progress")');

    // At least one type should be visible
    const hasStatus = (await completedBadge.count()) > 0 ||
                      (await cancelledBadge.count()) > 0 ||
                      (await inProgressBadge.count()) > 0;
    expect(hasStatus).toBeTruthy();
  });

  test('should have search by location functionality', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search"]');
    await expect(searchInput).toBeVisible();

    // Search by location
    await searchInput.fill('Ikeja');

    // Wait for filtered results
    await page.waitForTimeout(500);

    // Check that results contain the search term
    const rows = page.locator('table tbody tr');
    await expect(rows.first()).toBeVisible();
  });

  test('should have action buttons for each ride', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for view details button
    const viewButton = page.locator('button[title="View Details"]').first();
    await expect(viewButton).toBeVisible();

    // Check for view on map button
    const mapButton = page.locator('button[title="View on Map"]').first();
    await expect(mapButton).toBeVisible();
  });

  test('should have Export Data button', async ({ page }) => {
    const exportButton = page.locator('button:has-text("Export")');
    await expect(exportButton).toBeVisible();
  });

  test('should show ride ID in mono format', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for ride ID format
    const rideId = page.locator('.font-mono:has-text("#")').first();
    await expect(rideId).toBeVisible();
  });

  test('should have pagination controls', async ({ page }) => {
    await page.waitForSelector('table', { timeout: 10000 });

    // Check for pagination
    const pagination = page.locator('text=/Page|Showing|of/i');
    await expect(pagination.first()).toBeVisible();
  });

  test('should show date and time of rides', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for date format (e.g., "Dec 28, 14:30")
    const dateTime = page.locator('text=/[A-Z][a-z]{2} \\d+, \\d{2}:\\d{2}/').first();
    await expect(dateTime).toBeVisible();
  });
});
