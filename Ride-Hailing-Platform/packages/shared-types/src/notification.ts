// ===========================================
// NOTIFICATION SERVICE TYPES
// ===========================================

import { UUID, BaseEntity } from './common.js';

/**
 * Notification channel
 */
export enum NotificationChannel {
  PUSH = 'push',
  SMS = 'sms',
  EMAIL = 'email',
  IN_APP = 'in_app',
}

/**
 * Notification priority
 */
export enum NotificationPriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
  URGENT = 'urgent',
}

/**
 * Notification status
 */
export enum NotificationStatus {
  PENDING = 'pending',
  SENT = 'sent',
  DELIVERED = 'delivered',
  READ = 'read',
  FAILED = 'failed',
}

/**
 * Notification type
 */
export enum NotificationType {
  // Ride notifications
  RIDE_REQUESTED = 'ride_requested',
  DRIVER_ASSIGNED = 'driver_assigned',
  DRIVER_ARRIVED = 'driver_arrived',
  RIDE_STARTED = 'ride_started',
  RIDE_COMPLETED = 'ride_completed',
  RIDE_CANCELLED = 'ride_cancelled',

  // Payment notifications
  PAYMENT_RECEIVED = 'payment_received',
  PAYMENT_FAILED = 'payment_failed',
  REFUND_PROCESSED = 'refund_processed',
  WALLET_CREDITED = 'wallet_credited',

  // Driver notifications
  NEW_RIDE_OFFER = 'new_ride_offer',
  RIDE_OFFER_EXPIRED = 'ride_offer_expired',
  EARNINGS_AVAILABLE = 'earnings_available',
  DOCUMENT_EXPIRING = 'document_expiring',
  DOCUMENT_APPROVED = 'document_approved',
  DOCUMENT_REJECTED = 'document_rejected',

  // Subscription notifications
  SUBSCRIPTION_CREATED = 'subscription_created',
  SUBSCRIPTION_RENEWED = 'subscription_renewed',
  SUBSCRIPTION_EXPIRING = 'subscription_expiring',
  SUBSCRIPTION_CANCELLED = 'subscription_cancelled',
  PLAN_CHANGED = 'plan_changed',

  // Loyalty notifications
  POINTS_EARNED = 'points_earned',
  TIER_UPGRADED = 'tier_upgraded',
  TIER_DOWNGRADED = 'tier_downgraded',
  REWARD_AVAILABLE = 'reward_available',
  REWARD_EXPIRING = 'reward_expiring',
  CHALLENGE_COMPLETED = 'challenge_completed',
  ACHIEVEMENT_UNLOCKED = 'achievement_unlocked',
  LEVEL_UP = 'level_up',

  // Promo notifications
  PROMO_AVAILABLE = 'promo_available',
  PROMO_EXPIRING = 'promo_expiring',

  // System notifications
  ACCOUNT_VERIFIED = 'account_verified',
  PASSWORD_CHANGED = 'password_changed',
  SECURITY_ALERT = 'security_alert',
  APP_UPDATE = 'app_update',
  MAINTENANCE = 'maintenance',

  // Marketing
  PROMOTIONAL = 'promotional',
  SURVEY = 'survey',
  WEEKLY_SUMMARY = 'weekly_summary',
}

/**
 * Notification entity
 */
export interface Notification extends BaseEntity {
  userId: UUID;
  type: NotificationType;
  channel: NotificationChannel;
  priority: NotificationPriority;
  status: NotificationStatus;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  imageUrl?: string;
  actionUrl?: string;
  scheduledAt?: Date;
  sentAt?: Date;
  deliveredAt?: Date;
  readAt?: Date;
  expiresAt?: Date;
  failureReason?: string;
}

/**
 * Push notification payload
 */
export interface PushNotificationPayload {
  userId: UUID;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  imageUrl?: string;
  actionUrl?: string;
  priority?: NotificationPriority;
  badge?: number;
  sound?: string;
  channelId?: string;
}

/**
 * SMS notification payload
 */
export interface SMSNotificationPayload {
  userId: UUID;
  phone?: string;
  message: string;
  sender?: string;
}

/**
 * Email notification payload
 */
export interface EmailNotificationPayload {
  userId: UUID;
  email?: string;
  subject: string;
  body: string;
  htmlBody?: string;
  templateId?: string;
  templateData?: Record<string, unknown>;
  attachments?: {
    filename: string;
    content: string;
    contentType: string;
  }[];
}

/**
 * Device token for push notifications
 */
export interface DeviceToken extends BaseEntity {
  userId: UUID;
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceId: string;
  deviceName?: string;
  isActive: boolean;
  lastUsedAt: Date;
}

/**
 * Notification preferences
 */
export interface NotificationPreferences {
  userId: UUID;
  push: {
    enabled: boolean;
    rideUpdates: boolean;
    promotions: boolean;
    paymentUpdates: boolean;
    systemUpdates: boolean;
  };
  sms: {
    enabled: boolean;
    rideUpdates: boolean;
    securityAlerts: boolean;
  };
  email: {
    enabled: boolean;
    rideReceipts: boolean;
    promotions: boolean;
    weeklyDigest: boolean;
    accountUpdates: boolean;
  };
  quietHours?: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
  };
}

/**
 * Notification template
 */
export interface NotificationTemplate extends BaseEntity {
  name: string;
  type: NotificationType;
  channel: NotificationChannel;
  subject?: string;
  title?: string;
  body: string;
  htmlBody?: string;
  variables: string[];
  isActive: boolean;
}

/**
 * Broadcast notification (to multiple users)
 */
export interface BroadcastNotification extends BaseEntity {
  title: string;
  body: string;
  channels: NotificationChannel[];
  targetAudience: {
    all?: boolean;
    userIds?: UUID[];
    userType?: 'rider' | 'driver' | 'all';
    city?: string;
    tier?: string;
  };
  scheduledAt?: Date;
  sentAt?: Date;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
  totalRecipients: number;
  deliveredCount: number;
  failedCount: number;
}

/**
 * Notification statistics
 */
export interface NotificationStats {
  period: 'daily' | 'weekly' | 'monthly';
  byChannel: {
    channel: NotificationChannel;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
  }[];
  byType: {
    type: NotificationType;
    count: number;
  }[];
  deliveryRate: number;
  readRate: number;
}
