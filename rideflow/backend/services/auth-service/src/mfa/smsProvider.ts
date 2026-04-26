/**
 * SMS-based OTP Provider
 * Integrates with AWS SNS for SMS delivery (AWS-only infrastructure)
 */

import { SNSClient, PublishCommand, SetSMSAttributesCommand } from '@aws-sdk/client-sns';
import { randomInt } from 'crypto';
import { logger } from '../config/logger';
import { redisClient } from '../database/redis';

export interface SMSOTPOptions {
  expiryMinutes?: number;
  codeLength?: number;
  alphanumeric?: boolean;
}

export interface SMSVerifyResult {
  valid: boolean;
  attemptsRemaining?: number;
  message?: string;
}

export class SMSProvider {
  private snsClient: SNSClient | null = null;
  private readonly defaultExpiryMinutes = 10;
  private readonly defaultCodeLength = 6;
  private readonly maxAttempts = 3;
  private readonly rateLimitWindow = 300; // 5 minutes in seconds
  private readonly senderId: string;

  constructor() {
    this.senderId = process.env.SMS_SENDER_ID || 'RideFlow';
    this.initializeSNS();
  }

  /**
   * Initialize AWS SNS client
   */
  private async initializeSNS(): Promise<void> {
    const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;

    if (region) {
      this.snsClient = new SNSClient({
        region,
        // Credentials from environment variables or IAM role
        ...(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && {
          credentials: {
            accessKeyId: process.env.AWS_ACCESS_KEY_ID,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
          },
        }),
      });

      // Set SMS attributes for better delivery
      try {
        await this.snsClient.send(new SetSMSAttributesCommand({
          attributes: {
            'DefaultSMSType': 'Transactional', // High delivery priority
            'DefaultSenderID': this.senderId,
          },
        }));
        logger.info('AWS SNS SMS provider initialized', { region, senderId: this.senderId });
      } catch (error: any) {
        logger.warn('Failed to set SNS SMS attributes (non-critical):', { error: error.message });
      }
    } else {
      logger.warn('AWS region not configured - SMS OTP will be simulated');
    }
  }

