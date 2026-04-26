import nodemailer from 'nodemailer';
import Handlebars from 'handlebars';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

interface EmailPayload {
  to: string;
  subject: string;
  template: string;
  data: Record<string, any>;
}

interface RawEmailPayload {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text?: string;
}

// Email templates
const templates: Record<string, string> = {
  ride_receipt: `
    <h2>Your RideFlow Receipt</h2>
    <p>Thanks for riding with RideFlow!</p>
    <hr>
    <p><strong>Ride ID:</strong> {{rideId}}</p>
    <p><strong>From:</strong> {{pickup}}</p>
    <p><strong>To:</strong> {{dropoff}}</p>
    <p><strong>Date:</strong> {{date}}</p>
    <hr>
    <p><strong>Total:</strong> ₦{{fare}}</p>
    <hr>
    <p>Thank you for choosing RideFlow!</p>
  `,
  welcome: `
    <h2>Welcome to RideFlow!</h2>
    <p>Hi {{name}},</p>
    <p>Thanks for signing up! We're excited to have you on board.</p>
    <p>Start your first ride today!</p>
  `,
  driver_approved: `
    <h2>Congratulations!</h2>
    <p>Hi {{name}},</p>
    <p>Your driver application has been approved! You can now start accepting rides.</p>
    <p>Drive safely!</p>
  `,
  password_reset: `
    <h2>Password Reset</h2>
    <p>Click the link below to reset your password:</p>
    <p><a href="{{resetLink}}">Reset Password</a></p>
    <p>This link expires in 1 hour.</p>
  `,
};

class EmailService {
  private transporter: nodemailer.Transporter | null = null;

  async initialize(): Promise<void> {
    if (!config.email.user || !config.email.pass) {
      logger.warn('SMTP not configured, emails will be mocked');
      return;
    }

    this.transporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.port === 465,
      auth: {
        user: config.email.user,
        pass: config.email.pass,
      },
    });

    try {
      await this.transporter.verify();
      logger.info('SMTP connected');
    } catch (error) {
      logger.error({ error }, 'SMTP connection failed');
      this.transporter = null;
    }
  }

  async send(payload: EmailPayload): Promise<void> {
    const template = templates[payload.template];

    if (!template) {
      logger.error({ template: payload.template }, 'Email template not found');
      throw new Error(`Template ${payload.template} not found`);
    }

    const compiled = Handlebars.compile(template);
    const html = compiled(payload.data);

    if (!this.transporter) {
      logger.debug({ to: payload.to, subject: payload.subject }, 'Mock email sent');
      return;
    }

    try {
      const info = await this.transporter.sendMail({
        from: config.email.from,
        to: payload.to,
        subject: payload.subject,
        html,
      });

      logger.debug({ messageId: info.messageId }, 'Email sent');
    } catch (error) {
      logger.error({ error }, 'Failed to send email');
      throw error;
    }
  }

  /**
   * Send an email with pre-rendered HTML (bypasses template lookup).
   * Used by billing and other services that manage their own templates.
   */
  async sendRaw(payload: RawEmailPayload): Promise<void> {
    if (!this.transporter) {
      logger.debug({ to: payload.to, subject: payload.subject }, 'Mock raw email sent');
      return;
    }

    try {
      const info = await this.transporter.sendMail({
        from: config.email.from,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });

      logger.debug({ messageId: info.messageId }, 'Raw email sent');
    } catch (error) {
      logger.error({ error }, 'Failed to send raw email');
      throw error;
    }
  }
}

export const emailService = new EmailService();
