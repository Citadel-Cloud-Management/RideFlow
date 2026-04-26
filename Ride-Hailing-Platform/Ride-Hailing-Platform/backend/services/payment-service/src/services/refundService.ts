import { prisma } from '../database/index';
import { logger } from '../config/logger';
import {
  stripeProvider,
  paypalProvider,
  flutterwaveProvider,
  paystackProvider,
} from '../providers';
import { PaymentProvider, TransactionStatus } from '@prisma/client';

export interface RefundRequest {
  transactionId: string;
  amount?: number; // Optional for partial refunds
  reason: RefundReason;
  notes?: string;
  requestedBy: string; // User ID of person requesting refund
  requestedByRole: 'rider' | 'driver' | 'admin' | 'system';
}

export enum RefundReason {
  RIDE_CANCELLED = 'ride_cancelled',
  DRIVER_NO_SHOW = 'driver_no_show',
  RIDER_OVERCHARGED = 'rider_overcharged',
  POOR_SERVICE = 'poor_service',
  WRONG_ROUTE = 'wrong_route',
  DUPLICATE_CHARGE = 'duplicate_charge',
  PAYMENT_ERROR = 'payment_error',
  PROMOTIONAL_CREDIT = 'promotional_credit',
  CUSTOMER_REQUEST = 'customer_request',
  FRAUD = 'fraud',
  OTHER = 'other',
}

export interface RefundResult {
  success: boolean;
  refundId?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  amount: number;
  originalAmount: number;
  message?: string;
  providerRefundId?: string;
}

export interface RefundPolicy {
  maxRefundAmount: number;
  maxPartialRefundPercentage: number;
  eligibleReasons: RefundReason[];
  autoApprovalThreshold: number;
  requiresApproval: boolean;
  refundWindow: number; // Days after transaction
}

class RefundService {
  private defaultPolicy: RefundPolicy = {
    maxRefundAmount: 50000, // Max ₦50,000 auto-refund
    maxPartialRefundPercentage: 100,
    eligibleReasons: Object.values(RefundReason),
    autoApprovalThreshold: 5000, // Auto-approve under ₦5,000
    requiresApproval: false,
    refundWindow: 30, // 30 days
  };

  // ============================================
  // REFUND REQUEST PROCESSING
  // ============================================

