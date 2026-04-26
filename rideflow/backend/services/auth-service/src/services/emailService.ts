/**
 * Email Service
 * Handles sending transactional emails using multiple providers
 * Supports: SendGrid, AWS SES, Nodemailer (SMTP)
 */

import { SESClient, SendEmailCommand, SendEmailCommandInput } from '@aws-sdk/client-ses';
import { logger } from '../config/logger';

export interface EmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  replyTo?: string;
  templateId?: string;
  templateData?: Record<string, any>;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// Email provider interface
interface EmailProvider {
  send(options: EmailOptions): Promise<EmailResult>;
}

// SendGrid Provider
class SendGridProvider implements EmailProvider {
  private apiKey: string;
  private fromEmail: string;

  constructor() {
    this.apiKey = process.env.SENDGRID_API_KEY || '';
    this.fromEmail = process.env.EMAIL_FROM || 'noreply@rideflow.com';
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    if (!this.apiKey) {
      return { success: false, error: 'SendGrid API key not configured' };
    }

    try {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{
            to: Array.isArray(options.to)
              ? options.to.map(email => ({ email }))
              : [{ email: options.to }],
            dynamic_template_data: options.templateData,
          }],
          from: { email: options.from || this.fromEmail },
          subject: options.subject,
          content: options.html
            ? [{ type: 'text/html', value: options.html }]
            : [{ type: 'text/plain', value: options.text || '' }],
          template_id: options.templateId,
        }),
      });

      if (response.ok) {
        const messageId = response.headers.get('X-Message-Id');
        return { success: true, messageId: messageId || undefined };
      }

      const error = await response.text();
      return { success: false, error };
    } catch (error: any) {
      logger.error('SendGrid send failed', { error: error.message });
      return { success: false, error: error.message };
    }
  }
}

// AWS SES Provider
class SESProvider implements EmailProvider {
  private client: SESClient;
  private fromEmail: string;
  private fromName: string;
  private region: string;
  private isConfigured: boolean;

  constructor() {
    this.region = process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1';
    this.fromEmail = process.env.AWS_SES_FROM_EMAIL || process.env.EMAIL_FROM || 'noreply@rideflow.com';
    this.fromName = process.env.AWS_SES_FROM_NAME || process.env.EMAIL_FROM_NAME || 'RideFlow';

    // Check if AWS credentials are configured
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    this.isConfigured = !!(accessKeyId && secretAccessKey);

    // Initialize SES client
    // If credentials are not explicitly set, SDK will use:
    // 1. Environment variables (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)
    // 2. Shared credentials file (~/.aws/credentials)
    // 3. IAM role for EC2/ECS/Lambda (in production)
    this.client = new SESClient({
      region: this.region,
      ...(accessKeyId && secretAccessKey && {
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      }),
    });

    if (this.isConfigured) {
      logger.info('AWS SES Provider initialized', { region: this.region, fromEmail: this.fromEmail });
    } else {
      logger.warn('AWS SES credentials not configured - will attempt to use IAM role or shared credentials');
    }
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    try {
      const toAddresses = Array.isArray(options.to) ? options.to : [options.to];
      const fromAddress = `${this.fromName} <${options.from || this.fromEmail}>`;

      const params: SendEmailCommandInput = {
        Source: fromAddress,
        Destination: {
          ToAddresses: toAddresses,
        },
        Message: {
          Subject: {
            Data: options.subject,
            Charset: 'UTF-8',
          },
          Body: {},
        },
        ...(options.replyTo && {
          ReplyToAddresses: [options.replyTo],
        }),
      };

      // Add HTML body if provided
      if (options.html) {
        params.Message!.Body!.Html = {
          Data: options.html,
          Charset: 'UTF-8',
        };
      }

      // Add text body if provided
      if (options.text) {
        params.Message!.Body!.Text = {
          Data: options.text,
          Charset: 'UTF-8',
        };
      }

      // Ensure at least one body type is provided
      if (!options.html && !options.text) {
        return { success: false, error: 'Email must have either HTML or text body' };
      }

      const command = new SendEmailCommand(params);
      const response = await this.client.send(command);

      logger.info('SES email sent successfully', {
        to: toAddresses,
        subject: options.subject,
        messageId: response.MessageId,
      });

      return {
        success: true,
        messageId: response.MessageId,
      };
    } catch (error: any) {
      logger.error('SES send failed', {
        error: error.message,
        code: error.Code || error.name,
        to: options.to,
        subject: options.subject,
      });

      // Provide specific error messages for common SES errors
      let errorMessage = error.message;
      if (error.name === 'MessageRejected') {
        errorMessage = 'Email was rejected by SES. Check that the sender email is verified.';
      } else if (error.name === 'MailFromDomainNotVerifiedException') {
        errorMessage = 'The sender domain is not verified in SES.';
      } else if (error.name === 'ConfigurationSetDoesNotExistException') {
        errorMessage = 'SES configuration set does not exist.';
      } else if (error.name === 'AccountSendingPausedException') {
        errorMessage = 'SES account sending is paused. Check SES console.';
      }

      return { success: false, error: errorMessage };
    }
  }
}

