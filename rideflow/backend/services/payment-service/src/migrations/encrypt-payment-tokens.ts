/**
 * Payment Token Encryption Migration Script
 *
 * This script migrates existing plaintext payment tokens to encrypted format.
 * Run this in a maintenance window after deploying the encryption utility.
 *
 * Usage:
 *   npx ts-node src/migrations/encrypt-payment-tokens.ts
 *
 * Prerequisites:
 *   1. Set PAYMENT_ENCRYPTION_KEY environment variable (64 hex chars)
 *   2. Backup the database before running
 *   3. Test in staging environment first
 */

import { PrismaClient } from '@prisma/client';
import { paymentCrypto } from '../utils/encryption';

const prisma = new PrismaClient();

async function migratePaymentTokens() {
  console.log('Starting payment token encryption migration...');

  // Get all payment methods with unencrypted tokens
  const paymentMethods = await prisma.paymentMethod.findMany({
    select: {
      id: true,
      provider_token: true,
    },
  });

  console.log(`Found ${paymentMethods.length} payment methods to process`);

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (const method of paymentMethods) {
    try {
      // Skip if already encrypted
      if (paymentCrypto.isEncrypted(method.provider_token)) {
        skipped++;
        continue;
      }

      // Encrypt the token
      const encryptedToken = paymentCrypto.encrypt(method.provider_token);

      // Update in database
      await prisma.paymentMethod.update({
        where: { id: method.id },
        data: { provider_token: encryptedToken },
      });

      migrated++;
      console.log(`Migrated payment method ${method.id}`);
    } catch (error) {
      failed++;
      console.error(`Failed to migrate payment method ${method.id}:`, error);
    }
  }

  console.log('\n=== Migration Complete ===');
  console.log(`Total: ${paymentMethods.length}`);
  console.log(`Migrated: ${migrated}`);
  console.log(`Skipped (already encrypted): ${skipped}`);
  console.log(`Failed: ${failed}`);

  await prisma.$disconnect();
}

// Run migration
migratePaymentTokens()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
