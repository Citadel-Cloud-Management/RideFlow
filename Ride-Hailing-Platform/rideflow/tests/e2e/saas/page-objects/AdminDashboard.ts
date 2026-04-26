import { type Locator, type Page, expect } from '@playwright/test';

/**
 * Page Object for the RideFlow SaaS super-admin dashboard.
 *
 * Covers: platform overview, tenant management, feature flags, system health.
 */
export class AdminDashboard {
  // -- Layout --
  readonly sidebar: Locator;
  readonly mainContent: Locator;
  readonly pageHeading: Locator;

  // -- Navigation links --
  readonly overviewLink: Locator;
  readonly tenantsLink: Locator;
  readonly featureFlagsLink: Locator;
  readonly systemHealthLink: Locator;
  readonly billingLink: Locator;

  // -- Overview metrics --
  readonly totalTenantsMetric: Locator;
  readonly activeUsersMetric: Locator;
  readonly mrrMetric: Locator;
  readonly metricsSection: Locator;

  // -- Tenant list --
  readonly tenantSearchInput: Locator;
  readonly tenantFilterDropdown: Locator;
  readonly tenantTable: Locator;
  readonly tenantRows: Locator;
  readonly tenantDetailPanel: Locator;

  // -- Feature flags --
  readonly featureFlagList: Locator;
  readonly featureFlagToggles: Locator;

  // -- System health --
  readonly healthStatusSection: Locator;
  readonly serviceStatusCards: Locator;

  // -- Access denied --
  readonly accessDeniedMessage: Locator;

  constructor(private readonly page: Page) {
    // Layout
    this.sidebar = page.getByRole('navigation', { name: /sidebar|admin nav/i }).or(page.locator('[data-testid="sidebar"], aside, nav.sidebar'));
    this.mainContent = page.getByRole('main');
    this.pageHeading = page.getByRole('heading', { level: 1 });

    // Navigation
    this.overviewLink = page.getByRole('link', { name: /overview|dashboard/i });
    this.tenantsLink = page.getByRole('link', { name: /tenants/i });
    this.featureFlagsLink = page.getByRole('link', { name: /feature flags|flags/i });
    this.systemHealthLink = page.getByRole('link', { name: /system health|health/i });
    this.billingLink = page.getByRole('link', { name: /billing/i });

    // Overview
    this.metricsSection = page.locator('[data-testid="metrics"], .metrics-grid, section:has([data-testid="metric-card"])');
    this.totalTenantsMetric = page.locator('[data-testid="metric-total-tenants"], :text-matches("total tenants", "i")').first();
    this.activeUsersMetric = page.locator('[data-testid="metric-active-users"], :text-matches("active users", "i")').first();
    this.mrrMetric = page.locator('[data-testid="metric-mrr"], :text-matches("mrr|monthly recurring", "i")').first();

    // Tenants
    this.tenantSearchInput = page.getByRole('searchbox', { name: /search tenants/i }).or(page.getByPlaceholder(/search/i));
    this.tenantFilterDropdown = page.getByRole('combobox', { name: /filter|status/i }).or(page.locator('[data-testid="tenant-filter"]'));
    this.tenantTable = page.getByRole('table').or(page.locator('[data-testid="tenant-table"]'));
    this.tenantRows = page.getByRole('row').or(page.locator('[data-testid="tenant-row"]'));
    this.tenantDetailPanel = page.locator('[data-testid="tenant-detail"], [role="dialog"]:has-text("tenant"), .tenant-detail');

    // Feature flags
    this.featureFlagList = page.locator('[data-testid="feature-flags"], .feature-flags-list');
    this.featureFlagToggles = page.getByRole('switch').or(page.locator('[data-testid="flag-toggle"]'));

    // System health
    this.healthStatusSection = page.locator('[data-testid="system-health"], .system-health, section:has-text("system health")');
    this.serviceStatusCards = page.locator('[data-testid="service-status"], .service-card');

    // Access denied
    this.accessDeniedMessage = page.locator('[data-testid="access-denied"], :text-matches("access denied|forbidden|not authorized", "i")').first();
  }

