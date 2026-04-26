/**
 * AWS SES Email Service
 * Replaces SendGrid/SMTP with AWS SES for email notifications
 */

import {
  SESClient,
  SendEmailCommand,
  SendTemplatedEmailCommand,
  CreateTemplateCommand,
  GetTemplateCommand,
} from '@aws-sdk/client-ses';
import { logger } from '../../config/logger';

export interface EmailPayload {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  template?: string;
  templateData?: Record<string, any>;
  replyTo?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// Email templates
const EMAIL_TEMPLATES: Record<string, { subject: string; html: string; text: string }> = {
  ride_receipt: {
    subject: 'Your RideFlow Receipt - Ride #{{rideId}}',
    html: `
      <h2>Your RideFlow Receipt</h2>
      <p>Thanks for riding with RideFlow!</p>
      <hr>
      <p><strong>Ride ID:</strong> {{rideId}}</p>
      <p><strong>From:</strong> {{pickup}}</p>
      <p><strong>To:</strong> {{dropoff}}</p>
      <p><strong>Date:</strong> {{date}}</p>
      <hr>
      <p><strong>Total:</strong> {{currency}}{{fare}}</p>
      <hr>
      <p>Thank you for choosing RideFlow!</p>
    `,
    text: 'Your RideFlow Receipt\n\nRide ID: {{rideId}}\nFrom: {{pickup}}\nTo: {{dropoff}}\nDate: {{date}}\nTotal: {{currency}}{{fare}}\n\nThank you for choosing RideFlow!',
  },
  welcome: {
    subject: 'Welcome to RideFlow!',
    html: `
      <h2>Welcome to RideFlow!</h2>
      <p>Hi {{name}},</p>
      <p>Thanks for signing up! We're excited to have you on board.</p>
      <p>Start your first ride today!</p>
      <p>Best regards,<br>The RideFlow Team</p>
    `,
    text: 'Welcome to RideFlow!\n\nHi {{name}},\n\nThanks for signing up! We\'re excited to have you on board.\n\nStart your first ride today!\n\nBest regards,\nThe RideFlow Team',
  },
  driver_approved: {
    subject: 'Congratulations! Your Driver Application is Approved',
    html: `
      <h2>Congratulations!</h2>
      <p>Hi {{name}},</p>
      <p>Your driver application has been approved! You can now start accepting rides.</p>
      <p>Drive safely!</p>
      <p>Best regards,<br>The RideFlow Team</p>
    `,
    text: 'Congratulations!\n\nHi {{name}},\n\nYour driver application has been approved! You can now start accepting rides.\n\nDrive safely!\n\nBest regards,\nThe RideFlow Team',
  },
  password_reset: {
    subject: 'Reset Your RideFlow Password',
    html: `
      <h2>Password Reset</h2>
      <p>Click the link below to reset your password:</p>
      <p><a href="{{resetLink}}">Reset Password</a></p>
      <p>This link expires in 1 hour.</p>
      <p>If you didn't request this, please ignore this email.</p>
    `,
    text: 'Password Reset\n\nClick the link below to reset your password:\n{{resetLink}}\n\nThis link expires in 1 hour.\n\nIf you didn\'t request this, please ignore this email.',
  },
  email_verification: {
    subject: 'Verify Your RideFlow Email',
    html: `
      <h2>Email Verification</h2>
      <p>Hi {{name}},</p>
      <p>Please verify your email by clicking the link below:</p>
      <p><a href="{{verifyLink}}">Verify Email</a></p>
      <p>This link expires in 24 hours.</p>
    `,
    text: 'Email Verification\n\nHi {{name}},\n\nPlease verify your email by clicking the link below:\n{{verifyLink}}\n\nThis link expires in 24 hours.',
  },
  payment_receipt: {
    subject: 'Payment Received - {{currency}}{{amount}}',
    html: `
      <h2>Payment Receipt</h2>
      <p>We've received your payment of <strong>{{currency}}{{amount}}</strong>.</p>
      <p><strong>Transaction ID:</strong> {{transactionId}}</p>
      <p><strong>Date:</strong> {{date}}</p>
      <p><strong>Payment Method:</strong> {{paymentMethod}}</p>
      <p>Thank you for using RideFlow!</p>
    `,
    text: 'Payment Receipt\n\nWe\'ve received your payment of {{currency}}{{amount}}.\n\nTransaction ID: {{transactionId}}\nDate: {{date}}\nPayment Method: {{paymentMethod}}\n\nThank you for using RideFlow!',
  },
};

class AWSEmailService {
  private client: SESClient | null = null;
  private isInitialized = false;
  private fromEmail: string;
  private configurationSet?: string;

