import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { paths, timeouts } from '../../fixtures/test-data';

/**
 * Page Object Model for Admin Dashboard Page
 */
export class AdminDashboardPage extends BasePage {
  // Navigation
  readonly sidebar: Locator;
  readonly dashboardLink: Locator;
  readonly usersLink: Locator;
  readonly driversLink: Locator;
  readonly ridesLink: Locator;
  readonly paymentsLink: Locator;
  readonly reportsLink: Locator;
  readonly settingsLink: Locator;
  readonly logoutButton: Locator;

  // Stats cards
  readonly totalUsersCard: Locator;
  readonly totalDriversCard: Locator;
  readonly totalRidesCard: Locator;
  readonly totalRevenueCard: Locator;

  // Real-time stats
  readonly activeRidesCard: Locator;
  readonly onlineDriversCard: Locator;
  readonly todayRidesCard: Locator;
  readonly liveIndicator: Locator;

  // Charts
  readonly revenueChart: Locator;
  readonly ridesChart: Locator;
  readonly chartLabels: Locator;

  // Recent activity
  readonly recentActivitySection: Locator;
  readonly activityItems: Locator;

  constructor(page: Page) {
    super(page);

    // Navigation
    this.sidebar = page.locator('aside, nav');
    this.dashboardLink = page.locator('text=Dashboard').first();
    this.usersLink = page.locator('text=Users');
    this.driversLink = page.locator('text=Drivers');
    this.ridesLink = page.locator('text=Rides');
    this.paymentsLink = page.locator('text=Payments');
    this.reportsLink = page.locator('text=Reports');
    this.settingsLink = page.locator('text=Settings');
    this.logoutButton = page.locator('button[title="Logout"]');

    // Stats cards
    this.totalUsersCard = page.locator('text=Total Users').locator('..');
    this.totalDriversCard = page.locator('text=Total Drivers').locator('..');
    this.totalRidesCard = page.locator('text=Total Rides').locator('..');
    this.totalRevenueCard = page.locator('text=Total Revenue').locator('..');

    // Real-time stats
    this.activeRidesCard = page.locator('text=Active Rides').locator('..');
    this.onlineDriversCard = page.locator('text=Drivers Available').locator('..');
    this.todayRidesCard = page.locator('text=Rides Completed').locator('..');
    this.liveIndicator = page.locator('.animate-pulse');

    // Charts
    this.revenueChart = page.locator('text=Weekly Revenue').locator('..').locator('canvas');
    this.ridesChart = page.locator('text=Rides Overview').locator('..').locator('canvas');
    this.chartLabels = page.locator('text=/Completed|Cancelled/');

    // Recent activity
    this.recentActivitySection = page.locator('text=Recent Activity').locator('..');
    this.activityItems = page.locator('.divide-y > div');
  }

  /**
   * Navigate to dashboard
   */
  async navigate() {
    await this.goto(paths.admin.dashboard);
  }

  /**
   * Check if dashboard is displayed
   */
  async isDisplayed(): Promise<boolean> {
    return (
      (await this.dashboardLink.isVisible()) &&
      (await this.totalUsersCard.isVisible())
    );
  }

  /**
   * Navigate to users page
   */
  async goToUsers() {
    await this.usersLink.click();
    await this.page.waitForURL(paths.admin.users, { timeout: timeouts.navigation });
  }

  /**
   * Navigate to drivers page
   */
  async goToDrivers() {
    await this.driversLink.click();
    await this.page.waitForURL(paths.admin.drivers, { timeout: timeouts.navigation });
  }

  /**
   * Navigate to rides page
   */
  async goToRides() {
    await this.ridesLink.click();
    await this.page.waitForURL(paths.admin.rides, { timeout: timeouts.navigation });
  }

  /**
   * Navigate to payments page
   */
  async goToPayments() {
    await this.paymentsLink.click();
    await this.page.waitForURL(paths.admin.payments, { timeout: timeouts.navigation });
  }

  /**
   * Navigate to reports page
   */
  async goToReports() {
    await this.reportsLink.click();
    await this.page.waitForURL(paths.admin.reports, { timeout: timeouts.navigation });
  }

  /**
   * Navigate to settings page
   */
  async goToSettings() {
    await this.settingsLink.click();
    await this.page.waitForURL(paths.admin.settings, { timeout: timeouts.navigation });
  }

  /**
   * Logout
   */
  async logout() {
    await this.logoutButton.click();
    await this.page.waitForURL(paths.admin.login, { timeout: timeouts.navigation });
  }

  /**
   * Get total users count
   */
  async getTotalUsers(): Promise<string> {
    const value = await this.totalUsersCard.locator('.text-2xl, .font-bold').first().textContent();
    return value || '0';
  }

  /**
   * Get total drivers count
   */
  async getTotalDrivers(): Promise<string> {
    const value = await this.totalDriversCard.locator('.text-2xl, .font-bold').first().textContent();
    return value || '0';
  }

  /**
   * Get total rides count
   */
  async getTotalRides(): Promise<string> {
    const value = await this.totalRidesCard.locator('.text-2xl, .font-bold').first().textContent();
    return value || '0';
  }

  /**
   * Get total revenue
   */
  async getTotalRevenue(): Promise<string> {
    const value = await this.totalRevenueCard.locator('.text-2xl, .font-bold').first().textContent();
    return value || '0';
  }

  /**
   * Get active rides count
   */
  async getActiveRides(): Promise<string> {
    const value = await this.activeRidesCard.locator('.text-3xl').textContent();
    return value || '0';
  }

  /**
   * Check if live indicator is visible
   */
  async hasLiveIndicator(): Promise<boolean> {
    return await this.liveIndicator.isVisible();
  }

  /**
   * Check if revenue chart is visible
   */
  async hasRevenueChart(): Promise<boolean> {
    return await this.revenueChart.isVisible();
  }

  /**
   * Check if rides chart is visible
   */
  async hasRidesChart(): Promise<boolean> {
    return await this.ridesChart.isVisible();
  }

  /**
   * Get recent activity items count
   */
  async getRecentActivityCount(): Promise<number> {
    return await this.activityItems.count();
  }

  /**
   * Check if all stat cards are visible
   */
  async hasAllStatCards(): Promise<boolean> {
    return (
      (await this.totalUsersCard.isVisible()) &&
      (await this.totalDriversCard.isVisible()) &&
      (await this.totalRidesCard.isVisible()) &&
      (await this.totalRevenueCard.isVisible())
    );
  }

  /**
   * Check if all navigation links are visible
   */
  async hasAllNavLinks(): Promise<boolean> {
    return (
      (await this.dashboardLink.isVisible()) &&
      (await this.usersLink.isVisible()) &&
      (await this.driversLink.isVisible()) &&
      (await this.ridesLink.isVisible())
    );
  }
}
