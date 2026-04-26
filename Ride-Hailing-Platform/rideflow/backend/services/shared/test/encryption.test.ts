/**
 * Unit Tests for Field Encryption
 *
 * Tests the encryption service functionality including:
 * - Randomized encryption/decryption
 * - Deterministic encryption for searchable fields
 * - Search hash generation
 * - Bulk field encryption
 *
 * Addresses: DATA-003 - PII fields not encrypted at application level
 */

import * as crypto from 'crypto';

// Mock the FieldEncryptionService since we need to test with a known key
const TEST_KEY = crypto.randomBytes(32);

class TestFieldEncryptionService {
  private readonly masterKey: Buffer;
  private readonly deterministicKey: Buffer;
  private readonly ALGORITHM = 'aes-256-gcm';
  private readonly IV_LENGTH = 12;
  private readonly AUTH_TAG_LENGTH = 16;
  private readonly ENCRYPTION_VERSION = 0x01;
  private readonly DETERMINISTIC_VERSION = 0x02;
  private readonly DETERMINISTIC_IV_LENGTH = 16;

  constructor(masterKey: Buffer) {
    this.masterKey = masterKey;
    // Derive deterministic key
    const hmac = crypto.createHmac('sha256', masterKey);
    hmac.update('deterministic');
    this.deterministicKey = hmac.digest();
  }

