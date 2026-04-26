import { type Locator, type Page, expect } from '@playwright/test';

/**
 * Page Object for the RideFlow SaaS landing page.
 *
 * Covers: hero section, pricing cards, trial signup CTA, navigation.
 */
export class LandingPage {
  // -- Navigation --
  readonly nav: Locator;
  readonly logoLink: Locator;
  readonly loginLink: Locator;
  readonly signupButton: Locator;

  // -- Hero --
  readonly heroHeading: Locator;
  readonly heroSubheading: Locator;
  readonly heroCtaButton: Locator;

  // -- Pricing --
  readonly pricingSection: Locator;
  readonly pricingCards: Locator;
  readonly starterCard: Locator;
  readonly growthCard: Locator;
  readonly enterpriseCard: Locator;

  // -- Trial signup --
  readonly trialEmailInput: Locator;
  readonly trialSubmitButton: Locator;
  readonly trialSuccessMessage: Locator;

  // -- Footer --
  readonly footer: Locator;

  constructor(private readonly page: Page) {
    // Navigation
    this.nav = page.getByRole('navigation');
    this.logoLink = page.getByRole('link', { name: /rideflow/i });
    this.loginLink = page.getByRole('link', { name: /log\s*in|sign\s*in/i });
    this.signupButton = page.getByRole('link', { name: /get started|sign up|start free/i });

    // Hero
    this.heroHeading = page.getByRole('heading', { level: 1 });
    this.heroSubheading = page.locator('[data-testid="hero-subtitle"], .hero p, main h1 + p');
    this.heroCtaButton = page.getByRole('link', { name: /start.*trial|get started|try free/i }).first();

    // Pricing
    this.pricingSection = page.locator('[data-testid="pricing"], #pricing, section:has(h2:text-matches("pricing", "i"))');
    this.pricingCards = page.locator('[data-testid="pricing-card"], [role="article"], .pricing-card');
    this.starterCard = page.locator('[data-testid="plan-starter"], :text-matches("starter", "i")').first();
    this.growthCard = page.locator('[data-testid="plan-growth"], :text-matches("growth", "i")').first();
    this.enterpriseCard = page.locator('[data-testid="plan-enterprise"], :text-matches("enterprise", "i")').first();

    // Trial signup (inline form on landing page)
    this.trialEmailInput = page.getByRole('textbox', { name: /email/i }).first();
    this.trialSubmitButton = page.getByRole('button', { name: /start.*trial|get started|try free/i }).first();
    this.trialSuccessMessage = page.locator('[data-testid="trial-success"], [role="alert"]:has-text("check your email"), .success-message');

    // Footer
    this.footer = page.getByRole('contentinfo');
  }

  // -- Actions --

  async goto(): Promise<void> {
    await this.page.goto('/');
  }

  async navigateToLogin(): Promise<void> {
    await this.loginLink.click();
    await this.page.waitForURL(/\/login/);
  }

  async navigateToSignup(): Promise<void> {
    await this.signupButton.click();
    await this.page.waitForURL(/\/signup|\/register|\/get-started/);
  }

  async scrollToPricing(): Promise<void> {
    await this.pricingSection.scrollIntoViewIfNeeded();
  }

  async submitTrialEmail(email: string): Promise<void> {
    await this.trialEmailInput.fill(email);
    await this.trialSubmitButton.click();
  }

  // -- Assertions --

  async expectLoaded(): Promise<void> {
    await expect(this.heroHeading).toBeVisible();
    await expect(this.nav).toBeVisible();
  }

  async expectPricingVisible(): Promise<void> {
    await expect(this.pricingSection).toBeVisible();
  }

  async expectTrialSuccess(): Promise<void> {
    await expect(this.trialSuccessMessage).toBeVisible();
  }

  async expectPricingPlansDisplayed(): Promise<void> {
    await expect(this.starterCard).toBeVisible();
    await expect(this.growthCard).toBeVisible();
    await expect(this.enterpriseCard).toBeVisible();
  }
}
