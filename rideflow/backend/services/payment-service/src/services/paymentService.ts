import { prisma } from '../database/index';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { v4 as uuidv4 } from 'uuid';
import { PaymentProvider as PrismaPaymentProvider } from '@prisma/client';
import { paymentCrypto } from '../utils/encryption';
import { providerManager } from '../providers';
import { Currency, TransactionStatus as ProviderTransactionStatus } from '../types';

export enum TransactionStatus {
  PENDING = 'pending',
  AUTHORIZED = 'authorized',
  CAPTURED = 'captured',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}

export enum TransactionType {
  PAYMENT = 'payment',
  REFUND = 'refund',
  PAYOUT = 'payout',
  TIP = 'tip',
  CANCELLATION_FEE = 'cancellation_fee',
}

class PaymentService {
  // Verify user has valid payment method
  async verifyPaymentMethod(userId: string) {
    const method = await prisma.paymentMethod.findFirst({
      where: { user_id: userId, is_default: true },
    });

    if (!method) {
      const anyMethod = await prisma.paymentMethod.findFirst({
        where: { user_id: userId },
      });
      return {
        valid: !!anyMethod,
        paymentMethod: anyMethod?.type,
      };
    }

    return {
      valid: true,
      paymentMethod: method.type,
    };
  }

  // Add payment method
  async addPaymentMethod(params: {
    userId: string;
    type: 'card' | 'bank_account';
    token: string;
    provider: string;
    lastFour?: string;
    brand?: string;
    expMonth?: number;
    expYear?: number;
    bankName?: string;
    accountNumber?: string;
    isDefault?: boolean;
  }) {
    try {
      // Encrypt the payment token before storing (PCI DSS compliance)
      const encryptedToken = paymentCrypto.encrypt(params.token);

      logger.info(
        {
          userId: params.userId,
          provider: params.provider,
          tokenMasked: paymentCrypto.mask(params.token)
        },
        'Adding encrypted payment method'
      );

      // If setting as default, unset other defaults
      if (params.isDefault) {
        await prisma.paymentMethod.updateMany({
          where: { user_id: params.userId },
          data: { is_default: false },
        });
      }

      const method = await prisma.paymentMethod.create({
        data: {
          user_id: params.userId,
          type: params.type,
          provider_token: encryptedToken, // Store encrypted token
          provider: params.provider as PrismaPaymentProvider,
          last_four: params.lastFour,
          brand: params.brand,
          exp_month: params.expMonth,
          exp_year: params.expYear,
          bank_name: params.bankName,
          is_default: params.isDefault ?? false,
        },
      });

      logger.info(
        {
          methodId: method.id,
          userId: params.userId
        },
        'Payment method added successfully with encryption'
      );

      return {
        id: method.id,
        type: method.type,
        lastFour: method.last_four,
        brand: method.brand,
        isDefault: method.is_default,
      };
    } catch (error) {
      logger.error(
        {
          error,
          userId: params.userId,
          provider: params.provider
        },
        'Failed to add payment method - encryption error'
      );
      throw new Error('Failed to securely store payment method');
    }
  }