  /**
   * Generate numeric OTP code
   */
  private generateNumericCode(length: number): string {
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length) - 1;
    return randomInt(min, max + 1).toString();
  }

  /**
   * Generate alphanumeric OTP code
   */
  private generateAlphanumericCode(length: number): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Exclude ambiguous characters
    let code = '';
    for (let i = 0; i < length; i++) {
      code += chars[randomInt(0, chars.length)];
    }
    return code;
  }

  /**
   * Generate OTP code
   */
  generateCode(options: SMSOTPOptions = {}): string {
    const length = options.codeLength || this.defaultCodeLength;
    const alphanumeric = options.alphanumeric || false;

    return alphanumeric
      ? this.generateAlphanumericCode(length)
      : this.generateNumericCode(length);
  }

  /**
   * Check rate limiting for phone number
   */
  private async checkRateLimit(phoneNumber: string): Promise<boolean> {
    try {
      const key = `sms:ratelimit:${phoneNumber}`;
      const count = await redisClient.incr(key);

      if (count === 1) {
        await redisClient.expire(key, this.rateLimitWindow);
      }

      // Allow max 3 SMS per 5 minutes
      if (count > 3) {
        logger.warn('SMS rate limit exceeded:', { phoneNumber });
        return false;
      }

      return true;
    } catch (error) {
      logger.error('Error checking SMS rate limit:', error);
      return false;
    }
  }

  /**
   * Store OTP in Redis
   */
  private async storeOTP(
    userId: string,
    phoneNumber: string,
    code: string,
    expiryMinutes: number
  ): Promise<void> {
    try {
      const key = `sms:otp:${userId}:${phoneNumber}`;
      const attemptsKey = `sms:attempts:${userId}:${phoneNumber}`;

      await redisClient.setex(key, expiryMinutes * 60, code);
      await redisClient.setex(attemptsKey, expiryMinutes * 60, '0');

      logger.info('SMS OTP stored:', { userId, phoneNumber, expiryMinutes });
    } catch (error) {
      logger.error('Error storing SMS OTP:', error);
      throw new Error('Failed to store OTP');
    }
  }

  /**
   * Send SMS via AWS SNS
   */
  private async sendViaSNS(
    phoneNumber: string,
    message: string
  ): Promise<boolean> {
    try {
      if (!this.snsClient) {
        throw new Error('AWS SNS client not initialized');
      }

      // Ensure phone number is in E.164 format
      const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+${phoneNumber}`;

      const command = new PublishCommand({
        PhoneNumber: formattedPhone,
        Message: message,
        MessageAttributes: {
          'AWS.SNS.SMS.SenderID': {
            DataType: 'String',
            StringValue: this.senderId,
          },
          'AWS.SNS.SMS.SMSType': {
            DataType: 'String',
            StringValue: 'Transactional',
          },
        },
      });

      const result = await this.snsClient.send(command);

      logger.info('SMS sent successfully via AWS SNS:', {
        messageId: result.MessageId,
        phoneNumber: formattedPhone.substring(0, 6) + '****', // Partial for logging
      });
      return true;
    } catch (error: any) {
      logger.error('Error sending SMS via AWS SNS:', {
        error: error.message,
        code: error.Code,
      });
      return false;
    }
  }

  /**
   * Send OTP via SMS
   */
  async sendOTP(
    userId: string,
    phoneNumber: string,
    options: SMSOTPOptions = {}
  ): Promise<{ success: boolean; message: string; code?: string }> {
    try {
      // Validate phone number format (E.164)
      const phoneRegex = /^\+?[1-9]\d{1,14}$/;
      if (!phoneRegex.test(phoneNumber)) {
        return {
          success: false,
          message: 'Invalid phone number format',
        };
      }

      // Check rate limiting
      const rateLimitOk = await this.checkRateLimit(phoneNumber);
      if (!rateLimitOk) {
        return {
          success: false,
          message: 'Too many SMS requests. Please try again later.',
        };
      }

      // Generate OTP code
      const code = this.generateCode(options);
      const expiryMinutes = options.expiryMinutes || this.defaultExpiryMinutes;

      // Store OTP in Redis
      await this.storeOTP(userId, phoneNumber, code, expiryMinutes);

      // Prepare message
      const message = `Your RideFlow verification code is: ${code}. Valid for ${expiryMinutes} minutes. Do not share this code.`;

      // Send SMS
      if (this.snsClient) {
        const sent = await this.sendViaSNS(phoneNumber, message);
        if (!sent) {
          return {
            success: false,
            message: 'Failed to send SMS',
          };
        }
      } else {
        // Development mode - log code instead
        logger.info('SMS OTP (Development Mode):', {
          userId,
          phoneNumber,
          code
        });
      }

      return {
        success: true,
        message: 'OTP sent successfully',
        ...(process.env.NODE_ENV === 'development' && { code }), // Include code in dev
      };
    } catch (error) {
      logger.error('Error sending SMS OTP:', error);
      return {
        success: false,
        message: 'Failed to send OTP',
      };
    }
  }

  /**
   * Verify SMS OTP
   */
  async verifyOTP(
    userId: string,
    phoneNumber: string,
    code: string
  ): Promise<SMSVerifyResult> {
    try {
      const key = `sms:otp:${userId}:${phoneNumber}`;
      const attemptsKey = `sms:attempts:${userId}:${phoneNumber}`;

      // Get stored code
      const storedCode = await redisClient.get(key);
      if (!storedCode) {
        return {
          valid: false,
          message: 'OTP expired or not found',
        };
      }

      // Check attempts
      const attemptsStr = await redisClient.get(attemptsKey);
      const attempts = parseInt(attemptsStr || '0', 10);

      if (attempts >= this.maxAttempts) {
        // Delete OTP after max attempts
        await redisClient.del(key);
        await redisClient.del(attemptsKey);

        return {
          valid: false,
          attemptsRemaining: 0,
          message: 'Maximum attempts exceeded',
        };
      }

      // Verify code
      const cleanCode = code.replace(/[\s-]/g, '').toUpperCase();
      const isValid = cleanCode === storedCode;

      if (isValid) {
        // Delete OTP on successful verification
        await redisClient.del(key);
        await redisClient.del(attemptsKey);

        logger.info('SMS OTP verified successfully:', { userId, phoneNumber });

        return {
          valid: true,
          message: 'OTP verified successfully',
        };
      } else {
        // Increment attempts
        await redisClient.incr(attemptsKey);
        const remaining = this.maxAttempts - (attempts + 1);

        logger.warn('Invalid SMS OTP attempt:', {
          userId,
          phoneNumber,
          attempts: attempts + 1
        });

        return {
          valid: false,
          attemptsRemaining: remaining,
          message: `Invalid OTP. ${remaining} attempts remaining.`,
        };
      }
    } catch (error) {
      logger.error('Error verifying SMS OTP:', error);
      return {
        valid: false,
        message: 'Failed to verify OTP',
      };
    }
  }

  /**
   * Invalidate OTP
   */
  async invalidateOTP(userId: string, phoneNumber: string): Promise<void> {
    try {
      const key = `sms:otp:${userId}:${phoneNumber}`;
      const attemptsKey = `sms:attempts:${userId}:${phoneNumber}`;

      await redisClient.del(key);
      await redisClient.del(attemptsKey);

      logger.info('SMS OTP invalidated:', { userId, phoneNumber });
    } catch (error) {
      logger.error('Error invalidating SMS OTP:', error);
    }
  }

  /**
   * Get OTP TTL (Time To Live)
   */
  async getOTPTTL(userId: string, phoneNumber: string): Promise<number> {
    try {
      const key = `sms:otp:${userId}:${phoneNumber}`;
      const ttl = await redisClient.ttl(key);
      return ttl > 0 ? ttl : 0;
    } catch (error) {
      logger.error('Error getting OTP TTL:', error);
      return 0;
    }
  }
}

// Export singleton instance
export const smsProvider = new SMSProvider();
