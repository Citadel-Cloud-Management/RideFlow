import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { testCredentials, paths, timeouts } from '../../fixtures/test-data';

/**
 * Page Object Model for Admin Login Page
 */
export class AdminLoginPage extends BasePage {
  // Page locators
  readonly pageTitle: Locator;
  readonly adminBadge: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly signInButton: Locator;
  readonly forgotPasswordLink: Locator;
  readonly resetLink: Locator;
  readonly errorAlert: Locator;
  readonly emptyFieldsError: Locator;

  constructor(page: Page) {
    super(page);

    this.pageTitle = page.locator('h1:has-text("RideFlow")');
    this.adminBadge = page.locator('text=Admin Dashboard');
    this.emailInput = page.locator('input[type="email"]');
    this.passwordInput = page.locator('input[type="password"]');
    this.signInButton = page.locator('button[type="submit"]');
    this.forgotPasswordLink = page.locator('text=Forgot your password?');
    this.resetLink = page.locator('text=Reset it here');
    this.errorAlert = page.locator('text=Invalid credentials').or(page.locator('text=Login failed'));
    this.emptyFieldsError = page.locator('text=Please fill in all fields');
  }

  /**
   * Navigate to login page
   */
  async navigate() {
    await this.goto(paths.admin.login);
  }

  /**
   * Check if login page is displayed correctly
   */
  async isDisplayed(): Promise<boolean> {
    await this.waitForPageLoad();
    return (
      (await this.pageTitle.isVisible()) &&
      (await this.adminBadge.isVisible()) &&
      (await this.signInButton.isVisible())
    );
  }

  /**
   * Login with email and password
   */
  async login(email: string, password: string) {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.signInButton.click();
  }

  /**
   * Login with test admin credentials
   */
  async loginAsTestAdmin() {
    await this.login(testCredentials.admin.email, testCredentials.admin.password);
    await this.page.waitForURL(paths.admin.dashboard, { timeout: timeouts.navigation });
  }

  /**
   * Submit empty form
   */
  async submitEmptyForm() {
    await this.signInButton.click();
  }

  /**
   * Login with invalid credentials
   */
  async loginWithInvalidCredentials() {
    await this.login('wrong@email.com', 'wrongpassword');
  }

  /**
   * Click forgot password link
   */
  async clickForgotPassword() {
    await this.forgotPasswordLink.click();
  }

  /**
   * Click reset link
   */
  async clickResetLink() {
    await this.resetLink.click();
  }

  /**
   * Check if loading spinner is visible
   */
  async isLoading(): Promise<boolean> {
    return await this.loadingSpinner.isVisible();
  }

  /**
   * Check if loading state shows "Signing in..."
   */
  async hasSigningInText(): Promise<boolean> {
    return await this.page.locator('text=Signing in...').isVisible();
  }

  /**
   * Check if error is displayed
   */
  async hasError(): Promise<boolean> {
    return await this.errorAlert.isVisible();
  }

  /**
   * Check if empty fields error is displayed
   */
  async hasEmptyFieldsError(): Promise<boolean> {
    return await this.emptyFieldsError.isVisible();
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
   * Check form elements are present
   */
  async hasFormElements(): Promise<boolean> {
    return (
      (await this.emailInput.isVisible()) &&
      (await this.passwordInput.isVisible()) &&
      (await this.signInButton.isVisible())
    );
  }

  /**
   * Check button text
   */
  async getButtonText(): Promise<string> {
    return (await this.signInButton.textContent()) || '';
  }
}
