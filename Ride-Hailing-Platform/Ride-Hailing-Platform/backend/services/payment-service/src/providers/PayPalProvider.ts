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
 * PayPal payment provider implementation
 * Supports: PayPal wallet, Cards, Venmo (US), Subscriptions
 */
export class PayPalProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.paypal;
  readonly isEnabled: boolean;

  private client: AxiosInstance | null = null;
  private accessToken: string | null = null;
  private tokenExpiry: Date | null = null;

  private readonly baseUrl: string;

  constructor() {
    super();
    this.isEnabled = config.paypal.enabled;
    this.baseUrl = config.paypal.mode === 'sandbox'
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';

    if (this.isEnabled) {
      this.client = axios.create({
        baseURL: this.baseUrl,
        headers: {
          'Content-Type': 'application/json',
        },
      });
    }
  }

  private async getAccessToken(): Promise<string> {
    // Return cached token if still valid
    if (this.accessToken && this.tokenExpiry && new Date() < this.tokenExpiry) {
      return this.accessToken;
    }

    const auth = Buffer.from(
      `${config.paypal.clientId}:${config.paypal.clientSecret}`
    ).toString('base64');

    const response = await axios.post(
      `${this.baseUrl}/v1/oauth2/token`,
      'grant_type=client_credentials',
      {
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    this.accessToken = response.data.access_token;
    // Token expires in seconds, set expiry 5 minutes before
    this.tokenExpiry = new Date(Date.now() + (response.data.expires_in - 300) * 1000);

    return this.accessToken || '';
  }

  private async makeRequest<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    data?: any,
    headers?: Record<string, string>
  ): Promise<T> {
    if (!this.client) {
      throw new PaymentError('PayPal client not initialized', 'PROVIDER_ERROR', this.name);
    }

    const token = await this.getAccessToken();

    const response = await this.client.request<T>({
      method,
      url: path,
      data,
      headers: {
        Authorization: `Bearer ${token}`,
        ...headers,
      },
    });

    return response.data;
  }

  protected normalizeError(error: any): PaymentError {
    if (axios.isAxiosError(error) && error.response?.data) {
      const data = error.response.data;
      const message = data.message || data.error_description || 'PayPal error';
      const code = data.name || data.error || 'PAYPAL_ERROR';

      if (code === 'INSTRUMENT_DECLINED' || code === 'PAYER_ACTION_REQUIRED') {
        return new PaymentDeclinedError(message);
      }

      return new PaymentError(message, code, this.name, code);
    }

    return new PaymentError(
      error.message || 'Unknown PayPal error',
      'UNKNOWN_ERROR',
      this.name
    );
  }

  // ===========================================
  // PAYMENT METHODS
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    // PayPal doesn't store payment methods the same way
    // Users authenticate via PayPal checkout flow
    // This creates a vault token for returning customers

    return this.withErrorHandling('createPaymentMethod', async () => {
      if (!params.token) {
        throw new PaymentError('PayPal vault token required', 'INVALID_TOKEN', this.name);
      }

      // The token should be a vault token from PayPal JS SDK
      return {
        id: params.token,
        providerPaymentMethodId: params.token,
        type: PaymentMethodType.paypal,
      };
    });
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    return this.withErrorHandling('deletePaymentMethod', async () => {
      await this.makeRequest('DELETE', `/v3/vault/payment-tokens/${providerToken}`);
    });
  }

  // ===========================================
  // ORDERS (PayPal's equivalent of Payment Intents)
  // ===========================================

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    return this.withErrorHandling('createPaymentIntent', async () => {
      const order = await this.makeRequest<any>('POST', '/v2/checkout/orders', {
        intent: params.captureMethod === 'manual' ? 'AUTHORIZE' : 'CAPTURE',
        purchase_units: [
          {
            reference_id: params.idempotencyKey || params.userId,
            description: params.description,
            amount: {
              currency_code: params.currency,
              value: params.amount.toFixed(2),
            },
            custom_id: params.userId,
          },
        ],
        payment_source: params.paymentMethodId
          ? {
              token: {
                id: params.paymentMethodId,
                type: 'PAYMENT_METHOD_TOKEN',
              },
            }
          : undefined,
        application_context: {
          return_url: params.returnUrl,
          cancel_url: params.cancelUrl,
          brand_name: 'RideFlow',
          user_action: 'PAY_NOW',
        },
      });

      const approveLink = order.links?.find((l: any) => l.rel === 'approve')?.href;

      return {
        id: order.id,
        providerPaymentIntentId: order.id,
        status: this.mapOrderStatus(order.status),
        amount: params.amount,
        currency: params.currency,
        requiresAction: order.status === 'PAYER_ACTION_REQUIRED',
        actionUrl: approveLink,
      };
    });
  }

  async capturePayment(orderId: string, amount?: number): Promise<CaptureResult> {
    return this.withErrorHandling('capturePayment', async () => {
      const result = await this.makeRequest<any>('POST', `/v2/checkout/orders/${orderId}/capture`);

      const capture = result.purchase_units?.[0]?.payments?.captures?.[0];

      return {
        id: result.id,
        status: TransactionStatus.captured,
        amount: parseFloat(capture?.amount?.value || '0'),
        currency: (capture?.amount?.currency_code || 'USD') as Currency,
        capturedAt: new Date(),
      };
    });
  }

  async cancelPayment(orderId: string): Promise<void> {
    // PayPal orders expire automatically if not captured
    // We can void authorized payments
    return this.withErrorHandling('cancelPayment', async () => {
      // Get order to find authorization ID
      const order = await this.makeRequest<any>('GET', `/v2/checkout/orders/${orderId}`);

      const authId = order.purchase_units?.[0]?.payments?.authorizations?.[0]?.id;
      if (authId) {
        await this.makeRequest('POST', `/v2/payments/authorizations/${authId}/void`);
      }
    });
  }

  private mapOrderStatus(status: string): TransactionStatus {
    switch (status) {
      case 'CREATED':
      case 'SAVED':
        return TransactionStatus.pending;
      case 'APPROVED':
        return TransactionStatus.authorized;
      case 'PAYER_ACTION_REQUIRED':
        return TransactionStatus.requires_action;
      case 'COMPLETED':
        return TransactionStatus.captured;
      case 'VOIDED':
        return TransactionStatus.cancelled;
      default:
        return TransactionStatus.pending;
    }
  }

  // ===========================================
  // REFUNDS
  // ===========================================

  async createRefund(params: CreateRefundParams): Promise<RefundResult> {
    return this.withErrorHandling('createRefund', async () => {
      // params.providerChargeId should be the capture ID
      const refund = await this.makeRequest<any>(
        'POST',
        `/v2/payments/captures/${params.providerChargeId}/refund`,
        {
          amount: params.amount
            ? {
                value: params.amount.toFixed(2),
                currency_code: 'USD', // Would need to track original currency
              }
            : undefined,
          note_to_payer: params.reason,
        }
      );

      return {
        id: refund.id,
        providerRefundId: refund.id,
        status: refund.status === 'COMPLETED' ? 'succeeded' : 'pending',
        amount: parseFloat(refund.amount?.value || '0'),
        currency: (refund.amount?.currency_code || 'USD') as Currency,
      };
    });
  }

  // ===========================================
  // SUBSCRIPTIONS
  // ===========================================

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('createSubscription', async () => {
      const subscription = await this.makeRequest<any>('POST', '/v1/billing/subscriptions', {
        plan_id: params.priceId, // This should be PayPal plan ID
        subscriber: {
          email_address: params.metadata?.email,
        },
        application_context: {
          brand_name: 'RideFlow',
          return_url: params.metadata?.returnUrl || '',
          cancel_url: params.metadata?.cancelUrl || '',
          user_action: 'SUBSCRIBE_NOW',
        },
        custom_id: params.userId,
      });

      return {
        id: subscription.id,
        providerSubscriptionId: subscription.id,
        status: this.mapSubscriptionStatus(subscription.status),
        currentPeriodStart: new Date(subscription.start_time || Date.now()),
        currentPeriodEnd: new Date(subscription.billing_info?.next_billing_time || Date.now()),
        cancelAtPeriodEnd: false,
      };
    });
  }

  async cancelSubscription(subscriptionId: string, cancelImmediately: boolean = false): Promise<void> {
    return this.withErrorHandling('cancelSubscription', async () => {
      if (cancelImmediately) {
        await this.makeRequest('POST', `/v1/billing/subscriptions/${subscriptionId}/cancel`, {
          reason: 'Cancelled by user',
        });
      } else {
        // PayPal doesn't have native "cancel at period end"
        // Would need to track this ourselves and cancel when period ends
        await this.makeRequest('POST', `/v1/billing/subscriptions/${subscriptionId}/suspend`, {
          reason: 'Will cancel at period end',
        });
      }
    });
  }

  async updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('updateSubscription', async () => {
      if (params.priceId) {
        // Revise subscription to new plan
        await this.makeRequest('POST', `/v1/billing/subscriptions/${subscriptionId}/revise`, {
          plan_id: params.priceId,
        });
      }

      // Get updated subscription
      const subscription = await this.makeRequest<any>(
        'GET',
        `/v1/billing/subscriptions/${subscriptionId}`
      );

      return {
        id: subscription.id,
        providerSubscriptionId: subscription.id,
        status: this.mapSubscriptionStatus(subscription.status),
        currentPeriodStart: new Date(subscription.start_time || Date.now()),
        currentPeriodEnd: new Date(subscription.billing_info?.next_billing_time || Date.now()),
        cancelAtPeriodEnd: subscription.status === 'SUSPENDED',
      };
    });
  }

  private mapSubscriptionStatus(status: string): SubscriptionStatus {
    switch (status) {
      case 'APPROVAL_PENDING':
        return SubscriptionStatus.trialing;
      case 'APPROVED':
      case 'ACTIVE':
        return SubscriptionStatus.active;
      case 'SUSPENDED':
        return SubscriptionStatus.paused;
      case 'CANCELLED':
        return SubscriptionStatus.cancelled;
      case 'EXPIRED':
        return SubscriptionStatus.expired;
      default:
        return SubscriptionStatus.active;
    }
  }

  // ===========================================
  // CHECKOUT SESSIONS
  // ===========================================

  async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult> {
    // PayPal uses Orders API for checkout
    // This creates an order and returns the approval URL

    return this.withErrorHandling('createCheckoutSession', async () => {
      const isSubscription = params.mode === 'subscription';

      if (isSubscription && params.lineItems[0].priceId) {
        // Create subscription instead
        const subscription = await this.createSubscription({
          userId: params.userId,
          customerId: params.customerId || '',
          priceId: params.lineItems[0].priceId,
          planId: params.metadata?.planId || '',
          metadata: {
            returnUrl: params.successUrl,
            cancelUrl: params.cancelUrl,
          },
        });

        // Get approval URL
        const subDetails = await this.makeRequest<any>(
          'GET',
          `/v1/billing/subscriptions/${subscription.providerSubscriptionId}`
        );
        const approveUrl = subDetails.links?.find((l: any) => l.rel === 'approve')?.href;

        return {
          id: subscription.id,
          providerSessionId: subscription.providerSubscriptionId,
          url: approveUrl || '',
        };
      }

      // One-time payment
      const totalAmount = params.lineItems.reduce(
        (sum, item) => sum + (item.amount || 0) * (item.quantity || 1),
        0
      );

      const order = await this.makeRequest<any>('POST', '/v2/checkout/orders', {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: params.userId,
            amount: {
              currency_code: params.lineItems[0].currency || 'USD',
              value: totalAmount.toFixed(2),
              breakdown: {
                item_total: {
                  currency_code: params.lineItems[0].currency || 'USD',
                  value: totalAmount.toFixed(2),
                },
              },
            },
            items: params.lineItems.map((item) => ({
              name: item.name || 'Item',
              description: item.description,
              unit_amount: {
                currency_code: item.currency || 'USD',
                value: (item.amount || 0).toFixed(2),
              },
              quantity: String(item.quantity || 1),
            })),
          },
        ],
        application_context: {
          return_url: params.successUrl,
          cancel_url: params.cancelUrl,
          brand_name: 'RideFlow',
          user_action: 'PAY_NOW',
        },
      });

      const approveUrl = order.links?.find((l: any) => l.rel === 'approve')?.href;

      return {
        id: order.id,
        providerSessionId: order.id,
        url: approveUrl || '',
      };
    });
  }

  // ===========================================
  // WEBHOOKS
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();

    // PayPal webhook verification requires multiple headers
    // The signature param should be JSON-encoded headers object
    const headers = JSON.parse(signature);

    const verifyPayload = {
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: config.paypal.webhookId,
      webhook_event: JSON.parse(payload.toString()),
    };

    try {
      const result = await this.makeRequest<any>('POST', '/v1/notifications/verify-webhook-signature', verifyPayload);

      if (result.verification_status !== 'SUCCESS') {
        throw new Error('Webhook verification failed');
      }

      const event = verifyPayload.webhook_event;

      return {
        id: event.id,
        type: event.event_type,
        provider: PaymentProvider.paypal,
        data: event.resource,
        created: new Date(event.create_time),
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
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling PayPal webhook');

    switch (event.type) {
      case 'CHECKOUT.ORDER.APPROVED':
        return { handled: true, action: 'order_approved' };

      case 'PAYMENT.CAPTURE.COMPLETED':
        return { handled: true, action: 'payment_captured' };

      case 'PAYMENT.CAPTURE.DENIED':
        return { handled: true, action: 'payment_failed' };

      case 'PAYMENT.CAPTURE.REFUNDED':
        return { handled: true, action: 'refund_processed' };

      case 'BILLING.SUBSCRIPTION.CREATED':
      case 'BILLING.SUBSCRIPTION.ACTIVATED':
      case 'BILLING.SUBSCRIPTION.UPDATED':
        return { handled: true, action: 'subscription_updated' };

      case 'BILLING.SUBSCRIPTION.CANCELLED':
      case 'BILLING.SUBSCRIPTION.EXPIRED':
        return { handled: true, action: 'subscription_cancelled' };

      case 'BILLING.SUBSCRIPTION.PAYMENT.FAILED':
        return { handled: true, action: 'subscription_payment_failed' };

      default:
        return { handled: false };
    }
  }

  // ===========================================
  // CUSTOMER MANAGEMENT
  // ===========================================

  async createCustomer(params: CreateCustomerParams): Promise<CustomerResult> {
    // PayPal doesn't have a separate customer API
    // Customers are created implicitly when they make payments
    return {
      id: params.userId,
      providerCustomerId: params.userId,
      email: params.email,
      name: params.name,
    };
  }

  async getCustomer(customerId: string): Promise<CustomerResult | null> {
    // No direct customer API in PayPal
    return null;
  }

  // ===========================================
  // ADDITIONAL PAYPAL-SPECIFIC METHODS
  // ===========================================

  /**
   * Create a PayPal billing plan for subscriptions
   */
  async createBillingPlan(params: {
    name: string;
    description: string;
    amount: number;
    currency: Currency;
    interval: 'MONTH' | 'YEAR';
    trialDays?: number;
  }): Promise<string> {
    return this.withErrorHandling('createBillingPlan', async () => {
      // First create a product
      const product = await this.makeRequest<any>('POST', '/v1/catalogs/products', {
        name: params.name,
        description: params.description,
        type: 'SERVICE',
        category: 'SOFTWARE',
      });

      // Then create the plan
      const plan = await this.makeRequest<any>('POST', '/v1/billing/plans', {
        product_id: product.id,
        name: params.name,
        description: params.description,
        billing_cycles: [
          ...(params.trialDays
            ? [
                {
                  frequency: { interval_unit: 'DAY', interval_count: params.trialDays },
                  tenure_type: 'TRIAL',
                  sequence: 1,
                  total_cycles: 1,
                  pricing_scheme: { fixed_price: { value: '0', currency_code: params.currency } },
                },
              ]
            : []),
          {
            frequency: { interval_unit: params.interval, interval_count: 1 },
            tenure_type: 'REGULAR',
            sequence: params.trialDays ? 2 : 1,
            total_cycles: 0, // Infinite
            pricing_scheme: {
              fixed_price: { value: params.amount.toFixed(2), currency_code: params.currency },
            },
          },
        ],
        payment_preferences: {
          auto_bill_outstanding: true,
          payment_failure_threshold: 3,
        },
      });

      return plan.id;
    });
  }

  /**
   * Generate client token for PayPal JS SDK
   */
  async generateClientToken(): Promise<string> {
    return this.withErrorHandling('generateClientToken', async () => {
      const result = await this.makeRequest<any>('POST', '/v1/identity/generate-token');
      return result.client_token;
    });
  }
}

// Export singleton instance
export const paypalProvider = new PayPalProvider();
