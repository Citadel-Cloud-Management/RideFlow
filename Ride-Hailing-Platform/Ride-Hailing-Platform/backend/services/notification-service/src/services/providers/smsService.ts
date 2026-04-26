import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

interface SMSPayload {
  to: string;
  message: string;
  type?: 'transactional' | 'promotional';
}

class SMSService {
  async send(payload: SMSPayload): Promise<void> {
    switch (config.sms.provider) {
      case 'twilio':
        await this.sendViaTwilio(payload);
        break;
      case 'termii':
        await this.sendViaTermii(payload);
        break;
      default:
        this.mockSend(payload);
    }
  }

  private async sendViaTwilio(payload: SMSPayload): Promise<void> {
    const { accountSid, authToken, fromNumber } = config.sms.twilio;

    if (!accountSid || !authToken || !fromNumber) {
      throw new Error('Twilio not configured');
    }

    try {
      const response = await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
        new URLSearchParams({
          To: payload.to,
          From: fromNumber,
          Body: payload.message,
        }),
        {
          auth: {
            username: accountSid,
            password: authToken,
          },
        }
      );

      logger.debug({ sid: response.data.sid }, 'Twilio SMS sent');
    } catch (error: any) {
      logger.error({ error: error.response?.data || error.message }, 'Twilio SMS failed');
      throw error;
    }
  }

  private async sendViaTermii(payload: SMSPayload): Promise<void> {
    const { apiKey, senderId } = config.sms.termii;

    if (!apiKey || !senderId) {
      throw new Error('Termii not configured');
    }

    try {
      const response = await axios.post('https://api.ng.termii.com/api/sms/send', {
        to: payload.to,
        from: senderId,
        sms: payload.message,
        type: 'plain',
        channel: 'generic',
        api_key: apiKey,
      });

      logger.debug({ messageId: response.data.message_id }, 'Termii SMS sent');
    } catch (error: any) {
      logger.error({ error: error.response?.data || error.message }, 'Termii SMS failed');
      throw error;
    }
  }

  private mockSend(payload: SMSPayload): void {
    logger.debug({ to: payload.to, message: payload.message }, 'Mock SMS sent');
  }
}

export const smsService = new SMSService();
