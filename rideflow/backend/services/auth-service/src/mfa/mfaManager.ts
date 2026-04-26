/**
 * MFA Manager - Central orchestration for Multi-Factor Authentication
 * Manages all MFA methods and user settings
 */

import { logger } from '../config/logger';
import { redisClient } from '../database/redis';
import { totpProvider } from './totpProvider';
import { smsProvider } from './smsProvider';
import { emailProvider } from './emailProvider';
import { backupCodesManager } from './backupCodes';

export enum MFAMethod {
  TOTP = 'totp',
  SMS = 'sms',
  EMAIL = 'email',
  WEBAUTHN = 'webauthn',
  BACKUP_CODE = 'backup_code',
}

export interface MFASettings {
  userId: string;
  enabled: boolean;
  methods: MFAMethod[];
  primaryMethod: MFAMethod | null;
  totpSecret?: string;
  phoneNumber?: string;
  email?: string;
  backupCodesGenerated: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MFASetupResult {
  method: MFAMethod;
  qrCode?: string;
  secret?: string;
  backupCodes?: string[];
  message: string;
}

export interface MFAChallengeResult {
  challengeId: string;
  method: MFAMethod;
  expiresAt: Date;
  message: string;
}

export interface MFAVerifyResult {
  success: boolean;
  message: string;
  method?: MFAMethod;
}

export class MFAManager {
  private readonly settingsTTL = 86400 * 365; // 1 year
  private readonly challengeTTL = 300; // 5 minutes
  private readonly maxFailedAttempts = 5;
  private readonly lockoutDuration = 900; // 15 minutes

  /**
   * Get MFA settings for a user
   */
  async getSettings(userId: string): Promise<MFASettings | null> {
    try {
      const key = `mfa:settings:${userId}`;
      const dataStr = await redisClient.get(key);

      if (!dataStr) {
        return null;
      }

      return JSON.parse(dataStr);
    } catch (error) {
      logger.error('Error getting MFA settings:', error);
      return null;
    }
  }

  /**
   * Save MFA settings
   */
  async saveSettings(settings: MFASettings): Promise<void> {
    try {
      const key = `mfa:settings:${settings.userId}`;
      settings.updatedAt = new Date();

      await redisClient.setex(
        key,
        this.settingsTTL,
        JSON.stringify(settings)
      );

      logger.info('MFA settings saved:', { userId: settings.userId });
    } catch (error) {
      logger.error('Error saving MFA settings:', error);
      throw new Error('Failed to save MFA settings');
    }
  }

