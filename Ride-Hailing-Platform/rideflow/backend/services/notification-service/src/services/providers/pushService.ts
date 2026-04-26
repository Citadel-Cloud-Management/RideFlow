import { config } from '../../config/index';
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
  ttl?: number; // Time to live in seconds
}

export interface SinglePushPayload extends Omit<PushPayload, 'tokens'> {
  token: string;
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

// Android notification channels
const ANDROID_CHANNELS = {
  [NotificationCategory.RIDE_REQUEST]: 'ride_requests',
  [NotificationCategory.RIDE_UPDATE]: 'ride_updates',
  [NotificationCategory.DRIVER_UPDATE]: 'driver_updates',
  [NotificationCategory.PAYMENT]: 'payments',
  [NotificationCategory.PROMOTION]: 'promotions',
  [NotificationCategory.SYSTEM]: 'system',
  [NotificationCategory.SAFETY]: 'safety',
  [NotificationCategory.CHAT]: 'chat',
};

// ============================================
// PUSH SERVICE
// ============================================

class PushService {
  private firebaseApp: any = null;
  private isInitialized = false;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    if (!config.firebase?.projectId) {
      logger.warn('Firebase not configured, push notifications will be mocked');
      return;
    }

    try {
      const admin = await import('firebase-admin');

      // Check if already initialized
      if (admin.default.apps.length > 0) {
        this.firebaseApp = admin.default.app();
      } else {
        this.firebaseApp = admin.default.initializeApp({
          credential: admin.default.credential.cert({
            projectId: config.firebase.projectId,
            privateKey: config.firebase.privateKey?.replace(/\\n/g, '\n'),
            clientEmail: config.firebase.clientEmail,
          }),
        });
      }

      this.isInitialized = true;
      logger.info('Firebase Push Service initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize Firebase');
    }
  }

  // ============================================
  // SEND METHODS
  // ============================================

  async send(payload: PushPayload): Promise<BatchPushResult> {
    if (!this.firebaseApp) {
      // Mock mode
      logger.debug({ payload }, 'Mock push notification (batch)');
      return {
        successCount: payload.tokens.length,
        failureCount: 0,
        results: payload.tokens.map(token => ({ success: true, token })),
        invalidTokens: [],
      };
    }

    if (payload.tokens.length === 0) {
      return {
        successCount: 0,
        failureCount: 0,
        results: [],
        invalidTokens: [],
      };
    }

    try {
      const admin = await import('firebase-admin');
      const messaging = admin.default.messaging();

      const message = this.buildMulticastMessage(payload);
      const response = await messaging.sendEachForMulticast(message);

      const results: PushResult[] = [];
      const invalidTokens: string[] = [];

      response.responses.forEach((resp, idx) => {
        const token = payload.tokens[idx];
        if (resp.success) {
          results.push({ success: true, messageId: resp.messageId, token });
        } else {
          results.push({ success: false, error: resp.error?.message, token });

          // Track invalid tokens for cleanup
          if (this.isTokenInvalid(resp.error)) {
            invalidTokens.push(token);
          }
        }
      });

      if (response.failureCount > 0) {
        logger.warn(
          { failureCount: response.failureCount, invalidTokens },
          'Some push notifications failed'
        );
      }

      return {
        successCount: response.successCount,
        failureCount: response.failureCount,
        results,
        invalidTokens,
      };
    } catch (error: any) {
      logger.error({ error }, 'Failed to send push notifications');
      return {
        successCount: 0,
        failureCount: payload.tokens.length,
        results: payload.tokens.map(token => ({
          success: false,
          error: error.message,
          token,
        })),
        invalidTokens: [],
      };
    }
  }

  async sendToDevice(payload: SinglePushPayload): Promise<PushResult> {
    if (!this.firebaseApp) {
      logger.debug({ payload }, 'Mock push notification (single)');
      return { success: true, token: payload.token };
    }

    try {
      const admin = await import('firebase-admin');
      const messaging = admin.default.messaging();

      const message = this.buildSingleMessage(payload);
      const messageId = await messaging.send(message);

      return { success: true, messageId, token: payload.token };
    } catch (error: any) {
      logger.error({ error, token: payload.token }, 'Failed to send push notification');
      return { success: false, error: error.message, token: payload.token };
    }
  }

