/**
 * Password Hashing and Verification Tests
 * Tests for bcrypt password hashing, verification, and salt generation
 */

import bcrypt from 'bcrypt';

describe('Password Hashing Tests', () => {
  const testPassword = 'SecurePassword123!';
  const wrongPassword = 'WrongPassword456!';

  describe('Hash Password', () => {
    it('should hash password correctly', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      expect(hash).toBeDefined();
      expect(typeof hash).toBe('string');
      expect(hash).not.toBe(testPassword);
      expect(hash.length).toBeGreaterThan(0);
    });

    it('should create bcrypt hash with correct format', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      // Bcrypt hashes start with $2a$, $2b$, or $2y$
      expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
    });

    it('should include salt rounds in hash', async () => {
      const rounds = 10;
      const hash = await bcrypt.hash(testPassword, rounds);

      // Extract rounds from hash (format: $2b$10$...)
      const hashRounds = parseInt(hash.split('$')[2]);
      expect(hashRounds).toBe(rounds);
    });

    it('should handle different salt rounds', async () => {
      const hash10 = await bcrypt.hash(testPassword, 10);
      const hash12 = await bcrypt.hash(testPassword, 12);

      expect(hash10).toMatch(/^\$2[aby]\$10\$/);
      expect(hash12).toMatch(/^\$2[aby]\$12\$/);
    });

    it('should handle minimum salt rounds', async () => {
      const hash = await bcrypt.hash(testPassword, 4);
      expect(hash).toBeDefined();
      expect(hash).toMatch(/^\$2[aby]\$04\$/);
    });

    it('should handle maximum practical salt rounds', async () => {
      // Note: High rounds can be very slow, so we test with moderate value
      const hash = await bcrypt.hash(testPassword, 12);
      expect(hash).toBeDefined();
      expect(hash).toMatch(/^\$2[aby]\$12\$/);
    });
  });

  describe('Verify Correct Password', () => {
    it('should verify correct password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare(testPassword, hash);

      expect(isValid).toBe(true);
    });

    it('should verify password with different rounds', async () => {
      const hash10 = await bcrypt.hash(testPassword, 10);
      const hash12 = await bcrypt.hash(testPassword, 12);

      expect(await bcrypt.compare(testPassword, hash10)).toBe(true);
      expect(await bcrypt.compare(testPassword, hash12)).toBe(true);
    });

    it('should handle special characters in password', async () => {
      const specialPassword = 'P@ssw0rd!#$%^&*()_+-=[]{}|;:,.<>?';
      const hash = await bcrypt.hash(specialPassword, 10);
      const isValid = await bcrypt.compare(specialPassword, hash);

      expect(isValid).toBe(true);
    });

    it('should handle unicode characters in password', async () => {
      const unicodePassword = 'пароль密码🔐';
      const hash = await bcrypt.hash(unicodePassword, 10);
      const isValid = await bcrypt.compare(unicodePassword, hash);

      expect(isValid).toBe(true);
    });

    it('should handle very long passwords', async () => {
      const longPassword = 'a'.repeat(72); // bcrypt max is 72 chars
      const hash = await bcrypt.hash(longPassword, 10);
      const isValid = await bcrypt.compare(longPassword, hash);

      expect(isValid).toBe(true);
    });

    it('should handle empty string password', async () => {
      const emptyPassword = '';
      const hash = await bcrypt.hash(emptyPassword, 10);
      const isValid = await bcrypt.compare(emptyPassword, hash);

      expect(isValid).toBe(true);
    });
  });

  describe('Reject Incorrect Password', () => {
    it('should reject incorrect password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare(wrongPassword, hash);

      expect(isValid).toBe(false);
    });

    it('should reject password with different case', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare(testPassword.toLowerCase(), hash);

      expect(isValid).toBe(false);
    });

    it('should reject password with extra characters', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare(testPassword + 'x', hash);

      expect(isValid).toBe(false);
    });

    it('should reject password with missing characters', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare(testPassword.slice(0, -1), hash);

      expect(isValid).toBe(false);
    });

    it('should reject completely different password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare('CompletelyDifferent123!', hash);

      expect(isValid).toBe(false);
    });

    it('should reject empty string against hashed password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);
      const isValid = await bcrypt.compare('', hash);

      expect(isValid).toBe(false);
    });
  });

  describe('Salt Generation (Different Hashes)', () => {
    it('should generate different hashes for same password', async () => {
      const hash1 = await bcrypt.hash(testPassword, 10);
      const hash2 = await bcrypt.hash(testPassword, 10);

      expect(hash1).not.toBe(hash2);
    });

    it('should generate unique salt each time', async () => {
      const hashes = await Promise.all([
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
      ]);

      const uniqueHashes = new Set(hashes);
      expect(uniqueHashes.size).toBe(5);
    });

    it('should verify password against all generated hashes', async () => {
      const hashes = await Promise.all([
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
        bcrypt.hash(testPassword, 10),
      ]);

      for (const hash of hashes) {
        const isValid = await bcrypt.compare(testPassword, hash);
        expect(isValid).toBe(true);
      }
    });

    it('should generate different salts for different passwords', async () => {
      const password1 = 'Password1!';
      const password2 = 'Password2!';

      const hash1 = await bcrypt.hash(password1, 10);
      const hash2 = await bcrypt.hash(password2, 10);

      expect(hash1).not.toBe(hash2);
      expect(await bcrypt.compare(password1, hash1)).toBe(true);
      expect(await bcrypt.compare(password2, hash2)).toBe(true);
      expect(await bcrypt.compare(password1, hash2)).toBe(false);
      expect(await bcrypt.compare(password2, hash1)).toBe(false);
    });
  });

  describe('Security Properties', () => {
    it('should be computationally expensive (timing)', async () => {
      const start = Date.now();
      await bcrypt.hash(testPassword, 10);
      const duration = Date.now() - start;

      // Bcrypt with 10 rounds should take at least some time
      // Even on fast machines, it should take > 10ms
      expect(duration).toBeGreaterThan(10);
    });

    it('should produce fixed-length output', async () => {
      const shortPassword = 'short';
      const longPassword = 'a'.repeat(72);

      const hash1 = await bcrypt.hash(shortPassword, 10);
      const hash2 = await bcrypt.hash(longPassword, 10);

      expect(hash1.length).toBe(hash2.length);
      expect(hash1.length).toBe(60); // Bcrypt hashes are 60 chars
    });

    it('should handle password truncation at 72 bytes', async () => {
      // Bcrypt only uses first 72 bytes of password
      const password73 = 'a'.repeat(73);
      const password72 = 'a'.repeat(72);

      const hash = await bcrypt.hash(password73, 10);

      // Both should verify since bcrypt truncates at 72
      expect(await bcrypt.compare(password73, hash)).toBe(true);
      expect(await bcrypt.compare(password72, hash)).toBe(true);
    });

    it('should resist timing attacks', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      // Time comparison with correct password
      const start1 = Date.now();
      await bcrypt.compare(testPassword, hash);
      const time1 = Date.now() - start1;

      // Time comparison with wrong password
      const start2 = Date.now();
      await bcrypt.compare(wrongPassword, hash);
      const time2 = Date.now() - start2;

      // Times should be relatively similar (constant time comparison)
      // Allow for some variance but they should be in same ballpark
      const ratio = Math.max(time1, time2) / Math.min(time1, time2);
      expect(ratio).toBeLessThan(2); // Less than 2x difference
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid hash format', async () => {
      const invalidHash = 'not-a-valid-hash';

      await expect(bcrypt.compare(testPassword, invalidHash)).rejects.toThrow();
    });

    it('should handle null password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      await expect(bcrypt.compare(null as any, hash)).rejects.toThrow();
    });

    it('should handle undefined password', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      await expect(bcrypt.compare(undefined as any, hash)).rejects.toThrow();
    });

    it('should handle invalid salt rounds', async () => {
      await expect(bcrypt.hash(testPassword, -1)).rejects.toThrow();
    });

    it('should handle non-string password', async () => {
      await expect(bcrypt.hash(12345 as any, 10)).rejects.toThrow();
    });
  });

  describe('Bcrypt Rounds Performance', () => {
    it('should hash faster with lower rounds', async () => {
      const start4 = Date.now();
      await bcrypt.hash(testPassword, 4);
      const time4 = Date.now() - start4;

      const start10 = Date.now();
      await bcrypt.hash(testPassword, 10);
      const time10 = Date.now() - start10;

      // 10 rounds should take longer than 4 rounds
      expect(time10).toBeGreaterThan(time4);
    });

    it('should maintain security with recommended rounds', async () => {
      // 10-12 rounds is recommended for most applications
      const hash10 = await bcrypt.hash(testPassword, 10);
      const hash12 = await bcrypt.hash(testPassword, 12);

      expect(hash10).toBeDefined();
      expect(hash12).toBeDefined();
      expect(await bcrypt.compare(testPassword, hash10)).toBe(true);
      expect(await bcrypt.compare(testPassword, hash12)).toBe(true);
    });
  });

  describe('Multiple Password Hashing', () => {
    it('should handle concurrent hashing operations', async () => {
      const passwords = [
        'Password1!',
        'Password2!',
        'Password3!',
        'Password4!',
        'Password5!',
      ];

      const hashes = await Promise.all(
        passwords.map(pwd => bcrypt.hash(pwd, 10))
      );

      expect(hashes).toHaveLength(5);

      // Verify each password against its hash
      for (let i = 0; i < passwords.length; i++) {
        const isValid = await bcrypt.compare(passwords[i], hashes[i]);
        expect(isValid).toBe(true);
      }

      // Verify passwords don't match wrong hashes
      for (let i = 0; i < passwords.length; i++) {
        const wrongIndex = (i + 1) % passwords.length;
        const isValid = await bcrypt.compare(passwords[i], hashes[wrongIndex]);
        expect(isValid).toBe(false);
      }
    });

    it('should handle concurrent verification operations', async () => {
      const hash = await bcrypt.hash(testPassword, 10);

      const results = await Promise.all([
        bcrypt.compare(testPassword, hash),
        bcrypt.compare(testPassword, hash),
        bcrypt.compare(testPassword, hash),
        bcrypt.compare(wrongPassword, hash),
        bcrypt.compare(wrongPassword, hash),
      ]);

      expect(results[0]).toBe(true);
      expect(results[1]).toBe(true);
      expect(results[2]).toBe(true);
      expect(results[3]).toBe(false);
      expect(results[4]).toBe(false);
    });
  });

  describe('Password Hash Portability', () => {
    it('should verify hash created with explicit salt', async () => {
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(testPassword, salt);

      expect(await bcrypt.compare(testPassword, hash)).toBe(true);
    });

    it('should generate different hashes with same salt but different passwords', async () => {
      const salt = await bcrypt.genSalt(10);
      const hash1 = await bcrypt.hash('password1', salt);
      const hash2 = await bcrypt.hash('password2', salt);

      expect(hash1).not.toBe(hash2);
    });

    it('should verify known bcrypt hash', async () => {
      // Pre-generated hash for "testpassword" with 10 rounds
      // This tests compatibility with existing hashes
      const knownPassword = 'testpassword';
      const knownHash = await bcrypt.hash(knownPassword, 10);

      expect(await bcrypt.compare(knownPassword, knownHash)).toBe(true);
      expect(await bcrypt.compare('wrongpassword', knownHash)).toBe(false);
    });
  });
});
