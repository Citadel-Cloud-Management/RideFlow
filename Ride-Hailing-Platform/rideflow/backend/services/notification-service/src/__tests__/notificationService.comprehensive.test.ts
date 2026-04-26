import { describe, it, expect, vi, beforeEach } from 'vitest';
import { notificationService } from '../services/notificationService';
import { pushService } from '../services/providers/pushService';
import { smsService } from '../services/providers/smsService';
import { emailService } from '../services/providers/emailService';
import { redis } from '../services/notificationService';

// Mock dependencies
vi.mock('../services/providers/pushService', () => ({
  pushService: {
    send: vi.fn(),
  },
}));

vi.mock('../services/providers/smsService', () => ({
  smsService: {
    send: vi.fn(),
  },
}));

vi.mock('../services/providers/emailService', () => ({
  emailService: {
    send: vi.fn(),
  },
}));

vi.mock('ioredis', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      hkeys: vi.fn(),
      hset: vi.fn(),
      expire: vi.fn(),
      hdel: vi.fn(),
      hmset: vi.fn(),
      hgetall: vi.fn(),
    })),
  };
});

vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Get redis mock instance
let redisMock: any;
vi.mock('../config/index', () => ({
  config: {
    redis: {
      url: 'redis://localhost:6379',
    },
  },
}));

describe('NotificationService - Push Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMock = redis as any;
  });

  describe('sendPush', () => {
    it('should send push notification to user devices', async () => {
      const mockTokens = ['token-1', 'token-2'];
      redisMock.hkeys = vi.fn().mockResolvedValue(mockTokens);
      (pushService.send as any).mockResolvedValue({ successCount: 2, failureCount: 0 });

      const result = await notificationService.sendPush({
        userId: 'user-123',
        title: 'Test Notification',
        body: 'This is a test',
        data: { rideId: 'ride-456' },
      });

      expect(result).toBe(true);
      expect(pushService.send).toHaveBeenCalledWith({
        tokens: mockTokens,
        title: 'Test Notification',
        body: 'This is a test',
        data: { rideId: 'ride-456' },
        priority: undefined,
      });
    });

    it('should return false when user has no device tokens', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue([]);

      const result = await notificationService.sendPush({
        userId: 'user-no-devices',
        title: 'Test',
        body: 'Test',
      });

      expect(result).toBe(false);
      expect(pushService.send).not.toHaveBeenCalled();
    });

    it('should handle push service errors', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockRejectedValue(new Error('Push failed'));

      const result = await notificationService.sendPush({
        userId: 'user-123',
        title: 'Test',
        body: 'Test',
      });

      expect(result).toBe(false);
    });

    it('should send high priority notifications', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

      await notificationService.sendPush({
        userId: 'user-123',
        title: 'Urgent',
        body: 'Urgent notification',
        priority: 'high',
      });

      expect(pushService.send).toHaveBeenCalledWith(
        expect.objectContaining({
          priority: 'high',
        })
      );
    });
  });

  describe('registerDeviceToken', () => {
    it('should register device token for user', async () => {
      redisMock.hset = vi.fn().mockResolvedValue(1);
      redisMock.expire = vi.fn().mockResolvedValue(1);

      await notificationService.registerDeviceToken('user-123', 'device-token-abc', 'ios');

      expect(redisMock.hset).toHaveBeenCalledWith(
        'user:user-123:devices',
        'device-token-abc',
        expect.any(String)
      );
      expect(redisMock.expire).toHaveBeenCalledWith('user:user-123:devices', 7776000); // 90 days
    });

    it('should register Android device token', async () => {
      redisMock.hset = vi.fn().mockResolvedValue(1);
      redisMock.expire = vi.fn().mockResolvedValue(1);

      await notificationService.registerDeviceToken('user-123', 'android-token', 'android');

      const callArgs = (redisMock.hset as any).mock.calls[0];
      const deviceInfo = JSON.parse(callArgs[2]);

      expect(deviceInfo.platform).toBe('android');
    });
  });

  describe('unregisterDeviceToken', () => {
    it('should unregister device token', async () => {
      redisMock.hdel = vi.fn().mockResolvedValue(1);

      await notificationService.unregisterDeviceToken('user-123', 'device-token-abc');

      expect(redisMock.hdel).toHaveBeenCalledWith('user:user-123:devices', 'device-token-abc');
    });
  });

  describe('getUserDeviceTokens', () => {
    it('should get all device tokens for user', async () => {
      const mockTokens = ['token-1', 'token-2', 'token-3'];
      redisMock.hkeys = vi.fn().mockResolvedValue(mockTokens);

      const result = await notificationService.getUserDeviceTokens('user-123');

      expect(result).toEqual(mockTokens);
      expect(redisMock.hkeys).toHaveBeenCalledWith('user:user-123:devices');
    });
  });
});

