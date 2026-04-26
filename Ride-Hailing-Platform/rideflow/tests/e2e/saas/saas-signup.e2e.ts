import { test, expect } from '@playwright/test';
import { LandingPage } from './page-objects/LandingPage';
import { createTestUser, createTestTenant } from './fixtures/test-data';

test.describe('SaaS Signup and Onboarding Flow', () => {
  test.describe.configure({ mode: 'serial' });

  test('visitor can see landing page with pricing', async ({ page }) => {
    const landing = new LandingPage(page);
    await landing.goto();

    await landing.expectLoaded();

    // Verify hero section has meaningful content
    await expect(landing.heroHeading).toHaveText(/.+/);

    // Scroll to and verify pricing section
    await landing.scrollToPricing();
    await landing.expectPricingVisible();
    await landing.expectPricingPlansDisplayed();

    // Verify navigation contains login/signup links
    await expect(landing.loginLink).toBeVisible();
    await expect(landing.signupButton).toBeVisible();

    // Verify footer is present (basic page completeness)
    await expect(landing.footer).toBeVisible();
  });

  test('visitor can submit email to start trial', async ({ page }) => {
    const landing = new LandingPage(page);
    const testUser = createTestUser();

    await landing.goto();
    await landing.expectLoaded();

    await landing.submitTrialEmail(testUser.email);

    // Expect either a success message or redirect to signup page
    const successVisible = await landing.trialSuccessMessage.isVisible().catch(() => false);
    const redirectedToSignup = page.url().includes('/signup') || page.url().includes('/register');

    expect(successVisible || redirectedToSignup).toBe(true);
  });

  test('new user can complete signup form', async ({ page }) => {
    const testUser = createTestUser();

    await page.goto('/signup');

    // Fill out registration form
    await page.getByLabel(/first name/i).fill(testUser.firstName);
    await page.getByLabel(/last name/i).fill(testUser.lastName);
    await page.getByLabel(/email/i).fill(testUser.email);
    await page.getByLabel(/^password$/i).fill(testUser.password);

    // Look for confirm password field (may or may not exist)
    const confirmPassword = page.getByLabel(/confirm password|repeat password/i);
    if (await confirmPassword.isVisible().catch(() => false)) {
      await confirmPassword.fill(testUser.password);
    }

    // Accept terms if checkbox exists
    const termsCheckbox = page.getByRole('checkbox', { name: /terms|agree/i });
    if (await termsCheckbox.isVisible().catch(() => false)) {
      await termsCheckbox.check();
    }

    // Submit the form
    await page.getByRole('button', { name: /sign up|create account|register|get started/i }).click();

    // Expect redirect to verification or onboarding
    await expect(page).toHaveURL(/\/(verify|onboarding|dashboard|confirm)/);
  });

  test('new user sees email verification prompt', async ({ page }) => {
    const testUser = createTestUser();

    await page.goto('/signup');

    // Complete signup
    await page.getByLabel(/first name/i).fill(testUser.firstName);
    await page.getByLabel(/last name/i).fill(testUser.lastName);
    await page.getByLabel(/email/i).fill(testUser.email);
    await page.getByLabel(/^password$/i).fill(testUser.password);

    const confirmPassword = page.getByLabel(/confirm password|repeat password/i);
    if (await confirmPassword.isVisible().catch(() => false)) {
      await confirmPassword.fill(testUser.password);
    }

    const termsCheckbox = page.getByRole('checkbox', { name: /terms|agree/i });
    if (await termsCheckbox.isVisible().catch(() => false)) {
      await termsCheckbox.check();
    }

    await page.getByRole('button', { name: /sign up|create account|register|get started/i }).click();

    // Verify the email verification prompt is displayed
    const verificationPrompt = page.locator(
      '[data-testid="verify-email"], :text-matches("verify your email|check your email|confirmation.*sent", "i")',
    );
    await expect(verificationPrompt).toBeVisible();

    // Verify the user's email is referenced in the prompt
    await expect(page.locator(`text=${testUser.email}`).or(
      page.locator(':text-matches("email.*sent|check.*inbox", "i")'),
    )).toBeVisible();
  });

  test('user can create a new tenant after verification', async ({ page }) => {
    const testUser = createTestUser();
    const testTenant = createTestTenant();

    // Simulate a verified user arriving at tenant creation
    // In a real flow, the user would click a verification link first
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(testUser.email);
    await page.getByLabel(/password/i).fill(testUser.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();

    // Navigate to tenant creation (may auto-redirect or require navigation)
    const onTenantCreation = page.url().includes('/tenant') || page.url().includes('/onboarding');
    if (!onTenantCreation) {
      await page.goto('/create-tenant');
    }

    // Fill tenant creation form
    const tenantNameInput = page.getByLabel(/organization name|company name|tenant name/i)
      .or(page.getByPlaceholder(/organization|company|tenant/i));
    await tenantNameInput.fill(testTenant.name);

    const slugInput = page.getByLabel(/slug|subdomain|url/i);
    if (await slugInput.isVisible().catch(() => false)) {
      await slugInput.fill(testTenant.slug);
    }

    const industrySelect = page.getByRole('combobox', { name: /industry/i })
      .or(page.getByLabel(/industry/i));
    if (await industrySelect.isVisible().catch(() => false)) {
      await industrySelect.selectOption({ label: testTenant.industry });
    }

    // Submit tenant creation
    await page.getByRole('button', { name: /create|continue|next/i }).click();

    // Expect redirect to onboarding or dashboard
    await expect(page).toHaveURL(/\/(onboarding|dashboard|setup)/);
  });

  test('user sees onboarding wizard after tenant creation', async ({ page }) => {
    const testUser = createTestUser();
    const testTenant = createTestTenant();

    // Login and navigate to post-tenant-creation onboarding
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(testUser.email);
    await page.getByLabel(/password/i).fill(testUser.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();

    // Navigate to onboarding if not auto-redirected
    if (!page.url().includes('/onboarding')) {
      await page.goto('/onboarding');
    }

    // Verify onboarding wizard is displayed
    const onboardingWizard = page.locator(
      '[data-testid="onboarding-wizard"], [role="progressbar"], .onboarding, .wizard, .stepper',
    );
    await expect(onboardingWizard.first()).toBeVisible();

    // Verify there are steps/progress indicators
    const steps = page.locator(
      '[data-testid="onboarding-step"], .step, [role="tab"], [aria-label*="step"]',
    );
    const stepCount = await steps.count();
    expect(stepCount).toBeGreaterThan(0);

    // Verify a "Next" or "Continue" button is available
    const nextButton = page.getByRole('button', { name: /next|continue|get started/i });
    await expect(nextButton).toBeVisible();
  });
});
