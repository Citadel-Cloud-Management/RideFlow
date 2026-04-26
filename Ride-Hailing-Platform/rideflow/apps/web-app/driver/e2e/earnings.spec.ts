import { test, expect } from '@playwright/test';

const testDriver = {
  email: 'driver@test.com',
  password: 'Driver@123',
};

test.describe('Driver Earnings Page', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testDriver.email);
    await page.fill('input#password', testDriver.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });

    // Navigate to Earnings page
    await page.click('text=Earnings');
    await page.waitForURL('/earnings');
  });

  test('should display earnings page with correct heading', async ({ page }) => {
    await expect(page.locator('h1:has-text("Earnings")')).toBeVisible();
    await expect(page.locator('text=Track your income and transactions')).toBeVisible();
  });

  test('should have Withdraw button', async ({ page }) => {
    const withdrawButton = page.locator('button:has-text("Withdraw")');
    await expect(withdrawButton).toBeVisible();
  });

  test('should display date range selector', async ({ page }) => {
    await expect(page.locator('button:has-text("Today")')).toBeVisible();
    await expect(page.locator('button:has-text("This Week")')).toBeVisible();
    await expect(page.locator('button:has-text("This Month")')).toBeVisible();
    await expect(page.locator('button:has-text("All Time")')).toBeVisible();
  });

  test('should switch between date ranges', async ({ page }) => {
    // Click on This Month
    await page.click('button:has-text("This Month")');

    // Button should show active state
    const monthButton = page.locator('button:has-text("This Month")');
    await expect(monthButton).toHaveClass(/bg-green-600/);
  });

  test('should display earnings summary cards', async ({ page }) => {
    // Wait for data to load
    await page.waitForTimeout(1000);

    // Check for summary cards
    await expect(page.locator('text=Earnings').first()).toBeVisible();
    await expect(page.locator('text=Completed Trips')).toBeVisible();
    await expect(page.locator('text=Average per Trip')).toBeVisible();
    await expect(page.locator('text=Bonuses & Tips')).toBeVisible();
  });

  test('should display amounts in Naira format', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for Naira currency symbol
    const nairaAmount = page.locator('text=/NGN|₦/').first();
    await expect(nairaAmount).toBeVisible();
  });

  test('should display weekly earnings chart', async ({ page }) => {
    await expect(page.locator('text=Weekly Earnings')).toBeVisible();
    await expect(page.locator('text=Last 7 days')).toBeVisible();
  });

  test('should display earnings breakdown section', async ({ page }) => {
    await expect(page.locator('text=Earnings Breakdown')).toBeVisible();
    await expect(page.locator('text=Trip Earnings')).toBeVisible();
    await expect(page.locator('text=Bonuses')).toBeVisible();
    await expect(page.locator('text=Tips')).toBeVisible();
    await expect(page.locator('text=Total')).toBeVisible();
  });

  test('should display recent transactions', async ({ page }) => {
    await expect(page.locator('text=Recent Transactions')).toBeVisible();

    // Wait for transactions to load
    await page.waitForTimeout(1000);

    // Should show transaction items
    const transactions = page.locator('.divide-y > div');
    await expect(transactions.first()).toBeVisible();
  });

  test('should show transaction type badges', async ({ page }) => {
    await page.waitForTimeout(1000);

    // Check for transaction type badges
    const typeBadges = page.locator('.rounded-full:has-text("ride"), .rounded-full:has-text("bonus"), .rounded-full:has-text("tip")');
    await expect(typeBadges.first()).toBeVisible();
  });

  test('should open withdraw modal when clicking Withdraw button', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');

    // Modal should appear
    await expect(page.locator('text=Withdraw Earnings')).toBeVisible();
    await expect(page.locator('text=Available Balance')).toBeVisible();
  });

  test('should display quick select amounts in withdraw modal', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');

    // Quick select buttons
    await expect(page.locator('text=Quick Select')).toBeVisible();
    await expect(page.locator('button:has-text("N5,000")').or(page.locator('button:has-text("NGN 5,000")'))).toBeVisible();
  });

  test('should have amount input in withdraw modal', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');

    // Amount input
    const amountInput = page.locator('input[type="number"]');
    await expect(amountInput).toBeVisible();
    await expect(page.locator('text=Minimum withdrawal')).toBeVisible();
  });

  test('should show withdrawal info message', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');

    await expect(page.locator('text=Withdrawals are processed within 24 hours')).toBeVisible();
  });

  test('should close withdraw modal when clicking Cancel', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');
    await expect(page.locator('text=Withdraw Earnings')).toBeVisible();

    await page.click('button:has-text("Cancel")');
    await expect(page.locator('text=Withdraw Earnings')).not.toBeVisible();
  });

  test('should select quick amount in withdraw modal', async ({ page }) => {
    await page.click('button:has-text("Withdraw")');

    // Click on a quick amount
    const quickAmountButton = page.locator('button:has-text(/N.*5,000|N.*10,000/)').first();
    await quickAmountButton.click();

    // Amount input should be filled
    const amountInput = page.locator('input[type="number"]');
    await expect(amountInput).toHaveValue(/\d+/);
  });

  test('should show date range label', async ({ page }) => {
    // Calendar icon and date range display
    const calendarIcon = page.locator('svg').filter({ has: page.locator('path') }).first();
    await expect(calendarIcon).toBeVisible();
  });
});
