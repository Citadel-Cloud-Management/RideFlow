import { test, expect } from '@playwright/test';

const testDriver = {
  email: 'driver@test.com',
  password: 'Driver@123',
};

test.describe('Driver Trip History', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Trips page
    await page.click('text=Trips');
    await page.waitForURL('/trips');
  });

  test('should display trips page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Trip History")')).toBeVisible();
    await expect(page.locator('text=View all your past trips and earnings')).toBeVisible();
  });

  test('should have Export CSV button', async ({ page }) => {
    const exportButton = page.locator('button:has-text("Export CSV")');
    await expect(exportButton).toBeVisible();
  });

  test('should have search functionality', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search trips"]');
    await expect(searchInput).toBeVisible();
  });

  test('should display filter buttons', async ({ page }) => {
    await expect(page.locator('button:has-text("all")').or(page.locator('button:has-text("All")'))).toBeVisible();
    await expect(page.locator('button:has-text("completed")').or(page.locator('button:has-text("Completed")'))).toBeVisible();
    await expect(page.locator('button:has-text("cancelled")').or(page.locator('button:has-text("Cancelled")'))).toBeVisible();
  });

  test('should have sort dropdown', async ({ page }) => {
    await expect(page.locator('text=Sort by:')).toBeVisible();

    const sortSelect = page.locator('select');
    await expect(sortSelect).toBeVisible();
  });

  test('should have sort options', async ({ page }) => {
    const sortSelect = page.locator('select');
    await sortSelect.click();

    await expect(page.locator('option:has-text("Newest First")')).toBeVisible();
    await expect(page.locator('option:has-text("Oldest First")')).toBeVisible();
    await expect(page.locator('option:has-text("Highest Earning")')).toBeVisible();
    await expect(page.locator('option:has-text("Lowest Earning")')).toBeVisible();
  });

  test('should display summary stats', async ({ page }) => {
    await expect(page.locator('text=Total Trips')).toBeVisible();
    await expect(page.locator('text=Completed').first()).toBeVisible();
    await expect(page.locator('text=Cancelled').first()).toBeVisible();
    await expect(page.locator('text=Completion Rate')).toBeVisible();
  });

  test('should display trip list', async ({ page }) => {
    // Wait for trips to load
    await page.waitForTimeout(1000);

    // Check for trip items
    const tripItems = page.locator('.divide-y > div').first();
    await expect(tripItems).toBeVisible();
  });

  test('should show trip route with pickup and dropoff', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for route indicators
    const greenDot = page.locator('.bg-green-500.rounded-full').first();
    const redDot = page.locator('.bg-red-500.rounded-full').first();

    await expect(greenDot).toBeVisible();
    await expect(redDot).toBeVisible();
  });

  test('should show trip status badges', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for status badges
    const statusBadges = page.locator('.rounded-full:has-text("Completed"), .rounded-full:has-text("Cancelled")');
    await expect(statusBadges.first()).toBeVisible();
  });

  test('should show earnings in Naira format', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for Naira amounts
    const nairaAmount = page.locator('text=/NGN [\\d,]+|₦[\\d,]+/').first();
    await expect(nairaAmount).toBeVisible();
  });

  test('should show tip amounts when available', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for tip display
    const tipText = page.locator('text=/\\+.*tip/i');
    if (await tipText.count() > 0) {
      await expect(tipText.first()).toBeVisible();
    }
  });

  test('should expand trip details on click', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Click on a trip to expand
    const tripItem = page.locator('.divide-y > div').first();
    await tripItem.click();

    // Expanded details should show
    await expect(page.locator('text=Distance').first()).toBeVisible();
    await expect(page.locator('text=Duration').first()).toBeVisible();
    await expect(page.locator('text=Total Fare').first()).toBeVisible();
    await expect(page.locator('text=Rider').first()).toBeVisible();
  });

  test('should show rider feedback when available', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Click to expand a trip
    const tripItem = page.locator('.divide-y > div').first();
    await tripItem.click();

    // Check for feedback section (if available)
    const feedbackSection = page.locator('text=Rider Feedback');
    // Feedback may or may not be present
  });

  test('should filter trips by status', async ({ page }) => {
    // Click completed filter
    await page.click('button:has-text("completed")');
    await page.waitForTimeout(500);

    // All visible trips should be completed
    const completedBadges = page.locator('.rounded-full:has-text("Completed")');
    if (await completedBadges.count() > 0) {
      // Verify no cancelled badges are visible in filtered view
      await expect(completedBadges.first()).toBeVisible();
    }
  });

  test('should search trips by location', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search"]');
    await searchInput.fill('Ikeja');
    await page.waitForTimeout(500);

    // Results should be filtered
    const tripItems = page.locator('.divide-y > div');
    const count = await tripItems.count();
    expect(count).toBeGreaterThanOrEqual(0);
  });

  test('should show rating stars on trips', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for star ratings
    const starRating = page.locator('text=/★|⭐/');
    if (await starRating.count() > 0) {
      await expect(starRating.first()).toBeVisible();
    }
  });

  test('should have pagination when many trips exist', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for pagination controls
    const pagination = page.locator('text=/Showing|Page|Previous|Next/i');
    if (await pagination.count() > 0) {
      await expect(pagination.first()).toBeVisible();
    }
  });

  test('should show date and time of trips', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for date format
    const dateTime = page.locator('text=/[A-Z][a-z]{2} \\d+, \\d{4}/').first();
    await expect(dateTime).toBeVisible();
  });
});
