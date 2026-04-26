import Stripe from 'stripe';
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
  InvalidPaymentMethodError,
} from '../types';

/**
 * Stripe payment provider implementation
 * Supports: Cards, Apple Pay, Google Pay, ACH, SEPA, Subscriptions
 */
export class StripeProvider extends BasePaymentProvider {
  readonly name = PaymentProvider.stripe;
  readonly isEnabled: boolean;

  private stripe: Stripe | null = null;

  constructor() {
    super();
    this.isEnabled = config.stripe.enabled;

    if (this.isEnabled) {
      this.stripe = new Stripe(config.stripe.secretKey, {
        apiVersion: '2023-10-16',
        typescript: true,
      });
    }
  }

  private getStripe(): Stripe {
    if (!this.stripe) {
      throw new PaymentError('Stripe not initialized', 'PROVIDER_ERROR', this.name);
    }
    return this.stripe;
  }

  protected normalizeError(error: any): PaymentError {
    if (error instanceof Stripe.errors.StripeError) {
      const isRetryable = ['rate_limit_error', 'api_connection_error'].includes(error.type);

      // Map Stripe error codes to our error types
      switch (error.code) {
        case 'card_declined':
        case 'insufficient_funds':
        case 'lost_card':
        case 'stolen_card':
        case 'expired_card':
          return new PaymentDeclinedError(error.message);

        case 'invalid_card_type':
        case 'invalid_cvc':
        case 'invalid_expiry_month':
        case 'invalid_expiry_year':
        case 'invalid_number':
          return new InvalidPaymentMethodError(error.message);

        default:
          return new PaymentError(
            error.message,
            error.code || 'STRIPE_ERROR',
            this.name,
            error.code,
            isRetryable
          );
      }
    }

    return new PaymentError(
      error.message || 'Unknown Stripe error',
      'UNKNOWN_ERROR',
      this.name
    );
  }

  // ===========================================
  // PAYMENT METHODS
  // ===========================================

  async createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult> {
    return this.withErrorHandling('createPaymentMethod', async () => {
      const stripe = this.getStripe();

      // First, get or create customer
      let customerId = params.userId; // Use userId as initial lookup
      let customer: Stripe.Customer | null = null;

      // Try to find existing customer by metadata
      const customers = await stripe.customers.list({
        limit: 1,
        email: params.billingDetails?.email,
      });

      if (customers.data.length > 0) {
        customer = customers.data[0];
        customerId = customer.id;
      } else {
        // Create new customer
        customer = await stripe.customers.create({
          email: params.billingDetails?.email,
          name: params.billingDetails?.name,
          phone: params.billingDetails?.phone,
          metadata: {
            userId: params.userId,
          },
        });
        customerId = customer.id;
      }

      // Attach payment method to customer
      if (params.token) {
        const paymentMethod = await stripe.paymentMethods.attach(params.token, {
          customer: customerId,
        });

        // Set as default if requested
        if (params.setAsDefault) {
          await stripe.customers.update(customerId, {
            invoice_settings: {
              default_payment_method: paymentMethod.id,
            },
          });
        }

        return this.mapPaymentMethod(paymentMethod, customerId);
      }

      throw new InvalidPaymentMethodError('Payment token is required');
    });
  }

  async deletePaymentMethod(providerToken: string): Promise<void> {
    return this.withErrorHandling('deletePaymentMethod', async () => {
      const stripe = this.getStripe();
      await stripe.paymentMethods.detach(providerToken);
    });
  }

  private mapPaymentMethod(pm: Stripe.PaymentMethod, customerId: string): PaymentMethodResult {
    let type: PaymentMethodType = PaymentMethodType.card;
    let lastFour: string | undefined;
    let brand: string | undefined;
    let expMonth: number | undefined;
    let expYear: number | undefined;
    let bankName: string | undefined;

    if (pm.type === 'card' && pm.card) {
      type = PaymentMethodType.card;
      lastFour = pm.card.last4;
      brand = pm.card.brand;
      expMonth = pm.card.exp_month;
      expYear = pm.card.exp_year;
    } else if (pm.type === 'us_bank_account' && pm.us_bank_account) {
      type = PaymentMethodType.ach;
      lastFour = pm.us_bank_account.last4 ?? undefined;
      bankName = pm.us_bank_account.bank_name ?? undefined;
    } else if (pm.type === 'sepa_debit' && pm.sepa_debit) {
      type = PaymentMethodType.bank_account;
      lastFour = pm.sepa_debit.last4 ?? undefined;
      bankName = pm.sepa_debit.bank_code ?? undefined;
    }

    return {
      id: pm.id,
      providerPaymentMethodId: pm.id,
      providerCustomerId: customerId,
      type,
      lastFour,
      brand,
      expMonth,
      expYear,
      bankName,
    };
  }

