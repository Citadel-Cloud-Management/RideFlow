/**
 * Field-Level Encryption Module
 *
 * Provides application-level encryption for PII data protection.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

export {
  FieldEncryptionService,
  EncryptionConfig,
  EncryptedValue,
  createEncryptionService,
  generateEncryptionKey,
} from './fieldEncryption';

export {
  KMSEncryptionService,
  KMSConfig,
  DataKeyResult,
  EnvelopeEncryptedData,
  createKMSEncryptionService,
  getKeyRotationSchedule,
} from './kmsEncryption';

export {
  PII_FIELDS,
  PIIFieldConfig,
  getPIIFieldsForModel,
  isPIIField,
  SEARCHABLE_PII_FIELDS,
  getModelsWithPII,
  getFieldsNeedingSearchHash,
  getFieldConfig,
} from './piiFields';

export {
  createPrismaEncryptionMiddleware,
  PrismaEncryptionMiddlewareOptions,
  Encrypted,
  getEncryptedFields,
} from './prismaMiddleware';

export {
  runEncryptionMigration,
  verifyEncryption,
} from './migrations';