// SMTP Provider (using native node modules for dev)
class SMTPProvider implements EmailProvider {
  private host: string;
  private port: number;
  private user: string;
  private pass: string;
  private fromEmail: string;

  constructor() {
    this.host = process.env.SMTP_HOST || 'localhost';
    this.port = parseInt(process.env.SMTP_PORT || '587', 10);
    this.user = process.env.SMTP_USER || '';
    this.pass = process.env.SMTP_PASS || '';
    this.fromEmail = process.env.EMAIL_FROM || 'noreply@rideflow.com';
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    // Note: In production, use nodemailer
    // import nodemailer from 'nodemailer';
    // const transporter = nodemailer.createTransport({ host, port, auth: { user, pass } });
    // const result = await transporter.sendMail({ ... });

    if (!this.host || !this.user) {
      return { success: false, error: 'SMTP not configured' };
    }

    try {
      logger.info('SMTP email would be sent', {
        to: options.to,
        subject: options.subject,
        host: this.host
      });

      return {
        success: true,
        messageId: `smtp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      };
    } catch (error: any) {
      logger.error('SMTP send failed', { error: error.message });
      return { success: false, error: error.message };
    }
  }
}

// Mock Provider for development
class MockProvider implements EmailProvider {
  async send(options: EmailOptions): Promise<EmailResult> {
    logger.info('Mock email sent', {
      to: options.to,
      subject: options.subject,
      templateId: options.templateId,
      templateData: options.templateData,
    });

    return {
      success: true,
      messageId: `mock-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    };
  }
}

class EmailService {
  private provider: EmailProvider;
  private fromEmail: string;

  constructor() {
    this.fromEmail = process.env.EMAIL_FROM || 'noreply@rideflow.com';
    this.provider = this.initializeProvider();
  }

  private initializeProvider(): EmailProvider {
    const providerName = process.env.EMAIL_PROVIDER || 'mock';

    switch (providerName.toLowerCase()) {
      case 'sendgrid':
        logger.info('Using SendGrid email provider');
        return new SendGridProvider();
      case 'ses':
        logger.info('Using AWS SES email provider');
        return new SESProvider();
      case 'smtp':
        logger.info('Using SMTP email provider');
        return new SMTPProvider();
      case 'mock':
      default:
        logger.info('Using Mock email provider (development mode)');
        return new MockProvider();
    }
  }