  // ===========================================
  // PAYMENT INTENTS
  // ===========================================

  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult> {
    return this.withErrorHandling('createPaymentIntent', async () => {
      const stripe = this.getStripe();

      const intentParams: Stripe.PaymentIntentCreateParams = {
        amount: Math.round(params.amount * 100), // Convert to cents
        currency: params.currency.toLowerCase(),
        capture_method: params.captureMethod === 'manual' ? 'manual' : 'automatic',
        metadata: {
          userId: params.userId,
          ...params.metadata,
        },
      };

      if (params.customerId) {
        intentParams.customer = params.customerId;
      }

      if (params.paymentMethodId) {
        intentParams.payment_method = params.paymentMethodId;
        intentParams.confirm = true;
        intentParams.return_url = params.returnUrl;
      }

      if (params.description) {
        intentParams.description = params.description;
      }

      const intent = await stripe.paymentIntents.create(intentParams, {
        idempotencyKey: params.idempotencyKey,
      });

      return {
        id: intent.id,
        providerPaymentIntentId: intent.id,
        clientSecret: intent.client_secret ?? undefined,
        status: this.mapPaymentIntentStatus(intent.status),
        amount: params.amount,
        currency: params.currency,
        requiresAction: intent.status === 'requires_action',
        actionUrl: intent.next_action?.redirect_to_url?.url ?? undefined,
      };
    });
  }

  async capturePayment(paymentIntentId: string, amount?: number): Promise<CaptureResult> {
    return this.withErrorHandling('capturePayment', async () => {
      const stripe = this.getStripe();

      const captureParams: Stripe.PaymentIntentCaptureParams = {};
      if (amount !== undefined) {
        captureParams.amount_to_capture = Math.round(amount * 100);
      }

      const intent = await stripe.paymentIntents.capture(paymentIntentId, captureParams);

      return {
        id: intent.id,
        status: TransactionStatus.captured,
        amount: intent.amount_received / 100,
        currency: intent.currency.toUpperCase() as Currency,
        capturedAt: new Date(),
      };
    });
  }

  async cancelPayment(paymentIntentId: string): Promise<void> {
    return this.withErrorHandling('cancelPayment', async () => {
      const stripe = this.getStripe();
      await stripe.paymentIntents.cancel(paymentIntentId);
    });
  }

