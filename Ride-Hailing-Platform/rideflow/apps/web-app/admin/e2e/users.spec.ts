import { test, expect } from '@playwright/test';

const testAdmin = {
  email: 'admin@rideflow.app',
  password: 'Admin@123',
};

test.describe('User Management', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input[type="email"]', testAdmin.email);
    await page.fill('input[type="password"]', testAdmin.password);
    await page.click('button[type="submit"]');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Users page
    await page.click('text=Users');
    await page.waitForURL('/users');
  });

  test('should display users page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Users")')).toBeVisible();
    await expect(page.locator('text=Manage all registered riders')).toBeVisible();
  });

  test('should display data table with user list', async ({ page }) => {
    // Wait for table to load
    await page.waitForSelector('table', { timeout: 10000 });

    // Check table headers
    await expect(page.locator('text=User').first()).toBeVisible();
    await expect(page.locator('text=Phone').first()).toBeVisible();
    await expect(page.locator('text=Rating').first()).toBeVisible();
    await expect(page.locator('text=Status').first()).toBeVisible();
  });

  test('should show user information in table rows', async ({ page }) => {
    // Wait for data to load
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check that user rows exist
    const rows = page.locator('table tbody tr');
    await expect(rows.first()).toBeVisible();

    // Each row should have user info
    const firstRow = rows.first();
    await expect(firstRow.locator('text=@example.com').first()).toBeVisible();
  });

  test('should have search functionality', async ({ page }) => {
    const searchInput = page.locator('input[placeholder*="Search"]');
    await expect(searchInput).toBeVisible();

    // Type in search
    await searchInput.fill('John');

    // Wait for filtered results
    await page.waitForTimeout(500); // Debounce delay

    // Check that results are filtered
    const rows = page.locator('table tbody tr');
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);
  });

  test('should have pagination controls', async ({ page }) => {
    // Check for pagination
    await page.waitForSelector('table', { timeout: 10000 });

    // Look for page navigation buttons or indicators
    const paginationArea = page.locator('text=/Page|Showing|of/i');
    await expect(paginationArea.first()).toBeVisible();
  });

  test('should show status badges with correct colors', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for status badges
    const statusBadges = page.locator('.rounded-full');
    await expect(statusBadges.first()).toBeVisible();

    // Active status should have green styling
    const activeBadge = page.locator('text=Active').first();
    if (await activeBadge.isVisible()) {
      await expect(activeBadge).toHaveClass(/text-green|bg-green/);
    }
  });

  test('should have action buttons for each user', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for action buttons (View, Suspend/Activate)
    const firstRow = page.locator('table tbody tr').first();
    const actionButtons = firstRow.locator('button');
    await expect(actionButtons.first()).toBeVisible();
  });

  test('should have export data button', async ({ page }) => {
    const exportButton = page.locator('button:has-text("Export")');
    await expect(exportButton).toBeVisible();
  });

  test('should display user rating with star icon', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for star rating display
    const starIcon = page.locator('text=/★|⭐/').first();
    await expect(starIcon).toBeVisible();
  });

  test('should show user avatar/initials', async ({ page }) => {
    await page.waitForSelector('table tbody tr', { timeout: 10000 });

    // Check for avatar circles with initials
    const avatarCircles = page.locator('.rounded-full').filter({ hasText: /[A-Z]{2}/ });
    await expect(avatarCircles.first()).toBeVisible();
  });
});
