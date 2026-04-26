import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { testCredentials, paths, timeouts } from '../../fixtures/test-data';

/**
 * Page Object Model for Driver Login Page
 */
export class DriverLoginPage extends BasePage {
  // Page locators
  readonly pageTitle: Locator;
  readonly driverBadge: Locator;
  readonly emailTab: Locator;
  readonly phoneTab: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly phoneInput: Locator;
  readonly countryCode: Locator;
  readonly rememberMeCheckbox: Locator;
  readonly signInButton: Locator;
  readonly sendOtpButton: Locator;
  readonly forgotPasswordLink: Locator;
  readonly registerLink: Locator;
  readonly errorAlert: Locator;
  readonly gradientBackground: Locator;

  constructor(page: Page) {
    super(page);

    this.pageTitle = page.locator('h1:has-text("RideFlow")');
    this.driverBadge = page.locator('text=Driver Portal');
    this.emailTab = page.locator('button:has-text("Email")');
    this.phoneTab = page.locator('button:has-text("Phone")');
    this.emailInput = page.locator('input#email');
    this.passwordInput = page.locator('input#password');
    this.phoneInput = page.locator('input#phone');
    this.countryCode = page.locator('text=+234');
    this.rememberMeCheckbox = page.locator('input#remember-me');
    this.signInButton = page.locator('button:has-text("Sign in")');
    this.sendOtpButton = page.locator('button:has-text("Send OTP")');
    this.forgotPasswordLink = page.locator('text=Forgot password?');
    this.registerLink = page.locator('text=become a driver partner');
    this.errorAlert = page.locator('[role="alert"], .text-red-500');
    this.gradientBackground = page.locator('.bg-gradient-to-br');
  }

  /**
   * Navigate to login page
   */
  async navigate() {
    await this.goto(paths.driver.login);
  }

  /**
   * Check if login page is displayed correctly with driver branding
   */
  async isDisplayed(): Promise<boolean> {
    await this.waitForPageLoad();
    return (
      (await this.pageTitle.isVisible()) &&
      (await this.driverBadge.isVisible())
    );
  }

  /**
   * Check if green gradient background is visible (driver-specific styling)
   */
  async hasDriverBranding(): Promise<boolean> {
    return await this.gradientBackground.isVisible();
  }

  /**
   * Switch to email login tab
   */
  async switchToEmailTab() {
    await this.emailTab.click();
    await expect(this.emailInput).toBeVisible();
  }

  /**
   * Switch to phone login tab
   */
  async switchToPhoneTab() {
    await this.phoneTab.click();
    await expect(this.phoneInput).toBeVisible();
  }

  /**
   * Login with email and password
   */
  async loginWithEmail(email: string, password: string) {
    await this.switchToEmailTab();
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.signInButton.click();
  }

  /**
   * Login with test driver credentials
   */
  async loginAsTestDriver() {
    await this.loginWithEmail(testCredentials.driver.email, testCredentials.driver.password);
    await this.page.waitForURL(paths.driver.home, { timeout: timeouts.navigation });
  }

  /**
   * Request OTP for phone login
   */
  async requestOtp(phone: string) {
    await this.switchToPhoneTab();
    await this.phoneInput.fill(phone);
    await this.sendOtpButton.click();
  }

  /**
   * Toggle remember me checkbox
   */
  async toggleRememberMe() {
    await this.rememberMeCheckbox.click();
  }

  /**
   * Click forgot password link
   */
  async clickForgotPassword() {
    await this.forgotPasswordLink.click();
  }

  /**
   * Click register link (become a driver partner)
   */
  async clickRegister() {
    await this.registerLink.click();
    await this.page.waitForURL(paths.driver.register, { timeout: timeouts.navigation });
  }

  /**
   * Check if loading spinner is visible
   */
  async isLoading(): Promise<boolean> {
    return await this.loadingSpinner.isVisible();
  }

  /**
   * Check if error is displayed
   */
  async hasError(): Promise<boolean> {
    return await this.errorAlert.isVisible();
  }

  /**
   * Get error message
   */
  async getError(): Promise<string> {
    if (await this.hasError()) {
      return (await this.errorAlert.textContent()) || '';
    }
    return '';
  }

  /**
   * Check if Send OTP button is enabled
   */
  async isSendOtpEnabled(): Promise<boolean> {
    return await this.sendOtpButton.isEnabled();
  }

  /**
   * Validate phone input with different lengths
   */
  async validatePhoneLength(phone: string): Promise<boolean> {
    await this.switchToPhoneTab();
    await this.phoneInput.fill(phone);
    return await this.sendOtpButton.isEnabled();
  }
}