  async requestRefund(request: RefundRequest): Promise<RefundResult> {
    // Get original transaction
    const transaction = await prisma.transaction.findUnique({
      where: { id: request.transactionId },
      include: { ride: true },
    });

    if (!transaction) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Transaction not found',
      };
    }

    // Check if already refunded
    if (transaction.status === TransactionStatus.refunded) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: Number(transaction.amount),
        message: 'Transaction already refunded',
      };
    }

    // Check refund window
    const transactionDate = new Date(transaction.created_at);
    const daysSinceTransaction = Math.floor(
      (Date.now() - transactionDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysSinceTransaction > this.defaultPolicy.refundWindow) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: Number(transaction.amount),
        message: `Refund window of ${this.defaultPolicy.refundWindow} days has expired`,
      };
    }

    // Calculate refund amount
    const refundAmount = request.amount || Number(transaction.amount);
    const originalAmount = Number(transaction.amount);

    // Validate refund amount
    if (refundAmount > originalAmount) {
      return {
        success: false,
        status: 'failed',
        amount: refundAmount,
        originalAmount,
        message: 'Refund amount cannot exceed original transaction amount',
      };
    }

    if (refundAmount > this.defaultPolicy.maxRefundAmount) {
      return {
        success: false,
        status: 'failed',
        amount: refundAmount,
        originalAmount,
        message: `Refund amount exceeds maximum allowed (₦${this.defaultPolicy.maxRefundAmount})`,
      };
    }

    // Check if requires approval
    if (refundAmount > this.defaultPolicy.autoApprovalThreshold) {
      return await this.createPendingRefund(transaction, refundAmount, request);
    }

    // Process refund immediately
    return await this.processRefund(transaction, refundAmount, request);
  }

  private async createPendingRefund(
    transaction: any,
    amount: number,
    request: RefundRequest
  ): Promise<RefundResult> {
    // Create refund request record for approval
    const refundRequest = await prisma.refund.create({
      data: {
        transaction_id: transaction.id,
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        amount,
        original_amount: Number(transaction.amount),
        reason: request.reason,
        notes: request.notes,
        requested_by: request.requestedBy,
        requested_by_role: request.requestedByRole,
        status: 'pending',
        provider: transaction.provider,
      },
    });

    logger.info(
      { refundId: refundRequest.id, amount, transactionId: transaction.id },
      'Refund request created - pending approval'
    );

    return {
      success: true,
      refundId: refundRequest.id,
      status: 'pending',
      amount,
      originalAmount: Number(transaction.amount),
      message: 'Refund request submitted for approval',
    };
  }

  async processRefund(
    transaction: any,
    amount: number,
    request: RefundRequest
  ): Promise<RefundResult> {
    let providerRefundId: string | undefined;

    // Process refund with payment provider
    try {
      switch (transaction.provider) {
        case PaymentProvider.stripe:
          const stripeRefund = await stripeProvider.refund({
            transactionId: transaction.provider_transaction_id,
            amount,
            reason: request.reason,
          });
          providerRefundId = stripeRefund.id;
          break;

        case PaymentProvider.paypal:
          const paypalRefund = await paypalProvider.refund({
            transactionId: transaction.provider_transaction_id,
            amount,
            reason: request.reason,
          });
          providerRefundId = paypalRefund.id;
          break;

        case PaymentProvider.flutterwave:
          const flwRefund = await flutterwaveProvider.refund({
            transactionId: transaction.provider_transaction_id,
            amount,
            reason: request.reason,
          });
          providerRefundId = flwRefund.id;
          break;

        case PaymentProvider.paystack:
          const psRefund = await paystackProvider.refund({
            transactionId: transaction.provider_transaction_id,
            amount,
            reason: request.reason,
          });
          providerRefundId = psRefund.id;
          break;

        default:
          // For cash or wallet payments, credit the wallet
          await this.creditWalletRefund(transaction.user_id, amount, transaction.id);
      }
    } catch (error: any) {
      logger.error({ error, transactionId: transaction.id }, 'Provider refund failed');

      // Create failed refund record
      await prisma.refund.create({
        data: {
          transaction_id: transaction.id,
          user_id: transaction.user_id,
          ride_id: transaction.ride_id,
          amount,
          original_amount: Number(transaction.amount),
          reason: request.reason,
          notes: request.notes,
          requested_by: request.requestedBy,
          requested_by_role: request.requestedByRole,
          status: 'failed',
          provider: transaction.provider,
          error_message: error.message,
          failed_at: new Date(),
        },
      });

      return {
        success: false,
        status: 'failed',
        amount,
        originalAmount: Number(transaction.amount),
        message: error.message || 'Refund processing failed',
      };
    }

    // Create refund record
    const refund = await prisma.refund.create({
      data: {
        transaction_id: transaction.id,
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        amount,
        original_amount: Number(transaction.amount),
        reason: request.reason,
        notes: request.notes,
        requested_by: request.requestedBy,
        requested_by_role: request.requestedByRole,
        status: 'completed',
        provider: transaction.provider,
        provider_refund_id: providerRefundId,
        processed_at: new Date(),
      },
    });

    // Update original transaction
    const isFullRefund = amount >= Number(transaction.amount);
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: isFullRefund ? TransactionStatus.refunded : TransactionStatus.captured,
        refunded_at: new Date(),
        refund_amount: { increment: amount },
      },
    });

    logger.info(
      { refundId: refund.id, amount, transactionId: transaction.id, providerRefundId },
      'Refund processed successfully'
    );

    return {
      success: true,
      refundId: refund.id,
      status: 'completed',
      amount,
      originalAmount: Number(transaction.amount),
      providerRefundId,
    };
  }

  // ============================================
  // REFUND APPROVAL
  // ============================================

  async approveRefund(
    refundId: string,
    approvedBy: string,
    notes?: string
  ): Promise<RefundResult> {
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: { transaction: true },
    });

    if (!refund) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Refund request not found',
      };
    }

    if (refund.status !== 'pending') {
      return {
        success: false,
        status: refund.status as any,
        amount: Number(refund.amount),
        originalAmount: Number(refund.original_amount),
        message: `Refund is already ${refund.status}`,
      };
    }

    // Update refund to processing
    await prisma.refund.update({
      where: { id: refundId },
      data: {
        status: 'processing',
        approved_by: approvedBy,
        approved_at: new Date(),
        admin_notes: notes,
      },
    });

    // Process the actual refund
    const result = await this.processRefund(
      refund.transaction,
      Number(refund.amount),
      {
        transactionId: refund.transaction_id,
        amount: Number(refund.amount),
        reason: refund.reason as RefundReason,
        notes: refund.notes || undefined,
        requestedBy: refund.requested_by,
        requestedByRole: refund.requested_by_role as any,
      }
    );

    // Update refund record with result
    await prisma.refund.update({
      where: { id: refundId },
      data: {
        status: result.success ? 'completed' : 'failed',
        provider_refund_id: result.providerRefundId,
        processed_at: result.success ? new Date() : undefined,
        failed_at: !result.success ? new Date() : undefined,
        error_message: !result.success ? result.message : undefined,
      },
    });

    return result;
  }

  async rejectRefund(
    refundId: string,
    rejectedBy: string,
    reason: string
  ): Promise<RefundResult> {
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
    });

    if (!refund) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Refund request not found',
      };
    }

    if (refund.status !== 'pending') {
      return {
        success: false,
        status: refund.status as any,
        amount: Number(refund.amount),
        originalAmount: Number(refund.original_amount),
        message: `Refund is already ${refund.status}`,
      };
    }

    await prisma.refund.update({
      where: { id: refundId },
      data: {
        status: 'rejected',
        rejected_by: rejectedBy,
        rejected_at: new Date(),
        rejection_reason: reason,
      },
    });

    logger.info({ refundId, rejectedBy, reason }, 'Refund rejected');

    return {
      success: true,
      refundId,
      status: 'failed',
      amount: Number(refund.amount),
      originalAmount: Number(refund.original_amount),
      message: `Refund rejected: ${reason}`,
    };
  }

  // ============================================
  // AUTOMATED REFUNDS
  // ============================================

  async processRideCancellationRefund(
    rideId: string,
    cancelledBy: 'rider' | 'driver',
    cancellationReason?: string
  ): Promise<RefundResult | null> {
    // Find the payment transaction for this ride
    const transaction = await prisma.transaction.findFirst({
      where: {
        ride_id: rideId,
        type: 'payment',
        status: TransactionStatus.captured,
      },
    });

    if (!transaction) {
      logger.info({ rideId }, 'No captured transaction found for ride cancellation refund');
      return null;
    }

    // Get ride details to determine refund amount
    const ride = await prisma.ride.findUnique({
      where: { id: rideId },
    });

    if (!ride) {
      return null;
    }

    let refundAmount = Number(transaction.amount);
    let reason = RefundReason.RIDE_CANCELLED;

    // Apply cancellation policy
    if (cancelledBy === 'rider') {
      // Check if driver was already en route
      if (ride.status === 'driver_en_route' || ride.status === 'driver_arrived') {
        // Partial refund - deduct cancellation fee
        const cancellationFee = Math.min(500, refundAmount * 0.2); // 20% or ₦500, whichever is less
        refundAmount = refundAmount - cancellationFee;
      }
    } else if (cancelledBy === 'driver') {
      // Full refund + potential credit for inconvenience
      reason = RefundReason.DRIVER_NO_SHOW;
    }

    if (refundAmount <= 0) {
      return null;
    }

    return await this.requestRefund({
      transactionId: transaction.id,
      amount: refundAmount,
      reason,
      notes: cancellationReason || `Ride cancelled by ${cancelledBy}`,
      requestedBy: 'system',
      requestedByRole: 'system',
    });
  }

  async processOverchargeRefund(
    rideId: string,
    actualAmount: number,
    chargedAmount: number
  ): Promise<RefundResult | null> {
    if (actualAmount >= chargedAmount) {
      return null; // No overcharge
    }

    const transaction = await prisma.transaction.findFirst({
      where: {
        ride_id: rideId,
        type: 'payment',
        status: TransactionStatus.captured,
      },
    });

    if (!transaction) {
      return null;
    }

    const overchargeAmount = chargedAmount - actualAmount;

    return await this.requestRefund({
      transactionId: transaction.id,
      amount: overchargeAmount,
      reason: RefundReason.RIDER_OVERCHARGED,
      notes: `Actual fare: ₦${actualAmount}, Charged: ₦${chargedAmount}`,
      requestedBy: 'system',
      requestedByRole: 'system',
    });
  }

  // ============================================
  // WALLET REFUNDS
  // ============================================

  private async creditWalletRefund(
    userId: string,
    amount: number,
    transactionId: string
  ): Promise<void> {
    let wallet = await prisma.wallet.findUnique({
      where: { user_id: userId },
    });

    if (!wallet) {
      wallet = await prisma.wallet.create({
        data: { user_id: userId, balance: 0 },
      });
    }

    const newBalance = Number(wallet.balance) + amount;

    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { balance: newBalance },
    });

    await prisma.walletLedger.create({
      data: {
        wallet_id: wallet.id,
        type: 'credit',
        amount,
        balance_after: newBalance,
        description: 'Refund credited to wallet',
        reference_type: 'refund',
        reference_id: transactionId,
      },
    });

    logger.info({ userId, amount, walletId: wallet.id }, 'Wallet refund credited');
  }

  // ============================================
  // REFUND QUERIES
  // ============================================

  async getRefundHistory(
    userId: string,
    params?: {
      limit?: number;
      offset?: number;
      status?: string;
    }
  ): Promise<{
    refunds: any[];
    total: number;
  }> {
    const where: any = { user_id: userId };
    if (params?.status) {
      where.status = params.status;
    }

    const [refunds, total] = await Promise.all([
      prisma.refund.findMany({
        where,
        orderBy: { created_at: 'desc' },
        take: params?.limit || 20,
        skip: params?.offset || 0,
        include: {
          transaction: {
            select: {
              id: true,
              amount: true,
              created_at: true,
            },
          },
        },
      }),
      prisma.refund.count({ where }),
    ]);

    return {
      refunds: refunds.map((r: any) => ({
        id: r.id,
        transactionId: r.transaction_id,
        amount: Number(r.amount),
        originalAmount: Number(r.original_amount),
        reason: r.reason,
        status: r.status,
        createdAt: r.created_at,
        processedAt: r.processed_at,
      })),
      total,
    };
  }

  async getPendingRefunds(
    params?: {
      limit?: number;
      offset?: number;
    }
  ): Promise<{
    refunds: any[];
    total: number;
  }> {
    const [refunds, total] = await Promise.all([
      prisma.refund.findMany({
        where: { status: 'pending' },
        orderBy: { created_at: 'asc' },
        take: params?.limit || 50,
        skip: params?.offset || 0,
        include: {
          transaction: true,
          ride: {
            select: {
              id: true,
              pickup_address: true,
              dropoff_address: true,
            },
          },
        },
      }),
      prisma.refund.count({ where: { status: 'pending' } }),
    ]);

    return { refunds, total };
  }

  async getRefundStats(
    startDate?: Date,
    endDate?: Date
  ): Promise<{
    totalRefunds: number;
    totalAmount: number;
    byReason: Record<string, { count: number; amount: number }>;
    byStatus: Record<string, number>;
    averageRefundAmount: number;
  }> {
    const where: any = {};
    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = startDate;
      if (endDate) where.created_at.lte = endDate;
    }

    const refunds = await prisma.refund.findMany({
      where,
      select: {
        amount: true,
        reason: true,
        status: true,
      },
    });

    const byReason: Record<string, { count: number; amount: number }> = {};
    const byStatus: Record<string, number> = {};
    let totalAmount = 0;

    for (const refund of refunds) {
      const amount = Number(refund.amount);
      totalAmount += amount;

      // By reason
      if (!byReason[refund.reason]) {
        byReason[refund.reason] = { count: 0, amount: 0 };
      }
      byReason[refund.reason].count++;
      byReason[refund.reason].amount += amount;

      // By status
      byStatus[refund.status] = (byStatus[refund.status] || 0) + 1;
    }

    return {
      totalRefunds: refunds.length,
      totalAmount,
      byReason,
      byStatus,
      averageRefundAmount: refunds.length > 0 ? totalAmount / refunds.length : 0,
    };
  }
}

export const refundService = new RefundService();
