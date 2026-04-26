/**
 * Notification Providers Index
 *
 * This module exports all notification providers and provides a unified interface
 * with AWS as the default provider, falling back to mock if AWS is not configured.
 *
 * Provider Priority:
 * 1. AWS (SNS for SMS/Push, SES for Email) - Default when configured
 * 2. Legacy providers (Twilio/Termii for SMS, SMTP for Email, Firebase for Push)
 * 3. Mock - Fallback when no provider is configured
 */

import { logger } from '../../config/logger';

// ============================================
// AWS PROVIDERS (DEFAULT)
// ============================================
export { awsSmsService } from './awsSmsService';
export type { SMSPayload, SMSResult } from './awsSmsService';
export { awsEmailService } from './awsEmailService';
export type { EmailPayload, EmailResult } from './awsEmailService';
export { awsPushService, NotificationCategory as AWSNotificationCategory } from './awsPushService';
export type {
  PushPayload as AWSPushPayload,
  SinglePushPayload as AWSSinglePushPayload,
  PushResult as AWSPushResult,
  BatchPushResult as AWSBatchPushResult,
  EndpointInfo
} from './awsPushService';

// ============================================
// LEGACY PROVIDERS
// ============================================
export { smsService } from './smsService';
export { emailService } from './emailService';
export { pushService, NotificationCategory } from './pushService';
export type {
  PushPayload,
  SinglePushPayload,
  PushResult,
  BatchPushResult
} from './pushService';

// ============================================
// PROVIDER TYPES
// ============================================
export type SMSProvider = 'aws' | 'twilio' | 'termii' | 'mock';
export type EmailProvider = 'aws' | 'smtp' | 'mock';
export type PushProvider = 'aws' | 'firebase' | 'mock';

export interface ProviderConfig {
  sms: SMSProvider;
  email: EmailProvider;
  push: PushProvider;
}

// ============================================
// PROVIDER DETECTION
// ============================================

/**
 * Check if AWS SMS (SNS) is configured
 */
function isAWSSMSConfigured(): boolean {
  return !!(
    process.env.AWS_REGION &&
    (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) ||
    // Also works with IAM roles (no explicit credentials needed)
    process.env.AWS_EXECUTION_ENV // Running in AWS environment (Lambda, ECS, etc.)
  );
}

/**
 * Check if AWS Email (SES) is configured
 */
function isAWSEmailConfigured(): boolean {
  return !!(
    process.env.AWS_REGION &&
    process.env.AWS_SES_FROM_EMAIL &&
    ((process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) ||
      process.env.AWS_EXECUTION_ENV)
  );
}

/**
 * Check if AWS Push (SNS) is configured
 */
function isAWSPushConfigured(): boolean {
  return !!(
    process.env.AWS_REGION &&
    (process.env.AWS_SNS_PUSH_PLATFORM_ARN_IOS || process.env.AWS_SNS_PUSH_PLATFORM_ARN_ANDROID) &&
    ((process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) ||
      process.env.AWS_EXECUTION_ENV)
  );
}

/**
 * Check if legacy Twilio is configured
 */
function isTwilioConfigured(): boolean {
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  );
}

/**
 * Check if legacy Termii is configured
 */
function isTermiiConfigured(): boolean {
  return !!(process.env.TERMII_API_KEY && process.env.TERMII_SENDER_ID);
}

/**
 * Check if legacy SMTP is configured
 */
