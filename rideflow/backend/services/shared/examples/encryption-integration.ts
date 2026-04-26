/**
 * Example: Integrating PII Encryption in Services
 *
 * This file demonstrates how to integrate the PII encryption middleware
 * into your Prisma-based services.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import { PrismaClient } from '@prisma/client';
import {
  createPrismaEncryptionMiddleware,
  createEncryptionService,
  runEncryptionMigration,
  verifyEncryption,
  FieldEncryptionService,
  generateEncryptionKey,
} from '../src/security/encryption';

// ===========================================
// BASIC INTEGRATION
// ===========================================

/**
 * Create a Prisma client with encryption middleware
 */
export function createPrismaWithEncryption(): PrismaClient {
  const prisma = new PrismaClient();

  // Add encryption middleware
  prisma.$use(
    createPrismaEncryptionMiddleware({
      // Enable debug logging in development
      debug: process.env.NODE_ENV === 'development',
    }),
  );

  return prisma;
}

// ===========================================
// ADVANCED INTEGRATION WITH CUSTOM SERVICE
// ===========================================

/**
 * Example service that handles PII data with encryption
 */
export class UserServiceWithEncryption {
  private prisma: PrismaClient;
  private encryptionService: FieldEncryptionService;

  constructor() {
    this.prisma = new PrismaClient();
    this.encryptionService = createEncryptionService({
      enableDeterministicEncryption: true,
    });

    // Add encryption middleware
    this.prisma.$use(
      createPrismaEncryptionMiddleware({
        encryptionService: this.encryptionService,
        debug: false,
      }),
    );
  }

  /**
   * Create a new user - PII fields are automatically encrypted
   */
  async createUser(data: {
    email: string;
    phone: string;
    firstName: string;
    lastName: string;
  }) {
    // The middleware automatically encrypts email, phone, firstName, lastName
    const user = await this.prisma.user.create({
      data: {
        email: data.email,
        phone: data.phone,
        firstName: data.firstName,
        lastName: data.lastName,
        role: 'rider',
        status: 'active',
      },
    });

    // The result is automatically decrypted
    console.log('Created user:', user.email, user.firstName);
    return user;
  }

  /**
   * Find user by email - works with deterministic encryption
   */
  async findByEmail(email: string) {
    // The middleware transforms the where clause to search encrypted email
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  /**
   * Find user by phone - works with deterministic encryption
   */
  async findByPhone(phone: string) {
    return this.prisma.user.findUnique({
      where: { phone },
    });
  }

  /**
   * Search users using hash-based lookup
   * For fields that support search hashes
   */
  async searchByEmailHash(email: string) {
    // Create the search hash manually for complex queries
    const emailHash = this.encryptionService.createSearchHash(email);

    return this.prisma.user.findFirst({
      where: {
        // Use the hash column for lookup
        // (requires adding emailHash column to schema)
        emailHash,
      },
    });
  }

  /**
   * Update user - PII fields in update are automatically encrypted
   */
  async updateUser(
    userId: string,
    data: Partial<{
      email: string;
      phone: string;
      firstName: string;
      lastName: string;
    }>,
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data,
    });
  }

  async disconnect() {
    await this.prisma.$disconnect();
  }
}

// ===========================================
// MIGRATION EXAMPLE
// ===========================================

/**
 * Example: Run encryption migration for a service
 */
export async function runMigrationExample() {
  const prisma = new PrismaClient();

  try {
    // Run in dry-run mode first to see what would be encrypted
    console.log('Running migration in dry-run mode...');
    await runEncryptionMigration({
      serviceName: 'user-service',
      prisma,
      dryRun: true,
      batchSize: 100,
      models: ['User', 'Profile', 'Address', 'EmergencyContact'],
      onProgress: (model, processed, total) => {
        console.log(`${model}: ${processed}/${total}`);
      },
      onError: (model, recordId, error) => {
        console.error(`Error in ${model}/${recordId}:`, error.message);
      },
    });

    // If dry-run looks good, run the actual migration
    console.log('\nRunning actual migration...');
    const result = await runEncryptionMigration({
      serviceName: 'user-service',
      prisma,
      dryRun: false,
      batchSize: 100,
      models: ['User', 'Profile', 'Address', 'EmergencyContact'],
    });

    console.log('Migration complete!');
    console.log(`Encrypted ${result.totalEncrypted} records`);
    console.log(`Skipped ${result.totalSkipped} already-encrypted records`);
    console.log(`Errors: ${result.totalErrors}`);
  } finally {
    await prisma.$disconnect();
  }
}

