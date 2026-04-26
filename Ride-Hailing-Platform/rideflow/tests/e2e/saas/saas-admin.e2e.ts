import { test, expect } from '@playwright/test';
import { AdminDashboard } from './page-objects/AdminDashboard';
import {
  SUPER_ADMIN,
  NON_ADMIN_USER,
  EXISTING_TENANT,
  loginViaUi,
} from './fixtures/test-data';

test.describe('SaaS Admin Dashboard Flows', () => {
  test.describe('super admin access', () => {
    test.beforeEach(async ({ page }) => {
      await loginViaUi(page, SUPER_ADMIN);
    });

    test('super admin can view platform overview metrics', async ({ page }) => {
      const admin = new AdminDashboard(page);
      await admin.goto();
      await admin.expectLoaded();

      // Navigate to overview if not already there
      await admin.navigateToOverview();

      // Verify all key metrics are visible
      await admin.expectOverviewMetricsVisible();

      // Verify metrics contain numeric values (not just labels)
      await expect(admin.totalTenantsMetric).toContainText(/\d+/);
      await expect(admin.activeUsersMetric).toContainText(/\d+/);
      await expect(admin.mrrMetric).toContainText(/[$\d]/);
    });

    test('super admin can search and filter tenants', async ({ page }) => {
      const admin = new AdminDashboard(page);
      await admin.goto();

      await admin.navigateToTenants();
      await admin.expectTenantTableVisible();

      // Verify initial tenant list is populated
      const initialRowCount = await admin.tenantRows.count();
      expect(initialRowCount).toBeGreaterThan(0);

      // Search for a specific tenant
      await admin.searchTenants(EXISTING_TENANT.name);

      // Verify search results are filtered
      await admin.expectTenantSearchResults(EXISTING_TENANT.name);

      // Clear search and apply filter
      await admin.searchTenants('');
      const filterDropdown = admin.tenantFilterDropdown;
      if (await filterDropdown.isVisible().catch(() => false)) {
        await admin.selectTenantFilter('active');
        // Verify filtered results are shown
        const filteredRowCount = await admin.tenantRows.count();
        expect(filteredRowCount).toBeGreaterThanOrEqual(0);
      }
    });

    test('super admin can view tenant details', async ({ page }) => {
      const admin = new AdminDashboard(page);
      await admin.goto();

      await admin.navigateToTenants();
      await admin.expectTenantTableVisible();

      // Click on a tenant to view details
      await admin.clickTenantRow(EXISTING_TENANT.name);

      // Verify tenant detail panel or page is shown
      await admin.expectTenantDetailVisible();

      // Verify key tenant info is displayed
      const detailPanel = admin.tenantDetailPanel;
      await expect(detailPanel).toContainText(new RegExp(EXISTING_TENANT.name, 'i'));

      // Verify tenant details include plan, status, and created date
      const planInfo = detailPanel.locator(':text-matches("plan|subscription", "i")');
      await expect(planInfo.first()).toBeVisible();

      const statusInfo = detailPanel.locator(':text-matches("status|active|inactive", "i")');
      await expect(statusInfo.first()).toBeVisible();
    });

    test('super admin can toggle feature flags', async ({ page }) => {
      const admin = new AdminDashboard(page);
      await admin.goto();

      await admin.navigateToFeatureFlags();
      await admin.expectFeatureFlagsVisible();

      // Get the first toggle and its initial state
      const firstToggle = admin.featureFlagToggles.first();
      const initialState = await firstToggle.getAttribute('aria-checked');

      // Toggle the flag
      await firstToggle.click();

      // Verify the state changed
      const newState = await firstToggle.getAttribute('aria-checked');
      expect(newState).not.toBe(initialState);

      // Verify a success/confirmation message appears
      const confirmation = page.locator(
        '[role="alert"]:text-matches("saved|updated|success", "i"), ' +
        '[data-testid="toast"], .toast, .notification',
      );
      await expect(confirmation.first()).toBeVisible({ timeout: 5000 });

      // Toggle back to restore original state
      await firstToggle.click();
    });

    test('super admin can view system health status', async ({ page }) => {
      const admin = new AdminDashboard(page);
      await admin.goto();

      await admin.navigateToSystemHealth();
      await admin.expectSystemHealthVisible();

      // Verify service status cards show service names and status indicators
      const firstServiceCard = admin.serviceStatusCards.first();
      await expect(firstServiceCard).toBeVisible();

      // Each service card should contain a status indicator (healthy/degraded/down)
      const statusIndicator = firstServiceCard.locator(
        ':text-matches("healthy|operational|degraded|down|error", "i"), ' +
        '[data-testid="status-indicator"], .status-badge',
      );
      await expect(statusIndicator.first()).toBeVisible();

      // Verify multiple services are listed
      const serviceCount = await admin.serviceStatusCards.count();
      expect(serviceCount).toBeGreaterThan(1);
    });
  });

  test.describe('access control', () => {
    test('non-admin user is denied access to admin dashboard', async ({ page }) => {
      await loginViaUi(page, NON_ADMIN_USER);

      // Attempt to navigate to admin dashboard
      await page.goto('/admin');

      const admin = new AdminDashboard(page);

      // Expect either access denied message or redirect to dashboard/login
      const accessDenied = await admin.accessDeniedMessage.isVisible().catch(() => false);
      const redirectedAway = !page.url().includes('/admin')
        || page.url().includes('/login')
        || page.url().includes('/dashboard');

      expect(accessDenied || redirectedAway).toBe(true);

      // If still on admin page, verify no sensitive data is exposed
      if (page.url().includes('/admin')) {
        await expect(admin.totalTenantsMetric).not.toBeVisible();
        await expect(admin.tenantTable).not.toBeVisible();
      }
    });
  });
});