function isSMTPConfigured(): boolean {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Check if legacy Firebase is configured
 */
function isFirebaseConfigured(): boolean {
  return !!(
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_PRIVATE_KEY &&
    process.env.FIREBASE_CLIENT_EMAIL
  );
}

// ============================================
// ACTIVE PROVIDER DETECTION
// ============================================

/**
 * Get the active SMS provider based on configuration
 * Priority: AWS > Twilio > Termii > Mock
 */
export function getActiveSMSProvider(): SMSProvider {
  if (isAWSSMSConfigured()) return 'aws';
  if (isTwilioConfigured()) return 'twilio';
  if (isTermiiConfigured()) return 'termii';
  return 'mock';
}

/**
 * Get the active Email provider based on configuration
 * Priority: AWS > SMTP > Mock
 */
export function getActiveEmailProvider(): EmailProvider {
  if (isAWSEmailConfigured()) return 'aws';
  if (isSMTPConfigured()) return 'smtp';
  return 'mock';
}

/**
 * Get the active Push provider based on configuration
 * Priority: AWS > Firebase > Mock
 */
export function getActivePushProvider(): PushProvider {
  if (isAWSPushConfigured()) return 'aws';
  if (isFirebaseConfigured()) return 'firebase';
  return 'mock';
}

/**
 * Get all active providers
 */
export function getActiveProviders(): ProviderConfig {
  return {
    sms: getActiveSMSProvider(),
    email: getActiveEmailProvider(),
    push: getActivePushProvider(),
  };
}

// ============================================
// UNIFIED PROVIDER INTERFACES
// ============================================

import { awsSmsService } from './awsSmsService';
import { awsEmailService } from './awsEmailService';
import { awsPushService } from './awsPushService';
import { smsService } from './smsService';
import { emailService } from './emailService';
import { pushService } from './pushService';

/**
 * Unified SMS Service
 * Uses AWS SNS by default, falls back to legacy providers or mock
 */
export const unifiedSmsService = {
  async send(payload: { to: string; message: string; type?: 'transactional' | 'promotional' }) {
    const provider = getActiveSMSProvider();

    logger.debug({ provider }, 'Sending SMS via provider');

    switch (provider) {
      case 'aws':
        const awsType = payload.type === 'promotional' ? 'Promotional' : 'Transactional';
        return awsSmsService.send({ ...payload, type: awsType as 'Transactional' | 'Promotional' });
      case 'twilio':
      case 'termii':
        await smsService.send(payload);
        return { success: true };
      default:
        logger.debug({ to: payload.to, message: payload.message }, 'Mock SMS sent');
        return { success: true, messageId: `mock-${Date.now()}` };
    }
  },

  async sendOTP(phoneNumber: string, otp: string) {
    const provider = getActiveSMSProvider();

    if (provider === 'aws') {
      return awsSmsService.sendOTP(phoneNumber, otp);
    }

    return this.send({
      to: phoneNumber,
      message: `Your RideFlow verification code is: ${otp}. This code expires in 10 minutes.`,
      type: 'transactional',
    });
  },

  getProvider: getActiveSMSProvider,
};

/**
 * Unified Email Service
 * Uses AWS SES by default, falls back to SMTP or mock
 */
export const unifiedEmailService = {
  async send(payload: {
    to: string;
    subject: string;
    template?: string;
    data?: Record<string, any>;
    html?: string;
    text?: string;
  }) {
    const provider = getActiveEmailProvider();

    logger.debug({ provider }, 'Sending email via provider');

    switch (provider) {
      case 'aws':
        return awsEmailService.send({
          to: payload.to,
          subject: payload.subject,
          template: payload.template,
          templateData: payload.data,
          html: payload.html,
          text: payload.text,
        });
      case 'smtp':
        await emailService.send({
          to: payload.to,
          subject: payload.subject,
          template: payload.template || 'welcome',
          data: payload.data || {},
        });
        return { success: true };
      default:
        logger.debug({ to: payload.to, subject: payload.subject }, 'Mock email sent');
        return { success: true, messageId: `mock-${Date.now()}` };
    }
  },

  async sendWelcome(to: string, name: string) {
    const provider = getActiveEmailProvider();

    if (provider === 'aws') {
      return awsEmailService.sendWelcomeEmail(to, name);
    }

    return this.send({
      to,
      subject: 'Welcome to RideFlow!',
      template: 'welcome',
      data: { name },
    });
  },

  async sendPasswordReset(to: string, resetLink: string) {
    const provider = getActiveEmailProvider();

    if (provider === 'aws') {
      return awsEmailService.sendPasswordResetEmail(to, resetLink);
    }

    return this.send({
      to,
      subject: 'Reset Your RideFlow Password',
      template: 'password_reset',
      data: { resetLink },
    });
  },

  async sendRideReceipt(to: string, data: {
    rideId: string;
    pickup: string;
    dropoff: string;
    date: string;
    fare: number;
    currency?: string;
  }) {
    const provider = getActiveEmailProvider();

    if (provider === 'aws') {
      return awsEmailService.sendRideReceipt(to, data);
    }

    return this.send({
      to,
      subject: `Your RideFlow Receipt - Ride #${data.rideId}`,
      template: 'ride_receipt',
      data: { ...data, currency: data.currency || '₦' },
    });
  },

  getProvider: getActiveEmailProvider,
};

/**
 * Unified Push Service
 * Uses AWS SNS by default, falls back to Firebase or mock
 */
export const unifiedPushService = {
  async send(payload: {
    tokens: string[];
    title: string;
    body: string;
    data?: Record<string, any>;
    priority?: 'high' | 'normal';
  }, endpointArns?: string[]) {
    const provider = getActivePushProvider();

    logger.debug({ provider }, 'Sending push notification via provider');

    switch (provider) {
      case 'aws':
        if (!endpointArns || endpointArns.length === 0) {
          logger.warn('AWS Push requires endpoint ARNs, falling back to mock');
          return this.mockSend(payload);
        }
        return awsPushService.send(payload, endpointArns);
      case 'firebase':
        return pushService.send(payload);
      default:
        return this.mockSend(payload);
    }
  },

  async sendToDevice(payload: {
    token: string;
    title: string;
    body: string;
    data?: Record<string, any>;
    priority?: 'high' | 'normal';
    platform?: 'ios' | 'android';
    endpointArn?: string;
  }) {
    const provider = getActivePushProvider();

    switch (provider) {
      case 'aws':
        if (!payload.endpointArn) {
          logger.warn('AWS Push requires endpoint ARN, falling back to mock');
          return { success: true, token: payload.token };
        }
        return awsPushService.sendToDevice({
          token: payload.token,
          title: payload.title,
          body: payload.body,
          data: payload.data,
          priority: payload.priority,
          platform: payload.platform || 'android',
          endpointArn: payload.endpointArn,
        });
      case 'firebase':
        return pushService.sendToDevice({
          token: payload.token,
          title: payload.title,
          body: payload.body,
          data: payload.data,
          priority: payload.priority,
        });
      default:
        logger.debug({ token: payload.token }, 'Mock push sent');
        return { success: true, token: payload.token };
    }
  },

  async registerDevice(token: string, platform: 'ios' | 'android', userData?: Record<string, string>) {
    const provider = getActivePushProvider();

    if (provider === 'aws') {
      return awsPushService.registerDevice(token, platform, userData);
    }

    // For Firebase, registration is handled client-side
    logger.debug({ token, platform }, 'Device registration (Firebase handles client-side)');
    return { endpointArn: token, platform, token };
  },

  mockSend(payload: { tokens: string[] }) {
    logger.debug({ tokenCount: payload.tokens.length }, 'Mock push notification sent');
    return {
      successCount: payload.tokens.length,
      failureCount: 0,
      results: payload.tokens.map((token) => ({ success: true, token })),
      invalidTokens: [],
    };
  },

  getProvider: getActivePushProvider,
};

// ============================================
// INITIALIZATION
// ============================================

/**
 * Initialize all configured providers
 */
export async function initializeProviders(): Promise<void> {
  const providers = getActiveProviders();

  logger.info({ providers }, 'Initializing notification providers');

  const initPromises: Promise<void>[] = [];

  // Initialize SMS provider
  if (providers.sms === 'aws') {
    initPromises.push(
      awsSmsService.initialize().catch((err) => {
        logger.error({ error: err }, 'Failed to initialize AWS SMS service');
      })
    );
  }

  // Initialize Email provider
  if (providers.email === 'aws') {
    initPromises.push(
      awsEmailService.initialize().catch((err) => {
        logger.error({ error: err }, 'Failed to initialize AWS Email service');
      })
    );
  } else if (providers.email === 'smtp') {
    initPromises.push(
      emailService.initialize().catch((err) => {
        logger.error({ error: err }, 'Failed to initialize SMTP Email service');
      })
    );
  }

  // Initialize Push provider
  if (providers.push === 'aws') {
    initPromises.push(
      awsPushService.initialize().catch((err) => {
        logger.error({ error: err }, 'Failed to initialize AWS Push service');
      })
    );
  } else if (providers.push === 'firebase') {
    initPromises.push(
      pushService.initialize().catch((err) => {
        logger.error({ error: err }, 'Failed to initialize Firebase Push service');
      })
    );
  }

  await Promise.all(initPromises);

  logger.info({ providers }, 'Notification providers initialized');
}

// ============================================
// DEFAULT EXPORT TYPE DEFINITIONS
// ============================================

import type { SMSPayload, SMSResult } from './awsSmsService';
import type { EmailPayload, EmailResult } from './awsEmailService';

/** Type for the unified SMS service */
export interface UnifiedSMSService {
  send(payload: { to: string; message: string; type?: 'transactional' | 'promotional' }): Promise<SMSResult>;
  sendOTP(phoneNumber: string, otp: string): Promise<SMSResult>;
  getProvider: typeof getActiveSMSProvider;
}

/** Type for the unified Email service */
export interface UnifiedEmailService {
  send(payload: {
    to: string;
    subject: string;
    template?: string;
    data?: Record<string, unknown>;
    html?: string;
    text?: string;
  }): Promise<EmailResult>;
  sendWelcome(to: string, name: string): Promise<EmailResult>;
  sendPasswordReset(to: string, resetLink: string): Promise<EmailResult>;
  sendRideReceipt(to: string, data: {
    rideId: string;
    pickup: string;
    dropoff: string;
    date: string;
    fare: number;
    currency?: string;
  }): Promise<EmailResult>;
  getProvider: typeof getActiveEmailProvider;
}

/** Type for the unified Push service */
export interface UnifiedPushService {
  send(payload: {
    tokens: string[];
    title: string;
    body: string;
    data?: Record<string, unknown>;
    priority?: 'high' | 'normal';
  }, endpointArns?: string[]): Promise<{
    successCount: number;
    failureCount: number;
    results: Array<{ success: boolean; token: string; messageId?: string; error?: string }>;
    invalidTokens: string[];
  }>;
  sendToDevice(payload: {
    token: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    priority?: 'high' | 'normal';
    platform?: 'ios' | 'android';
    endpointArn?: string;
  }): Promise<{ success: boolean; token: string; messageId?: string; error?: string }>;
  registerDevice(token: string, platform: 'ios' | 'android', userData?: Record<string, string>): Promise<{
    endpointArn: string;
    platform: 'ios' | 'android';
    token: string;
  } | null>;
  mockSend(payload: { tokens: string[] }): {
    successCount: number;
    failureCount: number;
    results: Array<{ success: boolean; token: string }>;
    invalidTokens: string[];
  };
  getProvider: typeof getActivePushProvider;
}

/** Type for the default export */
export interface NotificationProviders {
  sms: UnifiedSMSService;
  email: UnifiedEmailService;
  push: UnifiedPushService;
  getActiveProviders: typeof getActiveProviders;
  getActiveSMSProvider: typeof getActiveSMSProvider;
  getActiveEmailProvider: typeof getActiveEmailProvider;
  getActivePushProvider: typeof getActivePushProvider;
  initialize: typeof initializeProviders;
  aws: {
    sms: typeof awsSmsService;
    email: typeof awsEmailService;
    push: typeof awsPushService;
  };
  legacy: {
    sms: typeof smsService;
    email: typeof emailService;
    push: typeof pushService;
  };
}

// ============================================
// DEFAULT EXPORTS
// ============================================

/**
 * Default provider instances (AWS when configured, fallback otherwise)
 */
const notificationProviders: NotificationProviders = {
  sms: unifiedSmsService,
  email: unifiedEmailService,
  push: unifiedPushService,

  // Provider detection
  getActiveProviders,
  getActiveSMSProvider,
  getActiveEmailProvider,
  getActivePushProvider,

  // Initialization
  initialize: initializeProviders,

  // Raw AWS providers (for direct access when needed)
  aws: {
    sms: awsSmsService,
    email: awsEmailService,
    push: awsPushService,
  },

  // Raw legacy providers (for direct access when needed)
  legacy: {
    sms: smsService,
    email: emailService,
    push: pushService,
  },
};

export default notificationProviders;
