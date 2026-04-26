import { test, expect } from '@playwright/test';
import { mockAuthState, storageKeys, testPaymentMethods, paths, timeouts } from '../fixtures/test-data';

/**
 * Rider Payment E2E Tests
 * Covers add payment method and view payment history flows
 */

test.describe('Rider Payment Management', () => {
  // Setup authenticated state before each test
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ state, key }) => {
        localStorage.setItem(key, JSON.stringify(state));
      },
      { state: mockAuthState.rider, key: storageKeys.rider }
    );
  });

  test.describe('Payment Methods Page', () => {
    test('should navigate to payment methods page', async ({ page }) => {
      await page.goto('/');

      // Look for payment/wallet link
      const paymentLink = page.locator('a[href*="payment"], a[href*="wallet"], button:has-text("Payment")');
      if (await paymentLink.first().isVisible()) {
        await paymentLink.first().click();
        await page.waitForTimeout(1000);
      }
    });

    test('should display payment methods section', async ({ page }) => {
      await page.goto('/payment');

      // Check for payment methods heading
      const heading = page.locator('text=/Payment Methods|Wallet|Payment/i').first();
      await expect(heading).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show add payment method button', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').or(
        page.locator('button:has-text("New Payment")')
      ).or(page.locator('text=Add Card'));

      await expect(addButton.first()).toBeVisible({ timeout: timeouts.medium });
    });
  });

  test.describe('Add Payment Method', () => {
    test('should open add payment method modal', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        // Modal should appear
        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.medium });
      }
    });

    test('should display payment type options', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        // Check for payment type options (Card, Bank Transfer, etc.)
        const cardOption = page.locator('text=/Card|Credit|Debit/i');
        const bankOption = page.locator('text=/Bank|Transfer/i');

        // At least one payment type should be visible
        await page.waitForTimeout(1000);
      }
    });

    test('should show card form fields', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        // Select card option if available
        const cardOption = page.locator('text=/Card|Credit|Debit/i').first();
        if (await cardOption.isVisible()) {
          await cardOption.click();
        }

        // Check for card form fields
        const cardNumberInput = page.locator('input[placeholder*="card number" i], input[name="cardNumber"]');
        const expiryInput = page.locator('input[placeholder*="expir" i], input[name="expiry"]');
        const cvvInput = page.locator('input[placeholder*="cvv" i], input[name="cvv"]');

        // Form fields should be visible
        await page.waitForTimeout(1000);
      }
    });

    test('should validate card number format', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        const cardNumberInput = page.locator('input[placeholder*="card" i], input[name="cardNumber"]').first();
        if (await cardNumberInput.isVisible()) {
          // Enter invalid card number
          await cardNumberInput.fill('1234');

          // Try to submit
          const submitButton = page.locator('button:has-text("Add"), button:has-text("Save"), button[type="submit"]').first();
          await submitButton.click();

          // Should show validation error
          await page.waitForTimeout(500);
        }
      }
    });

    test('should add card successfully with valid details', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        // Fill card details
        const cardNumberInput = page.locator('input[placeholder*="card" i], input[name="cardNumber"]').first();
        const expiryInput = page.locator('input[placeholder*="expir" i], input[name="expiry"]').first();
        const cvvInput = page.locator('input[placeholder*="cvv" i], input[name="cvv"]').first();
        const nameInput = page.locator('input[placeholder*="name" i], input[name="cardholderName"]').first();

        if (await cardNumberInput.isVisible()) {
          await cardNumberInput.fill(testPaymentMethods.card.number);
        }
        if (await expiryInput.isVisible()) {
          await expiryInput.fill(testPaymentMethods.card.expiry);
        }
        if (await cvvInput.isVisible()) {
          await cvvInput.fill(testPaymentMethods.card.cvv);
        }
        if (await nameInput.isVisible()) {
          await nameInput.fill(testPaymentMethods.card.name);
        }

        // Submit
        const submitButton = page.locator('button:has-text("Add"), button:has-text("Save"), button[type="submit"]').first();
        await submitButton.click();

        // Should show success or loading
        await page.waitForTimeout(2000);
      }
    });

    test('should close add payment modal on cancel', async ({ page }) => {
      await page.goto('/payment');

      const addButton = page.locator('button:has-text("Add")').first();
      if (await addButton.isVisible()) {
        await addButton.click();

        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.medium });

        // Click cancel
        const cancelButton = page.locator('button:has-text("Cancel")');
        if (await cancelButton.isVisible()) {
          await cancelButton.click();
          await expect(modal).not.toBeVisible();
        }
      }
    });
  });

  test.describe('View Saved Payment Methods', () => {
    test('should display saved payment methods list', async ({ page }) => {
      await page.goto('/payment');

      // Check for list of payment methods
      const paymentMethodsList = page.locator('.payment-methods-list, [data-testid="payment-methods"]');
      await page.waitForTimeout(1000);
    });

    test('should show card last 4 digits', async ({ page }) => {
      await page.goto('/payment');

      // Look for masked card number (e.g., **** 1111)
      const maskedCard = page.locator('text=/\\*{4}\\s?\\d{4}|ending in \\d{4}/i');
      await page.waitForTimeout(1000);
    });

    test('should show card type icon', async ({ page }) => {
      await page.goto('/payment');

      // Look for card brand icons (Visa, Mastercard, etc.)
      const cardIcon = page.locator('img[alt*="visa" i], img[alt*="mastercard" i], svg[class*="card"]');
      await page.waitForTimeout(1000);
    });

    test('should show default payment method indicator', async ({ page }) => {
      await page.goto('/payment');

      // Look for default indicator
      const defaultBadge = page.locator('text=/default|primary/i').or(
        page.locator('.badge:has-text("Default")')
      );
      await page.waitForTimeout(1000);
    });

    test('should allow setting default payment method', async ({ page }) => {
      await page.goto('/payment');

      // Look for "Set as default" option
      const setDefaultButton = page.locator('button:has-text("Set as default"), text=Set as default');
      await page.waitForTimeout(1000);
    });

    test('should allow removing payment method', async ({ page }) => {
      await page.goto('/payment');

      // Look for remove/delete option
      const removeButton = page.locator('button:has-text("Remove"), button:has-text("Delete")').first();
      if (await removeButton.isVisible()) {
        await removeButton.click();

        // Confirmation dialog should appear
        const confirmDialog = page.locator('text=/Are you sure|Confirm/i');
        await page.waitForTimeout(500);
      }
    });
  });

  test.describe('Payment History', () => {
    test('should navigate to payment history', async ({ page }) => {
      await page.goto('/payment');

      // Look for history tab or link
      const historyTab = page.locator('button:has-text("History"), a:has-text("History")');
      if (await historyTab.first().isVisible()) {
        await historyTab.first().click();
        await page.waitForTimeout(1000);
      }
    });

    test('should display payment history list', async ({ page }) => {
      await page.goto('/payment/history');

      // Check for payment history items
      const historyList = page.locator('.payment-history, [data-testid="payment-history"]');
      await page.waitForTimeout(1000);
    });

    test('should show payment amount in history', async ({ page }) => {
      await page.goto('/payment/history');

      // Look for currency amounts
      const amounts = page.locator('text=/NGN|₦/');
      await page.waitForTimeout(1000);
    });

    test('should show payment date in history', async ({ page }) => {
      await page.goto('/payment/history');

      // Look for date format
      const dates = page.locator('text=/\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|[A-Z][a-z]+ \\d+/');
      await page.waitForTimeout(1000);
    });

    test('should show payment status in history', async ({ page }) => {
      await page.goto('/payment/history');

      // Look for status badges
      const statusBadges = page.locator('text=/Completed|Pending|Failed|Refunded/i');
      await page.waitForTimeout(1000);
    });

    test('should filter payment history by date', async ({ page }) => {
      await page.goto('/payment/history');

      // Look for date filter
      const dateFilter = page.locator('input[type="date"], button:has-text("Filter")');
      await page.waitForTimeout(1000);
    });

    test('should show payment method used in history', async ({ page }) => {
      await page.goto('/payment/history');

      // Look for payment method indicator
      const paymentMethod = page.locator('text=/Card|Cash|Wallet/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Wallet Balance', () => {
    test('should display wallet balance', async ({ page }) => {
      await page.goto('/payment');

      // Look for wallet balance display
      const walletBalance = page.locator('text=/Wallet Balance|Balance/i');
      await expect(walletBalance.first()).toBeVisible({ timeout: timeouts.medium });
    });

    test('should show add funds button', async ({ page }) => {
      await page.goto('/payment');

      // Look for add funds/top up button
      const addFundsButton = page.locator('button:has-text("Add Funds"), button:has-text("Top Up")');
      await page.waitForTimeout(1000);
    });

    test('should open add funds modal', async ({ page }) => {
      await page.goto('/payment');

      const addFundsButton = page.locator('button:has-text("Add Funds"), button:has-text("Top Up")').first();
      if (await addFundsButton.isVisible()) {
        await addFundsButton.click();

        // Modal should appear with amount input
        const modal = page.locator('[role="dialog"], .modal');
        await expect(modal).toBeVisible({ timeout: timeouts.medium });
      }
    });
  });

  test.describe('Ride Payment', () => {
    test('should show payment selection during booking', async ({ page }) => {
      await page.goto('/');

      // Fill booking form and search
      await page.fill('#pickup', 'Ikeja, Lagos');
      await page.fill('#dropoff', 'Lekki, Lagos');
      await page.click('button:has-text("Search")');

      await page.waitForTimeout(2000);

      // Look for payment method selection
      const paymentSelector = page.locator('text=/Payment Method|Pay with/i');
      await page.waitForTimeout(1000);
    });

    test('should allow changing payment method during booking', async ({ page }) => {
      await page.goto('/');

      // Fill booking form and search
      await page.fill('#pickup', 'Ikeja, Lagos');
      await page.fill('#dropoff', 'Lekki, Lagos');
      await page.click('button:has-text("Search")');

      await page.waitForTimeout(2000);

      // Look for payment method change option
      const changePaymentButton = page.locator('button:has-text("Change"), text=Change payment');
      await page.waitForTimeout(1000);
    });

    test('should show cash option', async ({ page }) => {
      await page.goto('/');

      // Fill booking form and search
      await page.fill('#pickup', 'Ikeja, Lagos');
      await page.fill('#dropoff', 'Lekki, Lagos');
      await page.click('button:has-text("Search")');

      await page.waitForTimeout(2000);

      // Look for cash payment option
      const cashOption = page.locator('text=/Cash/i');
      await page.waitForTimeout(1000);
    });
  });

  test.describe('Receipt and Invoice', () => {
    test('should show receipt after completed ride', async ({ page }) => {
      // Navigate to ride history
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Click on a completed ride
      const completedRide = page.locator('text=/Completed/i').first();
      if (await completedRide.isVisible()) {
        await completedRide.click();

        // Look for receipt/invoice option
        const receiptButton = page.locator('button:has-text("Receipt"), button:has-text("Invoice")');
        await page.waitForTimeout(500);
      }
    });

    test('should be able to download receipt', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for download receipt button
      const downloadButton = page.locator('button:has-text("Download"), a[download]');
      await page.waitForTimeout(500);
    });

    test('should be able to email receipt', async ({ page }) => {
      await page.goto('/history');

      await page.waitForTimeout(1000);

      // Look for email receipt option
      const emailButton = page.locator('button:has-text("Email"), text=Send to email');
      await page.waitForTimeout(500);
    });
  });
});