// ===========================================
// VERIFICATION EXAMPLE
// ===========================================

/**
 * Example: Verify that encryption is working correctly
 */
export async function verifyEncryptionExample() {
  const prisma = new PrismaClient();

  try {
    const result = await verifyEncryption(prisma, 'User', 10);

    if (result.success) {
      console.log('Encryption verification passed:', result.message);
    } else {
      console.error('Encryption verification failed:', result.message);
    }
  } finally {
    await prisma.$disconnect();
  }
}

// ===========================================
// KEY GENERATION EXAMPLE
// ===========================================

/**
 * Example: Generate a new encryption key
 */
export function generateNewKey() {
  const key = generateEncryptionKey();
  console.log('Generated encryption key (add to .env as PII_ENCRYPTION_KEY):');
  console.log(key);
  return key;
}

// ===========================================
// DIRECT ENCRYPTION EXAMPLE
// ===========================================

/**
 * Example: Use encryption service directly (for non-Prisma use cases)
 */
export function directEncryptionExample() {
  const service = createEncryptionService({
    enableDeterministicEncryption: true,
  });

  // Randomized encryption (most secure, but not searchable)
  const email = 'user@example.com';
  const encryptedEmail = service.encrypt(email);
  const decryptedEmail = service.decrypt(encryptedEmail);
  console.log(`Original: ${email}`);
  console.log(`Encrypted: ${encryptedEmail}`);
  console.log(`Decrypted: ${decryptedEmail}`);

  // Deterministic encryption (searchable)
  const phone = '+1234567890';
  const encryptedPhone = service.encryptDeterministic(phone);
  const encryptedPhone2 = service.encryptDeterministic(phone);
  console.log(`\nDeterministic encryption produces same output:`);
  console.log(`First:  ${encryptedPhone}`);
  console.log(`Second: ${encryptedPhone2}`);
  console.log(`Match: ${encryptedPhone === encryptedPhone2}`);

  // Search hash (for indexed lookups)
  const hash = service.createSearchHash(email);
  console.log(`\nSearch hash for email: ${hash}`);

  // Bulk encryption
  const userData = {
    email: 'test@example.com',
    phone: '+1234567890',
    firstName: 'John',
    lastName: 'Doe',
    otherField: 'not encrypted',
  };

  const encrypted = service.encryptFields(
    userData,
    ['email', 'phone', 'firstName', 'lastName'],
    ['email', 'phone'], // Deterministic for these fields
  );

  console.log('\nBulk encrypted object:', encrypted);

  const decrypted = service.decryptFields(encrypted, [
    'email',
    'phone',
    'firstName',
    'lastName',
  ]);

  console.log('Decrypted object:', decrypted);
}

// ===========================================
// USAGE IN app.ts or main.ts
// ===========================================

/*
// In your service's main file (e.g., src/index.ts or src/app.ts):

import { PrismaClient } from '@prisma/client';
import { createPrismaEncryptionMiddleware } from '@rideflow/shared/security/encryption';

// Create Prisma client
const prisma = new PrismaClient();

// Add encryption middleware
prisma.$use(createPrismaEncryptionMiddleware({
  debug: process.env.NODE_ENV !== 'production',
}));

// Export the configured client
export { prisma };

// Or use it directly
const user = await prisma.user.create({
  data: {
    email: 'user@example.com',  // Automatically encrypted
    phone: '+1234567890',        // Automatically encrypted
    firstName: 'John',           // Automatically encrypted
    lastName: 'Doe',             // Automatically encrypted
    role: 'rider',
    status: 'active',
  },
});

// Decrypted automatically when read
console.log(user.email); // 'user@example.com'
*/
