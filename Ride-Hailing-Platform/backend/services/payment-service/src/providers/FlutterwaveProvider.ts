import axios, { AxiosInstance } from 'axios';
import { BasePaymentProvider } from './BaseProvider';
import { config } from '../config';
import {
  PaymentProvider,
  PaymentMethodType,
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
  PaymentDeclinedError,
} from '../types';
import crypto from 'crypto';

/**
 * Flutterwave payment provider implementation
 * Supports: Cards, Bank Transfer, Mobile Money, USSD (African markets)
 */
export class FlutterwaveProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.flutterwave;
  readonly isEnabled: boolean;

  private client: AxiosInstance | null = null;
  private readonly baseUrl = 'https://api.flutterwave.com/v3';

  constructor() {
    super();
    this.isEnabled = config.flutterwave.enabled;

    if (this.isEnabled) {
      this.client = axios.create({
        baseURL: this.baseUrl,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.flutterwave.secretKey}`,
        },
      });
    }
  }

  private getClient(): AxiosInstance {
    if (!this.client) {
      throw new PaymentError('Flutterwave client not initialized', 'PROVIDER_ERROR', this.name);
    }
    return this.client;
  }

  protected normalizeError(error: any): PaymentError {
    if (axios.isAxiosError(error) && error.response?.data) {
      const data = error.response.data;
      const message = data.message || 'Flutterwave error';
      const code = data.status || 'FLUTTERWAVE_ERROR';

      if (message.includes('declined') || message.includes('insufficient')) {
        return new PaymentDeclinedError(message);
      }

      return new PaymentError(message, code, this.name);
    }

    return new PaymentError(
      error.message || 'Unknown Flutterwave error',
      'UNKNOWN_ERROR',
      this.name
    );
  }

  // ===========================================
  // PAYMENT METHODS
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    return this.withErrorHandling('createPaymentMethod', async () => {
      // Flutterwave uses tokenization through card charges
      // The token is obtained after a successful charge
      if (!params.token) {
        throw new PaymentError('Card token required', 'INVALID_TOKEN', this.name);
      }

      return {
        id: params.token,
        providerPaymentMethodId: params.token,
        type: PaymentMethodType.card,
      };
    });
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    // Flutterwave tokens don't need explicit deletion
    return;
  }

  // ===========================================
  // PAYMENTS
  // ===========================================

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    return this.withErrorHandling('createPaymentIntent', async () => {
      const client = this.getClient();

      // Generate unique transaction reference
      const txRef = `RF-${Date.now()}-${params.userId.substring(0, 8)}`;

      // If we have a token, charge directly
      if (params.paymentMethodId) {
        const response = await client.post('/tokenized-charges', {
          token: params.paymentMethodId,
          currency: params.currency,
          amount: params.amount,
          email: params.metadata?.email || 'customer@rideflow.com',
          tx_ref: txRef,
          narration: params.description,
        });

        const data = response.data.data;

        return {
          id: data.id?.toString() || txRef,
          providerPaymentIntentId: data.id?.toString() || txRef,
          status: this.mapStatus(data.status),
          amount: params.amount,
          currency: params.currency,
          requiresAction: data.status === 'pending',
        };
      }

      // Otherwise, create a payment link (hosted checkout)
      const response = await client.post('/payments', {
        tx_ref: txRef,
        amount: params.amount,
        currency: params.currency,
        redirect_url: params.returnUrl,
        customer: {
          email: params.metadata?.email || 'customer@rideflow.com',
          name: params.metadata?.name,
          phonenumber: params.metadata?.phone,
        },
        customizations: {
          title: 'RideFlow Payment',
          description: params.description,
          logo: params.metadata?.logoUrl,
        },
        meta: {
          userId: params.userId,
          ...params.metadata,
        },
      });

      const data = response.data.data;

      return {
        id: txRef,
        providerPaymentIntentId: txRef,
        status: TransactionStatus.pending,
        amount: params.amount,
        currency: params.currency,
        requiresAction: true,
        actionUrl: data.link,
      };
    });
  }

  async capturePayment(transactionId: string, amount?: number): Promise<CaptureResult> {
    // Flutterwave auto-captures, verify the transaction
    return this.withErrorHandling('capturePayment', async () => {
      const client = this.getClient();

      const response = await client.get(`/transactions/${transactionId}/verify`);
      const data = response.data.data;

      return {
        id: data.id?.toString(),
        status: this.mapStatus(data.status),
        amount: data.amount,
        currency: data.currency as Currency,
        capturedAt: new Date(data.created_at),
      };
    });
  }

  async cancelPayment(transactionId: string): Promise<void> {
    // Flutterwave doesn't support cancellation - only refunds
    this.logger.warn({ transactionId }, 'Flutterwave does not support payment cancellation');
  }

  private mapStatus(status: string): TransactionStatus {
    switch (status?.toLowerCase()) {
      case 'successful':
        return TransactionStatus.captured;
      case 'pending':
        return TransactionStatus.pending;
      case 'failed':
        return TransactionStatus.failed;
      default:
        return TransactionStatus.pending;
    }
  }

  // ===========================================
  // REFUNDS
  // ===========================================

  async createRefund(params: CreateRefundParams): Promise<RefundResult> {
    return this.withErrorHandling('createRefund', async () => {
      const client = this.getClient();

      const response = await client.post(`/transactions/${params.providerChargeId}/refund`, {
        amount: params.amount,
        comments: params.reason,
      });

      const data = response.data.data;

      return {
        id: data.id?.toString(),
        providerRefundId: data.id?.toString(),
        status: data.status === 'completed' ? 'succeeded' : 'pending',
        amount: data.amount_refunded || params.amount || 0,
        currency: (data.currency || 'NGN') as Currency,
      };
    });
  }

  // ===========================================
  // SUBSCRIPTIONS
  // ===========================================

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('createSubscription', async () => {
      const client = this.getClient();

      const response = await client.post('/payment-plans', {
        amount: params.metadata?.amount || 0,
        name: params.metadata?.planName || 'Subscription',
        interval: params.metadata?.interval || 'monthly',
        currency: params.metadata?.currency || 'NGN',
      });

      const plan = response.data.data;

      // Create subscription for user
      // Note: Flutterwave requires the user to authorize via payment link
      const txRef = `SUB-${Date.now()}-${params.userId.substring(0, 8)}`;

      const paymentResponse = await client.post('/payments', {
        tx_ref: txRef,
        amount: plan.amount,
        currency: plan.currency,
        redirect_url: params.metadata?.returnUrl,
        payment_plan: plan.id,
        customer: {
          email: params.metadata?.email,
        },
      });

      return {
        id: txRef,
        providerSubscriptionId: plan.id?.toString(),
        status: SubscriptionStatus.trialing, // Pending user authorization
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        cancelAtPeriodEnd: false,
      };
    });
  }

  async cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void> {
    return this.withErrorHandling('cancelSubscription', async () => {
      const client = this.getClient();
      await client.put(`/subscriptions/${subscriptionId}/cancel`);
    });
  }

  async updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('updateSubscription', async () => {
      const client = this.getClient();

      // Get current subscription
      const response = await client.get(`/subscriptions/${subscriptionId}`);
      const data = response.data.data;

      return {
        id: subscriptionId,
        providerSubscriptionId: subscriptionId,
        status: SubscriptionStatus.active,
        currentPeriodStart: new Date(data.created_at),
        currentPeriodEnd: new Date(data.next_billing_date || Date.now()),
        cancelAtPeriodEnd: false,
      };
    });
  }

  // ===========================================
  // CHECKOUT SESSIONS
  // ===========================================

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    return this.withErrorHandling('createCheckoutSession', async () => {
      const client = this.getClient();

      const txRef = `CHK-${Date.now()}-${params.userId.substring(0, 8)}`;
      const totalAmount = params.lineItems.reduce(
        (sum, item) => sum + (item.amount || 0) * (item.quantity || 1),
        0
      );

      const response = await client.post('/payments', {
        tx_ref: txRef,
        amount: totalAmount,
        currency: params.lineItems[0].currency || 'NGN',
        redirect_url: params.successUrl,
        customer: {
          email: params.metadata?.email || 'customer@rideflow.com',
          name: params.metadata?.name,
        },
        customizations: {
          title: 'RideFlow',
          description: params.lineItems[0].description,
        },
        meta: {
          userId: params.userId,
          ...params.metadata,
        },
        payment_options: 'card,banktransfer,ussd,mobilemoney',
      });

      return {
        id: txRef,
        providerSessionId: txRef,
        url: response.data.data.link,
      };
    });
  }

  // ===========================================
  // WEBHOOKS
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();

    // Flutterwave uses a hash verification
    const hash = crypto
      .createHmac('sha256', config.flutterwave.webhookSecret)
      .update(payload)
      .digest('hex');

    if (hash !== signature) {
      throw new PaymentError('Invalid webhook signature', 'WEBHOOK_VERIFICATION_FAILED', this.name);
    }

    const event = JSON.parse(payload.toString());

    return {
      id: event.data?.id?.toString() || event.id,
      type: event.event || event['event.type'],
      provider: PaymentProvider.flutterwave,
      data: event.data,
      created: new Date(),
    };
  }

  async handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult> {
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling Flutterwave webhook');

    switch (event.type) {
      case 'charge.completed':
        return { handled: true, action: 'payment_captured' };

      case 'charge.failed':
        return { handled: true, action: 'payment_failed' };

      case 'transfer.completed':
        return { handled: true, action: 'payout_completed' };

      case 'transfer.failed':
        return { handled: true, action: 'payout_failed' };

      case 'subscription.cancelled':
        return { handled: true, action: 'subscription_cancelled' };

      default:
        return { handled: false };
    }
  }

  // ===========================================
  // CUSTOMER MANAGEMENT
  // ===========================================

  async createCustomer(params: CreateCustomerParams): Promise<CustomerResult> {
    // Flutterwave doesn't have explicit customer management
    return {
      id: params.userId,
      providerCustomerId: params.userId,
      email: params.email,
      name: params.name,
    };
  }

  async getCustomer(customerId: string): Promise<CustomerResult | null> {
    return null;
  }

  // ===========================================
  // ADDITIONAL FLUTTERWAVE-SPECIFIC METHODS
  // ===========================================

  /**
   * Verify a transaction by reference
   */
  async verifyByReference(txRef: string): Promise<{
    status: TransactionStatus;
    amount: number;
    currency: Currency;
    transactionId: string;
  }> {
    return this.withErrorHandling('verifyByReference', async () => {
      const client = this.getClient();
      const response = await client.get(`/transactions/verify_by_reference?tx_ref=${txRef}`);
      const data = response.data.data;

      return {
        status: this.mapStatus(data.status),
        amount: data.amount,
        currency: data.currency as Currency,
        transactionId: data.id?.toString(),
      };
    });
  }

  /**
   * Get available banks for bank transfer
   */
  async getBanks(country: string = 'NG'): Promise<Array<{ id: string; name: string; code: string }>> {
    return this.withErrorHandling('getBanks', async () => {
      const client = this.getClient();
      const response = await client.get(`/banks/${country}`);
      return response.data.data.map((bank: any) => ({
        id: bank.id?.toString(),
        name: bank.name,
        code: bank.code,
      }));
    });
  }

  /**
   * Initiate bank transfer payout
   */
  async createPayout(params: {
    amount: number;
    currency: Currency;
    bankCode: string;
    accountNumber: string;
    accountName: string;
    narration?: string;
  }): Promise<{ transferId: string; status: string }> {
    return this.withErrorHandling('createPayout', async () => {
      const client = this.getClient();

      const response = await client.post('/transfers', {
        account_bank: params.bankCode,
        account_number: params.accountNumber,
        amount: params.amount,
        currency: params.currency,
        narration: params.narration || 'RideFlow Payout',
        reference: `PAY-${Date.now()}`,
        beneficiary_name: params.accountName,
      });

      const data = response.data.data;
      return {
        transferId: data.id?.toString(),
        status: data.status,
      };
    });
  }

  /**
   * Tokenize a card for future charges
   */
  async tokenizeCard(params: {
    cardNumber: string;
    cvv: string;
    expiryMonth: string;
    expiryYear: string;
    email: string;
    amount: number;
    currency: Currency;
    txRef: string;
    pin?: string;
  }): Promise<{ token: string; lastFour: string; brand: string }> {
    return this.withErrorHandling('tokenizeCard', async () => {
      const client = this.getClient();

      // Encrypt card details
      const encryptedData = this.encryptCardDetails({
        card_number: params.cardNumber,
        cvv: params.cvv,
        expiry_month: params.expiryMonth,
        expiry_year: params.expiryYear,
        email: params.email,
        amount: params.amount,
        currency: params.currency,
        tx_ref: params.txRef,
        authorization: {
          mode: 'pin',
          pin: params.pin,
        },
      });

      const response = await client.post('/charges?type=card', {
        client: encryptedData,
      });

      const data = response.data.data;

      return {
        token: data.card?.token || '',
        lastFour: data.card?.last_4digits || '',
        brand: data.card?.type || '',
      };
    });
  }

  private encryptCardDetails(data: any): string {
    const key = config.flutterwave.encryptionKey;
    const cipher = crypto.createCipheriv('des-ede3', Buffer.from(key), '');
    let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'base64');
    encrypted += cipher.final('base64');
    return encrypted;
  }
}

// Export singleton instance
export const flutterwaveProvider = new FlutterwaveProvider();
