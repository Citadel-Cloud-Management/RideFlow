/**
 * Global Setup for E2E Tests
 * Runs once before all tests
 */

import { config } from './config';
import { apiClient } from './utils/api-client';
import { sleep } from './utils/test-helpers';

export default async function globalSetup(): Promise<void> {
  console.log('\n🚀 Starting E2E Test Suite Setup...\n');

  // Wait for services to be ready
  const maxRetries = 10;
  const retryDelay = 3000;

  for (const [name, url] of Object.entries(config.services)) {
    let isReady = false;

    for (let i = 0; i < maxRetries; i++) {
      try {
        const healthUrl = `${url}/health`;
        console.log(`  Checking ${name} at ${healthUrl}...`);

        const response = await apiClient.get(healthUrl);

        if (response.status === 200) {
          console.log(`  ✓ ${name} is ready`);
          isReady = true;
          break;
        }
      } catch (error) {
        if (i < maxRetries - 1) {
          console.log(`  Waiting for ${name}... (attempt ${i + 1}/${maxRetries})`);
          await sleep(retryDelay);
        }
      }
    }

    if (!isReady) {
      console.warn(`  ⚠ ${name} may not be ready, continuing anyway...`);
    }
  }

  console.log('\n✅ E2E Test Setup Complete\n');
}