  /**
   * Initialize MFA settings for a user
   */
  async initializeSettings(userId: string, email: string): Promise<MFASettings> {
    const settings: MFASettings = {
      userId,
      enabled: false,
      methods: [],
      primaryMethod: null,
      email,
      backupCodesGenerated: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await this.saveSettings(settings);
    return settings;
  }

  /**
   * Setup TOTP for a user
   */
  async setupTOTP(userId: string, email: string): Promise<MFASetupResult> {
    try {
      const setupData = await totpProvider.generateSetupData(userId, email);

      // Generate backup codes
      const backupCodesResult = backupCodesManager.generateCodes();
      await backupCodesManager.storeCodes(userId, backupCodesResult.hashedCodes);

      // Update settings (but don't enable yet)
      let settings = await this.getSettings(userId);
      if (!settings) {
        settings = await this.initializeSettings(userId, email);
      }

      settings.totpSecret = setupData.secret;
      settings.backupCodesGenerated = true;

      await this.saveSettings(settings);

      return {
        method: MFAMethod.TOTP,
        qrCode: setupData.qrCode,
        secret: setupData.secret,
        backupCodes: backupCodesResult.codes,
        message: 'TOTP setup initiated. Please verify to enable.',
      };
    } catch (error) {
      logger.error('Error setting up TOTP:', error);
      throw new Error('Failed to setup TOTP');
    }
  }

  /**
   * Setup SMS for a user
   */
  async setupSMS(userId: string, phoneNumber: string): Promise<MFASetupResult> {
    try {
      // Send verification SMS
      const result = await smsProvider.sendOTP(userId, phoneNumber);

      if (!result.success) {
        throw new Error(result.message);
      }

      // Update settings
      let settings = await this.getSettings(userId);
      if (!settings) {
        settings = await this.initializeSettings(userId, '');
      }

      settings.phoneNumber = phoneNumber;
      await this.saveSettings(settings);

      return {
        method: MFAMethod.SMS,
        message: 'SMS verification code sent. Please verify to enable.',
      };
    } catch (error) {
      logger.error('Error setting up SMS:', error);
      throw new Error('Failed to setup SMS');
    }
  }

  /**
   * Setup Email for a user
   */
  async setupEmail(userId: string, email: string): Promise<MFASetupResult> {
    try {
      // Send verification email
      const result = await emailProvider.sendOTP(userId, email);

      if (!result.success) {
        throw new Error(result.message);
      }

      // Update settings
      let settings = await this.getSettings(userId);
      if (!settings) {
        settings = await this.initializeSettings(userId, email);
      }

      settings.email = email;
      await this.saveSettings(settings);

      return {
        method: MFAMethod.EMAIL,
        message: 'Email verification code sent. Please verify to enable.',
      };
    } catch (error) {
      logger.error('Error setting up Email:', error);
      throw new Error('Failed to setup Email');
    }
  }

  /**
   * Verify and enable MFA method
   */
  async verifyAndEnable(
    userId: string,
    method: MFAMethod,
    code: string
  ): Promise<MFAVerifyResult> {
    try {
      const settings = await this.getSettings(userId);
      if (!settings) {
        return {
          success: false,
          message: 'MFA not initialized',
        };
      }

      let isValid = false;

      // Verify based on method
      switch (method) {
        case MFAMethod.TOTP:
          if (!settings.totpSecret) {
            return { success: false, message: 'TOTP not setup' };
          }
          isValid = totpProvider.verify(code, settings.totpSecret);
          break;

        case MFAMethod.SMS:
          if (!settings.phoneNumber) {
            return { success: false, message: 'SMS not setup' };
          }
          const smsResult = await smsProvider.verifyOTP(
            userId,
            settings.phoneNumber,
            code
          );
          isValid = smsResult.valid;
          break;

        case MFAMethod.EMAIL:
          if (!settings.email) {
            return { success: false, message: 'Email not setup' };
          }
          const emailResult = await emailProvider.verifyOTP(
            userId,
            settings.email,
            code
          );
          isValid = emailResult.valid;
          break;

        default:
          return { success: false, message: 'Unsupported method' };
      }

      if (!isValid) {
        await this.logFailedAttempt(userId, method, 'verification');
        return { success: false, message: 'Invalid verification code' };
      }

      // Enable MFA
      if (!settings.methods.includes(method)) {
        settings.methods.push(method);
      }
      settings.enabled = true;
      settings.primaryMethod = settings.primaryMethod || method;

      await this.saveSettings(settings);
      await this.logSuccessfulAttempt(userId, method, 'verification');

      return {
        success: true,
        message: 'MFA enabled successfully',
        method,
      };
    } catch (error) {
      logger.error('Error verifying MFA:', error);
      return {
        success: false,
        message: 'Failed to verify MFA',
      };
    }
  }

  /**
   * Create MFA challenge for login
   */
  async createChallenge(userId: string): Promise<MFAChallengeResult> {
    try {
      const settings = await this.getSettings(userId);
      if (!settings || !settings.enabled) {
        throw new Error('MFA not enabled for user');
      }

      const method = settings.primaryMethod || settings.methods[0];
      const challengeId = this.generateChallengeId();
      const expiresAt = new Date(Date.now() + this.challengeTTL * 1000);

      // Store challenge
      const challengeKey = `mfa:challenge:${challengeId}`;
      await redisClient.setex(
        challengeKey,
        this.challengeTTL,
        JSON.stringify({ userId, method, createdAt: new Date() })
      );

      // Send OTP for SMS/Email
      if (method === MFAMethod.SMS && settings.phoneNumber) {
        await smsProvider.sendOTP(userId, settings.phoneNumber);
      } else if (method === MFAMethod.EMAIL && settings.email) {
        await emailProvider.sendOTP(userId, settings.email);
      }

      logger.info('MFA challenge created:', { userId, challengeId, method });

      return {
        challengeId,
        method,
        expiresAt,
        message: `MFA challenge sent via ${method}`,
      };
    } catch (error) {
      logger.error('Error creating MFA challenge:', error);
      throw new Error('Failed to create MFA challenge');
    }
  }

  /**
   * Validate MFA response
   */
  async validateChallenge(
    challengeId: string,
    code: string
  ): Promise<MFAVerifyResult> {
    try {
      // Get challenge
      const challengeKey = `mfa:challenge:${challengeId}`;
      const challengeStr = await redisClient.get(challengeKey);

      if (!challengeStr) {
        return {
          success: false,
          message: 'Challenge expired or not found',
        };
      }

      const challenge = JSON.parse(challengeStr);
      const { userId, method } = challenge;

      // Check lockout
      if (await this.isLockedOut(userId)) {
        return {
          success: false,
          message: 'Account temporarily locked due to too many failed attempts',
        };
      }

      const settings = await this.getSettings(userId);
      if (!settings) {
        return { success: false, message: 'MFA settings not found' };
      }

      let isValid = false;

      // Validate based on method
      switch (method) {
        case MFAMethod.TOTP:
          if (!settings.totpSecret) {
            return { success: false, message: 'TOTP not configured' };
          }
          isValid = totpProvider.verify(code, settings.totpSecret);
          break;

        case MFAMethod.SMS:
          if (!settings.phoneNumber) {
            return { success: false, message: 'SMS not configured' };
          }
          const smsResult = await smsProvider.verifyOTP(
            userId,
            settings.phoneNumber,
            code
          );
          isValid = smsResult.valid;
          break;

        case MFAMethod.EMAIL:
          if (!settings.email) {
            return { success: false, message: 'Email not configured' };
          }
          const emailResult = await emailProvider.verifyOTP(
            userId,
            settings.email,
            code
          );
          isValid = emailResult.valid;
          break;

        case MFAMethod.BACKUP_CODE:
          isValid = await backupCodesManager.verifyCode(userId, code);
          break;

        default:
          return { success: false, message: 'Unsupported method' };
      }

      if (isValid) {
        // Delete challenge
        await redisClient.del(challengeKey);
        await this.logSuccessfulAttempt(userId, method, 'login');
        await this.clearFailedAttempts(userId);

        return {
          success: true,
          message: 'MFA verification successful',
          method,
        };
      } else {
        await this.logFailedAttempt(userId, method, 'login');
        return {
          success: false,
          message: 'Invalid MFA code',
        };
      }
    } catch (error) {
      logger.error('Error validating MFA challenge:', error);
      return {
        success: false,
        message: 'Failed to validate MFA',
      };
    }
  }

  /**
   * Disable MFA for a user
   */
  async disableMFA(userId: string, verificationCode: string): Promise<boolean> {
    try {
      const settings = await this.getSettings(userId);
      if (!settings || !settings.enabled) {
        return false;
      }

      // Verify current MFA before disabling
      const verified = await this.validateChallenge(verificationCode, verificationCode);
      if (!verified.success) {
        return false;
      }

      // Disable all methods
      settings.enabled = false;
      settings.methods = [];
      settings.primaryMethod = null;
      settings.totpSecret = undefined;

      await this.saveSettings(settings);
      await backupCodesManager.deleteCodes(userId);

      logger.info('MFA disabled:', { userId });
      return true;
    } catch (error) {
      logger.error('Error disabling MFA:', error);
      return false;
    }
  }

  /**
   * Generate backup codes
   */
  async generateBackupCodes(userId: string): Promise<string[]> {
    try {
      const result = await backupCodesManager.regenerateCodes(userId);

      const settings = await this.getSettings(userId);
      if (settings) {
        settings.backupCodesGenerated = true;
        await this.saveSettings(settings);
      }

      logger.info('Backup codes generated:', { userId });
      return result.codes;
    } catch (error) {
      logger.error('Error generating backup codes:', error);
      throw new Error('Failed to generate backup codes');
    }
  }

  /**
   * Helper: Generate challenge ID
   */
  private generateChallengeId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Helper: Log failed attempt
   */
  private async logFailedAttempt(
    userId: string,
    method: MFAMethod,
    type: string
  ): Promise<void> {
    try {
      const key = `mfa:failed:${userId}`;
      await redisClient.incr(key);
      await redisClient.expire(key, this.lockoutDuration);

      logger.warn('MFA failed attempt:', { userId, method, type });
    } catch (error) {
      logger.error('Error logging failed attempt:', error);
    }
  }

  /**
   * Helper: Log successful attempt
   */
  private async logSuccessfulAttempt(
    userId: string,
    method: MFAMethod,
    type: string
  ): Promise<void> {
    try {
      const logKey = `mfa:log:${userId}:${Date.now()}`;
      await redisClient.setex(
        logKey,
        86400 * 7, // Keep for 7 days
        JSON.stringify({ method, type, success: true, timestamp: new Date() })
      );

      logger.info('MFA successful attempt:', { userId, method, type });
    } catch (error) {
      logger.error('Error logging successful attempt:', error);
    }
  }

  /**
   * Helper: Check if user is locked out
   */
  private async isLockedOut(userId: string): Promise<boolean> {
    try {
      const key = `mfa:failed:${userId}`;
      const attempts = await redisClient.get(key);
      return attempts ? parseInt(attempts, 10) >= this.maxFailedAttempts : false;
    } catch (error) {
      logger.error('Error checking lockout status:', error);
      return false;
    }
  }

  /**
   * Helper: Clear failed attempts
   */
  private async clearFailedAttempts(userId: string): Promise<void> {
    try {
      const key = `mfa:failed:${userId}`;
      await redisClient.del(key);
    } catch (error) {
      logger.error('Error clearing failed attempts:', error);
    }
  }
}

// Export singleton instance
export const mfaManager = new MFAManager();
