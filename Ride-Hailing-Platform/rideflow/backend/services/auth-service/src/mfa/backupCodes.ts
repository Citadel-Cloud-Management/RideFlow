/**
 * Backup/Recovery Codes Module
 * Generates and validates backup codes for MFA recovery
 */

import { randomBytes, createHash } from 'crypto';
import { logger } from '../config/logger';
import { redisClient } from '../database/redis';

export interface BackupCode {
  code: string;
  hashedCode: string;
  used: boolean;
  usedAt?: Date;
}

export interface BackupCodesResult {
  codes: string[];
  hashedCodes: string[];
  generatedAt: Date;
}

export class BackupCodesManager {
  private readonly codeLength = 8;
  private readonly numberOfCodes = 10;
  private readonly codePattern = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

  /**
   * Generate a single backup code
   */
  private generateSingleCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Exclude ambiguous characters
    let code = '';

    for (let i = 0; i < this.codeLength; i++) {
      const randomIndex = randomBytes(1)[0] % chars.length;
      code += chars[randomIndex];

      // Add hyphen in the middle for readability
      if (i === 3) {
        code += '-';
      }
    }

    return code;
  }

  /**
   * Hash a backup code
   */
  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  /**
   * Generate backup codes
   */
  generateCodes(count?: number): BackupCodesResult {
    try {
      const numCodes = count || this.numberOfCodes;
      const codes: string[] = [];
      const hashedCodes: string[] = [];

      for (let i = 0; i < numCodes; i++) {
        const code = this.generateSingleCode();
        const hashedCode = this.hashCode(code);

        codes.push(code);
        hashedCodes.push(hashedCode);
      }

      logger.info('Generated backup codes:', { count: numCodes });

      return {
        codes,
        hashedCodes,
        generatedAt: new Date(),
      };
    } catch (error) {
      logger.error('Error generating backup codes:', error);
      throw new Error('Failed to generate backup codes');
    }
  }

  /**
   * Store backup codes in Redis
   */
  async storeCodes(
    userId: string,
    hashedCodes: string[]
  ): Promise<void> {
    try {
      const key = `backup:codes:${userId}`;

      // Store as JSON with metadata
      const data = {
        codes: hashedCodes.map(hash => ({
          hash,
          used: false,
          usedAt: null,
        })),
        generatedAt: new Date().toISOString(),
      };

      await redisClient.set(key, JSON.stringify(data));

      logger.info('Backup codes stored:', { userId, count: hashedCodes.length });
    } catch (error) {
      logger.error('Error storing backup codes:', error);
      throw new Error('Failed to store backup codes');
    }
  }

  /**
   * Validate backup code format
   */
  validateFormat(code: string): boolean {
    const cleanCode = code.replace(/\s/g, '').toUpperCase();
    return this.codePattern.test(cleanCode);
  }

  /**
   * Verify a backup code
   */
  async verifyCode(userId: string, code: string): Promise<boolean> {
    try {
      // Validate format
      const cleanCode = code.replace(/\s/g, '').toUpperCase();
      if (!this.validateFormat(cleanCode)) {
        logger.warn('Invalid backup code format:', { userId });
        return false;
      }

      const key = `backup:codes:${userId}`;

      // Get stored codes
      const dataStr = await redisClient.get(key);
      if (!dataStr) {
        logger.warn('No backup codes found for user:', { userId });
        return false;
      }

      const data = JSON.parse(dataStr);
      const hashedCode = this.hashCode(cleanCode);

      // Find matching code
      const codeEntry = data.codes.find(
        (entry: any) => entry.hash === hashedCode
      );

      if (!codeEntry) {
        logger.warn('Backup code not found:', { userId });
        return false;
      }

      // Check if already used
      if (codeEntry.used) {
        logger.warn('Backup code already used:', { userId });
        return false;
      }

      // Mark code as used
      codeEntry.used = true;
      codeEntry.usedAt = new Date().toISOString();

      // Update Redis
      await redisClient.set(key, JSON.stringify(data));

      logger.info('Backup code verified successfully:', { userId });
      return true;
    } catch (error) {
      logger.error('Error verifying backup code:', error);
      return false;
    }
  }

  /**
   * Get remaining backup codes count
   */
  async getRemainingCount(userId: string): Promise<number> {
    try {
      const key = `backup:codes:${userId}`;
      const dataStr = await redisClient.get(key);

      if (!dataStr) {
        return 0;
      }

      const data = JSON.parse(dataStr);
      const unused = data.codes.filter((entry: any) => !entry.used);

      return unused.length;
    } catch (error) {
      logger.error('Error getting remaining backup codes:', error);
      return 0;
    }
  }

  /**
   * Check if user has backup codes
   */
  async hasCodes(userId: string): Promise<boolean> {
    try {
      const key = `backup:codes:${userId}`;
      const exists = await redisClient.exists(key);
      return exists === 1;
    } catch (error) {
      logger.error('Error checking backup codes existence:', error);
      return false;
    }
  }

  /**
   * Regenerate backup codes
   */
  async regenerateCodes(userId: string, count?: number): Promise<BackupCodesResult> {
    try {
      // Generate new codes
      const result = this.generateCodes(count);

      // Store new codes (replaces old ones)
      await this.storeCodes(userId, result.hashedCodes);

      logger.info('Backup codes regenerated:', { userId });

      return result;
    } catch (error) {
      logger.error('Error regenerating backup codes:', error);
      throw new Error('Failed to regenerate backup codes');
    }
  }

  /**
   * Delete all backup codes for a user
   */
  async deleteCodes(userId: string): Promise<void> {
    try {
      const key = `backup:codes:${userId}`;
      await redisClient.del(key);

      logger.info('Backup codes deleted:', { userId });
    } catch (error) {
      logger.error('Error deleting backup codes:', error);
      throw new Error('Failed to delete backup codes');
    }
  }

  /**
   * Get backup codes metadata
   */
  async getMetadata(userId: string): Promise<{
    total: number;
    used: number;
    remaining: number;
    generatedAt: string | null;
  }> {
    try {
      const key = `backup:codes:${userId}`;
      const dataStr = await redisClient.get(key);

      if (!dataStr) {
        return {
          total: 0,
          used: 0,
          remaining: 0,
          generatedAt: null,
        };
      }

      const data = JSON.parse(dataStr);
      const total = data.codes.length;
      const used = data.codes.filter((entry: any) => entry.used).length;
      const remaining = total - used;

      return {
        total,
        used,
        remaining,
        generatedAt: data.generatedAt,
      };
    } catch (error) {
      logger.error('Error getting backup codes metadata:', error);
      return {
        total: 0,
        used: 0,
        remaining: 0,
        generatedAt: null,
      };
    }
  }

  /**
   * Should regenerate codes (when running low)
   */
  async shouldRegenerate(userId: string, threshold: number = 3): Promise<boolean> {
    const remaining = await this.getRemainingCount(userId);
    return remaining <= threshold;
  }

  /**
   * Validate backup code without marking as used
   */
  async validateCode(userId: string, code: string): Promise<boolean> {
    try {
      const cleanCode = code.replace(/\s/g, '').toUpperCase();
      if (!this.validateFormat(cleanCode)) {
        return false;
      }

      const key = `backup:codes:${userId}`;
      const dataStr = await redisClient.get(key);

      if (!dataStr) {
        return false;
      }

      const data = JSON.parse(dataStr);
      const hashedCode = this.hashCode(cleanCode);

      const codeEntry = data.codes.find(
        (entry: any) => entry.hash === hashedCode && !entry.used
      );

      return !!codeEntry;
    } catch (error) {
      logger.error('Error validating backup code:', error);
      return false;
    }
  }
}

// Export singleton instance
export const backupCodesManager = new BackupCodesManager();