  constructor() {
    this.fromEmail = process.env.AWS_SES_FROM_EMAIL || 'noreply@rideflow.com';
    this.configurationSet = process.env.AWS_SES_CONFIGURATION_SET;
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    const region = process.env.AWS_REGION || 'us-east-1';

    try {
      this.client = new SESClient({
        region,
        ...(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
          ? {
              credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
              },
            }
          : {}),
      });

      this.isInitialized = true;
      logger.info('AWS SES Email Service initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize AWS SES Email Service');
      throw error;
    }
  }

  async send(payload: EmailPayload): Promise<EmailResult> {
    if (!this.client) {
      await this.initialize();
    }

    if (!this.client) {
      logger.warn('AWS SES not configured, email will be mocked');
      return this.mockSend(payload);
    }

    const toAddresses = Array.isArray(payload.to) ? payload.to : [payload.to];

    // If using a template, render it
    let html = payload.html;
    let text = payload.text;
    let subject = payload.subject;

    if (payload.template && EMAIL_TEMPLATES[payload.template]) {
      const template = EMAIL_TEMPLATES[payload.template];
      html = this.renderTemplate(template.html, payload.templateData || {});
      text = this.renderTemplate(template.text, payload.templateData || {});
      subject = this.renderTemplate(template.subject, payload.templateData || {});
    }

    try {
      const command = new SendEmailCommand({
        Source: this.fromEmail,
        Destination: {
          ToAddresses: toAddresses,
        },
        Message: {
          Subject: {
            Data: subject,
            Charset: 'UTF-8',
          },
          Body: {
            ...(html && {
              Html: {
                Data: html,
                Charset: 'UTF-8',
              },
            }),
            ...(text && {
              Text: {
                Data: text,
                Charset: 'UTF-8',
              },
            }),
          },
        },
        ...(payload.replyTo && {
          ReplyToAddresses: [payload.replyTo],
        }),
        ...(this.configurationSet && {
          ConfigurationSetName: this.configurationSet,
        }),
      });

      const response = await this.client.send(command);

      logger.debug({ messageId: response.MessageId, to: toAddresses }, 'AWS SES email sent');

      return {
        success: true,
        messageId: response.MessageId,
      };
    } catch (error: any) {
      logger.error({ error: error.message, to: toAddresses }, 'AWS SES email failed');
      return {
        success: false,
        error: error.message,
      };
    }
  }

  // Convenience methods for common email types
  async sendWelcomeEmail(to: string, name: string): Promise<EmailResult> {
    return this.send({
      to,
      subject: 'Welcome to RideFlow!',
      template: 'welcome',
      templateData: { name },
    });
  }

  async sendPasswordResetEmail(to: string, resetLink: string): Promise<EmailResult> {
    return this.send({
      to,
      subject: 'Reset Your RideFlow Password',
      template: 'password_reset',
      templateData: { resetLink },
    });
  }

  async sendEmailVerification(to: string, name: string, verifyLink: string): Promise<EmailResult> {
    return this.send({
      to,
      subject: 'Verify Your RideFlow Email',
      template: 'email_verification',
      templateData: { name, verifyLink },
    });
  }

  async sendRideReceipt(
    to: string,
    data: { rideId: string; pickup: string; dropoff: string; date: string; fare: number; currency?: string }
  ): Promise<EmailResult> {
    return this.send({
      to,
      subject: `Your RideFlow Receipt - Ride #${data.rideId}`,
      template: 'ride_receipt',
      templateData: { ...data, currency: data.currency || '₦' },
    });
  }

  async sendDriverApprovalEmail(to: string, name: string): Promise<EmailResult> {
    return this.send({
      to,
      subject: 'Congratulations! Your Driver Application is Approved',
      template: 'driver_approved',
      templateData: { name },
    });
  }

  async sendPaymentReceipt(
    to: string,
    data: { amount: number; transactionId: string; date: string; paymentMethod: string; currency?: string }
  ): Promise<EmailResult> {
    return this.send({
      to,
      subject: `Payment Received - ${data.currency || '₦'}${data.amount}`,
      template: 'payment_receipt',
      templateData: { ...data, currency: data.currency || '₦' },
    });
  }

  private renderTemplate(template: string, data: Record<string, any>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      return data[key] !== undefined ? String(data[key]) : `{{${key}}}`;
    });
  }

  private mockSend(payload: EmailPayload): EmailResult {
    const to = Array.isArray(payload.to) ? payload.to.join(', ') : payload.to;
    logger.debug({ to, subject: payload.subject }, 'Mock email sent (AWS SES not configured)');
    return {
      success: true,
      messageId: `mock-${Date.now()}`,
    };
  }
}

export const awsEmailService = new AWSEmailService();
