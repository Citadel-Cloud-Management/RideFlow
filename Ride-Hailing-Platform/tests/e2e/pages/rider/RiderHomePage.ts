import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { paths, timeouts } from '../../fixtures/test-data';

/**
 * Page Object Model for Rider Home/Booking Page
 */
export class RiderHomePage extends BasePage {
  // Header locators
  readonly header: Locator;
  readonly brandLogo: Locator;
  readonly userGreeting: Locator;
  readonly signOutButton: Locator;

  // Booking form locators
  readonly bookingForm: Locator;
  readonly pickupInput: Locator;
  readonly dropoffInput: Locator;
  readonly searchButton: Locator;
  readonly pickupIndicator: Locator;
  readonly dropoffIndicator: Locator;

  // Quick actions
  readonly historyButton: Locator;
  readonly favoritesButton: Locator;

  // Saved places
  readonly savedPlacesSection: Locator;
  readonly homePlace: Locator;
  readonly workPlace: Locator;

  // Map
  readonly mapContainer: Locator;
  readonly mapMarker: Locator;
  readonly zoomIn: Locator;
  readonly zoomOut: Locator;

  // Ride options (after search)
  readonly rideOptionsContainer: Locator;
  readonly economyOption: Locator;
  readonly comfortOption: Locator;
  readonly premiumOption: Locator;
  readonly confirmRideButton: Locator;

  // Schedule ride
  readonly scheduleButton: Locator;
  readonly scheduleDatePicker: Locator;
  readonly scheduleTimePicker: Locator;

  constructor(page: Page) {
    super(page);

    // Header
    this.header = page.locator('header');
    this.brandLogo = page.locator('text=RideFlow');
    this.userGreeting = page.locator('text=/Hello,/');
    this.signOutButton = page.locator('text=Sign out');

    // Booking form
    this.bookingForm = page.locator('text=Book a Ride').locator('..');
    this.pickupInput = page.locator('input#pickup');
    this.dropoffInput = page.locator('input#dropoff');
    this.searchButton = page.locator('button:has-text("Search for Rides")');
    this.pickupIndicator = page.locator('.bg-green-500.rounded-full').first();
    this.dropoffIndicator = page.locator('.bg-red-500.rounded-full').first();

    // Quick actions
    this.historyButton = page.locator('button:has-text("History")');
    this.favoritesButton = page.locator('button:has-text("Favorites")');

    // Saved places
    this.savedPlacesSection = page.locator('text=Saved Places').locator('..');
    this.homePlace = page.locator('button').filter({ hasText: 'Home' }).first();
    this.workPlace = page.locator('button').filter({ hasText: 'Work' }).first();

    // Map
    this.mapContainer = page.locator('.leaflet-container');
    this.mapMarker = page.locator('.leaflet-marker-icon');
    this.zoomIn = page.locator('.leaflet-control-zoom-in');
    this.zoomOut = page.locator('.leaflet-control-zoom-out');

    // Ride options
    this.rideOptionsContainer = page.locator('[data-testid="ride-options"], .ride-options');
    this.economyOption = page.locator('text=/economy/i').first();
    this.comfortOption = page.locator('text=/comfort/i').first();
    this.premiumOption = page.locator('text=/premium/i').first();
    this.confirmRideButton = page.locator('button:has-text("Confirm Ride")');

    // Schedule
    this.scheduleButton = page.locator('button:has-text("Schedule")');
    this.scheduleDatePicker = page.locator('input[type="date"]');
    this.scheduleTimePicker = page.locator('input[type="time"]');
  }

  /**
   * Navigate to home page
   */
  async navigate() {
    await this.goto(paths.rider.home);
  }

  /**
   * Check if home page is displayed
   */
  async isDisplayed(): Promise<boolean> {
    return (await this.header.isVisible()) && (await this.pickupInput.isVisible());
  }

  /**
   * Fill pickup location
   */
  async setPickupLocation(location: string) {
    await this.pickupInput.fill(location);
  }

