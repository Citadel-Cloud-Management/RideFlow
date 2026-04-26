import { test, expect } from '@playwright/test';
import {
  EXISTING_TENANT_ADMIN,
  SERVICE_URLS,
  loginViaUi,
  loginViaApi,
  createApiKeyPayload,
} from './fixtures/test-data';

test.describe('SaaS API Key Management', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUi(page, EXISTING_TENANT_ADMIN);
  });

  test('tenant admin can generate new API key', async ({ page }) => {
    await page.goto('/dashboard/api-keys');

    // Verify API keys page is loaded
    const heading = page.getByRole('heading', { name: /api keys|developer/i });
    await expect(heading).toBeVisible();

    // Click the create/generate button
    const createButton = page.getByRole('button', { name: /create|generate|new.*key/i });
    await expect(createButton).toBeVisible();
    await createButton.click();

    // Fill the key creation form (name and scopes)
    const keyPayload = createApiKeyPayload();

    const nameInput = page.getByLabel(/name|label|description/i)
      .or(page.getByPlaceholder(/name|label/i));
    await nameInput.fill(keyPayload.name);

    // Select scopes if available
    for (const scope of keyPayload.scopes) {
      const scopeCheckbox = page.getByRole('checkbox', { name: new RegExp(scope, 'i') });
      if (await scopeCheckbox.isVisible().catch(() => false)) {
        await scopeCheckbox.check();
      }
    }

    // Submit
    const submitButton = page.getByRole('button', { name: /create|generate|save/i }).last();
    await submitButton.click();

    // Verify the key was created (success message or key displayed)
    const keyCreated = page.locator(
      '[data-testid="api-key-value"], [data-testid="api-key-created"], ' +
      ':text-matches("key.*created|successfully generated", "i"), code, .api-key-display',
    );
    await expect(keyCreated.first()).toBeVisible();
  });

  test('API key is shown only once after creation', async ({ page }) => {
    await page.goto('/dashboard/api-keys');

    // Create a new key
    const createButton = page.getByRole('button', { name: /create|generate|new.*key/i });
    await createButton.click();

    const keyPayload = createApiKeyPayload();
    const nameInput = page.getByLabel(/name|label|description/i)
      .or(page.getByPlaceholder(/name|label/i));
    await nameInput.fill(keyPayload.name);

    const submitButton = page.getByRole('button', { name: /create|generate|save/i }).last();
    await submitButton.click();

    // Verify the full key is displayed
    const keyDisplay = page.locator(
      '[data-testid="api-key-value"], code.api-key, .key-value, input[readonly][type="text"]',
    );
    await expect(keyDisplay.first()).toBeVisible();
    const keyValue = await keyDisplay.first().textContent() ?? await keyDisplay.first().inputValue();
    expect(keyValue).toBeTruthy();
    expect(keyValue.length).toBeGreaterThan(10);

    // Verify there is a warning that the key will not be shown again
    const oneTimeWarning = page.locator(
      ':text-matches("only.*once|won.*be shown again|copy.*now|save.*key", "i")',
    );
    await expect(oneTimeWarning.first()).toBeVisible();

    // Verify a copy button exists for convenience
    const copyButton = page.getByRole('button', { name: /copy/i })
      .or(page.locator('[data-testid="copy-key"]'));
    await expect(copyButton.first()).toBeVisible();

    // Close the modal/dialog or navigate away
    const closeButton = page.getByRole('button', { name: /close|done|ok|got it/i });
    if (await closeButton.isVisible().catch(() => false)) {
      await closeButton.click();
    }

    // Verify the full key is no longer visible in the list
    // Keys in the list should be masked (showing only last few characters)
    const keyList = page.locator('[data-testid="api-key-list"], .api-keys-table, table');
    if (await keyList.isVisible().catch(() => false)) {
      const maskedKey = page.locator(':text-matches("\\*{3,}|•{3,}|\\.{3,}", "")');
      // The list should show masked versions, not the full key
      const fullKeyVisible = await page.locator(`text=${keyValue}`).isVisible().catch(() => false);
      expect(fullKeyVisible).toBe(false);
    }
  });

  test('tenant admin can revoke an API key', async ({ page }) => {
    await page.goto('/dashboard/api-keys');

    // Find an existing key row
    const keyRow = page.locator(
      '[data-testid="api-key-row"], tr:has([data-testid="key-name"]), .api-key-item',
    ).first();
    await expect(keyRow).toBeVisible();

    // Get the key name for verification
    const keyName = await keyRow.locator('[data-testid="key-name"], td:first-child, .key-name')
      .first()
      .textContent();

    // Click revoke/delete button
    const revokeButton = keyRow.getByRole('button', { name: /revoke|delete|remove/i })
      .or(keyRow.locator('[data-testid="revoke-key"]'));
    await revokeButton.click();

    // Confirm the revocation in the confirmation dialog
    const confirmDialog = page.getByRole('dialog').or(page.locator('[data-testid="confirm-dialog"]'));
    if (await confirmDialog.isVisible().catch(() => false)) {
      const confirmButton = confirmDialog.getByRole('button', { name: /confirm|revoke|yes|delete/i });
      await confirmButton.click();
    }

    // Verify success message
    const successMessage = page.locator(
      '[role="alert"]:text-matches("revoked|deleted|removed", "i"), ' +
      '[data-testid="toast"]:text-matches("revoked|deleted", "i"), ' +
      ':text-matches("key.*revoked|successfully.*removed", "i")',
    );
    await expect(successMessage.first()).toBeVisible({ timeout: 5000 });

    // Verify the key is no longer in the active list (or shows as revoked)
    if (keyName) {
      const revokedKey = page.locator(
        `[data-testid="api-key-row"]:has-text("${keyName}"):has-text("revoked"), ` +
        `tr:has-text("${keyName}"):has-text("revoked")`,
      );
      const stillVisible = await page.locator(`[data-testid="api-key-row"]:has-text("${keyName}")`).isVisible().catch(() => false);

      // Key is either removed from list or marked as revoked
      if (stillVisible) {
        await expect(revokedKey).toBeVisible();
      }
    }
  });

  test('revoked API key returns 401', async ({ page, request }) => {
    // Get auth token for API calls
    const token = await loginViaApi(request, EXISTING_TENANT_ADMIN);

    // Create a new API key via the API
    const createResponse = await request.post(
      `${SERVICE_URLS.tenant}/api/v1/api-keys`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: createApiKeyPayload(),
      },
    );
    expect(createResponse.status()).toBeLessThan(300);

    const createBody = await createResponse.json();
    const apiKey = createBody.data?.key ?? createBody.key ?? '';
    const keyId = createBody.data?.id ?? createBody.id ?? '';
    expect(apiKey).toBeTruthy();

    // Verify the key works before revocation
    const validResponse = await request.get(
      `${SERVICE_URLS.tenant}/api/v1/health`,
      {
        headers: { 'X-API-Key': apiKey },
      },
    );
    // Key should authenticate (200 or other success)
    expect(validResponse.status()).toBeLessThan(400);

    // Revoke the key via API
    const revokeResponse = await request.delete(
      `${SERVICE_URLS.tenant}/api/v1/api-keys/${keyId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    expect(revokeResponse.status()).toBeLessThan(300);

    // Verify the revoked key now returns 401
    const revokedResponse = await request.get(
      `${SERVICE_URLS.tenant}/api/v1/health`,
      {
        headers: { 'X-API-Key': apiKey },
      },
    );
    expect(revokedResponse.status()).toBe(401);
  });
});
