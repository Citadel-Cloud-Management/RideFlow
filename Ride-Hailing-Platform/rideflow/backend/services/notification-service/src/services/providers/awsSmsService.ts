/**
 * AWS SNS SMS Service
 * Replaces Twilio/Termii with AWS SNS for SMS notifications
 */

import { SNSClient, PublishCommand, SetSMSAttributesCommand } from '@aws-sdk/client-sns';
import { logger } from '../../config/logger';

export interface SMSPayload {
  to: string;
  message: string;
  type?: 'Transactional' | 'Promotional';
}

export interface SMSResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

class AWSSMSService {
  private client: SNSClient | null = null;
  private isInitialized = false;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    const region = process.env.AWS_REGION || 'us-east-1';

    try {
      this.client = new SNSClient({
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

      // Configure SMS attributes for the account
      await this.client.send(
        new SetSMSAttributesCommand({
          attributes: {
            DefaultSMSType: 'Transactional',
            DefaultSenderID: 'RideFlow',
          },
        })
      );

      this.isInitialized = true;
      logger.info('AWS SNS SMS Service initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize AWS SNS SMS Service');
      throw error;
    }
  }

  async send(payload: SMSPayload): Promise<SMSResult> {
    if (!this.client) {
      await this.initialize();
    }

    if (!this.client) {
      logger.warn('AWS SNS not configured, SMS will be mocked');
      return this.mockSend(payload);
    }

    try {
      // Ensure phone number is in E.164 format
      const phoneNumber = this.formatPhoneNumber(payload.to);

      const command = new PublishCommand({
        Message: payload.message,
        PhoneNumber: phoneNumber,
        MessageAttributes: {
          'AWS.SNS.SMS.SMSType': {
            DataType: 'String',
            StringValue: payload.type || 'Transactional',
          },
          'AWS.SNS.SMS.SenderID': {
            DataType: 'String',
            StringValue: 'RideFlow',
          },
        },
      });

      const response = await this.client.send(command);

      logger.debug({ messageId: response.MessageId, to: phoneNumber }, 'AWS SNS SMS sent');

      return {
        success: true,
        messageId: response.MessageId,
      };
    } catch (error: any) {
      logger.error({ error: error.message, to: payload.to }, 'AWS SNS SMS failed');
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendOTP(phoneNumber: string, otp: string): Promise<SMSResult> {
    return this.send({
      to: phoneNumber,
      message: `Your RideFlow verification code is: ${otp}. This code expires in 10 minutes.`,
      type: 'Transactional',
    });
  }

  async sendRideNotification(phoneNumber: string, message: string): Promise<SMSResult> {
    return this.send({
      to: phoneNumber,
      message,
      type: 'Transactional',
    });
  }

  async sendPromotional(phoneNumber: string, message: string): Promise<SMSResult> {
    return this.send({
      to: phoneNumber,
      message,
      type: 'Promotional',
    });
  }

  private formatPhoneNumber(phone: string): string {
    // Remove any non-digit characters except leading +
    let cleaned = phone.replace(/[^\d+]/g, '');

    // Ensure E.164 format
    if (!cleaned.startsWith('+')) {
      // Assume Nigerian number if no country code
      if (cleaned.startsWith('0')) {
        cleaned = '+234' + cleaned.substring(1);
      } else if (!cleaned.startsWith('234')) {
        cleaned = '+234' + cleaned;
      } else {
        cleaned = '+' + cleaned;
      }
    }

    return cleaned;
  }

  private mockSend(payload: SMSPayload): SMSResult {
    logger.debug({ to: payload.to, message: payload.message }, 'Mock SMS sent (AWS SNS not configured)');
    return {
      success: true,
      messageId: `mock-${Date.now()}`,
    };
  }
}

export const awsSmsService = new AWSSMSService();