describe('NotificationService - SMS Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sendSMS', () => {
    it('should send SMS notification', async () => {
      (smsService.send as any).mockResolvedValue();

      const result = await notificationService.sendSMS({
        phone: '+2348012345678',
        message: 'Your OTP is 123456',
        type: 'transactional',
      });

      expect(result).toBe(true);
      expect(smsService.send).toHaveBeenCalledWith({
        to: '+2348012345678',
        message: 'Your OTP is 123456',
        type: 'transactional',
      });
    });

    it('should handle SMS service errors', async () => {
      (smsService.send as any).mockRejectedValue(new Error('SMS failed'));

      const result = await notificationService.sendSMS({
        phone: '+2348012345678',
        message: 'Test',
      });

      expect(result).toBe(false);
    });

    it('should send promotional SMS', async () => {
      (smsService.send as any).mockResolvedValue();

      await notificationService.sendSMS({
        phone: '+2348012345678',
        message: 'Special offer!',
        type: 'promotional',
      });

      expect(smsService.send).toHaveBeenCalledWith({
        to: '+2348012345678',
        message: 'Special offer!',
        type: 'promotional',
      });
    });
  });
});

describe('NotificationService - Email Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sendEmail', () => {
    it('should send email notification', async () => {
      (emailService.send as any).mockResolvedValue();

      const result = await notificationService.sendEmail({
        email: 'user@example.com',
        subject: 'Ride Receipt',
        template: 'ride_receipt',
        data: { rideId: 'ride-123', fare: 5000 },
      });

      expect(result).toBe(true);
      expect(emailService.send).toHaveBeenCalledWith({
        to: 'user@example.com',
        subject: 'Ride Receipt',
        template: 'ride_receipt',
        data: { rideId: 'ride-123', fare: 5000 },
      });
    });

    it('should handle email service errors', async () => {
      (emailService.send as any).mockRejectedValue(new Error('Email failed'));

      const result = await notificationService.sendEmail({
        email: 'user@example.com',
        subject: 'Test',
        template: 'test',
        data: {},
      });

      expect(result).toBe(false);
    });

    it('should send welcome email', async () => {
      (emailService.send as any).mockResolvedValue();

      await notificationService.sendEmail({
        email: 'newuser@example.com',
        subject: 'Welcome to RideFlow',
        template: 'welcome',
        data: { name: 'John Doe' },
      });

      expect(emailService.send).toHaveBeenCalledWith({
        to: 'newuser@example.com',
        subject: 'Welcome to RideFlow',
        template: 'welcome',
        data: { name: 'John Doe' },
      });
    });
  });
});

describe('NotificationService - Multi-Channel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMock = redis as any;
  });

  describe('sendMultiChannel', () => {
    it('should send notifications to multiple channels', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });
      (smsService.send as any).mockResolvedValue();
      (emailService.send as any).mockResolvedValue();

      const result = await notificationService.sendMultiChannel({
        userId: 'user-123',
        channels: ['push', 'sms', 'email'],
        push: { title: 'Test', body: 'Test body' },
        sms: { phone: '+2348012345678', message: 'Test SMS' },
        email: { email: 'user@example.com', subject: 'Test', template: 'test', data: {} },
      });

      expect(result.push).toBe(true);
      expect(result.sms).toBe(true);
      expect(result.email).toBe(true);
    });

    it('should handle partial failures', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });
      (smsService.send as any).mockRejectedValue(new Error('SMS failed'));
      (emailService.send as any).mockResolvedValue();

      const result = await notificationService.sendMultiChannel({
        userId: 'user-123',
        channels: ['push', 'sms', 'email'],
        push: { title: 'Test', body: 'Test body' },
        sms: { phone: '+2348012345678', message: 'Test SMS' },
        email: { email: 'user@example.com', subject: 'Test', template: 'test', data: {} },
      });

      expect(result.push).toBe(true);
      expect(result.sms).toBe(false);
      expect(result.email).toBe(true);
    });

    it('should only send to requested channels', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

      const result = await notificationService.sendMultiChannel({
        userId: 'user-123',
        channels: ['push'],
        push: { title: 'Test', body: 'Test body' },
        sms: { phone: '+2348012345678', message: 'Test SMS' },
      });

      expect(result.push).toBe(true);
      expect(result.sms).toBeUndefined();
      expect(smsService.send).not.toHaveBeenCalled();
    });
  });
});

