import axios from 'axios';
import jwt from 'jsonwebtoken';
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
  AppleNotification,
} from '../types';

/**
 * Apple In-App Purchase provider implementation
 * Handles StoreKit receipt validation and App Store Server Notifications
 */
export class AppleIAPProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.apple_iap;
  readonly isEnabled: boolean;

  private readonly verifyReceiptUrl: string;
  private readonly appStoreServerUrl: string;

  constructor() {
    super();
    this.isEnabled = config.appleIap.enabled;

    // Use sandbox or production URLs based on environment
    this.verifyReceiptUrl = config.appleIap.isSandbox
      ? 'https://sandbox.itunes.apple.com/verifyReceipt'
      : 'https://buy.itunes.apple.com/verifyReceipt';

    this.appStoreServerUrl = config.appleIap.isSandbox
      ? 'https://api.storekit-sandbox.itunes.apple.com'
      : 'https://api.storekit.itunes.apple.com';
  }

  protected normalizeError(error: any): PaymentError {
    return new PaymentError(
      error.message || 'Apple IAP error',
      error.code || 'APPLE_IAP_ERROR',
      this.name
    );
  }

  // ===========================================
  // NOT SUPPORTED FOR IAP
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    throw new PaymentError('Payment methods not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    throw new PaymentError('Payment methods not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    throw new PaymentError('Payment intents not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async capturePayment(paymentIntentId: string, amount?: number): Promise<CaptureResult> {
    throw new PaymentError('Capture not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async cancelPayment(paymentIntentId: string): Promise<void> {
    throw new PaymentError('Cancel not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async createRefund(params: CreateRefundParams): Promise<RefundResult> {
    // Refunds for Apple IAP are handled through App Store Connect
    // We can only acknowledge them via webhooks
    throw new PaymentError('Refunds must be processed through App Store Connect', 'NOT_SUPPORTED', this.name);
  }

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    throw new PaymentError('Subscriptions are created client-side via StoreKit', 'NOT_SUPPORTED', this.name);
  }

  async cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void> {
    throw new PaymentError('Subscriptions are cancelled by user via Apple settings', 'NOT_SUPPORTED', this.name);
  }

  async updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    throw new PaymentError('Subscription upgrades/downgrades are handled client-side', 'NOT_SUPPORTED', this.name);
  }

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    throw new PaymentError('Checkout sessions not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async createCustomer(params: CreateCustomerParams): Promise<CustomerResult> {
    throw new PaymentError('Customer management not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  async getCustomer(customerId: string): Promise<CustomerResult | null> {
    throw new PaymentError('Customer management not supported for Apple IAP', 'NOT_SUPPORTED', this.name);
  }

  // ===========================================
  // RECEIPT VALIDATION
  // ===========================================

  /**
   * Validate an Apple receipt (legacy verifyReceipt endpoint)
   */
  async validateReceipt(params: IAPValidationParams): Promise<IAPValidationResult> {
    return this.withErrorHandling('validateReceipt', async () => {
      // First try production, then sandbox if it fails with status 21007
      let response = await this.verifyWithApple(params.receipt, false);

      // Status 21007 means receipt is from sandbox
      if (response.status === 21007) {
        response = await this.verifyWithApple(params.receipt, true);
      }

      // Check for errors
      if (response.status !== 0) {
        throw new PaymentError(
          `Apple receipt validation failed with status ${response.status}`,
          `APPLE_STATUS_${response.status}`,
          this.name
        );
      }

      // Find the relevant transaction
      const receipt = response.receipt;
      const latestReceiptInfo = response.latest_receipt_info || [];

      // Find the transaction for the product
      let transaction = latestReceiptInfo.find(
        (t: any) => t.product_id === params.productId
      );

      // For non-subscriptions, check in_app array
      if (!transaction && receipt.in_app) {
        transaction = receipt.in_app.find(
          (t: any) => t.product_id === params.productId
        );
      }

      if (!transaction) {
        throw new PaymentError('Product not found in receipt', 'PRODUCT_NOT_FOUND', this.name);
      }

      // Determine subscription status
      const pendingRenewalInfo = response.pending_renewal_info || [];
      const renewalInfo = pendingRenewalInfo.find(
        (r: any) => r.product_id === params.productId
      );

      const expirationDate = transaction.expires_date_ms
        ? new Date(parseInt(transaction.expires_date_ms))
        : undefined;

      const cancellationDate = transaction.cancellation_date_ms
        ? new Date(parseInt(transaction.cancellation_date_ms))
        : undefined;

      return {
        valid: true,
        productId: transaction.product_id,
        transactionId: transaction.transaction_id,
        originalTransactionId: transaction.original_transaction_id,
        purchaseDate: new Date(parseInt(transaction.purchase_date_ms)),
        expirationDate,
        isTrialPeriod: transaction.is_trial_period === 'true',
        autoRenewStatus: renewalInfo?.auto_renew_status === '1',
        cancellationDate,
        environment: response.environment === 'Sandbox' ? 'sandbox' : 'production',
      };
    });
  }

  private async verifyWithApple(receiptData: string, useSandbox: boolean): Promise<any> {
    const url = useSandbox
      ? 'https://sandbox.itunes.apple.com/verifyReceipt'
      : 'https://buy.itunes.apple.com/verifyReceipt';

    const response = await axios.post(url, {
      'receipt-data': receiptData,
      password: config.appleIap.sharedSecret,
      'exclude-old-transactions': true,
    });

    return response.data;
  }

  // ===========================================
  // APP STORE SERVER API (StoreKit 2)
  // ===========================================

  /**
   * Generate JWT for App Store Server API
   */
  private generateServerAPIToken(): string {
    const privateKey = Buffer.from(config.appleIap.privateKey, 'base64').toString('utf8');

    const payload = {
      iss: config.appleIap.issuerId,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
      aud: 'appstoreconnect-v1',
      bid: config.appleIap.bundleId,
    };

    return jwt.sign(payload, privateKey, {
      algorithm: 'ES256',
      header: {
        alg: 'ES256',
        kid: config.appleIap.keyId,
        typ: 'JWT',
      },
    });
  }

  /**
   * Get transaction info from App Store Server API
   */
  async getTransactionInfo(transactionId: string): Promise<IAPValidationResult> {
    return this.withErrorHandling('getTransactionInfo', async () => {
      const token = this.generateServerAPIToken();

      const response = await axios.get(
        `${this.appStoreServerUrl}/inApps/v1/transactions/${transactionId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const signedTransaction = response.data.signedTransactionInfo;
      const transactionInfo = this.decodeJWT(signedTransaction);

      return {
        valid: true,
        productId: transactionInfo.productId,
        transactionId: transactionInfo.transactionId,
        originalTransactionId: transactionInfo.originalTransactionId,
        purchaseDate: new Date(transactionInfo.purchaseDate),
        expirationDate: transactionInfo.expiresDate
          ? new Date(transactionInfo.expiresDate)
          : undefined,
        isTrialPeriod: transactionInfo.offerType === 1,
        autoRenewStatus: transactionInfo.autoRenewStatus === 1,
        cancellationDate: transactionInfo.revocationDate
          ? new Date(transactionInfo.revocationDate)
          : undefined,
        environment: transactionInfo.environment === 'Sandbox' ? 'sandbox' : 'production',
      };
    });
  }

  /**
   * Get all transactions for a user (by original transaction ID)
   */
  async getTransactionHistory(originalTransactionId: string): Promise<IAPValidationResult[]> {
    return this.withErrorHandling('getTransactionHistory', async () => {
      const token = this.generateServerAPIToken();

      const response = await axios.get(
        `${this.appStoreServerUrl}/inApps/v1/history/${originalTransactionId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const transactions = response.data.signedTransactions || [];
      return transactions.map((signedTx: string) => {
        const tx = this.decodeJWT(signedTx);
        return {
          valid: true,
          productId: tx.productId,
          transactionId: tx.transactionId,
          originalTransactionId: tx.originalTransactionId,
          purchaseDate: new Date(tx.purchaseDate),
          expirationDate: tx.expiresDate ? new Date(tx.expiresDate) : undefined,
          isTrialPeriod: tx.offerType === 1,
          autoRenewStatus: tx.autoRenewStatus === 1,
          cancellationDate: tx.revocationDate ? new Date(tx.revocationDate) : undefined,
          environment: tx.environment === 'Sandbox' ? 'sandbox' : 'production',
        } as IAPValidationResult;
      });
    });
  }

  /**
   * Get subscription status
   */
  async getSubscriptionStatus(originalTransactionId: string): Promise<{
    status: SubscriptionStatus;
    expirationDate?: Date;
    autoRenewEnabled: boolean;
    gracePeriodExpires?: Date;
  }> {
    return this.withErrorHandling('getSubscriptionStatus', async () => {
      const token = this.generateServerAPIToken();

      const response = await axios.get(
        `${this.appStoreServerUrl}/inApps/v1/subscriptions/${originalTransactionId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = response.data.data?.[0];
      if (!data) {
        throw new PaymentError('Subscription not found', 'NOT_FOUND', this.name);
      }

      const lastTransaction = data.lastTransactions?.[0];
      const renewalInfo = lastTransaction?.signedRenewalInfo
        ? this.decodeJWT(lastTransaction.signedRenewalInfo)
        : null;
      const transactionInfo = lastTransaction?.signedTransactionInfo
        ? this.decodeJWT(lastTransaction.signedTransactionInfo)
        : null;

      // Map Apple subscription state to our status
      let status: SubscriptionStatus;
      switch (data.subscriptionGroupIdentifier) {
        case 1: // Active
          status = SubscriptionStatus.active;
          break;
        case 2: // Expired
          status = SubscriptionStatus.expired;
          break;
        case 3: // Billing retry period
          status = SubscriptionStatus.past_due;
          break;
        case 4: // In billing grace period
          status = SubscriptionStatus.past_due;
          break;
        case 5: // Revoked
          status = SubscriptionStatus.cancelled;
          break;
        default:
          status = SubscriptionStatus.active;
      }

      return {
        status,
        expirationDate: transactionInfo?.expiresDate
          ? new Date(transactionInfo.expiresDate)
          : undefined,
        autoRenewEnabled: renewalInfo?.autoRenewStatus === 1,
        gracePeriodExpires: renewalInfo?.gracePeriodExpiresDate
          ? new Date(renewalInfo.gracePeriodExpiresDate)
          : undefined,
      };
    });
  }

  // ===========================================
  // WEBHOOKS (App Store Server Notifications V2)
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();

    try {
      const notification = JSON.parse(payload.toString());
      const signedPayload = notification.signedPayload;

      // Decode the signed payload (JWS)
      const decodedPayload = this.decodeJWT(signedPayload);

      // Verify the notification is for our bundle
      if (decodedPayload.data?.bundleId !== config.appleIap.bundleId) {
        throw new PaymentError('Bundle ID mismatch', 'INVALID_BUNDLE_ID', this.name);
      }

      return {
        id: decodedPayload.notificationUUID,
        type: decodedPayload.notificationType,
        provider: PaymentProvider.apple_iap,
        data: decodedPayload,
        created: new Date(decodedPayload.signedDate),
      };
    } catch (error: any) {
      throw new PaymentError(
        `Webhook verification failed: ${error.message}`,
        'WEBHOOK_VERIFICATION_FAILED',
        this.name
      );
    }
  }

  async handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult> {
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling Apple webhook');

    const notification = event.data as AppleNotification;
    const subtype = notification.subtype;

    switch (event.type) {
      // Initial purchase
      case 'DID_PURCHASE':
        return { handled: true, action: 'purchase_completed' };

      // Subscription lifecycle
      case 'SUBSCRIBED':
        if (subtype === 'INITIAL_BUY') {
          return { handled: true, action: 'subscription_created' };
        }
        if (subtype === 'RESUBSCRIBE') {
          return { handled: true, action: 'subscription_reactivated' };
        }
        return { handled: true, action: 'subscription_updated' };

      case 'DID_RENEW':
        return { handled: true, action: 'subscription_renewed' };

      case 'EXPIRED':
        return { handled: true, action: 'subscription_expired' };

      case 'DID_FAIL_TO_RENEW':
        return { handled: true, action: 'subscription_payment_failed' };

      case 'GRACE_PERIOD_EXPIRED':
        return { handled: true, action: 'subscription_grace_expired' };

      case 'DID_CHANGE_RENEWAL_STATUS':
        if (subtype === 'AUTO_RENEW_DISABLED') {
          return { handled: true, action: 'subscription_will_cancel' };
        }
        if (subtype === 'AUTO_RENEW_ENABLED') {
          return { handled: true, action: 'subscription_reactivated' };
        }
        return { handled: true, action: 'subscription_updated' };

      case 'DID_CHANGE_RENEWAL_PREF':
        return { handled: true, action: 'subscription_plan_changed' };

      // Refunds
      case 'REFUND':
        return { handled: true, action: 'refund_processed' };

      case 'REFUND_DECLINED':
        return { handled: true, action: 'refund_declined' };

      case 'CONSUMPTION_REQUEST':
        return { handled: true, action: 'consumption_request' };

      // Offer redeemed
      case 'OFFER_REDEEMED':
        return { handled: true, action: 'offer_redeemed' };

      // Price consent
      case 'PRICE_INCREASE':
        if (subtype === 'PENDING') {
          return { handled: true, action: 'price_increase_pending' };
        }
        if (subtype === 'ACCEPTED') {
          return { handled: true, action: 'price_increase_accepted' };
        }
        return { handled: true, action: 'price_increase_updated' };

      // Revoked
      case 'REVOKE':
        return { handled: true, action: 'purchase_revoked' };

      default:
        return { handled: false };
    }
  }

  // ===========================================
  // HELPERS
  // ===========================================

  /**
   * Decode Apple's signed JWT (JWS) payloads
   * Note: In production, you should verify the signature
   */
  private decodeJWT(token: string): any {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new PaymentError('Invalid JWT format', 'INVALID_JWT', this.name);
    }

    const payload = Buffer.from(parts[1], 'base64').toString('utf8');
    return JSON.parse(payload);
  }

  /**
   * Request a test notification (for testing webhook endpoint)
   */
  async requestTestNotification(): Promise<string> {
    return this.withErrorHandling('requestTestNotification', async () => {
      const token = this.generateServerAPIToken();

      const response = await axios.post(
        `${this.appStoreServerUrl}/inApps/v1/notifications/test`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      return response.data.testNotificationToken;
    });
  }
}

// Export singleton instance
export const appleIAPProvider = new AppleIAPProvider();
