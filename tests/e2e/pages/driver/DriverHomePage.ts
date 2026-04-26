import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { paths, timeouts } from '../../fixtures/test-data';

/**
 * Page Object Model for Driver Home Page
 */
export class DriverHomePage extends BasePage {
  // Header locators
  readonly header: Locator;
  readonly brandLogo: Locator;
  readonly driverBadge: Locator;
  readonly driverName: Locator;
  readonly signOutButton: Locator;

  // Online toggle
  readonly onlineToggle: Locator;
  readonly onlineStatus: Locator;
  readonly statusMessage: Locator;

  // Stats cards
  readonly todayEarnings: Locator;
  readonly ratingCard: Locator;
  readonly acceptanceRate: Locator;
  readonly starRating: Locator;
  readonly totalRides: Locator;

  // Verification status
  readonly verificationBanner: Locator;
  readonly uploadDocumentsButton: Locator;

  // Recent rides
  readonly recentRidesSection: Locator;
  readonly noRidesMessage: Locator;

  // Quick links
  readonly earningsLink: Locator;
  readonly documentsLink: Locator;
  readonly supportLink: Locator;
  readonly settingsLink: Locator;

  // Ride request (when online)
  readonly rideRequestModal: Locator;
  readonly acceptRideButton: Locator;
  readonly declineRideButton: Locator;
  readonly rideRequestDetails: Locator;

  constructor(page: Page) {
    super(page);

    // Header
    this.header = page.locator('header');
    this.brandLogo = page.locator('text=RideFlow');
    this.driverBadge = page.locator('.bg-green-100:has-text("Driver")');
    this.driverName = page.locator('header').locator('span').filter({ hasText: /[A-Z][a-z]+ [A-Z][a-z]+/ });
    this.signOutButton = page.locator('text=Sign out');

    // Online toggle
    this.onlineToggle = page.locator('button.rounded-full').filter({ has: page.locator('span.transform') });
    this.onlineStatus = page.locator('h2:has-text("You are Online"), h2:has-text("You are Offline")');
    this.statusMessage = page.locator('text=/receive ride requests|Go online/');

    // Stats cards
    this.todayEarnings = page.locator('text=Today\'s Earnings').locator('..');
    this.ratingCard = page.locator('text=Your Rating').locator('..');
    this.acceptanceRate = page.locator('text=Acceptance Rate').locator('..');
    this.starRating = page.locator('svg.text-yellow-400');
    this.totalRides = page.locator('text=/total rides/');

    // Verification
    this.verificationBanner = page.locator('.bg-yellow-50');
    this.uploadDocumentsButton = page.locator('text=Upload Documents');

    // Recent rides
    this.recentRidesSection = page.locator('text=Recent Rides').locator('..');
    this.noRidesMessage = page.locator('text=No rides yet');

    // Quick links
    this.earningsLink = page.locator('button:has-text("Earnings"), a:has-text("Earnings")');
    this.documentsLink = page.locator('button:has-text("Documents"), a:has-text("Documents")');
    this.supportLink = page.locator('button:has-text("Support"), a:has-text("Support")');
    this.settingsLink = page.locator('button:has-text("Settings"), a:has-text("Settings")');

    // Ride request
    this.rideRequestModal = page.locator('[data-testid="ride-request"], .ride-request-modal');
    this.acceptRideButton = page.locator('button:has-text("Accept")');
    this.declineRideButton = page.locator('button:has-text("Decline")');
    this.rideRequestDetails = page.locator('.ride-request-details');
  }

  /**
   * Navigate to home page
   */
  async navigate() {
    await this.goto(paths.driver.home);
  }

  /**
   * Check if home page is displayed
   */
  async isDisplayed(): Promise<boolean> {
    return (await this.header.isVisible()) && (await this.onlineStatus.isVisible());
  }

  /**
   * Check if driver is online
   */
  async isOnline(): Promise<boolean> {
    const statusText = await this.onlineStatus.textContent();
    return statusText?.includes('Online') || false;
  }

  /**
   * Check if driver is offline
   */
  async isOffline(): Promise<boolean> {
    const statusText = await this.onlineStatus.textContent();
    return statusText?.includes('Offline') || false;
  }

  /**
   * Toggle online status
   */
  async toggleOnlineStatus() {
    await this.onlineToggle.click();
    await this.waitForLoadingComplete();
  }

  /**
   * Go online
   */
  async goOnline() {
    if (await this.isOffline()) {
      await this.toggleOnlineStatus();
    }
  }

  /**
   * Go offline
   */
  async goOffline() {
    if (await this.isOnline()) {
      await this.toggleOnlineStatus();
    }
  }

  /**
   * Get today's earnings amount
   */
  async getTodayEarnings(): Promise<string> {
    const earningsText = await this.todayEarnings.locator('.text-3xl').textContent();
    return earningsText || 'N0.00';
  }

  /**
   * Get driver rating
   */
  async getRating(): Promise<string> {
    const ratingText = await this.ratingCard.locator('.text-3xl').textContent();
    return ratingText || '0.0';
  }

  /**
   * Get acceptance rate
   */
  async getAcceptanceRate(): Promise<string> {
    const rateText = await this.acceptanceRate.locator('.text-3xl').textContent();
    return rateText || '0%';
  }

  /**
   * Check if verification is pending
   */
  async isVerificationPending(): Promise<boolean> {
    return await this.verificationBanner.isVisible();
  }

  /**
   * Click upload documents button
   */
  async clickUploadDocuments() {
    await this.uploadDocumentsButton.click();
  }

  /**
   * Go to earnings page
   */
  async goToEarnings() {
    await this.earningsLink.click();
    await this.page.waitForURL(paths.driver.earnings, { timeout: timeouts.navigation });
  }

  /**
   * Go to documents page
   */
  async goToDocuments() {
    await this.documentsLink.click();
    await this.page.waitForURL(paths.driver.documents, { timeout: timeouts.navigation });
  }

  /**
   * Go to settings page
   */
  async goToSettings() {
    await this.settingsLink.click();
  }

  /**
   * Sign out
   */
  async signOut() {
    await this.signOutButton.click();
    await this.page.waitForURL(paths.driver.login, { timeout: timeouts.navigation });
  }

  /**
   * Accept incoming ride request
   */
  async acceptRide() {
    await expect(this.rideRequestModal).toBeVisible({ timeout: timeouts.long });
    await this.acceptRideButton.click();
    await this.waitForLoadingComplete();
  }

  /**
   * Decline incoming ride request
   */
  async declineRide() {
    await expect(this.rideRequestModal).toBeVisible({ timeout: timeouts.long });
    await this.declineRideButton.click();
    await this.waitForLoadingComplete();
  }

  /**
   * Check if ride request is visible
   */
  async hasRideRequest(): Promise<boolean> {
    return await this.rideRequestModal.isVisible();
  }

  /**
   * Get ride request details
   */
  async getRideRequestDetails(): Promise<{ pickup: string; dropoff: string; fare: string }> {
    const details = await this.rideRequestDetails.textContent();
    // Parse details - this would depend on actual implementation
    return {
      pickup: '',
      dropoff: '',
      fare: '',
    };
  }

  /**
   * Check if recent rides section shows empty state
   */
  async hasNoRecentRides(): Promise<boolean> {
    return await this.noRidesMessage.isVisible();
  }
}