  // Authorize payment (pre-auth)
  async authorizePayment(params: {
    rideId: string;
    userId: string;
    amount: number;
    paymentMethodId?: string;
  }) {
    // Get payment method
    const method = params.paymentMethodId
      ? await prisma.paymentMethod.findUnique({ where: { id: params.paymentMethodId } })
      : await prisma.paymentMethod.findFirst({
          where: { user_id: params.userId, is_default: true },
        });

    if (!method) {
      return {
        transactionId: '',
        status: TransactionStatus.FAILED,
        amount: params.amount,
        currency: 'NGN',
        paymentMethod: 'card',
        message: 'No payment method found',
      };
    }

    // Decrypt token when needed for payment processing
    let decryptedToken: string;
    try {
      decryptedToken = paymentCrypto.decrypt(method.provider_token);
      logger.info(
        {
          methodId: method.id,
          tokenMasked: paymentCrypto.mask(decryptedToken)
        },
        'Payment token decrypted successfully for authorization'
      );
    } catch (error) {
      logger.error(
        {
          error,
          methodId: method.id
        },
        'Failed to decrypt payment token'
      );
      return {
        transactionId: '',
        status: TransactionStatus.FAILED,
        amount: params.amount,
        currency: 'NGN',
        paymentMethod: 'card',
        message: 'Failed to process payment method',
      };
    }

    // Call the payment provider to authorize the payment (verify funds)
    let providerIntent;
    try {
      const provider = providerManager.getProvider(method.provider);

      providerIntent = await provider.createPaymentIntent({
        userId: params.userId,
        amount: params.amount,
        currency: Currency.NGN,
        paymentMethodId: decryptedToken,
        customerId: method.provider_customer_id || undefined,
        description: `Ride authorization: ${params.rideId}`,
        captureMethod: 'manual', // Authorize only, capture later
        metadata: {
          rideId: params.rideId,
          paymentMethodId: method.id,
        },
        idempotencyKey: `ride-auth-${params.rideId}`,
      });

      // Check if authorization was successful
      if (providerIntent.status !== ProviderTransactionStatus.authorized &&
          providerIntent.status !== ProviderTransactionStatus.pending) {
        logger.warn(
          {
            rideId: params.rideId,
            status: providerIntent.status,
            requiresAction: providerIntent.requiresAction
          },
          'Payment authorization failed or requires additional action'
        );

        return {
          transactionId: '',
          status: TransactionStatus.FAILED,
          amount: params.amount,
          currency: 'NGN',
          paymentMethod: method.type,
          message: providerIntent.requiresAction
            ? 'Payment requires additional authentication'
            : 'Payment authorization failed',
          requiresAction: providerIntent.requiresAction,
          actionUrl: providerIntent.actionUrl,
        };
      }

      logger.info(
        {
          rideId: params.rideId,
          providerIntentId: providerIntent.providerPaymentIntentId,
          status: providerIntent.status
        },
        'Payment authorized successfully with provider'
      );
    } catch (error) {
      logger.error(
        {
          error,
          rideId: params.rideId,
          provider: method.provider
        },
        'Failed to authorize payment with provider'
      );
      return {
        transactionId: '',
        status: TransactionStatus.FAILED,
        amount: params.amount,
        currency: 'NGN',
        paymentMethod: method.type,
        message: error instanceof Error ? error.message : 'Failed to authorize payment with provider',
      };
    }

    // Create transaction record with provider transaction ID
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.userId,
        ride_id: params.rideId,
        type: TransactionType.PAYMENT,
        status: TransactionStatus.AUTHORIZED,
        amount: params.amount,
        payment_method_id: method.id,
        provider: method.provider,
        provider_transaction_id: providerIntent.providerPaymentIntentId,
        authorized_at: new Date(),
      },
    });

    logger.info({ transactionId: transaction.id, rideId: params.rideId }, 'Payment authorized');

    return {
      transactionId: transaction.id,
      status: TransactionStatus.AUTHORIZED,
      amount: params.amount,
      currency: 'NGN',
      paymentMethod: method.type,
    };
  }

  // Capture authorized payment
  async capturePayment(params: {
    transactionId: string;
    rideId: string;
    finalAmount: number;
  }) {
    const transaction = await prisma.transaction.update({
      where: { id: params.transactionId },
      data: {
        status: TransactionStatus.CAPTURED,
        amount: params.finalAmount,
        captured_at: new Date(),
      },
    });

    logger.info({ transactionId: params.transactionId, amount: params.finalAmount }, 'Payment captured');

    return {
      transactionId: transaction.id,
      status: TransactionStatus.CAPTURED,
      amount: Number(transaction.amount),
      currency: transaction.currency,
      paymentMethod: 'card',
    };
  }

  // Void authorization
  async voidAuthorization(transactionId: string, rideId: string) {
    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: TransactionStatus.FAILED,
        error_message: 'Authorization voided',
      },
    });

    logger.info({ transactionId, rideId }, 'Authorization voided');
    return true;
  }

  // Process refund
  async processRefund(params: {
    transactionId: string;
    rideId: string;
    amount: number;
    reason: string;
  }) {
    const original = await prisma.transaction.findUnique({
      where: { id: params.transactionId },
    });

    if (!original) {
      return { success: false, message: 'Transaction not found' };
    }

    const refund = await prisma.transaction.create({
      data: {
        user_id: original.user_id,
        ride_id: params.rideId,
        type: TransactionType.REFUND,
        status: TransactionStatus.CAPTURED,
        amount: params.amount,
        metadata: { originalTransactionId: params.transactionId, reason: params.reason },
        captured_at: new Date(),
      },
    });

    // Update original transaction
    await prisma.transaction.update({
      where: { id: params.transactionId },
      data: { status: TransactionStatus.REFUNDED, refunded_at: new Date() },
    });

    logger.info({ refundId: refund.id, amount: params.amount }, 'Refund processed');

    return { success: true, refundId: refund.id };
  }

  // Charge cancellation fee
  async chargeCancellationFee(params: {
    rideId: string;
    userId: string;
    amount: number;
    cancelledBy: 'rider' | 'driver';
  }) {
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.userId,
        ride_id: params.rideId,
        type: TransactionType.CANCELLATION_FEE,
        status: TransactionStatus.CAPTURED,
        amount: params.amount,
        metadata: { cancelledBy: params.cancelledBy },
        captured_at: new Date(),
      },
    });

    return {
      transactionId: transaction.id,
      status: TransactionStatus.CAPTURED,
      amount: params.amount,
      currency: 'NGN',
      paymentMethod: 'card',
    };
  }

  // Process tip
  async processTip(params: {
    rideId: string;
    riderId: string;
    driverId: string;
    amount: number;
  }) {
    const transaction = await prisma.transaction.create({
      data: {
        user_id: params.riderId,
        ride_id: params.rideId,
        type: TransactionType.TIP,
        status: TransactionStatus.CAPTURED,
        amount: params.amount,
        metadata: { driverId: params.driverId },
        captured_at: new Date(),
      },
    });

    return { success: true, transactionId: transaction.id };
  }

  // Calculate driver earnings
  async calculateDriverEarnings(params: {
    rideId: string;
    fare: number;
    tip?: number;
  }) {
    const platformFee = Math.round(params.fare * config.fees.platformFeePercent);
    const netEarnings = params.fare - platformFee;
    const tip = params.tip || 0;

    return {
      grossEarnings: params.fare,
      platformFee,
      netEarnings,
      tip,
      total: netEarnings + tip,
    };
  }

  // Transfer to driver
  async transferToDriver(params: {
    driverId: string;
    rideId: string;
    amount: number;
    breakdown: { netEarnings: number; tip: number };
  }) {
    // Credit driver's wallet
    const wallet = await this.getOrCreateWallet(params.driverId);

    await prisma.walletLedger.create({
      data: {
        wallet_id: wallet.id,
        type: 'credit',
        amount: params.amount,
        balance_after: Number(wallet.balance) + params.amount,
        description: `Earnings from ride ${params.rideId}`,
        reference_id: params.rideId,
        reference_type: 'ride',
      },
    });

    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: { increment: params.amount } },
    });

    return { success: true, transferId: uuidv4() };
  }

  // Wallet operations
  async getOrCreateWallet(userId: string) {
    let wallet = await prisma.wallet.findUnique({ where: { user_id: userId } });

    if (!wallet) {
      wallet = await prisma.wallet.create({
        data: { user_id: userId, balance: 0 },
      });
    }

    return wallet;
  }

  async getWalletBalance(userId: string) {
    const wallet = await this.getOrCreateWallet(userId);
    return { balance: Number(wallet.balance), currency: wallet.currency };
  }

  // Payment history
  async getPaymentHistory(userId: string, params?: {
    limit?: number;
    offset?: number;
    startDate?: Date;
    endDate?: Date;
  }) {
    const where: any = { user_id: userId };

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
      transactions: transactions.map((t: any) => ({
        id: t.id,
        rideId: t.ride_id,
        type: t.type,
        amount: Number(t.amount),
        status: t.status,
        createdAt: t.created_at,
      })),
      total,
    };
  }

  // Get user's payment methods
  async getPaymentMethods(userId: string) {
    const methods = await prisma.paymentMethod.findMany({
      where: { user_id: userId },
      orderBy: { is_default: 'desc' },
    });

    return methods.map((m: any) => ({
    // Note: We don't decrypt tokens when just listing payment methods
    // Tokens are only decrypted when actually processing a payment
      id: m.id,
      type: m.type,
      lastFour: m.last_four,
      brand: m.brand,
      bankName: m.bank_name,
      isEncrypted: paymentCrypto.isEncrypted(m.provider_token), // For debugging/monitoring
      isDefault: m.is_default,
    }));
  }

  // Delete payment method
  async deletePaymentMethod(userId: string, methodId: string) {
    await prisma.paymentMethod.deleteMany({
      where: { id: methodId, user_id: userId },
    });
    return true;
  }
}

export const paymentService = new PaymentService();
