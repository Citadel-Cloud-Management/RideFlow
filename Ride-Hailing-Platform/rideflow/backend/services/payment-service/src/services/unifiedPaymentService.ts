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
  TaxBreakdown,
} from '../types';
import { v4 as uuidv4 } from 'uuid';
import { Decimal } from '@prisma/client/runtime/library';
import { paymentCrypto } from '../utils/encryption';
import { fraudIntegration, FraudCheckResult } from './fraudIntegration';
import { taxService, TaxBreakdown as TaxServiceBreakdown } from './taxService';

/**
 * Audit context for tracking who performed transactions and from where
 */
export interface AuditContext {
  performedBy?: string;   // User ID who initiated the action
  ipAddress?: string;     // IP address of the request origin
  userAgent?: string;     // Browser/client user agent string
  sessionId?: string;     // Session ID for tracking
}

/**
 * Helper to extract audit fields for database operations
 */
function getAuditFields(auditContext?: AuditContext) {
  if (!auditContext) return {};
  return {
    performed_by: auditContext.performedBy,
    ip_address: auditContext.ipAddress,
    user_agent: auditContext.userAgent,
    session_id: auditContext.sessionId,
  };
}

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

    // Encrypt the payment token before storing (PCI DSS compliance)
    const encryptedToken = paymentCrypto.encrypt(result.providerPaymentMethodId);

    this.log.info(
      {
        userId: params.userId,
        provider: params.provider,
        tokenMasked: paymentCrypto.mask(result.providerPaymentMethodId)
      },
      'Encrypting payment method token for storage'
    );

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
        provider_token: encryptedToken,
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

    return methods.map((m: {
      id: string;
      type: PaymentMethodType;
      provider: PaymentProvider;
      last_four: string | null;
      brand: string | null;
      exp_month: number | null;
      exp_year: number | null;
      bank_name: string | null;
      is_default: boolean;
      provider_token: string;
    }) => ({
      id: m.id,
      type: m.type,
      provider: m.provider,
      lastFour: m.last_four,
      brand: m.brand,
      expMonth: m.exp_month,
      expYear: m.exp_year,
      bankName: m.bank_name,
      isDefault: m.is_default,
      isEncrypted: paymentCrypto.isEncrypted(m.provider_token), // For debugging/monitoring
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
      // Decrypt the token before passing to provider
      const decryptedToken = paymentCrypto.decrypt(method.provider_token);
      this.log.info(
        {
          methodId,
          tokenMasked: paymentCrypto.mask(decryptedToken)
        },
        'Decrypting payment token for deletion'
      );
      await provider.deletePaymentMethod(decryptedToken);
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
    auditContext?: AuditContext;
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

    // Create pending transaction with audit fields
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
        ...getAuditFields(params.auditContext),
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
    auditContext?: AuditContext;
  }) {
    this.log.info({ userId: params.userId, amount: params.amount }, 'Creating payment intent');

    // Get payment method details if provided
    let providerPaymentMethodId: string | undefined;
    let providerCustomerId: string | undefined;
    let cardBin: string | undefined;
    let cardLastFour: string | undefined;

    if (params.paymentMethodId) {
      const method = await prisma.paymentMethod.findUnique({
        where: { id: params.paymentMethodId },
      });
      if (method) {
        // Decrypt the payment token for use with provider
        providerPaymentMethodId = paymentCrypto.decrypt(method.provider_token);
        providerCustomerId = method.provider_customer_id || undefined;
        cardLastFour = method.last_four || undefined;
        // Note: cardBin would typically be stored during payment method creation
        this.log.info(
          {
            methodId: params.paymentMethodId,
            tokenMasked: paymentCrypto.mask(providerPaymentMethodId)
          },
          'Decrypted payment token for payment intent'
        );
      }
    }

    // ===========================================
    // FRAUD CHECK - Pre-authorization validation
    // ===========================================
    const fraudCheckResult = await fraudIntegration.checkPayment({
      userId: params.userId,
      paymentId: params.idempotencyKey || uuidv4(),
      amount: params.amount,
      currency: params.currency,
      paymentMethod: params.provider,
      cardBin,
      cardLastFour,
      ipAddress: params.auditContext?.ipAddress || '0.0.0.0',
      deviceId: params.auditContext?.sessionId,
      userAgent: params.auditContext?.userAgent,
      metadata: {
        ...params.metadata,
        provider: params.provider,
        captureMethod: params.captureMethod,
      },
    });

    this.log.info({
      userId: params.userId,
      amount: params.amount,
      riskScore: fraudCheckResult.riskScore,
      recommendation: fraudCheckResult.recommendation,
      patterns: fraudCheckResult.patterns,
    }, 'Fraud check completed');

    // Block transaction if fraud detected
    if (!fraudCheckResult.allowed) {
      this.log.warn({
        userId: params.userId,
        amount: params.amount,
        riskScore: fraudCheckResult.riskScore,
        patterns: fraudCheckResult.patterns,
        blockReason: fraudCheckResult.blockReason,
      }, 'Payment blocked by fraud detection');

      throw new PaymentError(
        fraudCheckResult.blockReason || 'Payment declined for security reasons',
        'FRAUD_DETECTED'
      );
    }

    // Handle challenge requirement
    if (fraudCheckResult.requiresChallenge) {
      this.log.info({
        userId: params.userId,
        challengeType: fraudCheckResult.challengeType,
      }, 'Payment requires additional verification');

      // Return early with challenge requirement
      // The client should handle the challenge and retry
      return {
        transactionId: null,
        providerIntentId: null,
        clientSecret: null,
        status: TransactionStatus.pending,
        requiresAction: true,
        requiresChallenge: true,
        challengeType: fraudCheckResult.challengeType,
        riskScore: fraudCheckResult.riskScore,
      };
    }

    const provider = providerManager.getProvider(params.provider);

    const intent = await provider.createPaymentIntent({
      userId: params.userId,
      amount: params.amount,
      currency: params.currency,
      paymentMethodId: providerPaymentMethodId,
      customerId: providerCustomerId,
      description: params.description,
      captureMethod: params.captureMethod || 'automatic',
      metadata: {
        ...params.metadata,
        fraudRiskScore: String(fraudCheckResult.riskScore),
        fraudRiskLevel: fraudCheckResult.riskLevel,
      },
      idempotencyKey: params.idempotencyKey,
    });

    // Create transaction record with audit fields and fraud data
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
        metadata: {
          ...params.metadata,
          fraudCheck: {
            riskScore: fraudCheckResult.riskScore,
            riskLevel: fraudCheckResult.riskLevel,
            patterns: fraudCheckResult.patterns,
            checkedAt: new Date().toISOString(),
          },
        },
        authorized_at: intent.status === TransactionStatus.authorized ? new Date() : null,
        ...getAuditFields(params.auditContext),
      },
    });

    return {
      transactionId: transaction.id,
      providerIntentId: intent.providerPaymentIntentId,
      clientSecret: intent.clientSecret,
      status: intent.status,
      requiresAction: intent.requiresAction,
      actionUrl: intent.actionUrl,
      riskScore: fraudCheckResult.riskScore,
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

  // ===========================================
  // REFUND ABUSE PREVENTION CONSTANTS
  // ===========================================
  private static readonly REFUND_MAX_AMOUNT = 50000;
  private static readonly REFUND_WINDOW_DAYS = 30;
  private static readonly REFUND_AUTO_APPROVAL_THRESHOLD = 5000;

  /**
   * Process a refund with abuse prevention controls
   */
  async refundPayment(params: {
    transactionId: string;
    amount?: number;
    reason?: string;
    requestedBy?: string;
    approvedBy?: string;
    forceApproval?: boolean;
  }) {
    this.log.info(
      { transactionId: params.transactionId, amount: params.amount, requestedBy: params.requestedBy },
      'Processing refund request'
    );

    const transaction = await prisma.transaction.findUnique({
      where: { id: params.transactionId },
    });

    if (!transaction) {
      this.log.warn({ transactionId: params.transactionId }, 'Refund failed: Transaction not found');
      throw new PaymentError('Transaction not found', 'NOT_FOUND');
    }

    if (transaction.status !== TransactionStatus.captured) {
      this.log.warn(
        { transactionId: params.transactionId, status: transaction.status },
        'Refund failed: Invalid transaction state'
      );
      throw new PaymentError('Can only refund captured transactions', 'INVALID_STATE');
    }

    const refundAmount = params.amount || Number(transaction.amount);

    // ===========================================
    // ABUSE PREVENTION: Maximum refund amount limit
    // ===========================================
    if (refundAmount > UnifiedPaymentService.REFUND_MAX_AMOUNT) {
      this.log.error(
        {
          transactionId: params.transactionId,
          requestedAmount: refundAmount,
          maxAllowed: UnifiedPaymentService.REFUND_MAX_AMOUNT,
          requestedBy: params.requestedBy
        },
        'Refund blocked: Amount exceeds maximum limit'
      );
      throw new PaymentError(
        `Refund amount ${refundAmount} exceeds maximum allowed limit of ${UnifiedPaymentService.REFUND_MAX_AMOUNT}`,
        'REFUND_AMOUNT_EXCEEDED'
      );
    }

    // ===========================================
    // ABUSE PREVENTION: Refund window check (30 days)
    // ===========================================
    const transactionDate = transaction.captured_at || transaction.created_at;
    const daysSinceTransaction = Math.floor(
      (Date.now() - transactionDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysSinceTransaction > UnifiedPaymentService.REFUND_WINDOW_DAYS) {
      this.log.error(
        {
          transactionId: params.transactionId,
          transactionDate,
          daysSinceTransaction,
          refundWindowDays: UnifiedPaymentService.REFUND_WINDOW_DAYS,
          requestedBy: params.requestedBy
        },
        'Refund blocked: Outside refund window'
      );
      throw new PaymentError(
        `Refund window expired. Transaction is ${daysSinceTransaction} days old, maximum allowed is ${UnifiedPaymentService.REFUND_WINDOW_DAYS} days`,
        'REFUND_WINDOW_EXPIRED'
      );
    }

    // ===========================================
    // ABUSE PREVENTION: Already refunded check
    // ===========================================
    const existingRefunds = await prisma.transaction.findMany({
      where: {
        original_transaction_id: params.transactionId,
        type: TransactionType.refund,
        status: { in: [TransactionStatus.captured, TransactionStatus.pending] },
      },
    });

    const totalRefundedAmount = existingRefunds.reduce(
      (sum: number, refund: { amount: unknown }) => sum + Number(refund.amount),
      0
    );

    if (transaction.status === TransactionStatus.refunded) {
      this.log.warn(
        { transactionId: params.transactionId, existingRefunds: existingRefunds.length },
        'Refund blocked: Transaction already fully refunded'
      );
      throw new PaymentError('Transaction has already been fully refunded', 'ALREADY_REFUNDED');
    }

    const remainingRefundable = Number(transaction.amount) - totalRefundedAmount;
    if (refundAmount > remainingRefundable) {
      this.log.warn(
        {
          transactionId: params.transactionId,
          requestedAmount: refundAmount,
          remainingRefundable,
          totalRefundedAmount
        },
        'Refund blocked: Amount exceeds remaining refundable balance'
      );
      throw new PaymentError(
        `Refund amount ${refundAmount} exceeds remaining refundable balance of ${remainingRefundable}`,
        'REFUND_EXCEEDS_REMAINING'
      );
    }

    // ===========================================
    // ABUSE PREVENTION: Approval workflow
    // ===========================================
    const requiresManualApproval = refundAmount > UnifiedPaymentService.REFUND_AUTO_APPROVAL_THRESHOLD;

    if (requiresManualApproval && !params.forceApproval) {
      if (!params.approvedBy) {
        this.log.info(
          {
            transactionId: params.transactionId,
            refundAmount,
            threshold: UnifiedPaymentService.REFUND_AUTO_APPROVAL_THRESHOLD,
            requestedBy: params.requestedBy
          },
          'Refund requires manual approval: Amount exceeds auto-approval threshold'
        );

        // Create pending refund request for approval workflow
        const pendingRefund = await prisma.transaction.create({
          data: {
            user_id: transaction.user_id,
            type: TransactionType.refund,
            status: TransactionStatus.pending,
            amount: refundAmount,
            currency: transaction.currency,
            provider: transaction.provider,
            original_transaction_id: params.transactionId,
            refund_reason: params.reason,
            metadata: {
              requiresApproval: true,
              requestedBy: params.requestedBy,
              requestedAt: new Date().toISOString(),
              autoApprovalThreshold: UnifiedPaymentService.REFUND_AUTO_APPROVAL_THRESHOLD,
            },
          },
        });

        return {
          refundId: pendingRefund.id,
          status: 'pending_approval',
          amount: refundAmount,
          requiresApproval: true,
          message: `Refund of ${refundAmount} requires manual approval (threshold: ${UnifiedPaymentService.REFUND_AUTO_APPROVAL_THRESHOLD})`,
        };
      }

      this.log.info(
        {
          transactionId: params.transactionId,
          refundAmount,
          approvedBy: params.approvedBy,
          requestedBy: params.requestedBy
        },
        'Processing manually approved refund'
      );
    }

    // ===========================================
    // Process the refund with provider
    // ===========================================
    const provider = providerManager.getProvider(transaction.provider!);
    const result = await provider.createRefund({
      transactionId: params.transactionId,
      providerChargeId: transaction.provider_charge_id || transaction.provider_transaction_id!,
      amount: refundAmount,
      reason: params.reason,
    });

    // Create refund transaction
    const refundTransaction = await prisma.transaction.create({
      data: {
        user_id: transaction.user_id,
        type: TransactionType.refund,
        status: result.status === 'succeeded' ? TransactionStatus.captured : TransactionStatus.pending,
        amount: refundAmount,
        currency: transaction.currency,
        provider: transaction.provider,
        provider_transaction_id: result.providerRefundId,
        original_transaction_id: params.transactionId,
        refund_reason: params.reason,
        refunded_at: result.status === 'succeeded' ? new Date() : null,
        metadata: {
          requestedBy: params.requestedBy,
          approvedBy: params.approvedBy,
          autoApproved: !requiresManualApproval,
          processedAt: new Date().toISOString(),
        },
      },
    });

    // Update original transaction status
    const newTotalRefunded = totalRefundedAmount + refundAmount;
    const isFullyRefunded = newTotalRefunded >= Number(transaction.amount);

    await prisma.transaction.update({
      where: { id: params.transactionId },
      data: {
        status: isFullyRefunded
          ? TransactionStatus.refunded
          : TransactionStatus.partially_refunded,
        refunded_at: new Date(),
      },
    });

    this.log.info(
      {
        transactionId: params.transactionId,
        refundId: refundTransaction.id,
        refundAmount,
        totalRefunded: newTotalRefunded,
        isFullyRefunded,
        requestedBy: params.requestedBy,
        approvedBy: params.approvedBy
      },
      'Refund processed successfully'
    );

    return {
      refundId: refundTransaction.id,
      status: result.status,
      amount: refundAmount,
      requiresApproval: false,
      totalRefunded: newTotalRefunded,
      remainingRefundable: Number(transaction.amount) - newTotalRefunded,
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
      if (method) {
        // Decrypt the payment token for wallet top-up
        providerPaymentMethodId = paymentCrypto.decrypt(method.provider_token);
        this.log.info(
          {
            methodId: params.paymentMethodId,
            tokenMasked: paymentCrypto.mask(providerPaymentMethodId)
          },
          'Decrypted payment token for wallet top-up'
        );
      }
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

    return packages.map((p: {
      id: string;
      name: string;
      description: string | null;
      coins: number;
      bonus_coins: number;
      price: unknown;
      currency: Currency;
      discount_percent: unknown;
      is_featured: boolean;
    }) => ({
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

    return plans.map((p: {
      id: string;
      name: string;
      description: string | null;
      tier: string;
      user_type: string;
      price: unknown;
      currency: Currency;
      billing_interval: BillingInterval;
      trial_days: number;
      features: unknown;
      is_featured: boolean;
    }) => ({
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
      transactions: transactions.map((t: {
        id: string;
        type: TransactionType;
        status: TransactionStatus;
        amount: unknown;
        currency: Currency;
        provider: PaymentProvider | null;
        created_at: Date;
      }) => ({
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

// ===========================================
// TAX INTEGRATION EXPORTS
// ===========================================
// Re-export tax-related functions for convenience
export {
  createPaymentIntentWithTax,
  calculateRefundTax,
  getTaxRateForRegion,
  calculateTaxPreview,
  generateTaxReport,
  getSupportedTaxRegions,
  validateCountryCode,
  isRegionSupported,
  type CreatePaymentWithTaxParams,
  type PaymentWithTaxResult,
  type RefundWithTaxParams,
  type RefundWithTaxResult,
} from './taxIntegration';

// Re-export taxService directly
export { taxService } from './taxService';