describe('NotificationService - Preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMock = redis as any;
  });

  describe('updatePreferences', () => {
    it('should update notification preferences', async () => {
      redisMock.hmset = vi.fn().mockResolvedValue('OK');

      await notificationService.updatePreferences('user-123', {
        push: true,
        sms: false,
        email: true,
        rideUpdates: true,
        promotions: false,
      });

      expect(redisMock.hmset).toHaveBeenCalledWith(
        'user:user-123:notification_prefs',
        expect.objectContaining({
          push: true,
          sms: false,
          email: true,
        })
      );
    });

    it('should update partial preferences', async () => {
      redisMock.hmset = vi.fn().mockResolvedValue('OK');

      await notificationService.updatePreferences('user-123', {
        promotions: false,
      });

      expect(redisMock.hmset).toHaveBeenCalled();
    });
  });

  describe('getPreferences', () => {
    it('should get user notification preferences', async () => {
      redisMock.hgetall = vi.fn().mockResolvedValue({
        push: 'true',
        sms: 'false',
        email: 'true',
        rideUpdates: 'true',
        promotions: 'false',
      });

      const result = await notificationService.getPreferences('user-123');

      expect(result.push).toBe(true);
      expect(result.sms).toBe(false);
      expect(result.email).toBe(true);
      expect(result.rideUpdates).toBe(true);
      expect(result.promotions).toBe(false);
    });

    it('should return default preferences if none set', async () => {
      redisMock.hgetall = vi.fn().mockResolvedValue({});

      const result = await notificationService.getPreferences('user-123');

      expect(result.push).toBe(true); // Default true
      expect(result.sms).toBe(true); // Default true
      expect(result.email).toBe(true); // Default true
      expect(result.rideUpdates).toBe(true); // Default true
      expect(result.promotions).toBe(false); // Default false
    });

    it('should handle string boolean conversions correctly', async () => {
      redisMock.hgetall = vi.fn().mockResolvedValue({
        push: 'false',
        sms: 'true',
        email: 'false',
        rideUpdates: 'true',
        promotions: 'true',
      });

      const result = await notificationService.getPreferences('user-123');

      expect(result.push).toBe(false);
      expect(result.sms).toBe(true);
      expect(result.email).toBe(false);
      expect(result.promotions).toBe(true);
    });
  });
});

describe('NotificationService - Bulk Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMock = redis as any;
  });

  describe('sendBulk', () => {
    it('should send bulk notifications', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });
      (smsService.send as any).mockResolvedValue();
      (emailService.send as any).mockResolvedValue();

      const notifications = [
        {
          type: 'push' as const,
          notification: { userId: 'user-1', title: 'Test 1', body: 'Body 1' },
        },
        {
          type: 'sms' as const,
          notification: { phone: '+2348012345678', message: 'SMS 1' },
        },
        {
          type: 'email' as const,
          notification: { email: 'user@test.com', subject: 'Test', template: 'test', data: {} },
        },
      ];

      const result = await notificationService.sendBulk(notifications);

      expect(result.sent).toBe(3);
      expect(result.failed).toBe(0);
    });

    it('should handle partial failures in bulk send', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });
      (smsService.send as any).mockRejectedValue(new Error('Failed'));
      (emailService.send as any).mockResolvedValue();

      const notifications = [
        {
          type: 'push' as const,
          notification: { userId: 'user-1', title: 'Test', body: 'Body' },
        },
        {
          type: 'sms' as const,
          notification: { phone: '+2348012345678', message: 'SMS' },
        },
        {
          type: 'email' as const,
          notification: { email: 'user@test.com', subject: 'Test', template: 'test', data: {} },
        },
      ];

      const result = await notificationService.sendBulk(notifications);

      expect(result.sent).toBe(2);
      expect(result.failed).toBe(1);
    });

    it('should handle empty bulk send', async () => {
      const result = await notificationService.sendBulk([]);

      expect(result.sent).toBe(0);
      expect(result.failed).toBe(0);
    });

    it('should process large bulk sends', async () => {
      redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
      (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

      const notifications = Array.from({ length: 100 }, (_, i) => ({
        type: 'push' as const,
        notification: { userId: `user-${i}`, title: `Test ${i}`, body: `Body ${i}` },
      }));

      const result = await notificationService.sendBulk(notifications);

      expect(result.sent).toBe(100);
      expect(result.failed).toBe(0);
    });
  });
});

describe('NotificationService - Edge Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisMock = redis as any;
  });

  it('should handle Redis connection errors gracefully', async () => {
    redisMock.hkeys = vi.fn().mockRejectedValue(new Error('Redis connection failed'));

    await expect(
      notificationService.sendPush({
        userId: 'user-123',
        title: 'Test',
        body: 'Test',
      })
    ).rejects.toThrow('Redis connection failed');
  });

  it('should handle missing notification data', async () => {
    redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
    (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

    const result = await notificationService.sendPush({
      userId: 'user-123',
      title: 'Test',
      body: 'Test',
      data: undefined,
    });

    expect(result).toBe(true);
  });

  it('should handle concurrent preference updates', async () => {
    redisMock.hmset = vi.fn().mockResolvedValue('OK');

    await Promise.all([
      notificationService.updatePreferences('user-123', { push: true }),
      notificationService.updatePreferences('user-123', { sms: false }),
      notificationService.updatePreferences('user-123', { email: true }),
    ]);

    expect(redisMock.hmset).toHaveBeenCalledTimes(3);
  });

  it('should handle special characters in notification content', async () => {
    redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
    (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

    const result = await notificationService.sendPush({
      userId: 'user-123',
      title: 'Test with émojis 🚗',
      body: 'Special chars: @#$%^&*()',
    });

    expect(result).toBe(true);
  });

  it('should handle long notification messages', async () => {
    redisMock.hkeys = vi.fn().mockResolvedValue(['token-1']);
    (pushService.send as any).mockResolvedValue({ successCount: 1, failureCount: 0 });

    const longMessage = 'A'.repeat(500);

    const result = await notificationService.sendPush({
      userId: 'user-123',
      title: 'Long Message',
      body: longMessage,
    });

    expect(result).toBe(true);
  });
});
