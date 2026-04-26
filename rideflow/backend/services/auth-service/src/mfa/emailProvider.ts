/**
 * Email-based OTP Provider
 * Sends verification codes via email
 */

import nodemailer, { Transporter } from 'nodemailer';
import { randomInt } from 'crypto';
import { logger } from '../config/logger';
import { redisClient } from '../database/redis';

export interface EmailOTPOptions {
  expiryMinutes?: number;
  codeLength?: number;
  subject?: string;
}

export interface EmailVerifyResult {
  valid: boolean;
  attemptsRemaining?: number;
  message?: string;
}

export class EmailProvider {
  private transporter: Transporter | null = null;
  private readonly defaultExpiryMinutes = 15;
  private readonly defaultCodeLength = 6;
  private readonly maxAttempts = 5;
  private readonly rateLimitWindow = 300; // 5 minutes in seconds

  constructor() {
    this.initializeTransporter();
  }

  /**
   * Initialize email transporter
   */
  private initializeTransporter(): void {
    try {
      const emailConfig = {
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD,
        },
      };

      if (emailConfig.auth.user && emailConfig.auth.pass) {
        this.transporter = nodemailer.createTransport(emailConfig);
        logger.info('Email provider initialized');
      } else {
        logger.warn('SMTP credentials not configured - Email OTP will be simulated');
      }
    } catch (error) {
      logger.error('Error initializing email transporter:', error);
    }
  }

  /**
   * Generate numeric OTP code
   */
  private generateCode(length: number): string {
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length) - 1;
    return randomInt(min, max + 1).toString();
  }

  /**
   * Check rate limiting for email
   */
  private async checkRateLimit(email: string): Promise<boolean> {
    try {
      const key = `email:ratelimit:${email.toLowerCase()}`;
      const count = await redisClient.incr(key);

      if (count === 1) {
        await redisClient.expire(key, this.rateLimitWindow);
      }

      // Allow max 3 emails per 5 minutes
      if (count > 3) {
        logger.warn('Email rate limit exceeded:', { email });
        return false;
      }

      return true;
    } catch (error) {
      logger.error('Error checking email rate limit:', error);
      return false;
    }
  }

  /**
   * Store OTP in Redis
   */
  private async storeOTP(
    userId: string,
    email: string,
    code: string,
    expiryMinutes: number
  ): Promise<void> {
    try {
      const key = `email:otp:${userId}:${email.toLowerCase()}`;
      const attemptsKey = `email:attempts:${userId}:${email.toLowerCase()}`;

      await redisClient.setex(key, expiryMinutes * 60, code);
      await redisClient.setex(attemptsKey, expiryMinutes * 60, '0');

      logger.info('Email OTP stored:', { userId, email, expiryMinutes });
    } catch (error) {
      logger.error('Error storing email OTP:', error);
      throw new Error('Failed to store OTP');
    }
  }

  /**
   * Generate HTML email template
   */
  private generateEmailHTML(code: string, expiryMinutes: number): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>RideFlow Verification Code</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
            }
            .container {
              background-color: #f9f9f9;
              border-radius: 8px;
              padding: 30px;
              border: 1px solid #e0e0e0;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
            }
            .logo {
              font-size: 32px;
              font-weight: bold;
              color: #4F46E5;
            }
            .code-container {
              background-color: #fff;
              border: 2px dashed #4F46E5;
              border-radius: 8px;
              padding: 20px;
              text-align: center;
              margin: 30px 0;
            }
            .code {
              font-size: 36px;
              font-weight: bold;
              letter-spacing: 8px;
              color: #4F46E5;
              font-family: 'Courier New', monospace;
            }
            .warning {
              background-color: #FEF3C7;
              border-left: 4px solid #F59E0B;
              padding: 15px;
              margin: 20px 0;
              border-radius: 4px;
            }
            .footer {
              text-align: center;
              margin-top: 30px;
              font-size: 14px;
              color: #666;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo">RideFlow</div>
              <h2>Verification Code</h2>
            </div>

            <p>You've requested a verification code for your RideFlow account.</p>

            <div class="code-container">
              <div class="code">${code}</div>
            </div>

            <p>This code will expire in <strong>${expiryMinutes} minutes</strong>.</p>

            <div class="warning">
              <strong>Security Notice:</strong> Never share this code with anyone. RideFlow staff will never ask for your verification code.
            </div>

            <p>If you didn't request this code, please ignore this email or contact our support team if you have concerns about your account security.</p>

            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} RideFlow. All rights reserved.</p>
              <p>This is an automated message, please do not reply.</p>
            </div>
          </div>
        </body>
      </html>
    `;
  }

  /**
   * Generate plain text email
   */
  private generateEmailText(code: string, expiryMinutes: number): string {
    return `
