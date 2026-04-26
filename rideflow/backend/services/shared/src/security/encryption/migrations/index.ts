/**
 * PII Encryption Migration Utilities
 *
 * Provides tools for migrating existing data to encrypted format.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

export {
  runEncryptionMigration,
  verifyEncryption,
} from './encryptExistingData';
