import { prisma } from '../database';
import { config } from '../config';
import { logger } from '../config/logger';
import { providerManager } from '../providers';
import {
  PaymentProvider,
  PaymentMethodType,
  TransactionType,
  TransactionStatus,
  SubscriptionStatus,
  BillingInterval,
  Currency,
  CreatePaymentMethodParams,
  CreatePaymentIntentParams,
  CreateCheckoutSessionParams,
  CreateSubscriptionParams,
  WalletTopUpParams,
  WalletTopUpResult,
  PurchaseCoinsParams,
  PurchaseCoinsResult,
  IAPValidationParams,
  IAPValidationResult,
  PaymentError,
} from '../types';
import { v4 as uuidv4 } from 'uuid';
import { Decimal } from '@prisma/client/runtime/library';

/**
 * Unified Payment Service
 * Orchestrates all payment operations across multiple providers
 */
class UnifiedPaymentService {
  private log = logger.child({ service: 'UnifiedPaymentService' });

  // ===========================================
  // PAYMENT METHODS
  // ===========================================

  /**
   * Add a payment method for a user
   */
  async addPaymentMethod(params: {
    userId: string;
    provider: PaymentProvider;
    type: PaymentMethodType;
    token: string;
    billingDetails?: {
      name?: string;
      email?: string;
      phone?: string;
      address?: any;
    };
    setAsDefault?: boolean;
  }) {
    this.log.info({ userId: params.userId, provider: params.provider }, 'Adding payment method');

    const provider = providerManager.getProvider(params.provider);

    // Create payment method with provider
    const result = await provider.createPaymentMethod({
      userId: params.userId,
      type: params.type,
      token: params.token,
      billingDetails: params.billingDetails,
      setAsDefault: params.setAsDefault,
    });

    // If setting as default, unset other defaults
    if (params.setAsDefault) {
      await prisma.paymentMethod.updateMany({
        where: { user_id: params.userId, is_default: true },
        data: { is_default: false },
      });
    }

    // Save to database
    const paymentMethod = await prisma.paymentMethod.create({
      data: {
        user_id: params.userId,
        type: params.type,
        provider: params.provider,
        last_four: result.lastFour,
        brand: result.brand,
        exp_month: result.expMonth,
        exp_year: result.expYear,
        bank_name: result.bankName,
        provider_customer_id: result.providerCustomerId,
        provider_token: result.providerPaymentMethodId,
        billing_name: params.billingDetails?.name,
        billing_email: params.billingDetails?.email,
        is_default: params.setAsDefault || false,
        is_verified: true,
      },
    });

    return {
      id: paymentMethod.id,
      type: paymentMethod.type,
      provider: paymentMethod.provider,
      lastFour: paymentMethod.last_four,
      brand: paymentMethod.brand,
      expMonth: paymentMethod.exp_month,
      expYear: paymentMethod.exp_year,
      isDefault: paymentMethod.is_default,
    };
  }

  /**
   * Get user's payment methods
   */
  async getPaymentMethods(userId: string) {
    const methods = await prisma.paymentMethod.findMany({
      where: { user_id: userId, deleted_at: null },
      orderBy: [{ is_default: 'desc' }, { created_at: 'desc' }],
    });

    return methods.map((m) => ({
      id: m.id,
      type: m.type,
      provider: m.provider,
      lastFour: m.last_four,
      brand: m.brand,
      expMonth: m.exp_month,
      expYear: m.exp_year,
      bankName: m.bank_name,
      isDefault: m.is_default,
    }));
  }

  /**
   * Delete a payment method
   */
  async deletePaymentMethod(userId: string, methodId: string) {
    const method = await prisma.paymentMethod.findFirst({
      where: { id: methodId, user_id: userId, deleted_at: null },
    });

    if (!method) {
      throw new PaymentError('Payment method not found', 'NOT_FOUND');
    }

    // Delete from provider
    try {
      const provider = providerManager.getProvider(method.provider);
      await provider.deletePaymentMethod(method.provider_token);
    } catch (error) {
      this.log.warn({ error, methodId }, 'Failed to delete from provider');
    }

    // Soft delete from database
    await prisma.paymentMethod.update({
      where: { id: methodId },
      data: { deleted_at: new Date() },
    });

    return { success: true };
  }

