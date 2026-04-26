/**
 * Field-Level Encryption Utility for PII Data Protection
 *
 * This module provides application-level encryption for sensitive PII fields
 * using AES-256-GCM with optional AWS KMS integration for key management.
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import * as crypto from 'crypto';

// Encryption algorithm configuration
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits for GCM
const AUTH_TAG_LENGTH = 16; // 128 bits
const KEY_LENGTH = 32; // 256 bits
const SALT_LENGTH = 16;
const PBKDF2_ITERATIONS = 100000;

// Deterministic encryption uses AES-SIV-like approach for searchable fields
const DETERMINISTIC_IV_LENGTH = 16;

/**
 * Encrypted field format:
 * Version (1 byte) | IV (12 bytes) | Ciphertext | Auth Tag (16 bytes)
 *
 * For deterministic encryption:
 * Version (1 byte) | IV (16 bytes) | Ciphertext
 */
const ENCRYPTION_VERSION = 0x01;
const DETERMINISTIC_VERSION = 0x02;

export interface EncryptionConfig {
  /**
   * Master encryption key (256-bit / 32 bytes)
   * Should be loaded from environment or KMS
   */
  masterKey: Buffer;

  /**
   * Optional KMS configuration for key wrapping
   */
  kmsKeyArn?: string;

  /**
   * Key rotation version for key management
   */
  keyVersion?: number;

  /**
   * Enable deterministic encryption for searchable fields
   * WARNING: Less secure than randomized encryption
   */
  enableDeterministicEncryption?: boolean;
}

export interface EncryptedValue {
  /**
   * Base64-encoded encrypted data
   */
  ciphertext: string;

  /**
   * Key version used for encryption
   */
  keyVersion: number;

  /**
   * Whether deterministic encryption was used
   */
  isDeterministic: boolean;
}

export class FieldEncryptionService {
  private readonly masterKey: Buffer;
  private readonly keyVersion: number;
  private readonly deterministicKey?: Buffer;

  constructor(private readonly config: EncryptionConfig) {
    if (!config.masterKey || config.masterKey.length !== KEY_LENGTH) {
      throw new Error('Master key must be exactly 32 bytes (256 bits)');
    }

    this.masterKey = config.masterKey;
    this.keyVersion = config.keyVersion || 1;

    // Derive a separate key for deterministic encryption
    if (config.enableDeterministicEncryption) {
      this.deterministicKey = this.deriveKey(this.masterKey, 'deterministic');
    }
  }

  /**
   * Derives a key using HKDF-like expansion
   */
  private deriveKey(masterKey: Buffer, context: string): Buffer {
    const hmac = crypto.createHmac('sha256', masterKey);
    hmac.update(context);
    return hmac.digest();
  }