  private mapPaymentIntentStatus(status: Stripe.PaymentIntent.Status): TransactionStatus {
    switch (status) {
      case 'requires_payment_method':
      case 'requires_confirmation':
        return TransactionStatus.pending;
      case 'requires_action':
        return TransactionStatus.requires_action;
      case 'processing':
        return TransactionStatus.authorized;
      case 'requires_capture':
        return TransactionStatus.authorized;
      case 'succeeded':
        return TransactionStatus.captured;
      case 'canceled':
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
      const stripe = this.getStripe();

      const refund = await stripe.refunds.create({
        payment_intent: params.providerChargeId,
        amount: params.amount ? Math.round(params.amount * 100) : undefined,
        reason: params.reason as Stripe.RefundCreateParams.Reason || 'requested_by_customer',
        metadata: params.metadata,
      });

      return {
        id: refund.id,
        providerRefundId: refund.id,
        status: refund.status === 'succeeded' ? 'succeeded' : refund.status === 'pending' ? 'pending' : 'failed',
        amount: refund.amount / 100,
        currency: refund.currency.toUpperCase() as Currency,
      };
    });
  }

  // ===========================================
  // SUBSCRIPTIONS
  // ===========================================

  async createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('createSubscription', async () => {
      const stripe = this.getStripe();

      const subParams: Stripe.SubscriptionCreateParams = {
        customer: params.customerId,
        items: [{ price: params.priceId }],
        metadata: {
          userId: params.userId,
          planId: params.planId,
          ...params.metadata,
        },
        payment_behavior: 'default_incomplete',
        payment_settings: {
          save_default_payment_method: 'on_subscription',
        },
        expand: ['latest_invoice.payment_intent'],
      };

      if (params.paymentMethodId) {
        subParams.default_payment_method = params.paymentMethodId;
      }

      if (params.trialDays && params.trialDays > 0) {
        subParams.trial_period_days = params.trialDays;
      }

      if (params.promoCode) {
        // Look up promotion code
        const promoCodes = await stripe.promotionCodes.list({
          code: params.promoCode,
          limit: 1,
        });
        if (promoCodes.data.length > 0) {
          subParams.promotion_code = promoCodes.data[0].id;
        }
      }

      const subscription = await stripe.subscriptions.create(subParams);

      return this.mapSubscription(subscription);
    });
  }

  async cancelSubscription(subscriptionId: string, cancelImmediately: boolean = false): Promise<void> {
    return this.withErrorHandling('cancelSubscription', async () => {
      const stripe = this.getStripe();

      if (cancelImmediately) {
        await stripe.subscriptions.cancel(subscriptionId);
      } else {
        await stripe.subscriptions.update(subscriptionId, {
          cancel_at_period_end: true,
        });
      }
    });
  }

  async updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult> {
    return this.withErrorHandling('updateSubscription', async () => {
      const stripe = this.getStripe();

      const updateParams: Stripe.SubscriptionUpdateParams = {};

      if (params.priceId) {
        // Get current subscription to find the item ID
        const current = await stripe.subscriptions.retrieve(subscriptionId);
        updateParams.items = [
          {
            id: current.items.data[0].id,
            price: params.priceId,
          },
        ];
        updateParams.proration_behavior = params.prorationBehavior || 'create_prorations';
      }

      if (params.paymentMethodId) {
        updateParams.default_payment_method = params.paymentMethodId;
      }

      if (params.cancelAtPeriodEnd !== undefined) {
        updateParams.cancel_at_period_end = params.cancelAtPeriodEnd;
      }

      const subscription = await stripe.subscriptions.update(subscriptionId, updateParams);

      return this.mapSubscription(subscription);
    });
  }

  private mapSubscription(sub: Stripe.Subscription): SubscriptionResult {
    return {
      id: sub.id,
      providerSubscriptionId: sub.id,
      status: this.mapSubscriptionStatus(sub.status),
      currentPeriodStart: new Date(sub.current_period_start * 1000),
      currentPeriodEnd: new Date(sub.current_period_end * 1000),
      trialStart: sub.trial_start ? new Date(sub.trial_start * 1000) : undefined,
      trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000) : undefined,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
    };
  }

  private mapSubscriptionStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
    switch (status) {
      case 'trialing':
        return SubscriptionStatus.trialing;
      case 'active':
        return SubscriptionStatus.active;
      case 'past_due':
        return SubscriptionStatus.past_due;
      case 'unpaid':
        return SubscriptionStatus.unpaid;
      case 'canceled':
        return SubscriptionStatus.cancelled;
      case 'paused':
        return SubscriptionStatus.paused;
      case 'incomplete':
      case 'incomplete_expired':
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
      const stripe = this.getStripe();

      const sessionParams: Stripe.Checkout.SessionCreateParams = {
        mode: params.mode,
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        metadata: {
          userId: params.userId,
          ...params.metadata,
        },
      };

      if (params.customerId) {
        sessionParams.customer = params.customerId;
      }

      // Build line items
      sessionParams.line_items = params.lineItems.map((item) => {
        if (item.priceId) {
          return {
            price: item.priceId,
            quantity: item.quantity || 1,
          };
        }

        // Dynamic pricing
        return {
          price_data: {
            currency: (item.currency || params.lineItems[0].currency || 'usd').toLowerCase(),
            product_data: {
              name: item.name || 'Product',
              description: item.description,
              images: item.images,
            },
            unit_amount: Math.round((item.amount || 0) * 100),
          },
          quantity: item.quantity || 1,
        };
      });

      if (params.allowPromotionCodes) {
        sessionParams.allow_promotion_codes = true;
      }

      if (params.collectBillingAddress) {
        sessionParams.billing_address_collection = 'required';
      }

      if (params.mode === 'subscription' && params.subscriptionData) {
        sessionParams.subscription_data = {
          trial_period_days: params.subscriptionData.trialDays,
          metadata: params.subscriptionData.metadata,
        };
      }

      const session = await stripe.checkout.sessions.create(sessionParams);

      return {
        id: session.id,
        providerSessionId: session.id,
        url: session.url || '',
        expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined,
      };
    });
  }

  // ===========================================
  // WEBHOOKS
  // ===========================================

  async verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent> {
    this.ensureEnabled();
    const stripe = this.getStripe();

    try {
      const event = stripe.webhooks.constructEvent(
        payload,
        signature,
        config.stripe.webhookSecret
      );

      return {
        id: event.id,
        type: event.type,
        provider: PaymentProvider.stripe,
        data: event.data.object,
        created: new Date(event.created * 1000),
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
    this.logger.info({ eventType: event.type, eventId: event.id }, 'Handling Stripe webhook');

    // Webhook handling is done by the webhook service
    // This method provides routing logic
    switch (event.type) {
      case 'payment_intent.succeeded':
        return { handled: true, action: 'payment_captured' };

      case 'payment_intent.payment_failed':
        return { handled: true, action: 'payment_failed' };

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        return { handled: true, action: 'subscription_updated' };

      case 'customer.subscription.deleted':
        return { handled: true, action: 'subscription_cancelled' };

      case 'invoice.paid':
        return { handled: true, action: 'invoice_paid' };

      case 'invoice.payment_failed':
        return { handled: true, action: 'invoice_failed' };

      case 'checkout.session.completed':
        return { handled: true, action: 'checkout_completed' };

      case 'charge.refunded':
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
      const stripe = this.getStripe();

      const customer = await stripe.customers.create({
        email: params.email,
        name: params.name,
        phone: params.phone,
        metadata: {
          userId: params.userId,
          ...params.metadata,
        },
      });

      return {
        id: customer.id,
        providerCustomerId: customer.id,
        email: customer.email || params.email,
        name: customer.name || params.name,
      };
    });
  }

  async getCustomer(customerId: string): Promise<CustomerResult | null> {
    return this.withErrorHandling('getCustomer', async () => {
      const stripe = this.getStripe();

      try {
        const customer = await stripe.customers.retrieve(customerId);

        if (customer.deleted) {
          return null;
        }

        return {
          id: customer.id,
          providerCustomerId: customer.id,
          email: customer.email || '',
          name: customer.name || undefined,
        };
      } catch (error: any) {
        if (error.code === 'resource_missing') {
          return null;
        }
        throw error;
      }
    });
  }

  // ===========================================
  // ADDITIONAL STRIPE-SPECIFIC METHODS
  // ===========================================

  /**
   * Create a Setup Intent for saving payment methods without charging
   */
  async createSetupIntent(customerId: string, paymentMethodTypes?: string[]): Promise<{
    clientSecret: string;
    setupIntentId: string;
  }> {
    return this.withErrorHandling('createSetupIntent', async () => {
      const stripe = this.getStripe();

      const setupIntent = await stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: paymentMethodTypes || ['card'],
      });

      return {
        clientSecret: setupIntent.client_secret || '',
        setupIntentId: setupIntent.id,
      };
    });
  }

  /**
   * List customer's payment methods
   */
  async listPaymentMethods(customerId: string, type: string = 'card'): Promise<PaymentMethodResult[]> {
    return this.withErrorHandling('listPaymentMethods', async () => {
      const stripe = this.getStripe();

      const methods = await stripe.paymentMethods.list({
        customer: customerId,
        type: type as Stripe.PaymentMethodListParams.Type,
      });

      return methods.data.map((pm) => this.mapPaymentMethod(pm, customerId));
    });
  }

  /**
   * Get upcoming invoice for subscription
   */
  async getUpcomingInvoice(customerId: string, subscriptionId?: string): Promise<{
    amount: number;
    currency: Currency;
    dueDate: Date;
    lineItems: Array<{ description: string; amount: number }>;
  }> {
    return this.withErrorHandling('getUpcomingInvoice', async () => {
      const stripe = this.getStripe();

      const params: Stripe.InvoiceRetrieveUpcomingParams = {
        customer: customerId,
      };

      if (subscriptionId) {
        params.subscription = subscriptionId;
      }

      const invoice = await stripe.invoices.retrieveUpcoming(params);

      return {
        amount: invoice.amount_due / 100,
        currency: invoice.currency.toUpperCase() as Currency,
        dueDate: invoice.due_date ? new Date(invoice.due_date * 1000) : new Date(),
        lineItems: invoice.lines.data.map((line) => ({
          description: line.description || '',
          amount: line.amount / 100,
        })),
      };
    });
  }

  /**
   * Create a billing portal session for customer self-service
   */
  async createBillingPortalSession(customerId: string, returnUrl: string): Promise<string> {
    return this.withErrorHandling('createBillingPortalSession', async () => {
      const stripe = this.getStripe();

      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
      });

      return session.url;
    });
  }
}

// Export singleton instance
export const stripeProvider = new StripeProvider();