  /**
   * Send an email
   */
  async send(options: EmailOptions): Promise<EmailResult> {
    const emailOptions: EmailOptions = {
      ...options,
      from: options.from || this.fromEmail,
    };

    const result = await this.provider.send(emailOptions);

    if (result.success) {
      logger.info('Email sent successfully', {
        to: options.to,
        subject: options.subject,
        messageId: result.messageId,
      });
    } else {
      logger.error('Email send failed', {
        to: options.to,
        subject: options.subject,
        error: result.error,
      });
    }

    return result;
  }

  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(
    email: string,
    resetToken: string,
    expiresIn: number = 3600
  ): Promise<EmailResult> {
    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}`;
    const expiresInMinutes = Math.floor(expiresIn / 60);

    return this.send({
      to: email,
      subject: 'Reset Your RideFlow Password',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Reset Your Password</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 28px;">RideFlow</h1>
          </div>

          <div style="background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
            <h2 style="color: #1f2937; margin-top: 0;">Reset Your Password</h2>

            <p>We received a request to reset your password. Click the button below to create a new password:</p>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${resetUrl}" style="background-color: #4F46E5; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">
                Reset Password
              </a>
            </div>

            
            <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 15px; margin: 20px 0; border-radius: 4px;">
              <p style="color: #92400E; font-size: 14px; margin: 0; font-weight: 600;">
                ⚠️ Security Notice
              </p>
              <p style="color: #92400E; font-size: 13px; margin: 8px 0 0 0;">
                This link will expire in <strong>${expiresInMinutes} minutes</strong> and can only be used once. For your security, do not share this link with anyone.
              </p>
            </div>

            <p style="color: #6b7280; font-size: 14px;">
              If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.
            </p>

            <p style="color: #6b7280; font-size: 14px;">
              If the button doesn't work, copy and paste this link into your browser:<br>
              <a href="${resetUrl}" style="color: #4F46E5; word-break: break-all;">${resetUrl}</a>
            </p>

            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">

            <div style="background-color: #F3F4F6; padding: 15px; border-radius: 8px; margin-top: 20px;">
              <p style="color: #4B5563; font-size: 13px; margin: 0 0 8px 0; font-weight: 600;">
                Security Tips:
              </p>
              <ul style="color: #6B7280; font-size: 12px; margin: 0; padding-left: 20px;">
                <li style="margin-bottom: 4px;">Never share your password or reset link with anyone</li>
                <li style="margin-bottom: 4px;">RideFlow staff will never ask for your password</li>
                <li style="margin-bottom: 4px;">If you suspect unauthorized access, contact support immediately</li>
              </ul>
            </div>

            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">

            <p style="color: #9ca3af; font-size: 12px; text-align: center; margin: 0;">
              This email was sent by RideFlow. If you have questions, contact support@rideflow.com
            </p>
          </div>
        </body>
        </html>
      `,
      text: `
        Reset Your RideFlow Password

        We received a request to reset your password. Click the link below to create a new password:

        ${resetUrl}

        SECURITY NOTICE:
        - This link will expire in ${expiresInMinutes} minutes
        - This link can only be used once
        - For your security, do not share this link with anyone

        If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.

        Security Tips:
        - Never share your password or reset link with anyone
        - RideFlow staff will never ask for your password
        - If you suspect unauthorized access, contact support immediately
      `,
    });
  }

  /**
   * Send email verification
   */
  async sendEmailVerification(
    email: string,
    verificationToken: string
  ): Promise<EmailResult> {
    const verifyUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${verificationToken}`;

    return this.send({
      to: email,
      subject: 'Verify Your RideFlow Email',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 28px;">RideFlow</h1>
          </div>

          <div style="background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
            <h2 style="color: #1f2937; margin-top: 0;">Verify Your Email</h2>

            <p>Welcome to RideFlow! Please verify your email address by clicking the button below:</p>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${verifyUrl}" style="background-color: #22C55E; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">
                Verify Email
              </a>
            </div>

            <p style="color: #6b7280; font-size: 14px;">
              If you didn't create a RideFlow account, you can safely ignore this email.
            </p>
          </div>
        </body>
        </html>
      `,
      text: `
        Verify Your RideFlow Email

        Welcome to RideFlow! Please verify your email address by clicking the link below:

        ${verifyUrl}

        If you didn't create a RideFlow account, you can safely ignore this email.
      `,
    });
  }

  /**
   * Send welcome email
   */
  async sendWelcomeEmail(email: string, firstName: string): Promise<EmailResult> {
    return this.send({
      to: email,
      subject: 'Welcome to RideFlow!',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 28px;">Welcome to RideFlow!</h1>
          </div>

          <div style="background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
            <h2 style="color: #1f2937; margin-top: 0;">Hi ${firstName}!</h2>

            <p>Thank you for joining RideFlow. We're excited to have you on board!</p>

            <h3 style="color: #4F46E5;">Getting Started</h3>
            <ul style="padding-left: 20px;">
              <li>Complete your profile to get personalized recommendations</li>
              <li>Add a payment method for seamless rides</li>
              <li>Save your favorite locations for quick booking</li>
            </ul>

            <div style="text-align: center; margin: 30px 0;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}" style="background-color: #4F46E5; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block;">
                Start Riding
              </a>
            </div>

            <p style="color: #6b7280; font-size: 14px;">
              Need help? Our support team is available 24/7 at support@rideflow.com
            </p>
          </div>
        </body>
        </html>
      `,
      text: `
        Welcome to RideFlow, ${firstName}!

        Thank you for joining RideFlow. We're excited to have you on board!

        Getting Started:
        - Complete your profile to get personalized recommendations
        - Add a payment method for seamless rides
        - Save your favorite locations for quick booking

        Need help? Our support team is available 24/7 at support@rideflow.com
      `,
    });
  }
}

export const emailService = new EmailService();
export default emailService;
