import { describe, it, expect, beforeAll } from 'vitest';
import { paymentCrypto } from '../utils/encryption';

describe('Payment Token Encryption', () => {
  const testToken = 'tok_test_1234567890abcdef';
  let encryptedToken: string;

  describe('encryptPaymentToken', () => {
    it('should encrypt a payment token', () => {
      encryptedToken = paymentCrypto.encrypt(testToken);
      
      expect(encryptedToken).toBeDefined();
      expect(encryptedToken).not.toBe(testToken);
      expect(encryptedToken).toContain(':'); // Should have format iv:authTag:ciphertext
      
      const parts = encryptedToken.split(':');
      expect(parts).toHaveLength(3);
    });

    it('should throw error when encrypting empty value', () => {
      expect(() => paymentCrypto.encrypt('')).toThrow('Cannot encrypt empty value');
    });

    it('should generate different ciphertext for same input (due to random IV)', () => {
      const encrypted1 = paymentCrypto.encrypt(testToken);
      const encrypted2 = paymentCrypto.encrypt(testToken);
      
      expect(encrypted1).not.toBe(encrypted2);
    });
  });

  describe('decryptPaymentToken', () => {
    beforeAll(() => {
      encryptedToken = paymentCrypto.encrypt(testToken);
    });

    it('should decrypt an encrypted token', () => {
      const decrypted = paymentCrypto.decrypt(encryptedToken);
      
      expect(decrypted).toBe(testToken);
    });

    it('should throw error when decrypting empty value', () => {
      expect(() => paymentCrypto.decrypt('')).toThrow('Cannot decrypt empty value');
    });

    it('should throw error when decrypting invalid format', () => {
      expect(() => paymentCrypto.decrypt('invalid-format')).toThrow();
    });

    it('should handle legacy plaintext tokens with warning', () => {
      // Should return plaintext as-is for migration support
      const legacyToken = 'tok_legacy_plaintext';
      const result = paymentCrypto.decrypt(legacyToken);
      
      expect(result).toBe(legacyToken);
    });
  });

  describe('isEncryptedToken', () => {
    it('should identify encrypted tokens', () => {
      const encrypted = paymentCrypto.encrypt(testToken);
      expect(paymentCrypto.isEncrypted(encrypted)).toBe(true);
    });

    it('should identify non-encrypted tokens', () => {
      expect(paymentCrypto.isEncrypted('plaintext_token')).toBe(false);
      expect(paymentCrypto.isEncrypted('')).toBe(false);
    });
  });

  describe('maskToken', () => {
    it('should mask a token showing only last 4 characters', () => {
      const masked = paymentCrypto.mask(testToken);
      
      expect(masked).toBe('****cdef');
      expect(masked).not.toContain('1234567890ab');
    });

    it('should mask short tokens', () => {
      const shortToken = '123';
      const masked = paymentCrypto.mask(shortToken);
      
      expect(masked).toBe('****');
    });
  });

  describe('generateSecureToken', () => {
    it('should generate a random token of specified length', () => {
      const token = paymentCrypto.generateToken(32);
      
      expect(token).toHaveLength(32);
      expect(token).toMatch(/^[0-9a-f]+$/); // Hex string
    });

    it('should generate unique tokens', () => {
      const token1 = paymentCrypto.generateToken();
      const token2 = paymentCrypto.generateToken();
      
      expect(token1).not.toBe(token2);
    });
  });

  describe('Round-trip encryption/decryption', () => {
    it('should correctly encrypt and decrypt various payment tokens', () => {
      const testTokens = [
        'tok_visa_1234567890',
        'tok_mastercard_abcdefgh',
        'pm_stripe_test_123456',
        'cus_paystack_abc123xyz',
      ];

      testTokens.forEach(token => {
        const encrypted = paymentCrypto.encrypt(token);
        const decrypted = paymentCrypto.decrypt(encrypted);
        
        expect(decrypted).toBe(token);
      });
    });
  });
});