  /**
   * Set default payment method
   */
  async setDefaultPaymentMethod(userId: string, methodId: string) {
    // Unset current default
    await prisma.paymentMethod.updateMany({
      where: { user_id: userId, is_default: true },
      data: { is_default: false },
    });

    // Set new default
    await prisma.paymentMethod.update({
      where: { id: methodId },
      data: { is_default: true },
    });

    return { success: true };
  }

  // ===========================================
  // CHECKOUT SESSIONS
  // ===========================================

  /**
   * Create a checkout session for one-time payment
   */
  async createCheckoutSession(params: {
    userId: string;
    provider: PaymentProvider;
    amount: number;
    currency: Currency;
    description?: string;
    successUrl: string;
    cancelUrl: string;
    metadata?: Record<string, string>;
  }) {
    this.log.info({ userId: params.userId, provider: params.provider, amount: params.amount }, 'Creating checkout session');

    const provider = providerManager.getProvider(params.provider);

    // Get or create customer
    const customer = await this.getOrCreateCustomer(params.userId, params.provider);

    const session = await provider.createCheckoutSession({
      userId: params.userId,
      customerId: customer?.providerCustomerId,
      mode: 'payment',
      lineItems: [
        {
          name: params.description || 'Payment',
          amount: params.amount,
          currency: params.currency,
          quantity: 1,
        },
      ],
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      metadata: params.metadata,
    });

    // Create pending transaction
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.userId,
        type: TransactionType.payment,
        status: TransactionStatus.pending,
        amount: params.amount,
        currency: params.currency,
        provider: params.provider,
        provider_transaction_id: session.providerSessionId,
        metadata: params.metadata,
      },
    });

    return {
      sessionId: session.id,
      url: session.url,
      transactionId: transaction.id,
    };
  }

  /**
   * Create a checkout session for subscription
   */
  async createSubscriptionCheckout(params: {
    userId: string;
    provider: PaymentProvider;
    planId: string;
    successUrl: string;
    cancelUrl: string;
    trialDays?: number;
    promoCode?: string;
  }) {
    this.log.info({ userId: params.userId, planId: params.planId }, 'Creating subscription checkout');

    // Get plan details
    const plan = await prisma.plan.findUnique({
      where: { id: params.planId },
    });

    if (!plan || !plan.is_active) {
      throw new PaymentError('Plan not found or inactive', 'PLAN_NOT_FOUND');
    }

    const provider = providerManager.getProvider(params.provider);
    const customer = await this.getOrCreateCustomer(params.userId, params.provider);

    // Get provider-specific price ID
    let priceId: string | undefined;
    switch (params.provider) {
      case PaymentProvider.stripe:
        priceId = plan.stripe_price_id || undefined;
        break;
      case PaymentProvider.paypal:
        priceId = plan.paypal_plan_id || undefined;
        break;
    }

    if (!priceId) {
      throw new PaymentError(`Plan not configured for ${params.provider}`, 'PLAN_NOT_CONFIGURED');
    }

    const session = await provider.createCheckoutSession({
      userId: params.userId,
      customerId: customer?.providerCustomerId,
      mode: 'subscription',
      lineItems: [{ priceId, quantity: 1 }],
      successUrl: params.successUrl,
      cancelUrl: params.cancelUrl,
      allowPromotionCodes: !!params.promoCode,
      subscriptionData: {
        trialDays: params.trialDays || plan.trial_days,
        metadata: { planId: params.planId },
      },
      metadata: { planId: params.planId },
    });

    return {
      sessionId: session.id,
      url: session.url,
      planId: params.planId,
    };
  }

  // ===========================================
  // DIRECT PAYMENTS
  // ===========================================

  /**
   * Create a payment intent for direct payment
   */
  async createPaymentIntent(params: {
    userId: string;
    provider: PaymentProvider;
    amount: number;
    currency: Currency;
    paymentMethodId?: string;
    description?: string;
    captureMethod?: 'automatic' | 'manual';
    metadata?: Record<string, string>;
    idempotencyKey?: string;
  }) {
    this.log.info({ userId: params.userId, amount: params.amount }, 'Creating payment intent');

    const provider = providerManager.getProvider(params.provider);

    // Get payment method details if provided
    let providerPaymentMethodId: string | undefined;
    let providerCustomerId: string | undefined;

    if (params.paymentMethodId) {
      const method = await prisma.paymentMethod.findUnique({
        where: { id: params.paymentMethodId },
      });
      if (method) {
        providerPaymentMethodId = method.provider_token;
        providerCustomerId = method.provider_customer_id || undefined;
      }
    }

    const intent = await provider.createPaymentIntent({
      userId: params.userId,
      amount: params.amount,
      currency: params.currency,
      paymentMethodId: providerPaymentMethodId,
      customerId: providerCustomerId,
      description: params.description,
      captureMethod: params.captureMethod || 'automatic',
      metadata: params.metadata,
      idempotencyKey: params.idempotencyKey,
    });

    // Create transaction record
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.userId,
        type: TransactionType.payment,
        status: intent.status,
        amount: params.amount,
        currency: params.currency,
        payment_method_id: params.paymentMethodId,
        provider: params.provider,
        provider_transaction_id: intent.providerPaymentIntentId,
        idempotency_key: params.idempotencyKey,
        metadata: params.metadata,
        authorized_at: intent.status === TransactionStatus.authorized ? new Date() : null,
      },
    });

    return {
      transactionId: transaction.id,
      providerIntentId: intent.providerPaymentIntentId,
      clientSecret: intent.clientSecret,
      status: intent.status,
      requiresAction: intent.requiresAction,
      actionUrl: intent.actionUrl,
    };
  }

  /**
   * Capture an authorized payment
   */
  async capturePayment(transactionId: string, amount?: number) {
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new PaymentError('Transaction not found', 'NOT_FOUND');
    }

    if (transaction.status !== TransactionStatus.authorized) {
      throw new PaymentError('Transaction is not in authorized state', 'INVALID_STATE');
    }

    const provider = providerManager.getProvider(transaction.provider!);
    const result = await provider.capturePayment(
      transaction.provider_transaction_id!,
      amount
    );

    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: TransactionStatus.captured,
        amount: amount || transaction.amount,
        captured_at: new Date(),
      },
    });

    return {
      transactionId,
      status: TransactionStatus.captured,
      amount: amount || Number(transaction.amount),
    };
  }

  /**
   * Process a refund
   */
  async refundPayment(params: {
    transactionId: string;
    amount?: number;
    reason?: string;
  }) {
    const transaction = await prisma.transaction.findUnique({
      where: { id: params.transactionId },
    });

    if (!transaction) {
      throw new PaymentError('Transaction not found', 'NOT_FOUND');
    }

    if (transaction.status !== TransactionStatus.captured) {
      throw new PaymentError('Can only refund captured transactions', 'INVALID_STATE');
    }

    const provider = providerManager.getProvider(transaction.provider!);
    const result = await provider.createRefund({
      transactionId: params.transactionId,
      providerChargeId: transaction.provider_charge_id || transaction.provider_transaction_id!,
      amount: params.amount,
      reason: params.reason,
    });

    // Create refund transaction
    const refundTransaction = await prisma.transaction.create({
      data: {
        user_id: transaction.user_id,
        type: TransactionType.refund,
        status: result.status === 'succeeded' ? TransactionStatus.captured : TransactionStatus.pending,
        amount: params.amount || transaction.amount,
        currency: transaction.currency,
        provider: transaction.provider,
        provider_transaction_id: result.providerRefundId,
        original_transaction_id: params.transactionId,
        refund_reason: params.reason,
        refunded_at: result.status === 'succeeded' ? new Date() : null,
      },
    });

    // Update original transaction
    await prisma.transaction.update({
      where: { id: params.transactionId },
      data: {
        status: params.amount && params.amount < Number(transaction.amount)
          ? TransactionStatus.partially_refunded
          : TransactionStatus.refunded,
        refunded_at: new Date(),
      },
    });

    return {
      refundId: refundTransaction.id,
      status: result.status,
      amount: params.amount || Number(transaction.amount),
    };
  }

  // ===========================================
  // WALLET OPERATIONS
  // ===========================================

  /**
   * Get or create wallet for user
   */
  async getOrCreateWallet(userId: string, currency: Currency = Currency.USD) {
    let wallet = await prisma.wallet.findUnique({
      where: { user_id: userId },
    });

    if (!wallet) {
      wallet = await prisma.wallet.create({
        data: {
          user_id: userId,
          balance: 0,
          currency,
          coins: 0,
          bonus_coins: 0,
        },
      });
    }

    return wallet;
  }

  /**
   * Get wallet balance
   */
  async getWalletBalance(userId: string) {
    const wallet = await this.getOrCreateWallet(userId);

    return {
      balance: Number(wallet.balance),
      currency: wallet.currency,
      coins: wallet.coins,
      bonusCoins: wallet.bonus_coins,
      heldAmount: Number(wallet.held_amount),
      availableBalance: Number(wallet.balance) - Number(wallet.held_amount),
    };
  }

  /**
   * Top up wallet
   */
  async topUpWallet(params: WalletTopUpParams): Promise<WalletTopUpResult> {
    this.log.info({ userId: params.userId, amount: params.amount }, 'Topping up wallet');

    const provider = providerManager.getProvider(params.provider);
    const customer = await this.getOrCreateCustomer(params.userId, params.provider);

    // Get payment method if specified
    let providerPaymentMethodId: string | undefined;
    if (params.paymentMethodId) {
      const method = await prisma.paymentMethod.findUnique({
        where: { id: params.paymentMethodId },
      });
      providerPaymentMethodId = method?.provider_token;
    }

    // Create payment intent
    const intent = await provider.createPaymentIntent({
      userId: params.userId,
      amount: params.amount,
      currency: params.currency,
      paymentMethodId: providerPaymentMethodId,
      customerId: customer?.providerCustomerId,
      description: 'Wallet top-up',
      returnUrl: params.returnUrl,
    });

    // Create transaction
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.userId,
        type: TransactionType.wallet_topup,
        status: intent.status,
        amount: params.amount,
        currency: params.currency,
        payment_method_id: params.paymentMethodId,
        provider: params.provider,
        provider_transaction_id: intent.providerPaymentIntentId,
      },
    });

    return {
      transactionId: transaction.id,
      status: intent.status,
      amount: params.amount,
      currency: params.currency,
      requiresAction: intent.requiresAction,
      actionUrl: intent.actionUrl,
      clientSecret: intent.clientSecret,
    };
  }

  /**
   * Credit wallet (called after successful payment confirmation)
   */
  async creditWallet(params: {
    userId: string;
    amount: number;
    transactionId: string;
    description?: string;
    referenceType?: string;
    provider?: PaymentProvider;
  }) {
    const wallet = await this.getOrCreateWallet(params.userId);
    const newBalance = Number(wallet.balance) + params.amount;

    // Create ledger entry
    await prisma.walletLedger.create({
      data: {
        wallet_id: wallet.id,
        type: 'credit',
        amount: params.amount,
        balance_after: newBalance,
        description: params.description || 'Wallet credit',
        reference_id: params.transactionId,
        reference_type: params.referenceType || 'topup',
        provider: params.provider,
      },
    });

    // Update wallet balance
    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: newBalance },
    });

    return { newBalance };
  }

  /**
   * Debit wallet
   */
  async debitWallet(params: {
    userId: string;
    amount: number;
    description?: string;
    referenceId?: string;
    referenceType?: string;
  }) {
    const wallet = await this.getOrCreateWallet(params.userId);
    const availableBalance = Number(wallet.balance) - Number(wallet.held_amount);

    if (availableBalance < params.amount) {
      throw new PaymentError('Insufficient wallet balance', 'INSUFFICIENT_FUNDS');
    }

    const newBalance = Number(wallet.balance) - params.amount;

    await prisma.walletLedger.create({
      data: {
        wallet_id: wallet.id,
        type: 'debit',
        amount: params.amount,
        balance_after: newBalance,
        description: params.description || 'Wallet debit',
        reference_id: params.referenceId,
        reference_type: params.referenceType,
      },
    });

    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: newBalance },
    });

    return { newBalance };
  }

  // ===========================================
  // COIN OPERATIONS
  // ===========================================

  /**
   * Get available coin packages
   */
  async getCoinPackages() {
    const packages = await prisma.coinPackage.findMany({
      where: { is_active: true },
      orderBy: [{ is_featured: 'desc' }, { sort_order: 'asc' }],
    });

    return packages.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      coins: p.coins,
      bonusCoins: p.bonus_coins,
      totalCoins: p.coins + p.bonus_coins,
      price: Number(p.price),
      currency: p.currency,
      discountPercent: p.discount_percent ? Number(p.discount_percent) : null,
      isFeatured: p.is_featured,
    }));
  }

  /**
   * Purchase coins
   */
  async purchaseCoins(params: PurchaseCoinsParams): Promise<PurchaseCoinsResult> {
    const coinPackage = await prisma.coinPackage.findUnique({
      where: { id: params.packageId },
    });

    if (!coinPackage || !coinPackage.is_active) {
      throw new PaymentError('Coin package not found', 'NOT_FOUND');
    }

    // For IAP purchases
    if (params.iapReceipt) {
      const platform = params.provider === PaymentProvider.apple_iap ? 'ios' : 'android';
      const iapProvider = providerManager.getIAPProvider(platform);

      const productId = platform === 'ios'
        ? coinPackage.apple_product_id
        : coinPackage.google_product_id;

      if (!productId) {
        throw new PaymentError('IAP product not configured', 'NOT_CONFIGURED');
      }

      const validation = await iapProvider.validateReceipt({
        userId: params.userId,
        receipt: params.iapReceipt,
        productId,
        platform,
        isSubscription: false,
      });

      if (!validation.valid) {
        throw new PaymentError('Invalid IAP receipt', 'INVALID_RECEIPT');
      }

      // Credit coins
      return this.creditCoins({
        userId: params.userId,
        packageId: params.packageId,
        coins: coinPackage.coins,
        bonusCoins: coinPackage.bonus_coins,
        provider: params.provider,
        transactionId: validation.transactionId,
      });
    }

    // For gateway purchases, create checkout
    const provider = providerManager.getProvider(params.provider);
    const priceId = coinPackage.stripe_price_id;

    if (!priceId && params.provider === PaymentProvider.stripe) {
      throw new PaymentError('Stripe price not configured', 'NOT_CONFIGURED');
    }

    // Return checkout session info
    throw new PaymentError(
      'Use createCheckoutSession for gateway coin purchases',
      'USE_CHECKOUT'
    );
  }

  /**
   * Credit coins to wallet (internal)
   */
  private async creditCoins(params: {
    userId: string;
    packageId: string;
    coins: number;
    bonusCoins: number;
    provider: PaymentProvider;
    transactionId: string;
  }): Promise<PurchaseCoinsResult> {
    const wallet = await this.getOrCreateWallet(params.userId);

    const newCoins = wallet.coins + params.coins;
    const newBonusCoins = wallet.bonus_coins + params.bonusCoins;

    // Create coin transaction
    await prisma.coinTransaction.create({
      data: {
        wallet_id: wallet.id,
        type: 'purchase',
        coins: params.coins,
        bonus_coins: params.bonusCoins,
        balance_after: newCoins,
        bonus_balance_after: newBonusCoins,
        description: 'Coin purchase',
        reference_id: params.packageId,
        reference_type: 'iap',
        provider: params.provider,
        transaction_id: params.transactionId,
      },
    });

    // Update wallet
    await prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        coins: newCoins,
        bonus_coins: newBonusCoins,
      },
    });

    return {
      transactionId: params.transactionId,
      coins: params.coins,
      bonusCoins: params.bonusCoins,
      totalCoins: params.coins + params.bonusCoins,
      newBalance: newCoins + newBonusCoins,
    };
  }

  // ===========================================
  // IAP VALIDATION
  // ===========================================

  /**
   * Validate IAP receipt and process purchase
   */
  async validateIAPPurchase(params: IAPValidationParams): Promise<IAPValidationResult> {
    const platform = params.platform;
    const iapProvider = providerManager.getIAPProvider(platform);

    const result = await iapProvider.validateReceipt(params);

    if (result.valid) {
      // Create transaction record
      await prisma.transaction.create({
        data: {
          user_id: params.userId,
          type: params.isSubscription ? TransactionType.subscription : TransactionType.iap_purchase,
          status: TransactionStatus.captured,
          amount: 0, // Amount comes from app store
          currency: Currency.USD,
          provider: platform === 'ios' ? PaymentProvider.apple_iap : PaymentProvider.google_play,
          provider_transaction_id: result.transactionId,
          iap_product_id: result.productId,
          iap_receipt: params.receipt,
          iap_original_transaction_id: result.originalTransactionId,
          captured_at: result.purchaseDate,
        },
      });
    }

    return result;
  }

  // ===========================================
  // SUBSCRIPTION OPERATIONS
  // ===========================================

  /**
   * Get available plans
   */
  async getPlans(userType?: string) {
    const where: any = { is_active: true };
    if (userType) {
      where.user_type = userType;
    }

    const plans = await prisma.plan.findMany({
      where,
      orderBy: [{ sort_order: 'asc' }, { price: 'asc' }],
    });

    return plans.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      tier: p.tier,
      userType: p.user_type,
      price: Number(p.price),
      currency: p.currency,
      billingInterval: p.billing_interval,
      trialDays: p.trial_days,
      features: p.features,
      isFeatured: p.is_featured,
    }));
  }

  /**
   * Get user's active subscription
   */
  async getActiveSubscription(userId: string) {
    const subscription = await prisma.subscription.findFirst({
      where: {
        user_id: userId,
        status: { in: [SubscriptionStatus.active, SubscriptionStatus.trialing] },
      },
      include: { plan: true },
    });

    if (!subscription) {
      return null;
    }

    return {
      id: subscription.id,
      planId: subscription.plan_id,
      planName: subscription.plan.name,
      tier: subscription.plan.tier,
      status: subscription.status,
      provider: subscription.provider,
      currentPeriodStart: subscription.current_period_start,
      currentPeriodEnd: subscription.current_period_end,
      trialEnd: subscription.trial_end,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      features: subscription.plan.features,
    };
  }

  /**
   * Cancel subscription
   */
  async cancelSubscription(userId: string, cancelImmediately: boolean = false) {
    const subscription = await prisma.subscription.findFirst({
      where: {
        user_id: userId,
        status: { in: [SubscriptionStatus.active, SubscriptionStatus.trialing] },
      },
    });

    if (!subscription) {
      throw new PaymentError('No active subscription found', 'NOT_FOUND');
    }

    // Cancel with provider
    if (subscription.provider_subscription_id) {
      const provider = providerManager.getProvider(subscription.provider);
      await provider.cancelSubscription(subscription.provider_subscription_id, cancelImmediately);
    }

    // Update local subscription
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        cancel_at_period_end: !cancelImmediately,
        cancelled_at: new Date(),
        status: cancelImmediately ? SubscriptionStatus.cancelled : subscription.status,
      },
    });

    return {
      cancelled: true,
      effectiveDate: cancelImmediately ? new Date() : subscription.current_period_end,
    };
  }

  // ===========================================
  // HELPER METHODS
  // ===========================================

  /**
   * Get or create customer for a provider
   */
  private async getOrCreateCustomer(userId: string, provider: PaymentProvider) {
    // Check for existing payment method with customer ID
    const existingMethod = await prisma.paymentMethod.findFirst({
      where: {
        user_id: userId,
        provider,
        provider_customer_id: { not: null },
        deleted_at: null,
      },
    });

    if (existingMethod?.provider_customer_id) {
      return { providerCustomerId: existingMethod.provider_customer_id };
    }

    // For Stripe, we should create a customer
    if (provider === PaymentProvider.stripe) {
      // Get user email (would come from user service in real implementation)
      // For now, return null and let the provider create customer on first payment
      return null;
    }

    return null;
  }

  /**
   * Get transaction history
   */
  async getTransactionHistory(userId: string, params?: {
    type?: TransactionType;
    status?: TransactionStatus;
    limit?: number;
    offset?: number;
    startDate?: Date;
    endDate?: Date;
  }) {
    const where: any = { user_id: userId };

    if (params?.type) where.type = params.type;
    if (params?.status) where.status = params.status;
    if (params?.startDate || params?.endDate) {
      where.created_at = {};
      if (params.startDate) where.created_at.gte = params.startDate;
      if (params.endDate) where.created_at.lte = params.endDate;
    }

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { created_at: 'desc' },
        take: params?.limit || 20,
        skip: params?.offset || 0,
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      transactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        status: t.status,
        amount: Number(t.amount),
        currency: t.currency,
        provider: t.provider,
        createdAt: t.created_at,
      })),
      total,
      hasMore: (params?.offset || 0) + transactions.length < total,
    };
  }

  /**
   * Get enabled payment providers info
   */
  getEnabledProviders() {
    return providerManager.getProvidersInfo();
  }
}

export const unifiedPaymentService = new UnifiedPaymentService();
