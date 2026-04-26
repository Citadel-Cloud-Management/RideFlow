import { test, expect } from '@playwright/test';

const testRider = {
  email: 'rider@test.com',
  password: 'Password@123',
};

test.describe('Ride Booking Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('input#email', testRider.email);
    await page.fill('input#password', testRider.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL('/', { timeout: 10000 });
  });

  test('should display home page with booking form', async ({ page }) => {
    // Check for booking form elements
    await expect(page.locator('text=Book a Ride')).toBeVisible();
    await expect(page.locator('input#pickup')).toBeVisible();
    await expect(page.locator('input#dropoff')).toBeVisible();
  });

  test('should have header with user greeting', async ({ page }) => {
    // Check header
    await expect(page.locator('text=RideFlow').first()).toBeVisible();
    await expect(page.locator('text=/Hello,/')).toBeVisible();
    await expect(page.locator('text=Sign out')).toBeVisible();
  });

  test('should display pickup location input with green indicator', async ({ page }) => {
    const pickupInput = page.locator('input#pickup');
    await expect(pickupInput).toBeVisible();
    await expect(pickupInput).toHaveAttribute('placeholder', 'Enter pickup location');

    // Check for green indicator
    const greenIndicator = page.locator('.bg-green-500.rounded-full').first();
    await expect(greenIndicator).toBeVisible();
  });

  test('should display dropoff location input with red indicator', async ({ page }) => {
    const dropoffInput = page.locator('input#dropoff');
    await expect(dropoffInput).toBeVisible();
    await expect(dropoffInput).toHaveAttribute('placeholder', 'Enter dropoff location');

    // Check for red indicator
    const redIndicator = page.locator('.bg-red-500.rounded-full').first();
    await expect(redIndicator).toBeVisible();
  });

  test('should have disabled search button when locations are empty', async ({ page }) => {
    const searchButton = page.locator('button:has-text("Search for Rides")');
    await expect(searchButton).toBeVisible();
    await expect(searchButton).toBeDisabled();
  });

  test('should enable search button when both locations are filled', async ({ page }) => {
    // Fill in pickup location
    await page.fill('input#pickup', 'Ikeja, Lagos');

    // Fill in dropoff location
    await page.fill('input#dropoff', 'Victoria Island, Lagos');

    // Search button should be enabled
    const searchButton = page.locator('button:has-text("Search for Rides")');
    await expect(searchButton).toBeEnabled();
  });

  test('should display quick actions section', async ({ page }) => {
    await expect(page.locator('text=Quick Actions')).toBeVisible();
    await expect(page.locator('text=History')).toBeVisible();
    await expect(page.locator('text=Favorites')).toBeVisible();
  });

  test('should display saved places section', async ({ page }) => {
    await expect(page.locator('text=Saved Places')).toBeVisible();
    await expect(page.locator('text=Home').first()).toBeVisible();
    await expect(page.locator('text=Work').first()).toBeVisible();
  });

  test('should allow clicking on saved Home location', async ({ page }) => {
    const homeButton = page.locator('button').filter({ hasText: 'Home' }).first();
    await expect(homeButton).toBeVisible();
    await homeButton.click();
  });

  test('should allow clicking on saved Work location', async ({ page }) => {
    const workButton = page.locator('button').filter({ hasText: 'Work' }).first();
    await expect(workButton).toBeVisible();
    await workButton.click();
  });

  test('should display map container', async ({ page }) => {
    // Check for map container (Leaflet map)
    const mapContainer = page.locator('.leaflet-container');
    await expect(mapContainer).toBeVisible();
  });

  test('should show marker on the map', async ({ page }) => {
    // Wait for map to load
    await page.waitForSelector('.leaflet-container', { timeout: 10000 });

    // Check for map marker
    const marker = page.locator('.leaflet-marker-icon');
    await expect(marker).toBeVisible();
  });

  test('should be able to interact with map zoom controls', async ({ page }) => {
    // Wait for map to load
    await page.waitForSelector('.leaflet-container', { timeout: 10000 });

    // Check for zoom controls
    const zoomIn = page.locator('.leaflet-control-zoom-in');
    const zoomOut = page.locator('.leaflet-control-zoom-out');

    await expect(zoomIn).toBeVisible();
    await expect(zoomOut).toBeVisible();
  });

  test('should click search for rides button with valid locations', async ({ page }) => {
    // Fill locations
    await page.fill('input#pickup', 'Ikeja, Lagos');
    await page.fill('input#dropoff', 'Victoria Island, Lagos');

    // Click search button
    const searchButton = page.locator('button:has-text("Search for Rides")');
    await searchButton.click();

    // The app should respond (show vehicle options, loading state, etc.)
    // This depends on the actual implementation
  });

  test('should logout successfully from home page', async ({ page }) => {
    // Click sign out
    await page.click('text=Sign out');

    // Should redirect to login
    await page.waitForURL('/login', { timeout: 10000 });
    await expect(page.locator('text=Sign in to your account')).toBeVisible();
  });

  test('should be responsive on mobile viewport', async ({ page }) => {
    // Set mobile viewport
    await page.setViewportSize({ width: 375, height: 667 });

    // Booking form should still be visible
    await expect(page.locator('text=Book a Ride')).toBeVisible();
    await expect(page.locator('input#pickup')).toBeVisible();
    await expect(page.locator('input#dropoff')).toBeVisible();
  });
});
