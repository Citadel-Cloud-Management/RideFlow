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
 * Paystack payment provider implementation
 * Supports: Cards, Bank Transfer, USSD, Mobile Money (Nigerian market primarily)
 */
export class PaystackProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.paystack;
  readonly isEnabled: boolean;

  private client: AxiosInstance | null = null;
  private readonly baseUrl = 'https://api.paystack.co';

  constructor() {
    super();
    this.isEnabled = config.paystack.enabled;

    if (this.isEnabled) {
      this.client = axios.create({
        baseURL: this.baseUrl,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.paystack.secretKey}`,
        },
      });
    }
  }

  private getClient(): AxiosInstance {
    if (!this.client) {
      throw new PaymentError('Paystack client not initialized', 'PROVIDER_ERROR', this.name);
    }
    return this.client;
  }

  protected normalizeError(error: any): PaymentError {
    if (axios.isAxiosError(error) && error.response?.data) {
      const data = error.response.data;
      const message = data.message || 'Paystack error';

      if (message.includes('declined') || message.includes('insufficient')) {
        return new PaymentDeclinedError(message);
      }

      return new PaymentError(message, 'PAYSTACK_ERROR', this.name);
    }

    return new PaymentError(
      error.message || 'Unknown Paystack error',
      'UNKNOWN_ERROR',
      this.name
    );
  }

  // ===========================================
  // PAYMENT METHODS (Card Authorization)
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    return this.withErrorHandling('createPaymentMethod', async () => {
      // Paystack uses authorization codes from successful charges
      if (!params.token) {
        throw new PaymentError('Authorization code required', 'INVALID_TOKEN', this.name);
      }

      return {
        id: params.token,
        providerPaymentMethodId: params.token,
        type: PaymentMethodType.card,
      };
    });
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    return this.withErrorHandling('deletePaymentMethod', async () => {
      const client = this.getClient();
      await client.delete(`/customer/deactivate_authorization`, {
        data: { authorization_code: providerToken },
      });
    });
  }

  // ===========================================
  // PAYMENTS
  // ===========================================

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    return this.withErrorHandling('createPaymentIntent', async () => {
      const client = this.getClient();

      // Generate unique reference
      const reference = `RF-${Date.now()}-${Math.random().toString(36).substring(7)}`;

      // If we have an authorization code (saved card), charge directly
      if (params.paymentMethodId) {
        const response = await client.post('/transaction/charge_authorization', {
          authorization_code: params.paymentMethodId,
          email: params.metadata?.email || 'customer@rideflow.com',
          amount: Math.round(params.amount * 100), // Paystack uses kobo (NGN) or cents
          currency: params.currency,
          reference,
          metadata: {
            userId: params.userId,
            ...params.metadata,
          },
        });

        const data = response.data.data;

        return {
          id: reference,
          providerPaymentIntentId: data.reference,
          status: this.mapStatus(data.status),
          amount: params.amount,
          currency: params.currency,
          requiresAction: data.status === 'pending',
        };
      }

      // Otherwise, initialize a transaction (hosted checkout)
      const response = await client.post('/transaction/initialize', {
        email: params.metadata?.email || 'customer@rideflow.com',
        amount: Math.round(params.amount * 100),
        currency: params.currency,
        reference,
        callback_url: params.returnUrl,
        metadata: {
          userId: params.userId,
          cancel_action: params.cancelUrl,
          ...params.metadata,
        },
        channels: ['card', 'bank', 'ussd', 'mobile_money', 'bank_transfer'],
      });

      const data = response.data.data;

      return {
        id: reference,
        providerPaymentIntentId: reference,
        status: TransactionStatus.pending,
        amount: params.amount,
        currency: params.currency,
        requiresAction: true,
        actionUrl: data.authorization_url,
      };
    });
  }

  async capturePayment(reference: string, amount?: number): Promise<CaptureResult> {
    // Paystack auto-captures, verify the transaction
    return this.withErrorHandling('capturePayment', async () => {
      const client = this.getClient();

      const response = await client.get(`/transaction/verify/${reference}`);
      const data = response.data.data;

      return {
        id: data.reference,
        status: this.mapStatus(data.status),
        amount: data.amount / 100, // Convert from kobo
        currency: (data.currency || 'NGN') as Currency,
        capturedAt: new Date(data.paid_at || data.created_at),
      };
    });
  }

  async cancelPayment(reference: string): Promise<void> {
    // Paystack doesn't support cancellation - use refund instead
    this.logger.warn({ reference }, 'Paystack does not support payment cancellation');
  }

  private mapStatus(status: string): TransactionStatus {
    switch (status?.toLowerCase()) {
      case 'success':
        return TransactionStatus.captured;
      case 'pending':
      case 'ongoing':
        return TransactionStatus.pending;
      case 'failed':
      case 'abandoned':
        return TransactionStatus.failed;
      case 'reversed':
        return TransactionStatus.refunded;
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

      const response = await client.post('/refund', {
        transaction: params.providerChargeId, // Transaction ID or reference
        amount: params.amount ? Math.round(params.amount * 100) : undefined,
        merchant_note: params.reason,
      });

      const data = response.data.data;

      return {
        id: data.id?.toString(),
        providerRefundId: data.id?.toString(),
        status: data.status === 'processed' ? 'succeeded' : 'pending',
        amount: (data.amount || 0) / 100,
        currency: (data.currency || 'NGN') as Currency,
      };
    });
  }

  // ===========================================
  // SUBSCRIPTIONS (Paystack Plans)
  // ===========================================

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('createSubscription', async () => {
      const client = this.getClient();

      // First, ensure customer exists
      let customerCode = params.customerId;
      if (!customerCode) {
        const customerResponse = await client.post('/customer', {
          email: params.metadata?.email,
          first_name: params.metadata?.firstName,
          last_name: params.metadata?.lastName,
        });
        customerCode = customerResponse.data.data.customer_code;
      }

      // Create subscription
      const response = await client.post('/subscription', {
        customer: customerCode,
        plan: params.priceId, // Paystack plan code
        authorization: params.paymentMethodId, // Optional card authorization
        start_date: params.trialDays
          ? new Date(Date.now() + params.trialDays * 24 * 60 * 60 * 1000).toISOString()
          : undefined,
      });

      const data = response.data.data;

      return {
        id: data.subscription_code,
        providerSubscriptionId: data.subscription_code,
        status: this.mapSubscriptionStatus(data.status),
        currentPeriodStart: new Date(data.createdAt || Date.now()),
        currentPeriodEnd: new Date(data.next_payment_date || Date.now()),
        cancelAtPeriodEnd: false,
      };
    });
  }

  async cancelSubscription(subscriptionCode: string, cancelImmediately?: boolean): Promise<void> {
    return this.withErrorHandling('cancelSubscription', async () => {
      const client = this.getClient();

      // Get subscription to find email token
      const subResponse = await client.get(`/subscription/${subscriptionCode}`);
      const emailToken = subResponse.data.data.email_token;

      await client.post('/subscription/disable', {
        code: subscriptionCode,
        token: emailToken,
      });
    });
  }

  async updateSubscription(subscriptionCode: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    // Paystack doesn't support direct subscription updates
    // Would need to cancel and recreate with new plan
    return this.withErrorHandling('updateSubscription', async () => {
      const client = this.getClient();

      const response = await client.get(`/subscription/${subscriptionCode}`);
      const data = response.data.data;

      return {
        id: data.subscription_code,
        providerSubscriptionId: data.subscription_code,
        status: this.mapSubscriptionStatus(data.status),
        currentPeriodStart: new Date(data.createdAt || Date.now()),
        currentPeriodEnd: new Date(data.next_payment_date || Date.now()),
        cancelAtPeriodEnd: false,
      };
    });
  }

  private mapSubscriptionStatus(status: string): SubscriptionStatus {
    switch (status?.toLowerCase()) {
      case 'active':
        return SubscriptionStatus.active;
      case 'non-renewing':
        return SubscriptionStatus.cancelled;
      case 'attention':
        return SubscriptionStatus.past_due;
      case 'completed':
        return SubscriptionStatus.expired;
      default:
        return SubscriptionStatus.active;
    }
  }

  // ===========================================
  // CHECKOUT SESSIONS
  // ===========================================

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    return this.withErrorHandling('createCheckoutSession', async () => {
      const client = this.getClient();

      const reference = `CHK-${Date.now()}-${Math.random().toString(36).substring(7)}`;
      const totalAmount = params.lineItems.reduce(
        (sum, item) => sum + (item.amount || 0) * (item.quantity || 1),
        0
      );

      // For subscriptions, create subscription initialization
      if (params.mode === 'subscription' && params.lineItems[0].priceId) {
        // Get or create customer
        let customerCode: string | undefined;
        if (params.customerId) {
          customerCode = params.customerId;
        } else {
          const customerResponse = await client.post('/customer', {
            email: params.metadata?.email,
          });
          customerCode = customerResponse.data.data.customer_code;
        }

        const response = await client.post('/transaction/initialize', {
          email: params.metadata?.email,
          amount: Math.round(totalAmount * 100),
          currency: params.lineItems[0].currency || 'NGN',
          reference,
          callback_url: params.successUrl,
          plan: params.lineItems[0].priceId,
          metadata: {
            userId: params.userId,
            cancel_action: params.cancelUrl,
            custom_fields: [
              { display_name: 'Customer', variable_name: 'customer', value: customerCode },
            ],
          },
        });

        return {
          id: reference,
          providerSessionId: reference,
          url: response.data.data.authorization_url,
        };
      }

      // One-time payment
      const response = await client.post('/transaction/initialize', {
        email: params.metadata?.email || 'customer@rideflow.com',
        amount: Math.round(totalAmount * 100),
        currency: params.lineItems[0].currency || 'NGN',
        reference,
        callback_url: params.successUrl,
        metadata: {
          userId: params.userId,
          cancel_action: params.cancelUrl,
          ...params.metadata,
        },
        channels: ['card', 'bank', 'ussd', 'mobile_money', 'bank_transfer'],
      });

      return {
        id: reference,
        providerSessionId: reference,
        url: response.data.data.authorization_url,
      };
    });
  }

  // ===========================================
  // WEBHOOKS
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();

    // Paystack uses HMAC SHA512
    const hash = crypto
      .createHmac('sha512', config.paystack.webhookSecret)
      .update(payload)
      .digest('hex');

    if (hash !== signature) {
      throw new PaymentError('Invalid webhook signature', 'WEBHOOK_VERIFICATION_FAILED', this.name);
    }

    const event = JSON.parse(payload.toString());

    return {
      id: event.data?.id?.toString() || event.data?.reference,
      type: event.event,
      provider: PaymentProvider.paystack,
      data: event.data,
      created: new Date(),
    };
  }

  async handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult> {
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling Paystack webhook');

    switch (event.type) {
      case 'charge.success':
        return { handled: true, action: 'payment_captured' };

      case 'charge.failed':
        return { handled: true, action: 'payment_failed' };

      case 'transfer.success':
        return { handled: true, action: 'payout_completed' };

      case 'transfer.failed':
      case 'transfer.reversed':
        return { handled: true, action: 'payout_failed' };

      case 'subscription.create':
        return { handled: true, action: 'subscription_created' };

      case 'subscription.disable':
      case 'subscription.not_renew':
        return { handled: true, action: 'subscription_cancelled' };

      case 'invoice.create':
      case 'invoice.update':
        return { handled: true, action: 'invoice_updated' };

      case 'invoice.payment_failed':
        return { handled: true, action: 'subscription_payment_failed' };

      case 'refund.processed':
        return { handled: true, action: 'refund_processed' };

      default:
        return { handled: false };
    }
  }

  // ===========================================
  // CUSTOMER MANAGEMENT
  // ===========================================

  async createCustomer(params: CreateCustomerParams): Promise<CustomerResult> {
    return this.withErrorHandling('createCustomer', async () => {
      const client = this.getClient();

      const response = await client.post('/customer', {
        email: params.email,
        first_name: params.name?.split(' ')[0],
        last_name: params.name?.split(' ').slice(1).join(' '),
        phone: params.phone,
        metadata: {
          userId: params.userId,
          ...params.metadata,
        },
      });

      const data = response.data.data;

      return {
        id: data.customer_code,
        providerCustomerId: data.customer_code,
        email: data.email,
        name: `${data.first_name || ''} ${data.last_name || ''}`.trim(),
      };
    });
  }

  async getCustomer(customerCode: string): Promise<CustomerResult | null> {
    return this.withErrorHandling('getCustomer', async () => {
      const client = this.getClient();

      try {
        const response = await client.get(`/customer/${customerCode}`);
        const data = response.data.data;

        return {
          id: data.customer_code,
          providerCustomerId: data.customer_code,
          email: data.email,
          name: `${data.first_name || ''} ${data.last_name || ''}`.trim(),
        };
      } catch (error: any) {
        if (error.response?.status === 404) {
          return null;
        }
        throw error;
      }
    });
  }

  // ===========================================
  // ADDITIONAL PAYSTACK-SPECIFIC METHODS
  // ===========================================

  /**
   * Create a subscription plan
   */
  async createPlan(params: {
    name: string;
    amount: number;
    interval: 'hourly' | 'daily' | 'weekly' | 'monthly' | 'annually';
    currency?: Currency;
    description?: string;
    invoiceLimit?: number;
  }): Promise<string> {
    return this.withErrorHandling('createPlan', async () => {
      const client = this.getClient();

      const response = await client.post('/plan', {
        name: params.name,
        amount: Math.round(params.amount * 100),
        interval: params.interval,
        currency: params.currency || 'NGN',
        description: params.description,
        invoice_limit: params.invoiceLimit,
      });

      return response.data.data.plan_code;
    });
  }

  /**
   * Get list of banks for bank transfer
   */
  async getBanks(currency: Currency = Currency.NGN): Promise<Array<{ id: number; name: string; code: string }>> {
    return this.withErrorHandling('getBanks', async () => {
      const client = this.getClient();
      const response = await client.get(`/bank?currency=${currency}`);
      return response.data.data.map((bank: any) => ({
        id: bank.id,
        name: bank.name,
        code: bank.code,
      }));
    });
  }

  /**
   * Resolve bank account number to get account name
   */
  async resolveAccountNumber(accountNumber: string, bankCode: string): Promise<{
    accountNumber: string;
    accountName: string;
    bankId: number;
  }> {
    return this.withErrorHandling('resolveAccountNumber', async () => {
      const client = this.getClient();
      const response = await client.get(
        `/bank/resolve?account_number=${accountNumber}&bank_code=${bankCode}`
      );
      const data = response.data.data;
      return {
        accountNumber: data.account_number,
        accountName: data.account_name,
        bankId: data.bank_id,
      };
    });
  }

  /**
   * Create transfer recipient for payouts
   */
  async createTransferRecipient(params: {
    name: string;
    accountNumber: string;
    bankCode: string;
    currency?: Currency;
    type?: 'nuban' | 'mobile_money' | 'basa';
  }): Promise<string> {
    return this.withErrorHandling('createTransferRecipient', async () => {
      const client = this.getClient();

      const response = await client.post('/transferrecipient', {
        type: params.type || 'nuban',
        name: params.name,
        account_number: params.accountNumber,
        bank_code: params.bankCode,
        currency: params.currency || 'NGN',
      });

      return response.data.data.recipient_code;
    });
  }

  /**
   * Initiate transfer/payout
   */
  async initiateTransfer(params: {
    recipientCode: string;
    amount: number;
    reason?: string;
    reference?: string;
  }): Promise<{ transferCode: string; status: string }> {
    return this.withErrorHandling('initiateTransfer', async () => {
      const client = this.getClient();

      const response = await client.post('/transfer', {
        source: 'balance',
        recipient: params.recipientCode,
        amount: Math.round(params.amount * 100),
        reason: params.reason || 'RideFlow Payout',
        reference: params.reference || `PAY-${Date.now()}`,
      });

      const data = response.data.data;
      return {
        transferCode: data.transfer_code,
        status: data.status,
      };
    });
  }

  /**
   * Get customer's saved cards (authorizations)
   */
  async getCustomerAuthorizations(customerCode: string): Promise<Array<{
    authorizationCode: string;
    lastFour: string;
    brand: string;
    expMonth: string;
    expYear: string;
    bank: string;
    reusable: boolean;
  }>> {
    return this.withErrorHandling('getCustomerAuthorizations', async () => {
      const client = this.getClient();
      const response = await client.get(`/customer/${customerCode}`);
      const authorizations = response.data.data.authorizations || [];

      return authorizations.map((auth: any) => ({
        authorizationCode: auth.authorization_code,
        lastFour: auth.last4,
        brand: auth.brand,
        expMonth: auth.exp_month,
        expYear: auth.exp_year,
        bank: auth.bank,
        reusable: auth.reusable,
      }));
    });
  }
}

// Export singleton instance
export const paystackProvider = new PaystackProvider();
