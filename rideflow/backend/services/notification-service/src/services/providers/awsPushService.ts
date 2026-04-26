/**
 * AWS SNS Push Notification Service
 * Replaces Firebase FCM with AWS SNS for mobile push notifications
 * Supports both iOS (APNS) and Android (FCM) via SNS Platform Applications
 */

import {
  SNSClient,
  PublishCommand,
  CreatePlatformEndpointCommand,
  DeleteEndpointCommand,
  GetEndpointAttributesCommand,
  SetEndpointAttributesCommand,
} from '@aws-sdk/client-sns';
import { logger } from '../../config/logger';

// ============================================
// TYPES
// ============================================

export interface PushPayload {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, any>;
  priority?: 'high' | 'normal';
  category?: NotificationCategory;
  sound?: string;
  badge?: number;
  imageUrl?: string;
  ttl?: number;
}

export interface SinglePushPayload extends Omit<PushPayload, 'tokens'> {
  token: string;
  platform: 'ios' | 'android';
  endpointArn?: string;
}

export enum NotificationCategory {
  RIDE_REQUEST = 'ride_request',
  RIDE_UPDATE = 'ride_update',
  DRIVER_UPDATE = 'driver_update',
  PAYMENT = 'payment',
  PROMOTION = 'promotion',
  SYSTEM = 'system',
  SAFETY = 'safety',
  CHAT = 'chat',
}

export interface PushResult {
  success: boolean;
  messageId?: string;
  error?: string;
  token: string;
}

export interface BatchPushResult {
  successCount: number;
  failureCount: number;
  results: PushResult[];
  invalidTokens: string[];
}

export interface EndpointInfo {
  endpointArn: string;
  platform: 'ios' | 'android';
  token: string;
}

// ============================================
// AWS SNS PUSH SERVICE
// ============================================

class AWSPushService {
  private client: SNSClient | null = null;
  private isInitialized = false;
  private platformArnIos?: string;
  private platformArnAndroid?: string;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    const region = process.env.AWS_REGION || 'us-east-1';
    this.platformArnIos = process.env.AWS_SNS_PUSH_PLATFORM_ARN_IOS;
    this.platformArnAndroid = process.env.AWS_SNS_PUSH_PLATFORM_ARN_ANDROID;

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