  /**
   * Fill dropoff location
   */
  async setDropoffLocation(location: string) {
    await this.dropoffInput.fill(location);
  }

  /**
   * Search for rides with given locations
   */
  async searchRides(pickup: string, dropoff: string) {
    await this.setPickupLocation(pickup);
    await this.setDropoffLocation(dropoff);
    await this.searchButton.click();
    await this.waitForLoadingComplete();
  }

  /**
   * Check if search button is enabled
   */
  async isSearchEnabled(): Promise<boolean> {
    return await this.searchButton.isEnabled();
  }

  /**
   * Check if search button is disabled
   */
  async isSearchDisabled(): Promise<boolean> {
    return !(await this.searchButton.isEnabled());
  }

  /**
   * Click history button
   */
  async goToHistory() {
    await this.historyButton.click();
  }

  /**
   * Click favorites button
   */
  async goToFavorites() {
    await this.favoritesButton.click();
  }

  /**
   * Click home saved place
   */
  async selectHomePlace() {
    await this.homePlace.click();
  }

  /**
   * Click work saved place
   */
  async selectWorkPlace() {
    await this.workPlace.click();
  }

  /**
   * Sign out
   */
  async signOut() {
    await this.signOutButton.click();
    await this.page.waitForURL(paths.rider.login, { timeout: timeouts.navigation });
  }

  /**
   * Get user greeting text
   */
  async getUserGreeting(): Promise<string> {
    return (await this.userGreeting.textContent()) || '';
  }

  /**
   * Check if map is visible
   */
  async isMapVisible(): Promise<boolean> {
    await this.page.waitForTimeout(2000); // Wait for map to load
    return await this.mapContainer.isVisible();
  }

  /**
   * Check if map has marker
   */
  async hasMapMarker(): Promise<boolean> {
    await this.page.waitForTimeout(2000);
    return await this.mapMarker.isVisible();
  }

  /**
   * Zoom in on map
   */
  async zoomInMap() {
    await this.zoomIn.click();
  }

  /**
   * Zoom out on map
   */
  async zoomOutMap() {
    await this.zoomOut.click();
  }

  /**
   * Select economy ride option
   */
  async selectEconomy() {
    await this.economyOption.click();
  }

  /**
   * Select comfort ride option
   */
  async selectComfort() {
    await this.comfortOption.click();
  }

  /**
   * Select premium ride option
   */
  async selectPremium() {
    await this.premiumOption.click();
  }

  /**
   * Confirm ride booking
   */
  async confirmRide() {
    await this.confirmRideButton.click();
    await this.waitForLoadingComplete();
  }

  /**
   * Book a complete ride
   */
  async bookRide(pickup: string, dropoff: string, type: 'economy' | 'comfort' | 'premium' = 'economy') {
    await this.searchRides(pickup, dropoff);

    // Wait for ride options
    await this.page.waitForTimeout(1000);

    // Select ride type
    switch (type) {
      case 'comfort':
        await this.selectComfort();
        break;
      case 'premium':
        await this.selectPremium();
        break;
      default:
        await this.selectEconomy();
    }

    await this.confirmRide();
  }

  /**
   * Schedule a ride
   */
  async scheduleRide(pickup: string, dropoff: string, date: string, time: string) {
    await this.searchRides(pickup, dropoff);
    await this.scheduleButton.click();
    await this.scheduleDatePicker.fill(date);
    await this.scheduleTimePicker.fill(time);
    await this.confirmRide();
  }

  /**
   * Check viewport responsiveness
   */
  async checkMobileLayout() {
    await this.page.setViewportSize({ width: 375, height: 667 });
    return await this.isDisplayed();
  }

  async checkTabletLayout() {
    await this.page.setViewportSize({ width: 768, height: 1024 });
    return await this.isDisplayed();
  }

  async checkDesktopLayout() {
    await this.page.setViewportSize({ width: 1920, height: 1080 });
    return await this.isDisplayed();
  }
}
