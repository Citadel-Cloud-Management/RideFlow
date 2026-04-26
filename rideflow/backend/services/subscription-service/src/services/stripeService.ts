import Stripe from 'stripe';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { PLANS } from '../config/plans';
import {
  SubscriptionPlan,
  BillingInterval,
  UserType,
} from '../types/index';
import { stripeCustomerStore } from '../database/redis';

// ===========================================
// STRIPE CLIENT
// ===========================================

const stripe = new Stripe(config.stripe.secretKey);

// ===========================================
// STRIPE SERVICE
// ===========================================

export const stripeService = {
  /**
   * Get or create a Stripe customer for a user
   */
  async getOrCreateCustomer(params: {
    userId: string;
    email: string;
    name?: string;
    phone?: string;
  }): Promise<Stripe.Customer> {
    // Check if customer already exists
    const existingCustomerId = await stripeCustomerStore.getStripeCustomerId(params.userId);

    if (existingCustomerId) {
      try {
        const customer = await stripe.customers.retrieve(existingCustomerId);
        if (!customer.deleted) {
          return customer as Stripe.Customer;
        }
      } catch (error) {
        logger.warn({ error, customerId: existingCustomerId }, 'Failed to retrieve existing customer');
      }
    }

    // Create new customer
    const customer = await stripe.customers.create({
      email: params.email,
      name: params.name,
      phone: params.phone,
      metadata: {
        userId: params.userId,
      },
    });

    // Store mapping
    await stripeCustomerStore.setMapping(params.userId, customer.id);

    logger.info({ userId: params.userId, customerId: customer.id }, 'Created Stripe customer');

    return customer;
  },

  /**
   * Create a subscription checkout session
   */
  async createCheckoutSession(params: {
    customerId: string;
    plan: SubscriptionPlan;
    billingInterval: BillingInterval;
    successUrl: string;
    cancelUrl: string;
    trialDays?: number;
  }): Promise<Stripe.Checkout.Session> {
    const planDef = PLANS[params.plan];
    if (!planDef) {
      throw new Error(`Invalid plan: ${params.plan}`);
    }

    // Get or create price
    const priceId = await this.getOrCreatePrice(params.plan, params.billingInterval);

    const session = await stripe.checkout.sessions.create({
      customer: params.customerId,
      payment_method_types: ['card'],
      mode: 'subscription',
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      subscription_data: {
        trial_period_days: params.trialDays,
        metadata: {
          plan: params.plan,
          billingInterval: params.billingInterval,
        },
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    return session;
  },

  /**
   * Create a subscription directly (with payment method already attached)
   */
  async createSubscription(params: {
    customerId: string;
    plan: SubscriptionPlan;
    billingInterval: BillingInterval;
    paymentMethodId?: string;
    trialDays?: number;
  }): Promise<Stripe.Subscription> {
    const priceId = await this.getOrCreatePrice(params.plan, params.billingInterval);

    // If payment method provided, attach it
    if (params.paymentMethodId) {
      await stripe.paymentMethods.attach(params.paymentMethodId, {
        customer: params.customerId,
      });

      await stripe.customers.update(params.customerId, {
        invoice_settings: {
          default_payment_method: params.paymentMethodId,
        },
      });
    }

    const subscription = await stripe.subscriptions.create({
      customer: params.customerId,
      items: [{ price: priceId }],
      trial_period_days: params.trialDays,
      payment_behavior: 'default_incomplete',
      payment_settings: {
        save_default_payment_method: 'on_subscription',
      },
      expand: ['latest_invoice.payment_intent'],
      metadata: {
        plan: params.plan,
        billingInterval: params.billingInterval,
      },
    });

    return subscription;
  },

  /**
   * Update subscription plan
   */
  async updateSubscription(params: {
    subscriptionId: string;
    plan: SubscriptionPlan;
    billingInterval: BillingInterval;
    prorationBehavior?: Stripe.SubscriptionUpdateParams.ProrationBehavior;
    billingCycleAnchor?: 'now' | 'unchanged';
  }): Promise<Stripe.Subscription> {
    const subscription = await stripe.subscriptions.retrieve(params.subscriptionId);
    const priceId = await this.getOrCreatePrice(params.plan, params.billingInterval);

    const updated = await stripe.subscriptions.update(params.subscriptionId, {
      items: [
        {
          id: subscription.items.data[0].id,
          price: priceId,
        },
      ],
      proration_behavior: params.prorationBehavior || 'create_prorations',
      billing_cycle_anchor: params.billingCycleAnchor,
      metadata: {
        plan: params.plan,
        billingInterval: params.billingInterval,
      },
    });

    return updated;
  },

  /**
   * Cancel subscription
   */
  async cancelSubscription(subscriptionId: string, immediately = false): Promise<Stripe.Subscription> {
    if (immediately) {
      return stripe.subscriptions.cancel(subscriptionId);
    }

    return stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: true,
    });
  },

  /**
   * Resume cancelled subscription (if not yet cancelled)
   */
  async resumeSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: false,
    });
  },

  /**
   * Pause subscription
   */
  async pauseSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return stripe.subscriptions.update(subscriptionId, {
      pause_collection: {
        behavior: 'mark_uncollectible',
      },
    });
  },

  /**
   * Get or create a Stripe Product for a plan
   */
  async getOrCreateProduct(plan: SubscriptionPlan): Promise<Stripe.Product> {
    const planDef = PLANS[plan];
    const productId = `rideflow_${plan}`;

    try {
      const product = await stripe.products.retrieve(productId);
      return product;
    } catch (error: any) {
      if (error.code === 'resource_missing') {
        const product = await stripe.products.create({
          id: productId,
          name: planDef.name,
          description: planDef.description,
          metadata: {
            plan: plan,
            userType: planDef.userType,
          },
        });
        return product;
      }
      throw error;
    }
  },

  /**
   * Get or create a Stripe Price for a plan
   */
  async getOrCreatePrice(plan: SubscriptionPlan, interval: BillingInterval): Promise<string> {
    const planDef = PLANS[plan];
    const product = await this.getOrCreateProduct(plan);
    const priceId = `rideflow_${plan}_${interval}`;

    // Check if price exists
    const prices = await stripe.prices.list({
      product: product.id,
      active: true,
    });

    const existingPrice = prices.data.find(
      (p) => p.recurring?.interval === interval && p.lookup_key === priceId
    );

    if (existingPrice) {
      return existingPrice.id;
    }

    // Create new price
    const amount = interval === BillingInterval.MONTHLY ? planDef.monthlyPrice : planDef.yearlyPrice;

    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: amount,
      currency: planDef.currency,
      recurring: {
        interval: interval,
      },
      lookup_key: priceId,
      metadata: {
        plan: plan,
        interval: interval,
      },
    });

    return price.id;
  },

  /**
   * Create setup intent for saving payment method
   */
  async createSetupIntent(customerId: string): Promise<Stripe.SetupIntent> {
    return stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ['card'],
    });
  },

  /**
   * Get customer's payment methods
   */
  async getPaymentMethods(customerId: string): Promise<Stripe.PaymentMethod[]> {
    const methods = await stripe.paymentMethods.list({
      customer: customerId,
      type: 'card',
    });
    return methods.data;
  },

  /**
   * Get subscription invoices
   */
  async getInvoices(customerId: string, limit = 10): Promise<Stripe.Invoice[]> {
    const invoices = await stripe.invoices.list({
      customer: customerId,
      limit,
    });
    return invoices.data;
  },

  /**
   * Get upcoming invoice preview
   */
  async getUpcomingInvoice(customerId: string): Promise<Stripe.UpcomingInvoice | null> {
    try {
      return await stripe.invoices.retrieveUpcoming({
        customer: customerId,
      });
    } catch (error: any) {
      if (error.code === 'invoice_upcoming_none') {
        return null;
      }
      throw error;
    }
  },

  /**
   * Construct webhook event
   */
  constructWebhookEvent(payload: Buffer, signature: string): Stripe.Event {
    return stripe.webhooks.constructEvent(payload, signature, config.stripe.webhookSecret);
  },
};