      this.isInitialized = true;
      logger.info('AWS SNS Push Service initialized', {
        hasIosPlatform: !!this.platformArnIos,
        hasAndroidPlatform: !!this.platformArnAndroid,
      });
    } catch (error) {
      logger.error({ error }, 'Failed to initialize AWS SNS Push Service');
      throw error;
    }
  }

  // ============================================
  // ENDPOINT MANAGEMENT
  // ============================================

  async registerDevice(token: string, platform: 'ios' | 'android', userData?: Record<string, string>): Promise<EndpointInfo | null> {
    if (!this.client) {
      await this.initialize();
    }

    const platformArn = platform === 'ios' ? this.platformArnIos : this.platformArnAndroid;

    if (!platformArn) {
      logger.warn({ platform }, 'Platform ARN not configured for device registration');
      return null;
    }

    try {
      const command = new CreatePlatformEndpointCommand({
        PlatformApplicationArn: platformArn,
        Token: token,
        CustomUserData: userData ? JSON.stringify(userData) : undefined,
      });

      const response = await this.client!.send(command);

      logger.debug({ endpointArn: response.EndpointArn, platform }, 'Device registered with SNS');

      return {
        endpointArn: response.EndpointArn!,
        platform,
        token,
      };
    } catch (error: any) {
      // Handle case where endpoint already exists
      if (error.name === 'InvalidParameterException' && error.message.includes('already exists')) {
        // Extract existing endpoint ARN from error message and update it
        const arnMatch = error.message.match(/arn:aws:sns:[^:]+:[^:]+:endpoint\/[^\s]+/);
        if (arnMatch) {
          const existingArn = arnMatch[0];
          await this.updateEndpointToken(existingArn, token);
          return { endpointArn: existingArn, platform, token };
        }
      }
      logger.error({ error: error.message, platform }, 'Failed to register device');
      return null;
    }
  }

  async updateEndpointToken(endpointArn: string, token: string): Promise<boolean> {
    if (!this.client) {
      await this.initialize();
    }

    try {
      const command = new SetEndpointAttributesCommand({
        EndpointArn: endpointArn,
        Attributes: {
          Token: token,
          Enabled: 'true',
        },
      });

      await this.client!.send(command);
      logger.debug({ endpointArn }, 'Endpoint token updated');
      return true;
    } catch (error: any) {
      logger.error({ error: error.message, endpointArn }, 'Failed to update endpoint token');
      return false;
    }
  }

  async deleteEndpoint(endpointArn: string): Promise<boolean> {
    if (!this.client) {
      await this.initialize();
    }

    try {
      await this.client!.send(new DeleteEndpointCommand({ EndpointArn: endpointArn }));
      logger.debug({ endpointArn }, 'Endpoint deleted');
      return true;
    } catch (error: any) {
      logger.error({ error: error.message, endpointArn }, 'Failed to delete endpoint');
      return false;
    }
  }

  // ============================================
  // SEND METHODS
  // ============================================

  async send(payload: PushPayload, endpointArns: string[]): Promise<BatchPushResult> {
    if (!this.client) {
      await this.initialize();
    }

    if (!this.client || endpointArns.length === 0) {
      return this.mockSend(payload);
    }

    const results: PushResult[] = [];
    const invalidTokens: string[] = [];

    // Send to each endpoint (SNS doesn't have built-in batch for direct publish)
    await Promise.all(
      endpointArns.map(async (endpointArn, idx) => {
        try {
          const message = this.buildMessage(payload);
          const command = new PublishCommand({
            TargetArn: endpointArn,
            Message: JSON.stringify(message),
            MessageStructure: 'json',
          });

          const response = await this.client!.send(command);
          results.push({
            success: true,
            messageId: response.MessageId,
            token: payload.tokens[idx] || endpointArn,
          });
        } catch (error: any) {
          results.push({
            success: false,
            error: error.message,
            token: payload.tokens[idx] || endpointArn,
          });

          if (this.isEndpointDisabled(error)) {
            invalidTokens.push(payload.tokens[idx] || endpointArn);
          }
        }
      })
    );

    const successCount = results.filter((r) => r.success).length;
    const failureCount = results.filter((r) => !r.success).length;

    if (failureCount > 0) {
      logger.warn({ failureCount, invalidTokens }, 'Some push notifications failed');
    }

    return { successCount, failureCount, results, invalidTokens };
  }

  async sendToDevice(payload: SinglePushPayload): Promise<PushResult> {
    if (!this.client) {
      await this.initialize();
    }

    if (!this.client || !payload.endpointArn) {
      logger.debug({ payload }, 'Mock push notification (single)');
      return { success: true, token: payload.token };
    }

    try {
      const message = this.buildMessage({
        ...payload,
        tokens: [payload.token],
      });

      const command = new PublishCommand({
        TargetArn: payload.endpointArn,
        Message: JSON.stringify(message),
        MessageStructure: 'json',
      });

      const response = await this.client.send(command);

      return { success: true, messageId: response.MessageId, token: payload.token };
    } catch (error: any) {
      logger.error({ error: error.message, token: payload.token }, 'Failed to send push notification');
      return { success: false, error: error.message, token: payload.token };
    }
  }

  // ============================================
  // RIDE NOTIFICATIONS
  // ============================================

  async sendRideRequestNotification(
    driverEndpoints: EndpointInfo[],
    rideData: {
      rideId: string;
      pickupAddress: string;
      dropoffAddress: string;
      fare: number;
      distance: number;
      expiresIn: number;
    }
  ): Promise<BatchPushResult> {
    const payload: PushPayload = {
      tokens: driverEndpoints.map((e) => e.token),
      title: 'New Ride Request',
      body: `${rideData.pickupAddress} → ${rideData.dropoffAddress} • ₦${rideData.fare.toLocaleString()}`,
      data: {
        type: 'ride_request',
        rideId: rideData.rideId,
        pickup: rideData.pickupAddress,
        dropoff: rideData.dropoffAddress,
        fare: rideData.fare.toString(),
        distance: rideData.distance.toString(),
        expiresAt: (Date.now() + rideData.expiresIn * 1000).toString(),
      },
      category: NotificationCategory.RIDE_REQUEST,
      priority: 'high',
      sound: 'ride_request.mp3',
      ttl: rideData.expiresIn,
    };

    return this.send(
      payload,
      driverEndpoints.map((e) => e.endpointArn)
    );
  }

  async sendDriverArrivedNotification(
    riderEndpoint: EndpointInfo,
    data: { rideId: string; driverName: string; vehiclePlate: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderEndpoint.token,
      endpointArn: riderEndpoint.endpointArn,
      platform: riderEndpoint.platform,
      title: 'Driver Has Arrived',
      body: `${data.driverName} (${data.vehiclePlate}) is waiting at the pickup point.`,
      data: {
        type: 'driver_arrived',
        rideId: data.rideId,
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'high',
      sound: 'driver_arrived.mp3',
    });
  }

  async sendRideCompletedNotification(
    riderEndpoint: EndpointInfo,
    data: { rideId: string; fare: number; distance: number; duration: number }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderEndpoint.token,
      endpointArn: riderEndpoint.endpointArn,
      platform: riderEndpoint.platform,
      title: 'Trip Completed',
      body: `Trip fare: ₦${data.fare.toLocaleString()}. Thank you for riding with us!`,
      data: {
        type: 'ride_completed',
        rideId: data.rideId,
        fare: data.fare.toString(),
        distance: data.distance.toString(),
        duration: data.duration.toString(),
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'normal',
    });
  }

  // ============================================
  // SAFETY NOTIFICATIONS
  // ============================================

  async sendSOSAlertNotification(
    contactEndpoints: EndpointInfo[],
    data: {
      userName: string;
      location: { lat: number; lng: number };
      trackingUrl: string;
    }
  ): Promise<BatchPushResult> {
    const payload: PushPayload = {
      tokens: contactEndpoints.map((e) => e.token),
      title: '🚨 Emergency SOS Alert',
      body: `${data.userName} has triggered an SOS alert and may need help. Tap to view their location.`,
      data: {
        type: 'sos_alert',
        lat: data.location.lat.toString(),
        lng: data.location.lng.toString(),
        trackingUrl: data.trackingUrl,
      },
      category: NotificationCategory.SAFETY,
      priority: 'high',
      sound: 'sos_alert.mp3',
    };

    return this.send(
      payload,
      contactEndpoints.map((e) => e.endpointArn)
    );
  }

  // ============================================
  // PAYMENT NOTIFICATIONS
  // ============================================

  async sendPaymentSuccessNotification(
    userEndpoint: EndpointInfo,
    data: { amount: number; transactionId: string; paymentMethod: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: userEndpoint.token,
      endpointArn: userEndpoint.endpointArn,
      platform: userEndpoint.platform,
      title: 'Payment Successful',
      body: `₦${data.amount.toLocaleString()} paid via ${data.paymentMethod}`,
      data: {
        type: 'payment_success',
        transactionId: data.transactionId,
        amount: data.amount.toString(),
      },
      category: NotificationCategory.PAYMENT,
      priority: 'normal',
    });
  }

  // ============================================
  // MESSAGE BUILDERS
  // ============================================

  private buildMessage(payload: PushPayload): Record<string, string> {
    const apnsPayload = {
      aps: {
        alert: {
          title: payload.title,
          body: payload.body,
        },
        sound: payload.sound || 'default',
        badge: payload.badge ?? 1,
        'mutable-content': 1,
        category: payload.category,
      },
      ...payload.data,
    };

    const gcmPayload = {
      notification: {
        title: payload.title,
        body: payload.body,
        sound: payload.sound || 'default',
        icon: 'ic_notification',
        color: '#3B82F6',
        ...(payload.imageUrl && { image: payload.imageUrl }),
      },
      data: payload.data,
      priority: payload.priority === 'high' ? 'high' : 'normal',
      ...(payload.ttl && { time_to_live: payload.ttl }),
    };

    return {
      default: payload.body,
      APNS: JSON.stringify(apnsPayload),
      APNS_SANDBOX: JSON.stringify(apnsPayload),
      GCM: JSON.stringify(gcmPayload),
    };
  }

  private isEndpointDisabled(error: any): boolean {
    return error.name === 'EndpointDisabledException' || error.message?.includes('Endpoint is disabled');
  }

  private mockSend(payload: PushPayload): BatchPushResult {
    logger.debug({ payload }, 'Mock push notification (batch)');
    return {
      successCount: payload.tokens.length,
      failureCount: 0,
      results: payload.tokens.map((token) => ({ success: true, token })),
      invalidTokens: [],
    };
  }
}

export const awsPushService = new AWSPushService();