  // ============================================
  // RIDE NOTIFICATIONS
  // ============================================

  async sendRideRequestNotification(
    driverTokens: string[],
    rideData: {
      rideId: string;
      pickupAddress: string;
      dropoffAddress: string;
      fare: number;
      distance: number;
      expiresIn: number;
    }
  ): Promise<BatchPushResult> {
    return this.send({
      tokens: driverTokens,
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
    });
  }

  async sendDriverAssignedNotification(
    riderToken: string,
    driverData: {
      rideId: string;
      driverName: string;
      vehicleInfo: string;
      eta: number;
      driverPhoto?: string;
    }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderToken,
      title: 'Driver Assigned',
      body: `${driverData.driverName} is on the way in a ${driverData.vehicleInfo}. ETA: ${driverData.eta} min`,
      data: {
        type: 'driver_assigned',
        rideId: driverData.rideId,
        driverName: driverData.driverName,
        vehicle: driverData.vehicleInfo,
        eta: driverData.eta.toString(),
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'high',
      imageUrl: driverData.driverPhoto,
    });
  }

  async sendDriverArrivingNotification(
    riderToken: string,
    data: { rideId: string; driverName: string; distance: number }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderToken,
      title: 'Driver Approaching',
      body: `${data.driverName} is ${data.distance}m away. Please head to pickup point.`,
      data: {
        type: 'driver_approaching',
        rideId: data.rideId,
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'high',
    });
  }

  async sendDriverArrivedNotification(
    riderToken: string,
    data: { rideId: string; driverName: string; vehiclePlate: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderToken,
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

  async sendRideStartedNotification(
    riderToken: string,
    data: { rideId: string; destination: string; eta: number }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderToken,
      title: 'Trip Started',
      body: `On your way to ${data.destination}. Estimated arrival: ${data.eta} min`,
      data: {
        type: 'ride_started',
        rideId: data.rideId,
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'normal',
    });
  }

  async sendRideCompletedNotification(
    riderToken: string,
    data: { rideId: string; fare: number; distance: number; duration: number }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: riderToken,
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

  async sendRideCancelledNotification(
    userToken: string,
    data: { rideId: string; cancelledBy: string; reason?: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: userToken,
      title: 'Ride Cancelled',
      body: `Your ride was cancelled${data.reason ? `: ${data.reason}` : ''}`,
      data: {
        type: 'ride_cancelled',
        rideId: data.rideId,
        cancelledBy: data.cancelledBy,
      },
      category: NotificationCategory.RIDE_UPDATE,
      priority: 'high',
    });
  }

  // ============================================
  // SAFETY NOTIFICATIONS
  // ============================================

  async sendSOSAlertNotification(
    contactTokens: string[],
    data: {
      userName: string;
      location: { lat: number; lng: number };
      trackingUrl: string;
    }
  ): Promise<BatchPushResult> {
    return this.send({
      tokens: contactTokens,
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
    });
  }

  async sendTripSharingNotification(
    contactToken: string,
    data: {
      riderName: string;
      pickup: string;
      dropoff: string;
      trackingUrl: string;
    }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: contactToken,
      title: 'Trip Shared With You',
      body: `${data.riderName} is sharing their trip with you. From ${data.pickup} to ${data.dropoff}`,
      data: {
        type: 'trip_shared',
        trackingUrl: data.trackingUrl,
      },
      category: NotificationCategory.SAFETY,
      priority: 'normal',
    });
  }

  // ============================================
  // PAYMENT NOTIFICATIONS
  // ============================================

  async sendPaymentSuccessNotification(
    userToken: string,
    data: { amount: number; transactionId: string; paymentMethod: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: userToken,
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

  async sendPaymentFailedNotification(
    userToken: string,
    data: { amount: number; reason: string }
  ): Promise<PushResult> {
    return this.sendToDevice({
      token: userToken,
      title: 'Payment Failed',
      body: `Payment of ₦${data.amount.toLocaleString()} failed: ${data.reason}`,
      data: {
        type: 'payment_failed',
        amount: data.amount.toString(),
      },
      category: NotificationCategory.PAYMENT,
      priority: 'high',
    });
  }

  async sendEarningsNotification(
    driverToken: string,
    data: { amount: number; rideId: string; tip?: number }
  ): Promise<PushResult> {
    const tipText = data.tip ? ` (includes ₦${data.tip} tip)` : '';
    return this.sendToDevice({
      token: driverToken,
      title: 'Earnings Received',
      body: `₦${data.amount.toLocaleString()} added to your wallet${tipText}`,
      data: {
        type: 'earnings',
        rideId: data.rideId,
        amount: data.amount.toString(),
      },
      category: NotificationCategory.PAYMENT,
      priority: 'normal',
    });
  }

  // ============================================
  // PROMOTIONAL NOTIFICATIONS
  // ============================================

  async sendPromotionalNotification(
    userTokens: string[],
    data: {
      title: string;
      body: string;
      promoCode?: string;
      imageUrl?: string;
      deepLink?: string;
    }
  ): Promise<BatchPushResult> {
    return this.send({
      tokens: userTokens,
      title: data.title,
      body: data.body,
      data: {
        type: 'promotion',
        promoCode: data.promoCode,
        deepLink: data.deepLink,
      },
      category: NotificationCategory.PROMOTION,
      priority: 'normal',
      imageUrl: data.imageUrl,
    });
  }

  // ============================================
  // TOKEN MANAGEMENT
  // ============================================

  async validateToken(token: string): Promise<boolean> {
    if (!this.firebaseApp) return true;

    try {
      const admin = await import('firebase-admin');
      // Send a dry run message to validate token
      await admin.default.messaging().send(
        {
          token,
          notification: { title: 'test' },
        },
        true // dryRun
      );
      return true;
    } catch (error: any) {
      return !this.isTokenInvalid(error);
    }
  }

  private isTokenInvalid(error: any): boolean {
    const invalidCodes = [
      'messaging/invalid-registration-token',
      'messaging/registration-token-not-registered',
      'messaging/invalid-argument',
    ];
    return invalidCodes.includes(error?.code);
  }

  // ============================================
  // MESSAGE BUILDERS
  // ============================================

  private buildMulticastMessage(payload: PushPayload): any {
    return {
      notification: {
        title: payload.title,
        body: payload.body,
        imageUrl: payload.imageUrl,
      },
      data: payload.data ? this.stringifyData(payload.data) : undefined,
      android: this.buildAndroidConfig(payload),
      apns: this.buildAPNsConfig(payload),
      tokens: payload.tokens,
    };
  }

  private buildSingleMessage(payload: SinglePushPayload): any {
    return {
      notification: {
        title: payload.title,
        body: payload.body,
        imageUrl: payload.imageUrl,
      },
      data: payload.data ? this.stringifyData(payload.data) : undefined,
      android: this.buildAndroidConfig(payload),
      apns: this.buildAPNsConfig(payload),
      token: payload.token,
    };
  }

  private buildAndroidConfig(payload: PushPayload | SinglePushPayload): any {
    const channelId = payload.category
      ? ANDROID_CHANNELS[payload.category]
      : 'default';

    return {
      priority: payload.priority === 'high' ? 'high' : 'normal',
      ttl: payload.ttl ? payload.ttl * 1000 : undefined,
      notification: {
        sound: payload.sound || 'default',
        channelId,
        icon: 'ic_notification',
        color: '#3B82F6',
      },
    };
  }

  private buildAPNsConfig(payload: PushPayload | SinglePushPayload): any {
    return {
      headers: {
        'apns-priority': payload.priority === 'high' ? '10' : '5',
        'apns-expiration': payload.ttl
          ? Math.floor(Date.now() / 1000 + payload.ttl).toString()
          : undefined,
      },
      payload: {
        aps: {
          sound: payload.sound || 'default',
          badge: payload.badge ?? 1,
          'mutable-content': 1,
          category: payload.category,
        },
      },
      fcmOptions: {
        imageUrl: payload.imageUrl,
      },
    };
  }

  private stringifyData(data: Record<string, any>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && value !== null) {
        result[key] = typeof value === 'string' ? value : JSON.stringify(value);
      }
    }
    return result;
  }
}

export const pushService = new PushService();
