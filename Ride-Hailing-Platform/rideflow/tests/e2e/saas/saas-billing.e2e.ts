import { test, expect } from '@playwright/test';
import {
  EXISTING_TENANT_ADMIN,
  loginViaUi,
} from './fixtures/test-data';

test.describe('SaaS Billing Flows', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUi(page, EXISTING_TENANT_ADMIN);
  });

  test('tenant admin can view current subscription', async ({ page }) => {
    await page.goto('/dashboard/billing');

    // Verify the subscription overview is visible
    const subscriptionSection = page.locator(
      '[data-testid="subscription-overview"], section:has-text("subscription"), .subscription-card',
    );
    await expect(subscriptionSection.first()).toBeVisible();

    // Verify plan name is displayed
    const planName = page.locator(
      '[data-testid="current-plan"], :text-matches("starter|growth|enterprise", "i")',
    );
    await expect(planName.first()).toBeVisible();

    // Verify billing period / renewal date is shown
    const billingPeriod = page.locator(
      '[data-testid="billing-period"], :text-matches("renew|next billing|period", "i")',
    );
    await expect(billingPeriod.first()).toBeVisible();

    // Verify the page has proper heading structure
    const heading = page.getByRole('heading', { name: /billing|subscription/i });
    await expect(heading).toBeVisible();
  });

  test('tenant admin can access billing portal', async ({ page }) => {
    await page.goto('/dashboard/billing');

    // Find and click the "Manage billing" or "Billing portal" button
    const portalButton = page.getByRole('link', { name: /manage billing|billing portal|manage subscription/i })
      .or(page.getByRole('button', { name: /manage billing|billing portal|manage subscription/i }));
    await expect(portalButton).toBeVisible();

    // Clicking should either open a new tab (Stripe portal) or navigate
    const [popup] = await Promise.all([
      page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null),
      portalButton.click(),
    ]);

    if (popup) {
      // External billing portal opened in new tab
      await popup.waitForLoadState();
      expect(popup.url()).toMatch(/stripe\.com|billing|portal/i);
      await popup.close();
    } else {
      // Inline billing portal or redirect
      await expect(page).toHaveURL(/billing|portal|stripe/i);
    }
  });

  test('tenant admin can view invoice history', async ({ page }) => {
    await page.goto('/dashboard/billing');

    // Navigate to invoices section (may be a tab or separate page)
    const invoicesTab = page.getByRole('tab', { name: /invoices|history/i })
      .or(page.getByRole('link', { name: /invoices|history/i }));

    if (await invoicesTab.isVisible().catch(() => false)) {
      await invoicesTab.click();
    }

    // Verify invoice list is displayed
    const invoiceList = page.locator(
      '[data-testid="invoice-list"], [data-testid="invoice-table"], table:has-text("invoice"), .invoice-list',
    );
    await expect(invoiceList.first()).toBeVisible();

    // Verify invoice rows contain expected columns (date, amount, status)
    const invoiceRow = page.locator(
      '[data-testid="invoice-row"], tr:has([data-testid="invoice-date"]), .invoice-item',
    ).first();

    // If there are invoices, verify they have relevant data
    const hasInvoices = await invoiceRow.isVisible().catch(() => false);
    if (hasInvoices) {
      // Each invoice should show at minimum a date and amount
      await expect(invoiceRow).toContainText(/\d/); // contains some number (date or amount)
    } else {
      // Empty state should be displayed
      const emptyState = page.locator(
        '[data-testid="no-invoices"], :text-matches("no invoices|no billing history", "i")',
      );
      await expect(emptyState).toBeVisible();
    }
  });

  test('trial user sees upgrade CTA before trial ends', async ({ page }) => {
    // For this test, we assume EXISTING_TENANT_ADMIN is on a trial plan
    await page.goto('/dashboard');

    // Look for a trial banner, upgrade CTA, or trial countdown
    const trialIndicator = page.locator(
      '[data-testid="trial-banner"], [data-testid="upgrade-cta"], ' +
      ':text-matches("trial|days remaining|upgrade now|expires", "i")',
    );
    await expect(trialIndicator.first()).toBeVisible();

    // Verify there is a clear call to action to upgrade
    const upgradeButton = page.getByRole('link', { name: /upgrade|choose plan|subscribe/i })
      .or(page.getByRole('button', { name: /upgrade|choose plan|subscribe/i }));
    await expect(upgradeButton.first()).toBeVisible();
  });

  test('user can upgrade from Starter to Growth plan', async ({ page }) => {
    await page.goto('/dashboard/billing');

    // Click upgrade or change plan button
    const upgradeButton = page.getByRole('button', { name: /upgrade|change plan/i })
      .or(page.getByRole('link', { name: /upgrade|change plan/i }));
    await upgradeButton.first().click();

    // Plan selection page or modal should appear
    const planSelector = page.locator(
      '[data-testid="plan-selector"], [role="dialog"]:has-text("plan"), .plan-selection, section:has-text("choose")',
    );
    await expect(planSelector.first()).toBeVisible();

    // Select the Growth plan
    const growthPlan = page.getByRole('button', { name: /growth/i })
      .or(page.locator('[data-testid="plan-growth"]'))
      .or(page.locator('.plan-card:has-text("Growth") button'));
    await growthPlan.first().click();

    // Confirm the upgrade (may open Stripe checkout or show confirmation)
    const confirmButton = page.getByRole('button', { name: /confirm|upgrade|continue|proceed/i });
    if (await confirmButton.isVisible().catch(() => false)) {
      await confirmButton.click();
    }

    // Verify upgrade success (confirmation message, updated plan, or redirect to checkout)
    const upgradeSuccess = page.locator(
      '[data-testid="upgrade-success"], :text-matches("successfully|upgraded|growth plan", "i")',
    );
    const redirectedToCheckout = page.url().includes('stripe') || page.url().includes('checkout');

    const isSuccess = await upgradeSuccess.first().isVisible().catch(() => false);
    expect(isSuccess || redirectedToCheckout).toBe(true);
  });
});