  // -- Navigation actions --

  async goto(): Promise<void> {
    await this.page.goto('/admin');
  }

  async navigateToOverview(): Promise<void> {
    await this.overviewLink.click();
    await this.page.waitForURL(/\/admin\/?(\?|$|\/overview)/);
  }

  async navigateToTenants(): Promise<void> {
    await this.tenantsLink.click();
    await this.page.waitForURL(/\/admin\/tenants/);
  }

  async navigateToFeatureFlags(): Promise<void> {
    await this.featureFlagsLink.click();
    await this.page.waitForURL(/\/admin\/feature-flags|\/admin\/flags/);
  }

  async navigateToSystemHealth(): Promise<void> {
    await this.systemHealthLink.click();
    await this.page.waitForURL(/\/admin\/health|\/admin\/system/);
  }

  // -- Tenant actions --

  async searchTenants(query: string): Promise<void> {
    await this.tenantSearchInput.fill(query);
    // Allow debounce
    await this.page.waitForTimeout(500);
  }

  async selectTenantFilter(value: string): Promise<void> {
    await this.tenantFilterDropdown.selectOption(value);
  }

  async clickTenantRow(tenantName: string): Promise<void> {
    await this.page.getByRole('row', { name: new RegExp(tenantName, 'i') })
      .or(this.page.locator(`[data-testid="tenant-row"]:has-text("${tenantName}")`))
      .click();
  }

  // -- Feature flag actions --

  async toggleFeatureFlag(flagName: string): Promise<void> {
    const flagRow = this.page.locator(`[data-testid="flag-row"]:has-text("${flagName}"), tr:has-text("${flagName}"), li:has-text("${flagName}")`);
    const toggle = flagRow.getByRole('switch').or(flagRow.locator('[data-testid="flag-toggle"]'));
    await toggle.click();
  }

  async getFeatureFlagState(flagName: string): Promise<boolean> {
    const flagRow = this.page.locator(`[data-testid="flag-row"]:has-text("${flagName}"), tr:has-text("${flagName}"), li:has-text("${flagName}")`);
    const toggle = flagRow.getByRole('switch').or(flagRow.locator('[data-testid="flag-toggle"]'));
    const checked = await toggle.getAttribute('aria-checked');
    return checked === 'true';
  }

  // -- Assertions --

  async expectLoaded(): Promise<void> {
    await expect(this.mainContent).toBeVisible();
    await expect(this.pageHeading).toBeVisible();
  }

  async expectOverviewMetricsVisible(): Promise<void> {
    await expect(this.totalTenantsMetric).toBeVisible();
    await expect(this.activeUsersMetric).toBeVisible();
    await expect(this.mrrMetric).toBeVisible();
  }

  async expectTenantTableVisible(): Promise<void> {
    await expect(this.tenantTable).toBeVisible();
  }

  async expectTenantDetailVisible(): Promise<void> {
    await expect(this.tenantDetailPanel).toBeVisible();
  }

  async expectFeatureFlagsVisible(): Promise<void> {
    await expect(this.featureFlagList).toBeVisible();
    await expect(this.featureFlagToggles.first()).toBeVisible();
  }

  async expectSystemHealthVisible(): Promise<void> {
    await expect(this.healthStatusSection).toBeVisible();
    await expect(this.serviceStatusCards.first()).toBeVisible();
  }

  async expectAccessDenied(): Promise<void> {
    await expect(this.accessDeniedMessage).toBeVisible();
  }

  async expectTenantSearchResults(expectedName: string): Promise<void> {
    await expect(
      this.page.getByRole('row', { name: new RegExp(expectedName, 'i') })
        .or(this.page.locator(`[data-testid="tenant-row"]:has-text("${expectedName}")`)),
    ).toBeVisible();
  }
}
