import { config } from '../config/index';
import { logger } from '../config/logger';
import { pushService } from './providers/pushService';
import { smsService } from './providers/smsService';
import { emailService } from './providers/emailService';
import Redis from 'ioredis';

const redis = new Redis(config.redis.url);

export interface PushNotification {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, any>;
  priority?: 'high' | 'normal';
}

export interface SMSNotification {
  phone: string;
  message: string;
  type?: 'transactional' | 'promotional';
}

export interface EmailNotification {
  email: string;
  subject: string;
  template: string;
  data: Record<string, any>;
}

class NotificationService {
  /**
   * Send push notification
   */
  async sendPush(notification: PushNotification): Promise<boolean> {
    try {
      // Get user's device tokens
      const tokens = await this.getUserDeviceTokens(notification.userId);

      if (tokens.length === 0) {
        logger.warn({ userId: notification.userId }, 'No device tokens for user');
        return false;
      }

      await pushService.send({
        tokens,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        priority: notification.priority,
      });

      logger.info({ userId: notification.userId }, 'Push notification sent');
      return true;
    } catch (error) {
      logger.error({ error, userId: notification.userId }, 'Failed to send push');
      return false;
    }
  }

  /**
   * Send SMS
   */
  async sendSMS(notification: SMSNotification): Promise<boolean> {
    try {
      await smsService.send({
        to: notification.phone,
        message: notification.message,
        type: notification.type,
      });

      logger.info({ phone: notification.phone.slice(-4) }, 'SMS sent');
      return true;
    } catch (error) {
      logger.error({ error }, 'Failed to send SMS');
      return false;
    }
  }

  /**
   * Send email
   */
  async sendEmail(notification: EmailNotification): Promise<boolean> {
    try {
      await emailService.send({
        to: notification.email,
        subject: notification.subject,
        template: notification.template,
        data: notification.data,
      });

      logger.info({ email: notification.email }, 'Email sent');
      return true;
    } catch (error) {
      logger.error({ error }, 'Failed to send email');
      return false;
    }
  }

  /**
   * Send notification to multiple channels
   */
  async sendMultiChannel(params: {
    userId: string;
    channels: ('push' | 'sms' | 'email')[];
    push?: { title: string; body: string; data?: any };
    sms?: { phone: string; message: string };
    email?: { email: string; subject: string; template: string; data: any };
  }): Promise<Record<string, boolean>> {
    const results: Record<string, boolean> = {};

    if (params.channels.includes('push') && params.push) {
      results.push = await this.sendPush({
        userId: params.userId,
        ...params.push,
      });
    }

    if (params.channels.includes('sms') && params.sms) {
      results.sms = await this.sendSMS(params.sms);
    }

    if (params.channels.includes('email') && params.email) {
      results.email = await this.sendEmail(params.email);
    }

    return results;
  }

  /**
   * Register device token for push notifications
   */
  async registerDeviceToken(userId: string, token: string, platform: 'ios' | 'android'): Promise<void> {
    const key = `user:${userId}:devices`;

    await redis.hset(key, token, JSON.stringify({
      platform,
      registeredAt: new Date().toISOString(),
    }));

    // Keep for 90 days
    await redis.expire(key, 90 * 24 * 60 * 60);

    logger.info({ userId, platform }, 'Device token registered');
  }

  /**
   * Unregister device token
   */
  async unregisterDeviceToken(userId: string, token: string): Promise<void> {
    const key = `user:${userId}:devices`;
    await redis.hdel(key, token);
  }

  /**
   * Get user's device tokens
   */
  async getUserDeviceTokens(userId: string): Promise<string[]> {
    const key = `user:${userId}:devices`;
    const devices = await redis.hkeys(key);
    return devices;
  }

  /**
   * Update notification preferences
   */
  async updatePreferences(userId: string, preferences: {
    push?: boolean;
    sms?: boolean;
    email?: boolean;
    rideUpdates?: boolean;
    promotions?: boolean;
  }): Promise<void> {
    const key = `user:${userId}:notification_prefs`;
    await redis.hmset(key, preferences as any);
  }

  /**
   * Get notification preferences
   */
  async getPreferences(userId: string): Promise<{
    push: boolean;
    sms: boolean;
    email: boolean;
    rideUpdates: boolean;
    promotions: boolean;
  }> {
    const key = `user:${userId}:notification_prefs`;
    const prefs = await redis.hgetall(key);

    return {
      push: prefs.push !== 'false',
      sms: prefs.sms !== 'false',
      email: prefs.email !== 'false',
      rideUpdates: prefs.rideUpdates !== 'false',
      promotions: prefs.promotions === 'true',
    };
  }

  /**
   * Send bulk notifications
   */
  async sendBulk(notifications: Array<{
    type: 'push' | 'sms' | 'email';
    notification: PushNotification | SMSNotification | EmailNotification;
  }>): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    for (const item of notifications) {
      let success = false;

      switch (item.type) {
        case 'push':
          success = await this.sendPush(item.notification as PushNotification);
          break;
        case 'sms':
          success = await this.sendSMS(item.notification as SMSNotification);
          break;
        case 'email':
          success = await this.sendEmail(item.notification as EmailNotification);
          break;
      }

      if (success) sent++;
      else failed++;
    }

    return { sent, failed };
  }
}

export const notificationService = new NotificationService();
export { redis };
