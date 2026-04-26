import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  Subscription,
  SubscriptionUsage,
  PaymentRecord,
  SubscriptionStatus,
} from '../types/index';

// ===========================================
// REDIS CLIENT
// ===========================================

export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  logger.info('Connected to Redis');
});

redis.on('error', (error) => {
  logger.error({ error }, 'Redis connection error');
});

// ===========================================
// KEY PATTERNS
// ===========================================

const KEYS = {
  subscription: (id: string) => `subscription:${id}`,
  userSubscription: (userId: string) => `user_subscription:${userId}`,
  stripeSubscription: (stripeSubId: string) => `stripe_sub:${stripeSubId}`,
  stripeCustomer: (stripeCustomerId: string) => `stripe_customer:${stripeCustomerId}`,
  usage: (subscriptionId: string, period: string) => `usage:${subscriptionId}:${period}`,
  payment: (id: string) => `payment:${id}`,
  subscriptionPayments: (subscriptionId: string) => `sub_payments:${subscriptionId}`,
  activeSubscriptions: 'active_subscriptions',
};

// ===========================================
// SUBSCRIPTION STORE
// ===========================================

export const subscriptionStore = {
  async save(subscription: Subscription): Promise<void> {
    const key = KEYS.subscription(subscription.id);
    const data = {
      ...subscription,
      currentPeriodStart: subscription.currentPeriodStart.toISOString(),
      currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      createdAt: subscription.createdAt.toISOString(),
      updatedAt: subscription.updatedAt.toISOString(),
      cancelledAt: subscription.cancelledAt?.toISOString(),
      trialStart: subscription.trialStart?.toISOString(),
      trialEnd: subscription.trialEnd?.toISOString(),
    };

    const pipeline = redis.pipeline();

    // Save subscription
    pipeline.hset(key, data as any);

    // Index by user
    pipeline.set(KEYS.userSubscription(subscription.userId), subscription.id);

    // Index by Stripe subscription ID
    pipeline.set(KEYS.stripeSubscription(subscription.stripeSubscriptionId), subscription.id);

    // Track active subscriptions
    if (subscription.status === SubscriptionStatus.ACTIVE || subscription.status === SubscriptionStatus.TRIALING) {
      pipeline.sadd(KEYS.activeSubscriptions, subscription.id);
    } else {
      pipeline.srem(KEYS.activeSubscriptions, subscription.id);
    }

    await pipeline.exec();
  },

  async getById(id: string): Promise<Subscription | null> {
    const data = await redis.hgetall(KEYS.subscription(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseSubscription(data);
  },

  async getByUserId(userId: string): Promise<Subscription | null> {
    const subscriptionId = await redis.get(KEYS.userSubscription(userId));
    if (!subscriptionId) return null;
    return this.getById(subscriptionId);
  },

  async getByStripeSubscriptionId(stripeSubId: string): Promise<Subscription | null> {
    const subscriptionId = await redis.get(KEYS.stripeSubscription(stripeSubId));
    if (!subscriptionId) return null;
    return this.getById(subscriptionId);
  },

  async getActiveSubscriptions(): Promise<Subscription[]> {
    const ids = await redis.smembers(KEYS.activeSubscriptions);
    const subscriptions: Subscription[] = [];

    for (const id of ids) {
      const sub = await this.getById(id);
      if (sub) subscriptions.push(sub);
    }

    return subscriptions;
  },

  async updateStatus(id: string, status: SubscriptionStatus): Promise<void> {
    const pipeline = redis.pipeline();

    pipeline.hset(KEYS.subscription(id), 'status', status);
    pipeline.hset(KEYS.subscription(id), 'updatedAt', new Date().toISOString());

    if (status === SubscriptionStatus.ACTIVE || status === SubscriptionStatus.TRIALING) {
      pipeline.sadd(KEYS.activeSubscriptions, id);
    } else {
      pipeline.srem(KEYS.activeSubscriptions, id);
    }

    await pipeline.exec();
  },

  async delete(id: string): Promise<void> {
    const subscription = await this.getById(id);
    if (!subscription) return;

    const pipeline = redis.pipeline();

    pipeline.del(KEYS.subscription(id));
    pipeline.del(KEYS.userSubscription(subscription.userId));
    pipeline.del(KEYS.stripeSubscription(subscription.stripeSubscriptionId));
    pipeline.srem(KEYS.activeSubscriptions, id);

    await pipeline.exec();
  },
};

// ===========================================
// USAGE STORE
// ===========================================

export const usageStore = {
  async getOrCreate(subscriptionId: string, period: string): Promise<SubscriptionUsage> {
    const key = KEYS.usage(subscriptionId, period);
    const existing = await redis.hgetall(key);

    if (existing && Object.keys(existing).length > 0) {
      return parseUsage(existing);
    }

    // Get subscription to find userId
    const subscription = await subscriptionStore.getById(subscriptionId);

    const usage: SubscriptionUsage = {
      subscriptionId,
      userId: subscription?.userId || '',
      period,
      ridesCompleted: 0,
      totalSavings: 0,
      surgeSavings: 0,
      cancellationsSaved: 0,
      unlimitedRidesUsed: 0,
      priorityMatchesReceived: 0,
      analyticsViews: 0,
      updatedAt: new Date(),
    };

    await this.save(usage);
    return usage;
  },

  async save(usage: SubscriptionUsage): Promise<void> {
    const key = KEYS.usage(usage.subscriptionId, usage.period);
    await redis.hset(key, {
      ...usage,
      updatedAt: new Date().toISOString(),
    } as any);

    // Set expiry for 90 days (keep 3 months of history)
    await redis.expire(key, 90 * 24 * 60 * 60);
  },

  async incrementRides(subscriptionId: string): Promise<void> {
    const period = getCurrentPeriod();
    const key = KEYS.usage(subscriptionId, period);
    await redis.hincrby(key, 'ridesCompleted', 1);
  },

  async addSavings(subscriptionId: string, discountAmount: number, surgeSavings: number): Promise<void> {
    const period = getCurrentPeriod();
    const key = KEYS.usage(subscriptionId, period);

    const pipeline = redis.pipeline();
    pipeline.hincrbyfloat(key, 'totalSavings', discountAmount);
    pipeline.hincrbyfloat(key, 'surgeSavings', surgeSavings);
    await pipeline.exec();
  },

  async incrementUnlimitedRides(subscriptionId: string): Promise<void> {
    const period = getCurrentPeriod();
    const key = KEYS.usage(subscriptionId, period);
    await redis.hincrby(key, 'unlimitedRidesUsed', 1);
  },
};

// ===========================================
// PAYMENT STORE
// ===========================================

export const paymentStore = {
  async save(payment: PaymentRecord): Promise<void> {
    const key = KEYS.payment(payment.id);

    await redis.hset(key, {
      ...payment,
      paidAt: payment.paidAt?.toISOString(),
      createdAt: payment.createdAt.toISOString(),
    } as any);

    // Add to subscription's payment list
    await redis.lpush(KEYS.subscriptionPayments(payment.subscriptionId), payment.id);
  },

  async getById(id: string): Promise<PaymentRecord | null> {
    const data = await redis.hgetall(KEYS.payment(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parsePayment(data);
  },

  async getBySubscription(subscriptionId: string, limit = 10): Promise<PaymentRecord[]> {
    const ids = await redis.lrange(KEYS.subscriptionPayments(subscriptionId), 0, limit - 1);
    const payments: PaymentRecord[] = [];

    for (const id of ids) {
      const payment = await this.getById(id);
      if (payment) payments.push(payment);
    }

    return payments;
  },
};

// ===========================================
// STRIPE CUSTOMER MAPPING
// ===========================================

export const stripeCustomerStore = {
  async setMapping(userId: string, stripeCustomerId: string): Promise<void> {
    await redis.set(`user_stripe:${userId}`, stripeCustomerId);
    await redis.set(KEYS.stripeCustomer(stripeCustomerId), userId);
  },

  async getStripeCustomerId(userId: string): Promise<string | null> {
    return redis.get(`user_stripe:${userId}`);
  },

  async getUserIdByStripeCustomer(stripeCustomerId: string): Promise<string | null> {
    return redis.get(KEYS.stripeCustomer(stripeCustomerId));
  },
};

// ===========================================
// HELPER FUNCTIONS
// ===========================================

function parseSubscription(data: Record<string, string>): Subscription {
  return {
    id: data.id,
    userId: data.userId,
    userType: data.userType as any,
    plan: data.plan as any,
    status: data.status as any,
    billingInterval: data.billingInterval as any,
    stripeCustomerId: data.stripeCustomerId,
    stripeSubscriptionId: data.stripeSubscriptionId,
    stripePriceId: data.stripePriceId,
    currentPeriodStart: new Date(data.currentPeriodStart),
    currentPeriodEnd: new Date(data.currentPeriodEnd),
    cancelAtPeriodEnd: data.cancelAtPeriodEnd === 'true',
    cancelledAt: data.cancelledAt ? new Date(data.cancelledAt) : undefined,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
    trialStart: data.trialStart ? new Date(data.trialStart) : undefined,
    trialEnd: data.trialEnd ? new Date(data.trialEnd) : undefined,
    metadata: data.metadata ? JSON.parse(data.metadata) : undefined,
  };
}

function parseUsage(data: Record<string, string>): SubscriptionUsage {
  return {
    subscriptionId: data.subscriptionId,
    userId: data.userId,
    period: data.period,
    ridesCompleted: parseInt(data.ridesCompleted || '0', 10),
    totalSavings: parseFloat(data.totalSavings || '0'),
    surgeSavings: parseFloat(data.surgeSavings || '0'),
    cancellationsSaved: parseInt(data.cancellationsSaved || '0', 10),
    unlimitedRidesUsed: parseInt(data.unlimitedRidesUsed || '0', 10),
    priorityMatchesReceived: parseInt(data.priorityMatchesReceived || '0', 10),
    analyticsViews: parseInt(data.analyticsViews || '0', 10),
    updatedAt: new Date(data.updatedAt),
  };
}

function parsePayment(data: Record<string, string>): PaymentRecord {
  return {
    id: data.id,
    subscriptionId: data.subscriptionId,
    userId: data.userId,
    stripePaymentIntentId: data.stripePaymentIntentId,
    stripeInvoiceId: data.stripeInvoiceId,
    amount: parseInt(data.amount, 10),
    currency: data.currency,
    status: data.status as any,
    paidAt: data.paidAt ? new Date(data.paidAt) : undefined,
    failureReason: data.failureReason,
    createdAt: new Date(data.createdAt),
  };
}

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
