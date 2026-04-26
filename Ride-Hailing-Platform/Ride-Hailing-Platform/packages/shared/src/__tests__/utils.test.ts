import { describe, it, expect } from 'vitest';
import {
  haversineDistance,
  formatDistance,
  formatDuration,
  generateCode,
  generateOTP,
  chunk,
  maskEmail,
  maskPhone,
  retry,
  sleep,
} from '../utils';

describe('Utils', () => {
  describe('haversineDistance', () => {
    it('should calculate distance between two points correctly', () => {
      // New York to Los Angeles (approximately 3940 km)
      const distance = haversineDistance(40.7128, -74.006, 34.0522, -118.2437);
      expect(distance).toBeGreaterThan(3900);
      expect(distance).toBeLessThan(4000);
    });

    it('should return 0 for same location', () => {
      const distance = haversineDistance(40.7128, -74.006, 40.7128, -74.006);
      expect(distance).toBe(0);
    });

    it('should handle short distances', () => {
      // About 1km apart
      const distance = haversineDistance(40.7128, -74.006, 40.7218, -74.006);
      expect(distance).toBeGreaterThan(0.9);
      expect(distance).toBeLessThan(1.1);
    });
  });

  describe('formatDistance', () => {
    it('should format distances under 1km in meters', () => {
      expect(formatDistance(0.5)).toBe('500m');
      expect(formatDistance(0.1)).toBe('100m');
    });

    it('should format distances over 1km in kilometers', () => {
      expect(formatDistance(2.5)).toBe('2.5km');
      expect(formatDistance(10)).toBe('10.0km');
    });
  });

  describe('formatDuration', () => {
    it('should format minutes under 60', () => {
      expect(formatDuration(30)).toBe('30 min');
      expect(formatDuration(45)).toBe('45 min');
    });

    it('should format hours and minutes', () => {
      expect(formatDuration(90)).toBe('1h 30m');
      expect(formatDuration(125)).toBe('2h 5m');
    });

    it('should format exact hours', () => {
      expect(formatDuration(60)).toBe('1h');
      expect(formatDuration(120)).toBe('2h');
    });
  });

  describe('generateCode', () => {
    it('should generate code of specified length', () => {
      expect(generateCode(6).length).toBe(6);
      expect(generateCode(8).length).toBe(8);
    });

    it('should only contain alphanumeric characters', () => {
      const code = generateCode(10);
      expect(code).toMatch(/^[A-Z0-9]+$/);
    });
  });

  describe('generateOTP', () => {
    it('should generate OTP of specified length', () => {
      expect(generateOTP(6).length).toBe(6);
      expect(generateOTP(4).length).toBe(4);
    });

    it('should only contain digits', () => {
      const otp = generateOTP(6);
      expect(otp).toMatch(/^\d+$/);
    });
  });

  describe('chunk', () => {
    it('should split array into chunks', () => {
      const arr = [1, 2, 3, 4, 5, 6, 7];
      const chunks = chunk(arr, 3);
      expect(chunks).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    });

    it('should handle empty array', () => {
      expect(chunk([], 3)).toEqual([]);
    });

    it('should handle array smaller than chunk size', () => {
      expect(chunk([1, 2], 5)).toEqual([[1, 2]]);
    });
  });

  describe('maskEmail', () => {
    it('should mask email correctly', () => {
      expect(maskEmail('john@example.com')).toBe('jo***@example.com');
      expect(maskEmail('ab@test.com')).toBe('ab***@test.com');
    });

    it('should handle short local parts', () => {
      expect(maskEmail('a@test.com')).toBe('a***@test.com');
    });
  });

  describe('maskPhone', () => {
    it('should mask phone number keeping last 4 digits', () => {
      expect(maskPhone('+2348012345678')).toBe('**********5678');
      expect(maskPhone('08012345678')).toBe('*******5678');
    });

    it('should handle short phone numbers', () => {
      expect(maskPhone('1234')).toBe('1234');
    });
  });

  describe('retry', () => {
    it('should return result on success', async () => {
      const fn = async () => 'success';
      const result = await retry(fn);
      expect(result).toBe('success');
    });

    it('should retry on failure', async () => {
      let attempts = 0;
      const fn = async () => {
        attempts++;
        if (attempts < 3) throw new Error('fail');
        return 'success';
      };

      const result = await retry(fn, { baseDelayMs: 10 });
      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });

    it('should throw after max attempts', async () => {
      const fn = async () => {
        throw new Error('always fails');
      };

      await expect(
        retry(fn, { maxAttempts: 2, baseDelayMs: 10 })
      ).rejects.toThrow('always fails');
    });
  });

  describe('sleep', () => {
    it('should delay execution', async () => {
      const start = Date.now();
      await sleep(50);
      const elapsed = Date.now() - start;
      expect(elapsed).toBeGreaterThanOrEqual(45); // Allow some tolerance
    });
  });
});
