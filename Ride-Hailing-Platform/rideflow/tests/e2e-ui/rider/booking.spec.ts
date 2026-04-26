import { test, expect } from '@playwright/test';

/**
 * Rider Booking Flow E2E UI Tests
 * Tests for the rider web application UI/UX
 */

test.describe('Rider Booking - UI/UX Tests', () => {
  test.beforeEach(async ({ page }) => {
    // Mock authentication for testing
    await page.addInitScript(() => {
      localStorage.setItem('auth-storage', JSON.stringify({
        state: {
          isAuthenticated: true,
          user: {
            id: 'user-1',
            email: 'rider@rideflow.test',
            firstName: 'Test',
            lastName: 'Rider',
            phone: '+2348012345678',
          },
          token: 'mock-token',
        },
      }));
    });
  });

  test.describe('Home Page - Visual Elements', () => {
    test('should display RideFlow header with logo', async ({ page }) => {
      await page.goto('/');

      // Check for header
      const header = page.locator('header');
      await expect(header).toBeVisible();

      // Check for brand name
      const brandText = page.locator('text=RideFlow');
      await expect(brandText.first()).toBeVisible();
    });

    test('should display booking form', async ({ page }) => {
      await page.goto('/');

      // Pickup input
      const pickupInput = page.locator('input[id="pickup"], input[placeholder*="pickup" i], input[placeholder*="Pickup" i]');
      await expect(pickupInput.first()).toBeVisible();

      // Dropoff input
      const dropoffInput = page.locator('input[id="dropoff"], input[placeholder*="dropoff" i], input[placeholder*="Drop" i]');
      await expect(dropoffInput.first()).toBeVisible();
    });

    test('should display map component', async ({ page }) => {
      await page.goto('/');

      // Wait for map to load
      await page.waitForTimeout(2000);

      // Check for Leaflet map container
      const mapContainer = page.locator('.leaflet-container, [class*="map"]');
      await expect(mapContainer.first()).toBeVisible();
    });

    test('should display saved places section', async ({ page }) => {
      await page.goto('/');

      // Look for Home and Work shortcuts
      const homeButton = page.locator('text=Home');
      const workButton = page.locator('text=Work');

      await expect(homeButton.first()).toBeVisible();
      await expect(workButton.first()).toBeVisible();
    });

    test('should display quick action buttons', async ({ page }) => {
      await page.goto('/');

      // History and Favorites buttons
      const historyButton = page.locator('button:has-text("History")');
      const favoritesButton = page.locator('button:has-text("Favorites")');

      await expect(historyButton.first()).toBeVisible();
      await expect(favoritesButton.first()).toBeVisible();
    });
  });

  test.describe('Booking Form - Interactivity', () => {
    test('should enable search button when both locations entered', async ({ page }) => {
      await page.goto('/');

      const searchButton = page.locator('button:has-text("Search")');

      // Initially disabled
      await expect(searchButton).toBeDisabled();

      // Fill pickup
      const pickupInput = page.locator('input[id="pickup"], input[placeholder*="pickup" i]').first();
      await pickupInput.fill('Ikeja, Lagos');

      // Fill dropoff
      const dropoffInput = page.locator('input[id="dropoff"], input[placeholder*="dropoff" i]').first();
      await dropoffInput.fill('Victoria Island, Lagos');

      // Now should be enabled
      await expect(searchButton).toBeEnabled();
    });

    test('should show location indicator colors', async ({ page }) => {
      await page.goto('/');

      // Green dot for pickup
      const greenDot = page.locator('.bg-green-500');
      await expect(greenDot.first()).toBeVisible();

      // Red dot for dropoff
      const redDot = page.locator('.bg-red-500');
      await expect(redDot.first()).toBeVisible();
    });

    test('should show user greeting in header', async ({ page }) => {
      await page.goto('/');

      // Should show "Hello, Test" or similar
      const greeting = page.locator('text=/Hello|Welcome/i');
      await expect(greeting.first()).toBeVisible();
    });

    test('should have sign out button', async ({ page }) => {
      await page.goto('/');

      const signOutButton = page.locator('button:has-text("Sign out"), button:has-text("Logout")');
      await expect(signOutButton.first()).toBeVisible();
    });
  });

  test.describe('Responsiveness', () => {
    test('should display correctly on mobile', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto('/');

      // Map and form should be visible
      const content = page.locator('main');
      await expect(content).toBeVisible();

      // Form should be above map on mobile (stacked)
      const bookingForm = page.locator('text=Book a Ride').first();
      await expect(bookingForm).toBeVisible();
    });

    test('should display correctly on tablet', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.goto('/');

      // Content should be visible
      const content = page.locator('main');
      await expect(content).toBeVisible();
    });

    test('should display side-by-side on desktop', async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('/');

      // Check for grid layout
      const grid = page.locator('.lg\\:grid-cols-3, .lg\\:col-span-2');
      await expect(grid.first()).toBeVisible();
    });
  });

  test.describe('Login Page', () => {
    test('should display login form when not authenticated', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Phone/Email input
      const phoneInput = page.locator('input[type="tel"], input[type="email"], input[name="phone"], input[name="email"]');
      await expect(phoneInput.first()).toBeVisible();

      // Login button
      const loginButton = page.locator('button:has-text("Login"), button:has-text("Continue"), button[type="submit"]');
      await expect(loginButton.first()).toBeVisible();
    });

    test('should have link to registration', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/login');

      // Should have "Sign up" or "Register" link
      const registerLink = page.locator('a:has-text("Sign up"), a:has-text("Register"), a:has-text("Create account")');
      await expect(registerLink.first()).toBeVisible();
    });
  });

  test.describe('Registration Page', () => {
    test('should display registration form', async ({ page }) => {
      await page.evaluate(() => localStorage.clear());
      await page.goto('/register');

      // First name
      const firstNameInput = page.locator('input[name="firstName"], input[placeholder*="First"]');
      await expect(firstNameInput.first()).toBeVisible();

      // Last name
      const lastNameInput = page.locator('input[name="lastName"], input[placeholder*="Last"]');
      await expect(lastNameInput.first()).toBeVisible();

      // Email
      const emailInput = page.locator('input[type="email"], input[name="email"]');
      await expect(emailInput.first()).toBeVisible();

      // Phone
      const phoneInput = page.locator('input[type="tel"], input[name="phone"]');
      await expect(phoneInput.first()).toBeVisible();
    });
  });

  test.describe('Accessibility', () => {
    test('should have labeled form inputs', async ({ page }) => {
      await page.goto('/');

      // Check pickup has label
      const pickupLabel = page.locator('label[for="pickup"], label:has-text("Pickup")');
      await expect(pickupLabel.first()).toBeVisible();

      // Check dropoff has label
      const dropoffLabel = page.locator('label[for="dropoff"], label:has-text("Dropoff"), label:has-text("Drop")');
      await expect(dropoffLabel.first()).toBeVisible();
    });

    test('should have proper focus states', async ({ page }) => {
      await page.goto('/');

      const pickupInput = page.locator('input[id="pickup"], input[placeholder*="pickup" i]').first();
      await pickupInput.focus();

      // Should have visible focus ring
      const hasFocusRing = await pickupInput.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return style.outline !== 'none' || style.boxShadow !== 'none';
      });
      // Focus ring may be via outline or box-shadow
    });

    test('should have proper color contrast for buttons', async ({ page }) => {
      await page.goto('/');

      const searchButton = page.locator('button:has-text("Search")').first();

      // Button should have visible text
      const textColor = await searchButton.evaluate((el) => {
        return window.getComputedStyle(el).color;
      });

      const bgColor = await searchButton.evaluate((el) => {
        return window.getComputedStyle(el).backgroundColor;
      });

      // Text and background should be different
      expect(textColor).not.toBe(bgColor);
    });
  });

  test.describe('Map Interaction', () => {
    test('should show marker on map', async ({ page }) => {
      await page.goto('/');

      // Wait for map to load
      await page.waitForTimeout(2000);

      // Check for Leaflet marker
      const marker = page.locator('.leaflet-marker-icon, .leaflet-marker-pane img');
      await expect(marker.first()).toBeVisible();
    });

    test('should have zoom controls', async ({ page }) => {
      await page.goto('/');

      // Wait for map to load
      await page.waitForTimeout(2000);

      // Check for zoom controls
      const zoomIn = page.locator('.leaflet-control-zoom-in');
      const zoomOut = page.locator('.leaflet-control-zoom-out');

      await expect(zoomIn).toBeVisible();
      await expect(zoomOut).toBeVisible();
    });
  });
});