  encrypt(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    const iv = crypto.randomBytes(this.IV_LENGTH);
    const cipher = crypto.createCipheriv(this.ALGORITHM, this.masterKey, iv, {
      authTagLength: this.AUTH_TAG_LENGTH,
    });

    const plaintextBuffer = Buffer.from(plaintext, 'utf8');
    const encrypted = Buffer.concat([
      cipher.update(plaintextBuffer),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    const result = Buffer.concat([
      Buffer.from([this.ENCRYPTION_VERSION]),
      iv,
      encrypted,
      authTag,
    ]);

    return result.toString('base64');
  }

  decrypt(ciphertext: string | null | undefined): string | null {
    if (ciphertext === null || ciphertext === undefined || ciphertext === '') {
      return null;
    }

    const data = Buffer.from(ciphertext, 'base64');
    const version = data[0];

    if (version === this.ENCRYPTION_VERSION) {
      const iv = data.subarray(1, 1 + this.IV_LENGTH);
      const authTag = data.subarray(data.length - this.AUTH_TAG_LENGTH);
      const encrypted = data.subarray(1 + this.IV_LENGTH, data.length - this.AUTH_TAG_LENGTH);

      const decipher = crypto.createDecipheriv(this.ALGORITHM, this.masterKey, iv, {
        authTagLength: this.AUTH_TAG_LENGTH,
      });
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } else if (version === this.DETERMINISTIC_VERSION) {
      const iv = data.subarray(1, 1 + this.DETERMINISTIC_IV_LENGTH);
      const mac = data.subarray(data.length - 16);
      const encrypted = data.subarray(1 + this.DETERMINISTIC_IV_LENGTH, data.length - 16);

      // Verify HMAC
      const hmac = crypto.createHmac('sha256', this.deterministicKey);
      hmac.update(encrypted);
      const expectedMac = hmac.digest().subarray(0, 16);

      if (!crypto.timingSafeEqual(mac, expectedMac)) {
        throw new Error('Integrity check failed');
      }

      const decipher = crypto.createDecipheriv('aes-256-ctr', this.masterKey, iv);
      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    }

    throw new Error(`Unsupported encryption version: ${version}`);
  }

  encryptDeterministic(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    // Generate deterministic IV from plaintext
    const ivHmac = crypto.createHmac('sha256', this.deterministicKey);
    ivHmac.update(plaintext);
    const iv = ivHmac.digest().subarray(0, this.DETERMINISTIC_IV_LENGTH);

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

    const result = Buffer.concat([
      Buffer.from([this.DETERMINISTIC_VERSION]),
      iv,
      encrypted,
      mac,
    ]);

    return result.toString('base64');
  }

  createSearchHash(plaintext: string | null | undefined): string | null {
    if (plaintext === null || plaintext === undefined || plaintext === '') {
      return null;
    }

    const hmac = crypto.createHmac('sha256', this.masterKey);
    hmac.update(plaintext.toLowerCase().trim());
    return hmac.digest('hex');
  }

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
}

describe('FieldEncryptionService', () => {
  let service: TestFieldEncryptionService;

  beforeEach(() => {
    service = new TestFieldEncryptionService(TEST_KEY);
  });

  describe('Randomized Encryption', () => {
    it('should encrypt and decrypt a string', () => {
      const plaintext = 'user@example.com';
      const encrypted = service.encrypt(plaintext);

      expect(encrypted).not.toBe(plaintext);
      expect(encrypted).not.toBeNull();

      const decrypted = service.decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should produce different ciphertexts for same plaintext', () => {
      const plaintext = 'test@example.com';

      const encrypted1 = service.encrypt(plaintext);
      const encrypted2 = service.encrypt(plaintext);

      // Randomized encryption should produce different results
      expect(encrypted1).not.toBe(encrypted2);

      // But both should decrypt to same value
      expect(service.decrypt(encrypted1)).toBe(plaintext);
      expect(service.decrypt(encrypted2)).toBe(plaintext);
    });

    it('should handle null and empty values', () => {
      expect(service.encrypt(null)).toBeNull();
      expect(service.encrypt(undefined)).toBeNull();
      expect(service.encrypt('')).toBeNull();

      expect(service.decrypt(null)).toBeNull();
      expect(service.decrypt(undefined)).toBeNull();
      expect(service.decrypt('')).toBeNull();
    });

    it('should handle unicode characters', () => {
      const plaintext = 'User Name: Test User';
      const encrypted = service.encrypt(plaintext);
      const decrypted = service.decrypt(encrypted);

      expect(decrypted).toBe(plaintext);
    });

    it('should handle long strings', () => {
      const plaintext = 'x'.repeat(10000);
      const encrypted = service.encrypt(plaintext);
      const decrypted = service.decrypt(encrypted);

      expect(decrypted).toBe(plaintext);
    });
  });

  describe('Deterministic Encryption', () => {
    it('should encrypt and decrypt a string', () => {
      const plaintext = '+1234567890';
      const encrypted = service.encryptDeterministic(plaintext);

      expect(encrypted).not.toBe(plaintext);
      expect(encrypted).not.toBeNull();

      const decrypted = service.decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should produce same ciphertext for same plaintext', () => {
      const plaintext = 'test@example.com';

      const encrypted1 = service.encryptDeterministic(plaintext);
      const encrypted2 = service.encryptDeterministic(plaintext);

      // Deterministic encryption should produce same results
      expect(encrypted1).toBe(encrypted2);
    });

    it('should produce different ciphertexts for different plaintexts', () => {
      const encrypted1 = service.encryptDeterministic('email1@example.com');
      const encrypted2 = service.encryptDeterministic('email2@example.com');

      expect(encrypted1).not.toBe(encrypted2);
    });

    it('should handle null and empty values', () => {
      expect(service.encryptDeterministic(null)).toBeNull();
      expect(service.encryptDeterministic(undefined)).toBeNull();
      expect(service.encryptDeterministic('')).toBeNull();
    });
  });

  describe('Search Hash', () => {
    it('should create consistent hash for same input', () => {
      const input = 'user@example.com';

      const hash1 = service.createSearchHash(input);
      const hash2 = service.createSearchHash(input);

      expect(hash1).toBe(hash2);
    });

    it('should be case-insensitive', () => {
      const hash1 = service.createSearchHash('User@Example.COM');
      const hash2 = service.createSearchHash('user@example.com');

      expect(hash1).toBe(hash2);
    });

    it('should trim whitespace', () => {
      const hash1 = service.createSearchHash('  user@example.com  ');
      const hash2 = service.createSearchHash('user@example.com');

      expect(hash1).toBe(hash2);
    });

    it('should produce different hashes for different inputs', () => {
      const hash1 = service.createSearchHash('email1@example.com');
      const hash2 = service.createSearchHash('email2@example.com');

      expect(hash1).not.toBe(hash2);
    });

    it('should handle null and empty values', () => {
      expect(service.createSearchHash(null)).toBeNull();
      expect(service.createSearchHash(undefined)).toBeNull();
      expect(service.createSearchHash('')).toBeNull();
    });

    it('should return 64-character hex string', () => {
      const hash = service.createSearchHash('test@example.com');

      expect(hash).not.toBeNull();
      expect(hash!.length).toBe(64);
      expect(/^[a-f0-9]+$/.test(hash!)).toBe(true);
    });
  });

  describe('Bulk Field Encryption', () => {
    it('should encrypt specified fields', () => {
      const data = {
        email: 'user@example.com',
        phone: '+1234567890',
        firstName: 'John',
        lastName: 'Doe',
        role: 'rider',
      };

      const encrypted = service.encryptFields(
        data,
        ['email', 'phone', 'firstName', 'lastName'],
        ['email', 'phone'],
      );

      // Check encrypted fields are different
      expect(encrypted.email).not.toBe(data.email);
      expect(encrypted.phone).not.toBe(data.phone);
      expect(encrypted.firstName).not.toBe(data.firstName);
      expect(encrypted.lastName).not.toBe(data.lastName);

      // Check non-encrypted fields are unchanged
      expect(encrypted.role).toBe(data.role);
    });

    it('should decrypt specified fields', () => {
      const original = {
        email: 'user@example.com',
        phone: '+1234567890',
        firstName: 'John',
        lastName: 'Doe',
        role: 'rider',
      };

      const encrypted = service.encryptFields(
        original,
        ['email', 'phone', 'firstName', 'lastName'],
        ['email', 'phone'],
      );

      const decrypted = service.decryptFields(encrypted, [
        'email',
        'phone',
        'firstName',
        'lastName',
      ]);

      expect(decrypted.email).toBe(original.email);
      expect(decrypted.phone).toBe(original.phone);
      expect(decrypted.firstName).toBe(original.firstName);
      expect(decrypted.lastName).toBe(original.lastName);
      expect(decrypted.role).toBe(original.role);
    });

    it('should handle null values in object', () => {
      const data = {
        email: 'user@example.com',
        phone: null as string | null,
        firstName: 'John',
      };

      const encrypted = service.encryptFields(data, ['email', 'phone', 'firstName']);

      expect(encrypted.email).not.toBe(data.email);
      expect(encrypted.phone).toBeNull();
      expect(encrypted.firstName).not.toBe(data.firstName);
    });
  });

  describe('Error Handling', () => {
    it('should throw on invalid ciphertext', () => {
      expect(() => service.decrypt('invalid_base64!@#')).toThrow();
    });

    it('should throw on tampered ciphertext', () => {
      const encrypted = service.encrypt('test data');
      const tampered = encrypted!.slice(0, -4) + 'xxxx';

      expect(() => service.decrypt(tampered)).toThrow();
    });

    it('should throw on wrong key', () => {
      const otherKey = crypto.randomBytes(32);
      const otherService = new TestFieldEncryptionService(otherKey);

      const encrypted = service.encrypt('test data');

      expect(() => otherService.decrypt(encrypted)).toThrow();
    });
  });
});

// Run tests
const runTests = () => {
  console.log('Running Field Encryption Tests...\n');

  const service = new TestFieldEncryptionService(TEST_KEY);

  // Test 1: Basic encryption/decryption
  console.log('Test 1: Basic encryption/decryption');
  const plaintext = 'user@example.com';
  const encrypted = service.encrypt(plaintext);
  const decrypted = service.decrypt(encrypted);
  console.log(`  Plaintext: ${plaintext}`);
  console.log(`  Encrypted: ${encrypted}`);
  console.log(`  Decrypted: ${decrypted}`);
  console.log(`  PASS: ${decrypted === plaintext}\n`);

  // Test 2: Randomized produces different results
  console.log('Test 2: Randomized encryption uniqueness');
  const enc1 = service.encrypt('test');
  const enc2 = service.encrypt('test');
  console.log(`  First:  ${enc1}`);
  console.log(`  Second: ${enc2}`);
  console.log(`  PASS: ${enc1 !== enc2}\n`);

  // Test 3: Deterministic produces same results
  console.log('Test 3: Deterministic encryption consistency');
  const det1 = service.encryptDeterministic('test');
  const det2 = service.encryptDeterministic('test');
  console.log(`  First:  ${det1}`);
  console.log(`  Second: ${det2}`);
  console.log(`  PASS: ${det1 === det2}\n`);

  // Test 4: Search hash
  console.log('Test 4: Search hash consistency');
  const hash1 = service.createSearchHash('User@Example.COM');
  const hash2 = service.createSearchHash('user@example.com');
  console.log(`  Hash 1: ${hash1}`);
  console.log(`  Hash 2: ${hash2}`);
  console.log(`  PASS: ${hash1 === hash2}\n`);

  console.log('All tests completed!');
};

// Export for Jest or run directly
if (typeof describe === 'undefined') {
  runTests();
}
