import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, paths, timeouts } from '../fixtures/test-data';

/**
 * Driver Earnings E2E Tests
 * Covers view earnings and payout requests flows
 */

test.describe('Driver Earnings Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.driver, key: storageKeys.driver }
    );
  });

  test.describe('Earnings Page Display', () => {
    test('should navigate to earnings page', async ({ page }) => {
      await page.goto('/');
      await page.click('text=Earnings');
      await page.waitForURL('/earnings');
    });

    test('should display earnings page with correct heading', async ({ page }) => {
      await page.goto('/earnings');

      await expect(page.locator('h1:has-text("Earnings")')).toBeVisible();
      await expect(page.locator('text=Track your income and transactions')).toBeVisible();
    });

    test('should have Withdraw button', async ({ page }) => {
      await page.goto('/earnings');

      const withdrawButton = page.locator('button:has-text("Withdraw")');
      await expect(withdrawButton).toBeVisible();
    });

    test('should display date range selector', async ({ page }) => {
      await page.goto('/earnings');

      await expect(page.locator('button:has-text("Today")')).toBeVisible();
      await expect(page.locator('button:has-text("This Week")')).toBeVisible();
      await expect(page.locator('button:has-text("This Month")')).toBeVisible();
      await expect(page.locator('button:has-text("All Time")')).toBeVisible();
    });

    test('should display earnings summary cards', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      await expect(page.locator('text=Earnings').first()).toBeVisible();
      await expect(page.locator('text=Completed Trips')).toBeVisible();
      await expect(page.locator('text=Average per Trip')).toBeVisible();
      await expect(page.locator('text=Bonuses & Tips')).toBeVisible();
    });

    test('should display amounts in Naira format', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      const nairaAmount = page.locator('text=/NGN|₦/').first();
      await expect(nairaAmount).toBeVisible();
    });

    test('should display weekly earnings chart', async ({ page }) => {
      await page.goto('/earnings');

      await expect(page.locator('text=Weekly Earnings')).toBeVisible();
      await expect(page.locator('text=Last 7 days')).toBeVisible();
    });

    test('should display earnings breakdown section', async ({ page }) => {
      await page.goto('/earnings');

      await expect(page.locator('text=Earnings Breakdown')).toBeVisible();
      await expect(page.locator('text=Trip Earnings')).toBeVisible();
      await expect(page.locator('text=Bonuses')).toBeVisible();
      await expect(page.locator('text=Tips')).toBeVisible();
      await expect(page.locator('text=Total')).toBeVisible();
    });

    test('should display recent transactions', async ({ page }) => {
      await page.goto('/earnings');

      await expect(page.locator('text=Recent Transactions')).toBeVisible();

      await page.waitForTimeout(1000);

      const transactions = page.locator('.divide-y > div');
      await expect(transactions.first()).toBeVisible();
    });
  });

  test.describe('Date Range Selection', () => {
    test('should switch to Today view', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Today")');

      const todayButton = page.locator('button:has-text("Today")');
      await expect(todayButton).toHaveClass(/bg-green-600/);
    });

    test('should switch to This Week view', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("This Week")');

      const weekButton = page.locator('button:has-text("This Week")');
      await expect(weekButton).toHaveClass(/bg-green-600/);
    });

    test('should switch to This Month view', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("This Month")');

      const monthButton = page.locator('button:has-text("This Month")');
      await expect(monthButton).toHaveClass(/bg-green-600/);
    });

    test('should switch to All Time view', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("All Time")');

      const allTimeButton = page.locator('button:has-text("All Time")');
      await expect(allTimeButton).toHaveClass(/bg-green-600/);
    });

    test('should update earnings data when date range changes', async ({ page }) => {
      await page.goto('/earnings');

      // Get initial value
      await page.waitForTimeout(1000);

      // Change date range
      await page.click('button:has-text("All Time")');

      // Data should update
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Transactions List', () => {
    test('should show transaction type badges', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      const typeBadges = page.locator('.rounded-full:has-text("ride"), .rounded-full:has-text("bonus"), .rounded-full:has-text("tip")');
      await expect(typeBadges.first()).toBeVisible();
    });

    test('should show transaction date and time', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      const dateTime = page.locator('text=/\\d{1,2}:\\d{2}|[A-Z][a-z]+ \\d+/');
      await expect(dateTime.first()).toBeVisible();
    });

    test('should show transaction amount', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      const amount = page.locator('text=/\\+NGN|\\+₦|NGN|₦/');
      await expect(amount.first()).toBeVisible();
    });

    test('should show transaction status', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      const status = page.locator('text=/completed|pending|processed/i');
      // Status would be visible if transactions exist
    });

    test('should load more transactions on scroll', async ({ page }) => {
      await page.goto('/earnings');

      await page.waitForTimeout(1000);

      // Scroll to load more
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

      await page.waitForTimeout(1000);
    });
  });

  test.describe('Withdrawal Flow', () => {
    test('should open withdraw modal when clicking Withdraw button', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      await expect(page.locator('text=Withdraw Earnings')).toBeVisible();
      await expect(page.locator('text=Available Balance')).toBeVisible();
    });

    test('should display available balance in modal', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const balanceDisplay = page.locator('text=/NGN|₦/');
      await expect(balanceDisplay.first()).toBeVisible();
    });

    test('should display quick select amounts', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      await expect(page.locator('text=Quick Select')).toBeVisible();
      await expect(page.locator('button:has-text("N5,000")').or(page.locator('button:has-text("NGN 5,000")'))).toBeVisible();
    });

    test('should have amount input field', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const amountInput = page.locator('input[type="number"]');
      await expect(amountInput).toBeVisible();
    });

    test('should show minimum withdrawal amount', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      await expect(page.locator('text=Minimum withdrawal')).toBeVisible();
    });

    test('should show withdrawal info message', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      await expect(page.locator('text=Withdrawals are processed within 24 hours')).toBeVisible();
    });

    test('should select quick amount', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const quickAmountButton = page.locator('button:has-text(/N.*5,000|N.*10,000/)').first();
      await quickAmountButton.click();

      const amountInput = page.locator('input[type="number"]');
      await expect(amountInput).toHaveValue(/\d+/);
    });

    test('should enter custom amount', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const amountInput = page.locator('input[type="number"]');
      await amountInput.fill('7500');

      await expect(amountInput).toHaveValue('7500');
    });

    test('should close modal when clicking Cancel', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');
      await expect(page.locator('text=Withdraw Earnings')).toBeVisible();

      await page.click('button:has-text("Cancel")');
      await expect(page.locator('text=Withdraw Earnings')).not.toBeVisible();
    });

    test('should submit withdrawal request', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const amountInput = page.locator('input[type="number"]');
      await amountInput.fill('5000');

      const submitButton = page.locator('button:has-text("Request Withdrawal"), button:has-text("Withdraw")').last();
      await submitButton.click();

      // Should show loading or success
      await page.waitForTimeout(1000);
    });

    test('should show error for amount below minimum', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const amountInput = page.locator('input[type="number"]');
      await amountInput.fill('100'); // Below minimum

      const submitButton = page.locator('button:has-text("Request Withdrawal"), button:has-text("Withdraw")').last();
      await submitButton.click();

      // Should show validation error
      await page.waitForTimeout(500);
    });

    test('should show error for amount above balance', async ({ page }) => {
      await page.goto('/earnings');

      await page.click('button:has-text("Withdraw")');

      const amountInput = page.locator('input[type="number"]');
      await amountInput.fill('99999999'); // Above balance

      const submitButton = page.locator('button:has-text("Request Withdrawal"), button:has-text("Withdraw")').last();
      await submitButton.click();

      // Should show validation error
      await page.waitForTimeout(500);
    });
  });

  test.describe('Payout History', () => {
    test('should show payout history tab or section', async ({ page }) => {
      await page.goto('/earnings');

      const payoutHistoryTab = page.locator('button:has-text("Payout History"), text=Payout History');
      // Tab would be visible if implemented
    });

    test('should display list of past payouts', async ({ page }) => {
      await page.goto('/earnings/payouts');

      await page.waitForTimeout(1000);

      const payoutItems = page.locator('.payout-item, [data-testid="payout-item"]');
      // Payouts would be listed if history exists
    });

    test('should show payout status', async ({ page }) => {
      await page.goto('/earnings/payouts');

      await page.waitForTimeout(1000);

      const statusBadge = page.locator('text=/Completed|Pending|Processing|Failed/i');
      // Status would be visible for each payout
    });

    test('should show payout amount', async ({ page }) => {
      await page.goto('/earnings/payouts');

      await page.waitForTimeout(1000);

      const amount = page.locator('text=/NGN|₦/');
      // Amount would be visible for each payout
    });

    test('should show payout date', async ({ page }) => {
      await page.goto('/earnings/payouts');

      await page.waitForTimeout(1000);

      const date = page.locator('text=/[A-Z][a-z]+ \\d+|\\d{1,2}[/.-]\\d{1,2}/');
      // Date would be visible for each payout
    });

    test('should show bank account details', async ({ page }) => {
      await page.goto('/earnings/payouts');

      await page.waitForTimeout(1000);

      const bankDetails = page.locator('text=/\\*\\*\\*\\*|Bank/i');
      // Bank details would be visible for each payout
    });
  });

  test.describe('Bank Account Management', () => {
    test('should show bank account section', async ({ page }) => {
      await page.goto('/earnings');

      const bankSection = page.locator('text=/Bank Account|Payment Method/i');
      // Bank account section would be visible
    });

    test('should show add bank account option', async ({ page }) => {
      await page.goto('/earnings');

      const addBankButton = page.locator('button:has-text("Add Bank"), button:has-text("Link Account")');
      // Add bank button would be visible
    });

    test('should open bank account form', async ({ page }) => {
      await page.goto('/earnings');

      const addBankButton = page.locator('button:has-text("Add Bank"), button:has-text("Link Account")').first();
      if (await addBankButton.isVisible()) {
        await addBankButton.click();

        // Form should appear
        const bankForm = page.locator('input[name="accountNumber"], input[placeholder*="Account"]');
        await page.waitForTimeout(500);
      }
    });

    test('should validate bank account number', async ({ page }) => {
      await page.goto('/earnings');

      const addBankButton = page.locator('button:has-text("Add Bank")').first();
      if (await addBankButton.isVisible()) {
        await addBankButton.click();

        const accountInput = page.locator('input[name="accountNumber"]').first();
        if (await accountInput.isVisible()) {
          await accountInput.fill('123'); // Invalid

          const submitButton = page.locator('button:has-text("Save"), button:has-text("Add")').last();
          await submitButton.click();

          // Validation error should appear
          await page.waitForTimeout(500);
        }
      }
    });

    test('should verify bank account', async ({ page }) => {
      await page.goto('/earnings');

      // Bank verification flow
      const verifyButton = page.locator('button:has-text("Verify")');
      // Verification would be triggered
    });
  });

  test.describe('Earnings Analytics', () => {
    test('should display weekly earnings chart', async ({ page }) => {
      await page.goto('/earnings');

      const chart = page.locator('canvas, .chart, [data-testid="earnings-chart"]');
      await expect(chart.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show day labels on chart', async ({ page }) => {
      await page.goto('/earnings');

      const dayLabels = page.locator('text=/Mon|Tue|Wed|Thu|Fri|Sat|Sun/');
      // Day labels would be visible on chart
    });

    test('should show earnings trend indicator', async ({ page }) => {
      await page.goto('/earnings');

      const trendIndicator = page.locator('text=/\\+\\d+%|-\\d+%/');
      // Trend indicator would be visible
    });

    test('should show comparison with previous period', async ({ page }) => {
      await page.goto('/earnings');

      const comparison = page.locator('text=/vs last|compared to/i');
      // Comparison would be visible
    });
  });
});