  /**
   * Encrypt a plaintext value using AES-256-GCM (randomized)
   * This provides the highest security but encrypted values cannot be searched
   */
  encrypt(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    try {
      const iv = crypto.randomBytes(IV_LENGTH);
      const cipher = crypto.createCipheriv(ALGORITHM, this.masterKey, iv, {
        authTagLength: AUTH_TAG_LENGTH,
      });

      const plaintextBuffer = Buffer.from(plaintext, 'utf8');
      const encrypted = Buffer.concat([
        cipher.update(plaintextBuffer),
        cipher.final(),
      ]);

      const authTag = cipher.getAuthTag();

      // Format: version | iv | ciphertext | authTag
      const result = Buffer.concat([
        Buffer.from([ENCRYPTION_VERSION]),
        iv,
        encrypted,
        authTag,
      ]);

      return result.toString('base64');
    } catch (error) {
      throw new Error(`Encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypt a ciphertext value
   */
  decrypt(ciphertext: string | null | undefined): string | null {
    if (ciphertext === null || ciphertext === undefined || ciphertext === '') {
      return null;
    }

    try {
      const data = Buffer.from(ciphertext, 'base64');

      if (data.length < 1 + IV_LENGTH + AUTH_TAG_LENGTH) {
        throw new Error('Invalid ciphertext: too short');
      }

      const version = data[0];

      if (version === ENCRYPTION_VERSION) {
        return this.decryptRandomized(data);
      } else if (version === DETERMINISTIC_VERSION) {
        return this.decryptDeterministic(data);
      } else {
        throw new Error(`Unsupported encryption version: ${version}`);
      }
    } catch (error) {
      throw new Error(`Decryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypt randomized (standard) encryption
   */
  private decryptRandomized(data: Buffer): string {
    const iv = data.subarray(1, 1 + IV_LENGTH);
    const authTag = data.subarray(data.length - AUTH_TAG_LENGTH);
    const encrypted = data.subarray(1 + IV_LENGTH, data.length - AUTH_TAG_LENGTH);

    const decipher = crypto.createDecipheriv(ALGORITHM, this.masterKey, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  }

  /**
   * Encrypt using deterministic encryption for searchable fields
   * Uses HMAC-derived IV to ensure same plaintext produces same ciphertext
   *
   * WARNING: This is less secure than randomized encryption.
   * Only use for fields that MUST be searchable.
   */
  encryptDeterministic(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    if (!this.deterministicKey) {
      throw new Error('Deterministic encryption is not enabled');
    }

    try {
      // Generate deterministic IV from plaintext using HMAC
      const ivHmac = crypto.createHmac('sha256', this.deterministicKey);
      ivHmac.update(plaintext);
      const iv = ivHmac.digest().subarray(0, DETERMINISTIC_IV_LENGTH);

      // Use AES-256-CTR for deterministic encryption (no auth tag needed as we use HMAC for integrity)
      const cipher = crypto.createCipheriv('aes-256-ctr', this.masterKey, iv);

      const plaintextBuffer = Buffer.from(plaintext, 'utf8');
      const encrypted = Buffer.concat([
        cipher.update(plaintextBuffer),
        cipher.final(),
      ]);

      // Add HMAC for integrity
      const hmac = crypto.createHmac('sha256', this.deterministicKey);
      hmac.update(encrypted);
      const mac = hmac.digest().subarray(0, 16);

      // Format: version | iv | ciphertext | mac
      const result = Buffer.concat([
        Buffer.from([DETERMINISTIC_VERSION]),
        iv,
        encrypted,
        mac,
      ]);

      return result.toString('base64');
    } catch (error) {
      throw new Error(`Deterministic encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypt deterministic encryption
   */
  private decryptDeterministic(data: Buffer): string {
    if (!this.deterministicKey) {
      throw new Error('Deterministic encryption is not enabled');
    }

    const iv = data.subarray(1, 1 + DETERMINISTIC_IV_LENGTH);
    const mac = data.subarray(data.length - 16);
    const encrypted = data.subarray(1 + DETERMINISTIC_IV_LENGTH, data.length - 16);

    // Verify HMAC
    const hmac = crypto.createHmac('sha256', this.deterministicKey);
    hmac.update(encrypted);
    const expectedMac = hmac.digest().subarray(0, 16);

    if (!crypto.timingSafeEqual(mac, expectedMac)) {
      throw new Error('Integrity check failed: MAC mismatch');
    }

    const decipher = crypto.createDecipheriv('aes-256-ctr', this.masterKey, iv);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  }

  /**
   * Create a searchable hash of a value for indexed lookups
   * Uses HMAC-SHA256 truncated to 32 bytes for security
   */
  createSearchHash(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    const hmac = crypto.createHmac('sha256', this.masterKey);
    hmac.update(plaintext.toLowerCase().trim()); // Normalize for consistent hashing
    return hmac.digest('hex');
  }

  /**
   * Encrypt multiple fields in an object
   */
  encryptFields<T extends Record<string, any>>(
    data: T,
    fieldsToEncrypt: (keyof T)[],
    deterministicFields: (keyof T)[] = [],
  ): T {
    const result = { ...data };

    for (const field of fieldsToEncrypt) {
      const value = result[field];
      if (value !== null && value !== undefined && typeof value === 'string') {
        if (deterministicFields.includes(field)) {
          result[field] = this.encryptDeterministic(value) as T[keyof T];
        } else {
          result[field] = this.encrypt(value) as T[keyof T];
        }
      }
    }

    return result;
  }

  /**
   * Decrypt multiple fields in an object
   */
  decryptFields<T extends Record<string, any>>(
    data: T,
    fieldsToDecrypt: (keyof T)[],
  ): T {
    const result = { ...data };

    for (const field of fieldsToDecrypt) {
      const value = result[field];
      if (value !== null && value !== undefined && typeof value === 'string') {
        result[field] = this.decrypt(value) as T[keyof T];
      }
    }

    return result;
  }

  /**
   * Rotate encryption key - re-encrypt data with new key
   */
  static async rotateEncryption(
    oldService: FieldEncryptionService,
    newService: FieldEncryptionService,
    encryptedData: string,
  ): Promise<string> {
    const decrypted = oldService.decrypt(encryptedData);
    if (decrypted === null) {
      return encryptedData;
    }
    const reEncrypted = newService.encrypt(decrypted);
    return reEncrypted || encryptedData;
  }
}

/**
 * Factory function to create encryption service from environment
 */
export function createEncryptionService(options?: {
  enableDeterministicEncryption?: boolean;
}): FieldEncryptionService {
  const masterKeyHex = process.env.PII_ENCRYPTION_KEY;
  const keyVersion = parseInt(process.env.PII_ENCRYPTION_KEY_VERSION || '1', 10);

  if (!masterKeyHex) {
    throw new Error(
      'PII_ENCRYPTION_KEY environment variable is required. ' +
      'Generate a 64-character hex string (256 bits): openssl rand -hex 32'
    );
  }

  // Validate hex format
  if (!/^[a-fA-F0-9]{64}$/.test(masterKeyHex)) {
    throw new Error(
      'PII_ENCRYPTION_KEY must be a 64-character hexadecimal string (256 bits)'
    );
  }

  const masterKey = Buffer.from(masterKeyHex, 'hex');

  return new FieldEncryptionService({
    masterKey,
    keyVersion,
    kmsKeyArn: process.env.AWS_KMS_KEY_ARN,
    enableDeterministicEncryption: options?.enableDeterministicEncryption ?? true,
  });
}

/**
 * Generate a new encryption key for use in PII_ENCRYPTION_KEY
 */
export function generateEncryptionKey(): string {
  return crypto.randomBytes(KEY_LENGTH).toString('hex');
}
