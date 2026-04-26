import { describe, it, expect, vi, beforeEach } from 'vitest';
import Redis from 'ioredis';

// Get mock Redis instance
const mockRedis = new Redis() as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  setex: ReturnType<typeof vi.fn>;
  del: ReturnType<typeof vi.fn>;
  hset: ReturnType<typeof vi.fn>;
  hdel: ReturnType<typeof vi.fn>;
  hkeys: ReturnType<typeof vi.fn>;
  hgetall: ReturnType<typeof vi.fn>;
  hmset: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
};

describe('NotificationService', () => {
  let notificationService: typeof import('../services/notificationService').notificationService;
  let pushService: typeof import('../services/providers/pushService').pushService;
  let smsService: typeof import('../services/providers/smsService').smsService;
  let emailService: typeof import('../services/providers/emailService').emailService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import('../services/notificationService');
    notificationService = module.notificationService;
    pushService = (await import('../services/providers/pushService')).pushService;
    smsService = (await import('../services/providers/smsService')).smsService;
    emailService = (await import('../services/providers/emailService')).emailService;
  });

  describe('sendPush', () => {
    it('should send push notification to user devices', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1', 'token-2']);

      const result = await notificationService.sendPush({
        userId: 'user-123',
        title: 'Ride Accepted',
        body: 'Your driver is on the way!',
        data: { rideId: 'ride-456' },
      });

      expect(mockRedis.hkeys).toHaveBeenCalledWith('user:user-123:devices');
      expect(pushService.send).toHaveBeenCalledWith(
        expect.objectContaining({
          tokens: ['token-1', 'token-2'],
          title: 'Ride Accepted',
          body: 'Your driver is on the way!',
        })
      );
      expect(result).toBe(true);
    });

    it('should return false when user has no device tokens', async () => {
      mockRedis.hkeys.mockResolvedValue([]);

      const result = await notificationService.sendPush({
        userId: 'user-123',
        title: 'Test',
        body: 'Test message',
      });

      expect(pushService.send).not.toHaveBeenCalled();
      expect(result).toBe(false);
    });

    it('should return false when push service fails', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1']);
      (pushService.send as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Push failed'));

      const result = await notificationService.sendPush({
        userId: 'user-123',
        title: 'Test',
        body: 'Test message',
      });

      expect(result).toBe(false);
    });
  });

  describe('sendSMS', () => {
    it('should send SMS notification', async () => {
      const result = await notificationService.sendSMS({
        phone: '+2341234567890',
        message: 'Your OTP is 123456',
        type: 'transactional',
      });

      expect(smsService.send).toHaveBeenCalledWith({
        to: '+2341234567890',
        message: 'Your OTP is 123456',
        type: 'transactional',
      });
      expect(result).toBe(true);
    });

    it('should return false when SMS service fails', async () => {
      (smsService.send as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('SMS failed'));

      const result = await notificationService.sendSMS({
        phone: '+2341234567890',
        message: 'Test',
      });

      expect(result).toBe(false);
    });
  });

  describe('sendEmail', () => {
    it('should send email notification', async () => {
      const result = await notificationService.sendEmail({
        email: 'user@example.com',
        subject: 'Ride Receipt',
        template: 'ride-receipt',
        data: { rideId: 'ride-123', amount: 2000 },
      });

      expect(emailService.send).toHaveBeenCalledWith({
        to: 'user@example.com',
        subject: 'Ride Receipt',
        template: 'ride-receipt',
        data: { rideId: 'ride-123', amount: 2000 },
      });
      expect(result).toBe(true);
    });

    it('should return false when email service fails', async () => {
      (emailService.send as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Email failed'));

      const result = await notificationService.sendEmail({
        email: 'user@example.com',
        subject: 'Test',
        template: 'test',
        data: {},
      });

      expect(result).toBe(false);
    });
  });

  describe('sendMultiChannel', () => {
    it('should send notifications to multiple channels', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1']);

      const result = await notificationService.sendMultiChannel({
        userId: 'user-123',
        channels: ['push', 'sms', 'email'],
        push: { title: 'Test', body: 'Push message' },
        sms: { phone: '+2341234567890', message: 'SMS message' },
        email: {
          email: 'user@example.com',
          subject: 'Test',
          template: 'test',
          data: {},
        },
      });

      expect(result).toHaveProperty('push', true);
      expect(result).toHaveProperty('sms', true);
      expect(result).toHaveProperty('email', true);
    });

    it('should only send to specified channels', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1']);

      const result = await notificationService.sendMultiChannel({
        userId: 'user-123',
        channels: ['push'],
        push: { title: 'Test', body: 'Push message' },
      });

      expect(pushService.send).toHaveBeenCalled();
      expect(smsService.send).not.toHaveBeenCalled();
      expect(emailService.send).not.toHaveBeenCalled();
      expect(result).toEqual({ push: true });
    });
  });

  describe('registerDeviceToken', () => {
    it('should register device token in Redis', async () => {
      mockRedis.hset.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      await notificationService.registerDeviceToken('user-123', 'fcm-token-abc', 'android');

      expect(mockRedis.hset).toHaveBeenCalledWith(
        'user:user-123:devices',
        'fcm-token-abc',
        expect.stringContaining('android')
      );
      expect(mockRedis.expire).toHaveBeenCalledWith(
        'user:user-123:devices',
        90 * 24 * 60 * 60 // 90 days
      );
    });
  });

  describe('unregisterDeviceToken', () => {
    it('should remove device token from Redis', async () => {
      mockRedis.hdel.mockResolvedValue(1);

      await notificationService.unregisterDeviceToken('user-123', 'fcm-token-abc');

      expect(mockRedis.hdel).toHaveBeenCalledWith('user:user-123:devices', 'fcm-token-abc');
    });
  });

  describe('getUserDeviceTokens', () => {
    it('should return all device tokens for user', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1', 'token-2', 'token-3']);

      const result = await notificationService.getUserDeviceTokens('user-123');

      expect(mockRedis.hkeys).toHaveBeenCalledWith('user:user-123:devices');
      expect(result).toEqual(['token-1', 'token-2', 'token-3']);
    });

    it('should return empty array when no tokens registered', async () => {
      mockRedis.hkeys.mockResolvedValue([]);

      const result = await notificationService.getUserDeviceTokens('user-123');

      expect(result).toEqual([]);
    });
  });

  describe('updatePreferences', () => {
    it('should update notification preferences in Redis', async () => {
      mockRedis.hmset.mockResolvedValue('OK');

      await notificationService.updatePreferences('user-123', {
        push: true,
        sms: true,
        email: false,
        promotions: false,
      });

      expect(mockRedis.hmset).toHaveBeenCalledWith(
        'user:user-123:notification_prefs',
        expect.objectContaining({
          push: true,
          email: false,
        })
      );
    });
  });

  describe('getPreferences', () => {
    it('should return notification preferences', async () => {
      mockRedis.hgetall.mockResolvedValue({
        push: 'true',
        sms: 'true',
        email: 'false',
        rideUpdates: 'true',
        promotions: 'false',
      });

      const result = await notificationService.getPreferences('user-123');

      expect(result).toEqual({
        push: true,
        sms: true,
        email: false,
        rideUpdates: true,
        promotions: false,
      });
    });

    it('should return default preferences when none set', async () => {
      mockRedis.hgetall.mockResolvedValue({});

      const result = await notificationService.getPreferences('user-123');

      // Defaults: push, sms, email, rideUpdates enabled; promotions disabled
      expect(result).toEqual({
        push: true,
        sms: true,
        email: true,
        rideUpdates: true,
        promotions: false,
      });
    });
  });

  describe('sendBulk', () => {
    it('should send multiple notifications and track results', async () => {
      mockRedis.hkeys.mockResolvedValue(['token-1']);

      const result = await notificationService.sendBulk([
        {
          type: 'push',
          notification: {
            userId: 'user-1',
            title: 'Test 1',
            body: 'Message 1',
          },
        },
        {
          type: 'sms',
          notification: {
            phone: '+2341234567890',
            message: 'SMS Test',
          },
        },
        {
          type: 'email',
          notification: {
            email: 'test@example.com',
            subject: 'Test',
            template: 'test',
            data: {},
          },
        },
      ]);

      expect(result.sent).toBe(3);
      expect(result.failed).toBe(0);
    });

    it('should track failed notifications', async () => {
      mockRedis.hkeys.mockResolvedValue([]); // No device tokens - push will fail
      (smsService.send as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('SMS failed'));

      const result = await notificationService.sendBulk([
        {
          type: 'push',
          notification: {
            userId: 'user-1',
            title: 'Test',
            body: 'Message',
          },
        },
        {
          type: 'sms',
          notification: {
            phone: '+2341234567890',
            message: 'Test',
          },
        },
      ]);

      expect(result.sent).toBe(0);
      expect(result.failed).toBe(2);
    });
  });
});
