import { Page, Locator, expect } from '@playwright/test';
import { timeouts, selectors } from '../fixtures/test-data';

/**
 * Base Page Object Model
 * Contains common methods and selectors shared across all pages
 */
export class BasePage {
  readonly page: Page;

  // Common locators
  readonly loadingSpinner: Locator;
  readonly errorMessage: Locator;
  readonly successMessage: Locator;
  readonly toast: Locator;
  readonly modal: Locator;

  constructor(page: Page) {
    this.page = page;
    this.loadingSpinner = page.locator(selectors.common.loadingSpinner);
    this.errorMessage = page.locator(selectors.common.errorMessage);
    this.successMessage = page.locator(selectors.common.successMessage);
    this.toast = page.locator(selectors.common.toast);
    this.modal = page.locator(selectors.common.modal);
  }

  /**
   * Navigate to a specific path
   */
  async goto(path: string) {
    await this.page.goto(path);
    await this.waitForPageLoad();
  }

  /**
   * Wait for page to fully load
   */
  async waitForPageLoad() {
    await this.page.waitForLoadState('networkidle', { timeout: timeouts.navigation });
  }

  /**
   * Wait for loading spinner to disappear
   */
  async waitForLoadingComplete() {
    try {
      await this.loadingSpinner.waitFor({ state: 'hidden', timeout: timeouts.medium });
    } catch {
      // Spinner may not exist, which is fine
    }
  }

  /**
   * Check if error message is visible
   */
  async hasErrorMessage(text?: string) {
    if (text) {
      return await this.page.locator(`text=${text}`).isVisible();
    }
    return await this.errorMessage.isVisible();
  }

  /**
   * Get error message text
   */
  async getErrorMessage(): Promise<string> {
    await this.errorMessage.waitFor({ state: 'visible', timeout: timeouts.short });
    return await this.errorMessage.textContent() || '';
  }

  /**
   * Check if toast notification is visible
   */
  async hasToast(text?: string) {
    if (text) {
      return await this.page.locator(`[role="status"]:has-text("${text}")`).isVisible();
    }
    return await this.toast.isVisible();
  }

  /**
   * Wait for toast notification
   */
  async waitForToast(text?: string) {
    if (text) {
      await this.page.locator(`[role="status"]:has-text("${text}")`).waitFor({
        state: 'visible',
        timeout: timeouts.medium,
      });
    } else {
      await this.toast.waitFor({ state: 'visible', timeout: timeouts.medium });
    }
  }

  /**
   * Click button by text
   */
  async clickButton(text: string) {
    await this.page.click(`button:has-text("${text}")`);
  }

  /**
   * Click link by text
   */
  async clickLink(text: string) {
    await this.page.click(`a:has-text("${text}")`);
  }

  /**
   * Fill input by label
   */
  async fillByLabel(label: string, value: string) {
    await this.page.fill(`input[aria-label="${label}"], label:has-text("${label}") + input`, value);
  }

  /**
   * Check if element is visible
   */
  async isVisible(selector: string): Promise<boolean> {
    return await this.page.locator(selector).isVisible();
  }

  /**
   * Wait for element to be visible
   */
  async waitForElement(selector: string, timeout = timeouts.medium) {
    await this.page.locator(selector).waitFor({ state: 'visible', timeout });
  }

  /**
   * Get text content of element
   */
  async getText(selector: string): Promise<string> {
    return (await this.page.locator(selector).textContent()) || '';
  }

  /**
   * Take a screenshot
   */
  async screenshot(name: string) {
    await this.page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
  }

  /**
   * Check if modal is open
   */
  async isModalOpen(): Promise<boolean> {
    return await this.modal.isVisible();
  }

  /**
   * Close modal
   */
  async closeModal() {
    const closeButton = this.page.locator('[role="dialog"] button[aria-label="Close"], [role="dialog"] button:has-text("Cancel")');
    if (await closeButton.isVisible()) {
      await closeButton.click();
    }
  }

  /**
   * Assert URL contains path
   */
  async assertUrlContains(path: string) {
    await expect(this.page).toHaveURL(new RegExp(path));
  }

  /**
   * Assert page has title
   */
  async assertTitle(title: string) {
    await expect(this.page).toHaveTitle(new RegExp(title, 'i'));
  }

  /**
   * Get current URL
   */
  getCurrentUrl(): string {
    return this.page.url();
  }

  /**
   * Refresh the page
   */
  async refresh() {
    await this.page.reload();
    await this.waitForPageLoad();
  }

  /**
   * Go back
   */
  async goBack() {
    await this.page.goBack();
    await this.waitForPageLoad();
  }

  /**
   * Clear local storage
   */
  async clearStorage() {
    await this.page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  }
}
