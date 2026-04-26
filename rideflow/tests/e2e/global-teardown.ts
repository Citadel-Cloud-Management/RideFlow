/**
 * Global Teardown for E2E Tests
 * Runs once after all tests
 */

export default async function globalTeardown(): Promise<void> {
  console.log('\n🧹 E2E Test Suite Teardown...\n');

  // Cleanup any test data if needed
  // In production, you might want to clean up test users, rides, etc.

  console.log('✅ E2E Test Teardown Complete\n');
}