RideFlow Verification Code

Your verification code is: ${code}

This code will expire in ${expiryMinutes} minutes.

Security Notice: Never share this code with anyone. RideFlow staff will never ask for your verification code.

If you didn't request this code, please ignore this email or contact our support team if you have concerns about your account security.

© ${new Date().getFullYear()} RideFlow. All rights reserved.
This is an automated message, please do not reply.
    `.trim();
  }

  /**
   * Send OTP via email
   */
  async sendOTP(
    userId: string,
    email: string,
    options: EmailOTPOptions = {}
  ): Promise<{ success: boolean; message: string; code?: string }> {
    try {
      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return {
          success: false,
          message: 'Invalid email format',
        };
      }

      // Check rate limiting
      const rateLimitOk = await this.checkRateLimit(email);
      if (!rateLimitOk) {
        return {
          success: false,
          message: 'Too many email requests. Please try again later.',
        };
      }

      // Generate OTP code
      const codeLength = options.codeLength || this.defaultCodeLength;
      const code = this.generateCode(codeLength);
      const expiryMinutes = options.expiryMinutes || this.defaultExpiryMinutes;

      // Store OTP in Redis
      await this.storeOTP(userId, email, code, expiryMinutes);

      // Send email
      if (this.transporter) {
        const subject = options.subject || 'Your RideFlow Verification Code';

        await this.transporter.sendMail({
          from: `"RideFlow Security" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
          to: email,
          subject,
          text: this.generateEmailText(code, expiryMinutes),
          html: this.generateEmailHTML(code, expiryMinutes),
        });

        logger.info('Email OTP sent successfully:', { userId, email });
      } else {
        // Development mode - log code instead
        logger.info('Email OTP (Development Mode):', {
          userId,
          email,
          code
        });
      }

      return {
        success: true,
        message: 'OTP sent successfully',
        ...(process.env.NODE_ENV === 'development' && { code }), // Include code in dev
      };
    } catch (error) {
      logger.error('Error sending email OTP:', error);
      return {
        success: false,
        message: 'Failed to send OTP',
      };
    }
  }

  /**
   * Verify email OTP
   */
  async verifyOTP(
    userId: string,
    email: string,
    code: string
  ): Promise<EmailVerifyResult> {
    try {
      const key = `email:otp:${userId}:${email.toLowerCase()}`;
      const attemptsKey = `email:attempts:${userId}:${email.toLowerCase()}`;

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
      const cleanCode = code.replace(/[\s-]/g, '');
      const isValid = cleanCode === storedCode;

      if (isValid) {
        // Delete OTP on successful verification
        await redisClient.del(key);
        await redisClient.del(attemptsKey);

        logger.info('Email OTP verified successfully:', { userId, email });

        return {
          valid: true,
          message: 'OTP verified successfully',
        };
      } else {
        // Increment attempts
        await redisClient.incr(attemptsKey);
        const remaining = this.maxAttempts - (attempts + 1);

        logger.warn('Invalid email OTP attempt:', {
          userId,
          email,
          attempts: attempts + 1
        });

        return {
          valid: false,
          attemptsRemaining: remaining,
          message: `Invalid OTP. ${remaining} attempts remaining.`,
        };
      }
    } catch (error) {
      logger.error('Error verifying email OTP:', error);
      return {
        valid: false,
        message: 'Failed to verify OTP',
      };
    }
  }

  /**
   * Invalidate OTP
   */
  async invalidateOTP(userId: string, email: string): Promise<void> {
    try {
      const key = `email:otp:${userId}:${email.toLowerCase()}`;
      const attemptsKey = `email:attempts:${userId}:${email.toLowerCase()}`;

      await redisClient.del(key);
      await redisClient.del(attemptsKey);

      logger.info('Email OTP invalidated:', { userId, email });
    } catch (error) {
      logger.error('Error invalidating email OTP:', error);
    }
  }

  /**
   * Get OTP TTL (Time To Live)
   */
  async getOTPTTL(userId: string, email: string): Promise<number> {
    try {
      const key = `email:otp:${userId}:${email.toLowerCase()}`;
      const ttl = await redisClient.ttl(key);
      return ttl > 0 ? ttl : 0;
    } catch (error) {
      logger.error('Error getting OTP TTL:', error);
      return 0;
    }
  }
}

// Export singleton instance
export const emailProvider = new EmailProvider();
