import { google, androidpublisher_v3 } from 'googleapis';
import { BasePaymentProvider } from './BaseProvider';
import { config } from '../config';
import {
  PaymentProvider,
  TransactionStatus,
  SubscriptionStatus,
  Currency,
  CreatePaymentMethodParams,
  PaymentMethodResult,
  CreatePaymentIntentParams,
  PaymentIntentResult,
  CaptureResult,
  CreateRefundParams,
  RefundResult,
  CreateSubscriptionParams,
  SubscriptionResult,
  UpdateSubscriptionParams,
  CreateCheckoutSessionParams,
  CheckoutSessionResult,
  WebhookEvent,
  WebhookHandlerResult,
  CreateCustomerParams,
  CustomerResult,
  PaymentError,
  IAPValidationParams,
  IAPValidationResult,
  GoogleNotification,
} from '../types';

/**
 * Google Play Billing provider implementation
 * Handles Play Store purchase validation and Real-time Developer Notifications (RTDN)
 */
export class GooglePlayProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.google_play;
  readonly isEnabled: boolean;

  private androidPublisher: androidpublisher_v3.Androidpublisher | null = null;

  constructor() {
    super();
    this.isEnabled = config.googlePlay.enabled;

    if (this.isEnabled && config.googlePlay.serviceAccountKey) {
      this.initializeClient();
    }
  }

  private initializeClient(): void {
    try {
      const serviceAccountKey = JSON.parse(
        Buffer.from(config.googlePlay.serviceAccountKey, 'base64').toString('utf8')
      );

      const auth = new google.auth.GoogleAuth({
        credentials: serviceAccountKey,
        scopes: ['https://www.googleapis.com/auth/androidpublisher'],
      });

      this.androidPublisher = google.androidpublisher({
        version: 'v3',
        auth,
      });
    } catch (error: any) {
      this.logger.error({ error: error.message }, 'Failed to initialize Google Play client');
    }
  }

  private getPublisher(): androidpublisher_v3.Androidpublisher {
    if (!this.androidPublisher) {
      throw new PaymentError('Google Play client not initialized', 'PROVIDER_ERROR', this.name);
    }
    return this.androidPublisher;
  }

  protected normalizeError(error: any): PaymentError {
    if (error.code) {
      return new PaymentError(
        error.message || 'Google Play error',
        `GOOGLE_PLAY_${error.code}`,
        this.name
      );
    }
    return new PaymentError(
      error.message || 'Unknown Google Play error',
      'UNKNOWN_ERROR',
      this.name
    );
  }

  // ===========================================
  // NOT SUPPORTED FOR GOOGLE PLAY
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    throw new PaymentError('Payment methods not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    throw new PaymentError('Payment methods not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    throw new PaymentError('Payment intents not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async capturePayment(paymentIntentId: string, amount?: number): Promise<CaptureResult> {
    throw new PaymentError('Capture not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async cancelPayment(paymentIntentId: string): Promise<void> {
    throw new PaymentError('Cancel not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    throw new PaymentError('Subscriptions are created client-side via Google Play Billing', 'NOT_SUPPORTED', this.name);
  }

  async updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    throw new PaymentError('Subscription upgrades/downgrades are handled client-side', 'NOT_SUPPORTED', this.name);
  }

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    throw new PaymentError('Checkout sessions not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async createCustomer(params: CreateCustomerParams): Promise<CustomerResult> {
    throw new PaymentError('Customer management not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  async getCustomer(customerId: string): Promise<CustomerResult | null> {
    throw new PaymentError('Customer management not supported for Google Play', 'NOT_SUPPORTED', this.name);
  }

  // ===========================================
  // PURCHASE VALIDATION
  // ===========================================

  /**
   * Validate a one-time product purchase
   */
  async validateProductPurchase(params: IAPValidationParams): Promise<IAPValidationResult> {
    return this.withErrorHandling('validateProductPurchase', async () => {
      const publisher = this.getPublisher();

      const response = await publisher.purchases.products.get({
        packageName: config.googlePlay.packageName,
        productId: params.productId,
        token: params.receipt,
      });

      const purchase = response.data;

      if (purchase.purchaseState !== 0) {
        throw new PaymentError('Purchase not completed', 'INVALID_PURCHASE_STATE', this.name);
      }

      // Acknowledge the purchase if not already acknowledged
      if (purchase.acknowledgementState === 0) {
        await this.acknowledgeProductPurchase(params.productId, params.receipt);
      }

      return {
        valid: true,
        productId: params.productId,
        transactionId: purchase.orderId || params.receipt,
        originalTransactionId: purchase.orderId ?? undefined,
        purchaseDate: new Date(parseInt(purchase.purchaseTimeMillis || '0')),
        environment: config.googlePlay.packageName.includes('debug') ? 'sandbox' : 'production',
      };
    });
  }

  /**
   * Validate a subscription purchase
   */
  async validateSubscriptionPurchase(params: IAPValidationParams): Promise<IAPValidationResult> {
    return this.withErrorHandling('validateSubscriptionPurchase', async () => {
      const publisher = this.getPublisher();

      const response = await publisher.purchases.subscriptions.get({
        packageName: config.googlePlay.packageName,
        subscriptionId: params.productId,
        token: params.receipt,
      });

      const subscription = response.data;

      // Acknowledge if not already acknowledged
      if (subscription.acknowledgementState === 0) {
        await this.acknowledgeSubscriptionPurchase(params.productId, params.receipt);
      }

      const expiryTime = parseInt(subscription.expiryTimeMillis || '0');
      const isActive = expiryTime > Date.now();

      return {
        valid: true,
        productId: params.productId,
        transactionId: subscription.orderId || params.receipt,
        originalTransactionId: (subscription.linkedPurchaseToken || subscription.orderId) ?? undefined,
        purchaseDate: new Date(parseInt(subscription.startTimeMillis || '0')),
        expirationDate: new Date(expiryTime),
        isTrialPeriod: subscription.paymentState === 2, // Free trial
        autoRenewStatus: subscription.autoRenewing || false,
        cancellationDate: subscription.userCancellationTimeMillis
          ? new Date(parseInt(subscription.userCancellationTimeMillis))
          : undefined,
        environment: config.googlePlay.packageName.includes('debug') ? 'sandbox' : 'production',
      };
    });
  }

  /**
   * Generic validation method that auto-detects purchase type
   */
  async validateReceipt(params: IAPValidationParams): Promise<IAPValidationResult> {
    if (params.isSubscription) {
      return this.validateSubscriptionPurchase(params);
    }
    return this.validateProductPurchase(params);
  }

  // ===========================================
  // ACKNOWLEDGMENT
  // ===========================================

  /**
   * Acknowledge a product purchase (required within 3 days)
   */
  async acknowledgeProductPurchase(productId: string, purchaseToken: string): Promise<void> {
    return this.withErrorHandling('acknowledgeProductPurchase', async () => {
      const publisher = this.getPublisher();

      await publisher.purchases.products.acknowledge({
        packageName: config.googlePlay.packageName,
        productId,
        token: purchaseToken,
      });
    });
  }

  /**
   * Acknowledge a subscription purchase
   */
  async acknowledgeSubscriptionPurchase(subscriptionId: string, purchaseToken: string): Promise<void> {
    return this.withErrorHandling('acknowledgeSubscriptionPurchase', async () => {
      const publisher = this.getPublisher();

      await publisher.purchases.subscriptions.acknowledge({
        packageName: config.googlePlay.packageName,
        subscriptionId,
        token: purchaseToken,
      });
    });
  }

  // ===========================================
  // SUBSCRIPTION MANAGEMENT
  // ===========================================

  /**
   * Cancel a subscription (sets to cancel at period end)
   * Note: For Google Play, the subscriptionId should be in format "subscriptionId:purchaseToken"
   */
  async cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void> {
    return this.withErrorHandling('cancelSubscription', async () => {
      const publisher = this.getPublisher();

      // Parse the combined ID (format: "subscriptionId:purchaseToken")
      const [subId, purchaseToken] = subscriptionId.split(':');
      if (!subId || !purchaseToken) {
        throw new PaymentError(
          'Invalid subscriptionId format. Expected "subscriptionId:purchaseToken"',
          'INVALID_SUBSCRIPTION_ID',
          this.name
        );
      }

      if (cancelImmediately) {
        // Immediate cancellation - revoke the subscription
        await publisher.purchases.subscriptions.revoke({
          packageName: config.googlePlay.packageName,
          subscriptionId: subId,
          token: purchaseToken,
        });
      } else {
        // Cancel at period end
        await publisher.purchases.subscriptions.cancel({
          packageName: config.googlePlay.packageName,
          subscriptionId: subId,
          token: purchaseToken,
        });
      }
    });
  }

  /**
   * Cancel subscription with explicit subscriptionId and purchaseToken (convenience method)
   */
  async cancelSubscriptionWithToken(subscriptionId: string, purchaseToken: string, cancelImmediately?: boolean): Promise<void> {
    return this.cancelSubscription(`${subscriptionId}:${purchaseToken}`, cancelImmediately);
  }

  /**
   * Revoke a subscription (immediate cancellation - use carefully)
   */
  async revokeSubscription(subscriptionId: string, purchaseToken: string): Promise<void> {
    return this.withErrorHandling('revokeSubscription', async () => {
      const publisher = this.getPublisher();

      await publisher.purchases.subscriptions.revoke({
        packageName: config.googlePlay.packageName,
        subscriptionId,
        token: purchaseToken,
      });
    });
  }

  /**
   * Defer a subscription's billing date
   */
  async deferSubscription(
    subscriptionId: string,
    purchaseToken: string,
    deferralInfo: { expectedExpiryTimeMillis: string; desiredExpiryTimeMillis: string }
  ): Promise<Date> {
    return this.withErrorHandling('deferSubscription', async () => {
      const publisher = this.getPublisher();

      const response = await publisher.purchases.subscriptions.defer({
        packageName: config.googlePlay.packageName,
        subscriptionId,
        token: purchaseToken,
        requestBody: {
          deferralInfo,
        },
      });

      return new Date(parseInt(response.data.newExpiryTimeMillis || '0'));
    });
  }

  /**
   * Get subscription status
   */
  async getSubscriptionStatus(subscriptionId: string, purchaseToken: string): Promise<{
    status: SubscriptionStatus;
    expirationDate: Date;
    autoRenewEnabled: boolean;
    paymentState: string;
    priceInfo?: { currency: string; amount: number };
  }> {
    return this.withErrorHandling('getSubscriptionStatus', async () => {
      const publisher = this.getPublisher();

      const response = await publisher.purchases.subscriptions.get({
        packageName: config.googlePlay.packageName,
        subscriptionId,
        token: purchaseToken,
      });

      const subscription = response.data;
      const expiryTime = parseInt(subscription.expiryTimeMillis || '0');
      const now = Date.now();

      let status: SubscriptionStatus;

      if (subscription.cancelReason) {
        status = SubscriptionStatus.cancelled;
      } else if (expiryTime < now) {
        status = SubscriptionStatus.expired;
      } else if (subscription.paymentState === 0) {
        status = SubscriptionStatus.past_due; // Payment pending
      } else if (subscription.paymentState === 2) {
        status = SubscriptionStatus.trialing; // Free trial
      } else {
        status = SubscriptionStatus.active;
      }

      return {
        status,
        expirationDate: new Date(expiryTime),
        autoRenewEnabled: subscription.autoRenewing || false,
        paymentState: this.mapPaymentState(subscription.paymentState),
        priceInfo: subscription.priceAmountMicros
          ? {
              currency: subscription.priceCurrencyCode || 'USD',
              amount: parseInt(subscription.priceAmountMicros) / 1000000,
            }
          : undefined,
      };
    });
  }

  private mapPaymentState(state: number | null | undefined): string {
    switch (state) {
      case 0:
        return 'pending';
      case 1:
        return 'received';
      case 2:
        return 'free_trial';
      case 3:
        return 'deferred';
      default:
        return 'unknown';
    }
  }

  // ===========================================
  // REFUNDS
  // ===========================================

  /**
   * Refund a subscription
   * Note: This creates a refund request; actual refund is processed by Google
   */
  async createRefund(params: CreateRefundParams): Promise<RefundResult> {
    return this.withErrorHandling('createRefund', async () => {
      const publisher = this.getPublisher();

      // Google Play refunds are handled through the Play Console
      // or via the voided purchases API for checking refunds
      // We can revoke the subscription which effectively refunds

      if (params.metadata?.purchaseToken && params.metadata?.subscriptionId) {
        await publisher.purchases.subscriptions.refund({
          packageName: config.googlePlay.packageName,
          subscriptionId: params.metadata.subscriptionId,
          token: params.metadata.purchaseToken,
        });

        return {
          id: params.transactionId,
          providerRefundId: params.transactionId,
          status: 'pending', // Refunds are processed asynchronously
          amount: params.amount || 0,
          currency: Currency.USD,
        };
      }

      throw new PaymentError(
        'purchaseToken and subscriptionId required for Google Play refunds',
        'MISSING_PARAMS',
        this.name
      );
    });
  }

  /**
   * Get voided (refunded) purchases
   */
  async getVoidedPurchases(startTime?: Date, endTime?: Date): Promise<Array<{
    orderId: string;
    purchaseToken: string;
    purchaseTimeMillis: string;
    voidedTimeMillis: string;
    voidedReason: number;
  }>> {
    return this.withErrorHandling('getVoidedPurchases', async () => {
      const publisher = this.getPublisher();

      const response = await publisher.purchases.voidedpurchases.list({
        packageName: config.googlePlay.packageName,
        startTime: startTime?.getTime()?.toString(),
        endTime: endTime?.getTime()?.toString(),
      });

      return (response.data.voidedPurchases || []).map((vp: androidpublisher_v3.Schema$VoidedPurchase) => ({
        orderId: vp.orderId || '',
        purchaseToken: vp.purchaseToken || '',
        purchaseTimeMillis: vp.purchaseTimeMillis || '',
        voidedTimeMillis: vp.voidedTimeMillis || '',
        voidedReason: vp.voidedReason || 0,
      }));
    });
  }

  // ===========================================
  // WEBHOOKS (Real-time Developer Notifications)
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();

    try {
      // Google RTDN sends base64-encoded JSON via Pub/Sub
      const message = JSON.parse(payload.toString());

      // The actual notification data is base64-encoded in message.data
      const notificationData = message.data
        ? JSON.parse(Buffer.from(message.data, 'base64').toString('utf8'))
        : message;

      // Verify package name matches
      if (notificationData.packageName !== config.googlePlay.packageName) {
        throw new PaymentError('Package name mismatch', 'INVALID_PACKAGE', this.name);
      }

      const eventType = this.determineEventType(notificationData);

      return {
        id: message.messageId || Date.now().toString(),
        type: eventType,
        provider: PaymentProvider.google_play,
        data: notificationData,
        created: new Date(parseInt(notificationData.eventTimeMillis || Date.now().toString())),
      };
    } catch (error: any) {
      throw new PaymentError(
        `Webhook verification failed: ${error.message}`,
        'WEBHOOK_VERIFICATION_FAILED',
        this.name
      );
    }
  }

  private determineEventType(notification: GoogleNotification): string {
    if (notification.subscriptionNotification) {
      const type = notification.subscriptionNotification.notificationType;
      return `subscription_${this.mapSubscriptionNotificationType(type)}`;
    }

    if (notification.oneTimeProductNotification) {
      const type = notification.oneTimeProductNotification.notificationType;
      return `product_${this.mapProductNotificationType(type)}`;
    }

    return 'unknown';
  }

  private mapSubscriptionNotificationType(type: number): string {
    switch (type) {
      case 1:
        return 'recovered'; // Subscription was recovered from account hold
      case 2:
        return 'renewed'; // Active subscription was renewed
      case 3:
        return 'canceled'; // Subscription was canceled
      case 4:
        return 'purchased'; // New subscription purchased
      case 5:
        return 'on_hold'; // Subscription entered account hold
      case 6:
        return 'in_grace_period'; // Subscription entered grace period
      case 7:
        return 'restarted'; // User reactivated subscription
      case 8:
        return 'price_change_confirmed'; // Price change confirmed
      case 9:
        return 'deferred'; // Subscription deferred
      case 10:
        return 'paused'; // Subscription paused
      case 11:
        return 'pause_schedule_changed'; // Pause schedule changed
      case 12:
        return 'revoked'; // Subscription revoked
      case 13:
        return 'expired'; // Subscription expired
      default:
        return `unknown_${type}`;
    }
  }

  private mapProductNotificationType(type: number): string {
    switch (type) {
      case 1:
        return 'purchased'; // One-time product purchased
      case 2:
        return 'canceled'; // One-time product canceled (pending)
      default:
        return `unknown_${type}`;
    }
  }

  async handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult> {
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling Google Play webhook');

    const notification = event.data as GoogleNotification;

    switch (event.type) {
      // Subscription events
      case 'subscription_purchased':
        return { handled: true, action: 'subscription_created' };

      case 'subscription_renewed':
        return { handled: true, action: 'subscription_renewed' };

      case 'subscription_canceled':
        return { handled: true, action: 'subscription_cancelled' };

      case 'subscription_expired':
        return { handled: true, action: 'subscription_expired' };

      case 'subscription_on_hold':
        return { handled: true, action: 'subscription_on_hold' };

      case 'subscription_in_grace_period':
        return { handled: true, action: 'subscription_grace_period' };

      case 'subscription_recovered':
        return { handled: true, action: 'subscription_recovered' };

      case 'subscription_restarted':
        return { handled: true, action: 'subscription_reactivated' };

      case 'subscription_paused':
        return { handled: true, action: 'subscription_paused' };

      case 'subscription_revoked':
        return { handled: true, action: 'subscription_revoked' };

      case 'subscription_deferred':
        return { handled: true, action: 'subscription_deferred' };

      case 'subscription_price_change_confirmed':
        return { handled: true, action: 'price_change_confirmed' };

      // One-time product events
      case 'product_purchased':
        return { handled: true, action: 'purchase_completed' };

      case 'product_canceled':
        return { handled: true, action: 'purchase_cancelled' };

      default:
        return { handled: false };
    }
  }

  // ===========================================
  // CONSUMPTION
  // ===========================================

  /**
   * Consume a one-time product (for consumables like coins)
   */
  async consumeProduct(productId: string, purchaseToken: string): Promise<void> {
    return this.withErrorHandling('consumeProduct', async () => {
      const publisher = this.getPublisher();

      await publisher.purchases.products.consume({
        packageName: config.googlePlay.packageName,
        productId,
        token: purchaseToken,
      });
    });
  }
}

// Export singleton instance
export const googlePlayProvider = new GooglePlayProvider();
