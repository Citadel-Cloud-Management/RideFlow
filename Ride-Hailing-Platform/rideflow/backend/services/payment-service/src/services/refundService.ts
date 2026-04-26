import { prisma } from '../database/index';
import { logger } from '../config/logger';
import { providerManager } from '../providers';
import {
  PaymentProvider,
  TransactionStatus,
  TransactionType,
  Currency,
  CreateRefundParams,
  RefundResult as ProviderRefundResult,
} from '../types';
import * as crypto from 'crypto';

// ===========================================
// TYPES AND INTERFACES
// ===========================================

export interface RefundRequest {
  transactionId: string;
  amount?: number; // Optional for partial refunds
  reason: RefundReason;
  notes?: string;
  requestedBy: string; // User ID of person requesting refund
  requestedByRole: 'rider' | 'driver' | 'admin' | 'system';
  idempotencyKey?: string; // Optional idempotency key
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
  taxRefundAmount?: number;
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

// Transaction type inferred from Prisma queries
type TransactionRecord = {
  id: string;
  user_id: string;
  ride_id: string | null;
  subscription_id: string | null;
  type: TransactionType;
  status: TransactionStatus;
  amount: number | { toNumber(): number };
  currency: Currency;
  tax_amount: number | { toNumber(): number } | null;
  tax_rate: number | { toNumber(): number } | null;
  tax_region: string | null;
  platform_fee: number | { toNumber(): number } | null;
  processing_fee: number | { toNumber(): number } | null;
  net_amount: number | { toNumber(): number } | null;
  payment_method_id: string | null;
  provider: PaymentProvider | null;
  provider_transaction_id: string | null;
  provider_charge_id: string | null;
  provider_response: unknown;
  original_transaction_id: string | null;
  refund_reason: string | null;
  iap_product_id: string | null;
  iap_receipt: string | null;
  iap_original_transaction_id: string | null;
  idempotency_key: string | null;
  metadata: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  performed_by: string | null;
  ip_address: string | null;
  user_agent: string | null;
  session_id: string | null;
  authorized_at: Date | null;
  captured_at: Date | null;
  failed_at: Date | null;
  refunded_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type TransactionWithPaymentMethod = TransactionRecord & {
  payment_method?: {
    id: string;
    provider: PaymentProvider;
    provider_customer_id: string | null;
  } | null;
};

// Tax calculation result interface
interface TaxReversalResult {
  taxAmount: number;
  taxRate: number;
  taxRegion: string | null;
}

// Helper to convert Decimal to number
function toNumber(value: number | { toNumber(): number } | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  return value.toNumber();
}

// ===========================================
// TAX SERVICE (Internal)
// ===========================================

class TaxService {
  /**
   * Calculate tax reversal for a refund
   * When refunding, we need to also reverse the tax portion
   */
  calculateTaxReversal(
    originalTransaction: TransactionRecord,
    refundAmount: number
  ): TaxReversalResult {
    const originalAmount = toNumber(originalTransaction.amount);
    const originalTaxAmount = toNumber(originalTransaction.tax_amount);
    const originalTaxRate = toNumber(originalTransaction.tax_rate);

    // If no tax was applied to original transaction, no tax to reverse
    if (originalTaxAmount === 0) {
      return {
        taxAmount: 0,
        taxRate: 0,
        taxRegion: originalTransaction.tax_region,
      };
    }

    // Calculate proportional tax refund
    // For partial refunds, tax is reversed proportionally
    const refundPercentage = refundAmount / originalAmount;
    const taxRefundAmount = Math.round(originalTaxAmount * refundPercentage * 100) / 100;

    logger.info(
      {
        originalAmount,
        originalTaxAmount,
        refundAmount,
        refundPercentage,
        taxRefundAmount,
        taxRate: originalTaxRate,
        taxRegion: originalTransaction.tax_region,
      },
      'Calculated tax reversal for refund'
    );

    return {
      taxAmount: taxRefundAmount,
      taxRate: originalTaxRate,
      taxRegion: originalTransaction.tax_region,
    };
  }

  /**
   * Record tax reversal for audit purposes
   */
  async recordTaxReversal(params: {
    refundTransactionId: string;
    originalTransactionId: string;
    taxAmount: number;
    taxRate: number;
    taxRegion: string | null;
    userId: string;
  }): Promise<void> {
    logger.info(
      {
        refundTransactionId: params.refundTransactionId,
        originalTransactionId: params.originalTransactionId,
        taxAmount: params.taxAmount,
        taxRate: params.taxRate,
        taxRegion: params.taxRegion,
      },
      'Recording tax reversal for audit'
    );

    // The tax reversal is stored in the refund transaction's tax fields
    // This provides a complete audit trail for tax reporting
  }
}

const taxService = new TaxService();

// ===========================================
// REFUND SERVICE CLASS
// ===========================================

class RefundService {
  private defaultPolicy: RefundPolicy = {
    maxRefundAmount: 50000, // Max 50,000 auto-refund (currency units)
    maxPartialRefundPercentage: 100,
    eligibleReasons: Object.values(RefundReason),
    autoApprovalThreshold: 5000, // Auto-approve under 5,000
    requiresApproval: false,
    refundWindow: 30, // 30 days
  };

  // ===========================================
  // IDEMPOTENCY HELPERS
  // ===========================================

  /**
   * Generate a hash of the request parameters for idempotency validation
   */
  private generateRequestHash(request: RefundRequest): string {
    const hashData = {
      transactionId: request.transactionId,
      amount: request.amount,
      reason: request.reason,
    };
    return crypto.createHash('sha256').update(JSON.stringify(hashData)).digest('hex');
  }

  /**
   * Check for existing idempotent request
   */
  private async checkIdempotency(
    idempotencyKey: string,
    requestHash: string
  ): Promise<{ exists: boolean; response?: RefundResult }> {
    const existingRecord = await prisma.idempotencyRecord.findUnique({
      where: { idempotency_key: idempotencyKey },
    });

    if (!existingRecord) {
      return { exists: false };
    }

    // Validate request hash matches
    if (existingRecord.request_hash !== requestHash) {
      logger.warn(
        { idempotencyKey, storedHash: existingRecord.request_hash, newHash: requestHash },
        'Idempotency key reused with different request parameters'
      );
      throw new Error('Idempotency key already used with different request parameters');
    }

    // Check if expired
    if (existingRecord.expires_at < new Date()) {
      logger.info({ idempotencyKey }, 'Idempotency record expired, allowing new request');
      await prisma.idempotencyRecord.delete({ where: { id: existingRecord.id } });
      return { exists: false };
    }

    // Return cached response if completed
    if (existingRecord.status === 'completed' && existingRecord.response) {
      logger.info({ idempotencyKey }, 'Returning cached idempotent response');
      return {
        exists: true,
        response: existingRecord.response as unknown as RefundResult,
      };
    }

    // If still processing, indicate that
    if (existingRecord.status === 'processing') {
      return {
        exists: true,
        response: {
          success: false,
          status: 'processing',
          amount: 0,
          originalAmount: 0,
          message: 'Refund is already being processed',
        },
      };
    }

    return { exists: false };
  }

  /**
   * Create idempotency record before processing
   */
  private async createIdempotencyRecord(
    idempotencyKey: string,
    requestHash: string,
    userId: string
  ): Promise<void> {
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiry

    await prisma.idempotencyRecord.create({
      data: {
        idempotency_key: idempotencyKey,
        user_id: userId,
        operation: 'refundPayment',
        request_hash: requestHash,
        status: 'processing',
        expires_at: expiresAt,
      },
    });
  }

  /**
   * Update idempotency record with result
   */
  private async updateIdempotencyRecord(
    idempotencyKey: string,
    result: RefundResult
  ): Promise<void> {
    await prisma.idempotencyRecord.update({
      where: { idempotency_key: idempotencyKey },
      data: {
        status: result.success ? 'completed' : 'failed',
        response: result as object,
        error_code: result.success ? undefined : 'REFUND_FAILED',
        error_message: result.success ? undefined : result.message,
      },
    });
  }

  // ===========================================
  // REFUND REQUEST PROCESSING
  // ===========================================

  async requestRefund(request: RefundRequest): Promise<RefundResult> {
    const requestHash = this.generateRequestHash(request);
    const idempotencyKey = request.idempotencyKey || `refund-${request.transactionId}-${Date.now()}`;

    // Check idempotency first
    try {
      const idempotencyCheck = await this.checkIdempotency(idempotencyKey, requestHash);
      if (idempotencyCheck.exists && idempotencyCheck.response) {
        return idempotencyCheck.response;
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: errorMessage,
      };
    }

    // Get original transaction
    const transaction = await prisma.transaction.findUnique({
      where: { id: request.transactionId },
      include: {
        payment_method: {
          select: {
            id: true,
            provider: true,
            provider_customer_id: true,
          },
        },
      },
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

    // Check if already fully refunded
    if (transaction.status === TransactionStatus.refunded) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: toNumber(transaction.amount),
        message: 'Transaction already fully refunded',
      };
    }

    // Calculate already refunded amount by checking existing refund transactions
    const existingRefunds = await prisma.transaction.aggregate({
      where: {
        original_transaction_id: transaction.id,
        type: TransactionType.refund,
        status: TransactionStatus.captured,
      },
      _sum: {
        amount: true,
      },
    });

    const alreadyRefunded = existingRefunds._sum.amount
      ? toNumber(existingRefunds._sum.amount)
      : 0;
    const availableForRefund = toNumber(transaction.amount) - alreadyRefunded;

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
        originalAmount: toNumber(transaction.amount),
        message: `Refund window of ${this.defaultPolicy.refundWindow} days has expired`,
      };
    }

    // Calculate refund amount
    const refundAmount = request.amount || availableForRefund;
    const originalAmount = toNumber(transaction.amount);

    // Validate refund amount
    if (refundAmount > availableForRefund) {
      return {
        success: false,
        status: 'failed',
        amount: refundAmount,
        originalAmount,
        message: `Refund amount exceeds available balance. Already refunded: ${alreadyRefunded}, Available: ${availableForRefund}`,
      };
    }

    if (refundAmount > this.defaultPolicy.maxRefundAmount) {
      return {
        success: false,
        status: 'failed',
        amount: refundAmount,
        originalAmount,
        message: `Refund amount exceeds maximum allowed (${this.defaultPolicy.maxRefundAmount})`,
      };
    }

    // Create idempotency record before processing
    try {
      await this.createIdempotencyRecord(idempotencyKey, requestHash, transaction.user_id);
    } catch (error) {
      // Unique constraint violation means another request is processing
      logger.warn({ idempotencyKey }, 'Duplicate idempotency key detected');
      return {
        success: false,
        status: 'processing',
        amount: refundAmount,
        originalAmount,
        message: 'Refund request is already being processed',
      };
    }

    // Check if requires approval
    if (refundAmount > this.defaultPolicy.autoApprovalThreshold) {
      const result = await this.createPendingRefund(
        transaction as unknown as TransactionWithPaymentMethod,
        refundAmount,
        request
      );
      await this.updateIdempotencyRecord(idempotencyKey, result);
      return result;
    }

    // Process refund immediately
    const result = await this.processRefund(
      transaction as unknown as TransactionWithPaymentMethod,
      refundAmount,
      request
    );
    await this.updateIdempotencyRecord(idempotencyKey, result);
    return result;
  }

  private async createPendingRefund(
    transaction: TransactionWithPaymentMethod,
    amount: number,
    request: RefundRequest
  ): Promise<RefundResult> {
    // Calculate tax reversal
    const taxReversal = taxService.calculateTaxReversal(transaction, amount);

    // Create pending refund transaction
    const refundTransaction = await prisma.transaction.create({
      data: {
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        type: TransactionType.refund,
        status: TransactionStatus.pending,
        amount: amount,
        currency: transaction.currency,
        tax_amount: taxReversal.taxAmount,
        tax_rate: taxReversal.taxRate,
        tax_region: taxReversal.taxRegion,
        original_transaction_id: transaction.id,
        refund_reason: request.reason,
        provider: transaction.provider,
        payment_method_id: transaction.payment_method_id,
        performed_by: request.requestedBy,
        metadata: {
          notes: request.notes,
          requestedByRole: request.requestedByRole,
          pendingApproval: true,
        },
      },
    });

    logger.info(
      {
        refundId: refundTransaction.id,
        amount,
        transactionId: transaction.id,
        taxRefundAmount: taxReversal.taxAmount,
      },
      'Refund request created - pending approval'
    );

    return {
      success: true,
      refundId: refundTransaction.id,
      status: 'pending',
      amount,
      originalAmount: toNumber(transaction.amount),
      taxRefundAmount: taxReversal.taxAmount,
      message: 'Refund request submitted for approval',
    };
  }

  async processRefund(
    transaction: TransactionWithPaymentMethod,
    amount: number,
    request: RefundRequest
  ): Promise<RefundResult> {
    let providerRefundId: string | undefined;

    // Calculate tax reversal
    const taxReversal = taxService.calculateTaxReversal(transaction, amount);
    const totalRefundAmount = amount + taxReversal.taxAmount;

    // Process refund with payment provider if provider transaction exists
    if (transaction.provider && transaction.provider_charge_id) {
      try {
        const provider = providerManager.getProvider(transaction.provider);

        const refundParams: CreateRefundParams = {
          transactionId: transaction.id,
          providerChargeId: transaction.provider_charge_id,
          amount: totalRefundAmount,
          reason: request.reason,
          metadata: {
            originalTransactionId: transaction.id,
            taxRefundAmount: String(taxReversal.taxAmount),
          },
        };

        const providerRefund = await provider.createRefund(refundParams);
        providerRefundId = providerRefund.providerRefundId;

        if (providerRefund.status === 'failed') {
          logger.error(
            { transactionId: transaction.id, provider: transaction.provider },
            'Provider refund failed'
          );
          return await this.createFailedRefundRecord(transaction, amount, request, 'Provider refund failed');
        }
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error({ error: errorMessage, transactionId: transaction.id }, 'Provider refund failed');
        return await this.createFailedRefundRecord(transaction, amount, request, errorMessage);
      }
    } else {
      // For wallet or cash payments, credit the wallet
      await this.creditWalletRefund(transaction.user_id, totalRefundAmount, transaction.id);
    }

    // Create refund transaction record
    const refundTransaction = await prisma.transaction.create({
      data: {
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        type: TransactionType.refund,
        status: TransactionStatus.captured,
        amount: amount,
        currency: transaction.currency,
        tax_amount: taxReversal.taxAmount,
        tax_rate: taxReversal.taxRate,
        tax_region: taxReversal.taxRegion,
        net_amount: totalRefundAmount,
        original_transaction_id: transaction.id,
        refund_reason: request.reason,
        provider: transaction.provider,
        provider_charge_id: providerRefundId,
        payment_method_id: transaction.payment_method_id,
        performed_by: request.requestedBy,
        captured_at: new Date(),
        refunded_at: new Date(),
        metadata: {
          notes: request.notes,
          requestedByRole: request.requestedByRole,
          providerRefundId,
        },
      },
    });

    // Record tax reversal for audit
    await taxService.recordTaxReversal({
      refundTransactionId: refundTransaction.id,
      originalTransactionId: transaction.id,
      taxAmount: taxReversal.taxAmount,
      taxRate: taxReversal.taxRate,
      taxRegion: taxReversal.taxRegion,
      userId: transaction.user_id,
    });

    // Update original transaction status
    const totalRefundedNow = await this.calculateTotalRefunded(transaction.id);
    const isFullRefund = totalRefundedNow >= toNumber(transaction.amount);

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: isFullRefund
          ? TransactionStatus.refunded
          : TransactionStatus.partially_refunded,
        refunded_at: new Date(),
      },
    });

    logger.info(
      {
        refundId: refundTransaction.id,
        amount,
        taxRefundAmount: taxReversal.taxAmount,
        transactionId: transaction.id,
        providerRefundId,
        isFullRefund,
      },
      'Refund processed successfully'
    );

    return {
      success: true,
      refundId: refundTransaction.id,
      status: 'completed',
      amount,
      originalAmount: toNumber(transaction.amount),
      taxRefundAmount: taxReversal.taxAmount,
      providerRefundId,
    };
  }

  private async createFailedRefundRecord(
    transaction: TransactionWithPaymentMethod,
    amount: number,
    request: RefundRequest,
    errorMessage: string
  ): Promise<RefundResult> {
    await prisma.transaction.create({
      data: {
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        type: TransactionType.refund,
        status: TransactionStatus.failed,
        amount: amount,
        currency: transaction.currency,
        original_transaction_id: transaction.id,
        refund_reason: request.reason,
        provider: transaction.provider,
        payment_method_id: transaction.payment_method_id,
        performed_by: request.requestedBy,
        error_message: errorMessage,
        failed_at: new Date(),
        metadata: {
          notes: request.notes,
          requestedByRole: request.requestedByRole,
        },
      },
    });

    return {
      success: false,
      status: 'failed',
      amount,
      originalAmount: toNumber(transaction.amount),
      message: errorMessage,
    };
  }

  private async calculateTotalRefunded(transactionId: string): Promise<number> {
    const result = await prisma.transaction.aggregate({
      where: {
        original_transaction_id: transactionId,
        type: TransactionType.refund,
        status: TransactionStatus.captured,
      },
      _sum: {
        amount: true,
      },
    });
    return result._sum.amount ? toNumber(result._sum.amount) : 0;
  }

  // ===========================================
  // REFUND APPROVAL
  // ===========================================

  async approveRefund(
    refundId: string,
    approvedBy: string,
    notes?: string
  ): Promise<RefundResult> {
    const pendingRefund = await prisma.transaction.findUnique({
      where: { id: refundId },
    });

    if (!pendingRefund) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Refund request not found',
      };
    }

    if (pendingRefund.type !== TransactionType.refund) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Transaction is not a refund request',
      };
    }

    if (pendingRefund.status !== TransactionStatus.pending) {
      return {
        success: false,
        status: pendingRefund.status as 'completed' | 'failed' | 'pending' | 'processing',
        amount: toNumber(pendingRefund.amount),
        originalAmount: 0,
        message: `Refund is already ${pendingRefund.status}`,
      };
    }

    // Get original transaction
    if (!pendingRefund.original_transaction_id) {
      return {
        success: false,
        status: 'failed',
        amount: toNumber(pendingRefund.amount),
        originalAmount: 0,
        message: 'Original transaction reference not found',
      };
    }

    const originalTransaction = await prisma.transaction.findUnique({
      where: { id: pendingRefund.original_transaction_id },
      include: {
        payment_method: {
          select: {
            id: true,
            provider: true,
            provider_customer_id: true,
          },
        },
      },
    });

    if (!originalTransaction) {
      return {
        success: false,
        status: 'failed',
        amount: toNumber(pendingRefund.amount),
        originalAmount: 0,
        message: 'Original transaction not found',
      };
    }

    // Update to processing
    await prisma.transaction.update({
      where: { id: refundId },
      data: {
        status: TransactionStatus.requires_action,
        metadata: {
          ...(pendingRefund.metadata as object || {}),
          approvedBy,
          approvalNotes: notes,
          approvedAt: new Date().toISOString(),
        },
      },
    });

    // Extract request info from pending refund
    const metadata = pendingRefund.metadata as { notes?: string; requestedByRole?: string } | null;

    // Process the actual refund
    const result = await this.processRefund(
      originalTransaction as unknown as TransactionWithPaymentMethod,
      toNumber(pendingRefund.amount),
      {
        transactionId: originalTransaction.id,
        amount: toNumber(pendingRefund.amount),
        reason: pendingRefund.refund_reason as RefundReason,
        notes: metadata?.notes,
        requestedBy: pendingRefund.performed_by || 'system',
        requestedByRole: (metadata?.requestedByRole as 'rider' | 'driver' | 'admin' | 'system') || 'system',
      }
    );

    // Update the pending refund record with final status
    await prisma.transaction.update({
      where: { id: refundId },
      data: {
        status: result.success ? TransactionStatus.captured : TransactionStatus.failed,
        provider_charge_id: result.providerRefundId,
        captured_at: result.success ? new Date() : undefined,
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
    const pendingRefund = await prisma.transaction.findUnique({
      where: { id: refundId },
    });

    if (!pendingRefund) {
      return {
        success: false,
        status: 'failed',
        amount: 0,
        originalAmount: 0,
        message: 'Refund request not found',
      };
    }

    if (pendingRefund.status !== TransactionStatus.pending) {
      return {
        success: false,
        status: pendingRefund.status as 'completed' | 'failed' | 'pending' | 'processing',
        amount: toNumber(pendingRefund.amount),
        originalAmount: 0,
        message: `Refund is already ${pendingRefund.status}`,
      };
    }

    await prisma.transaction.update({
      where: { id: refundId },
      data: {
        status: TransactionStatus.cancelled,
        error_message: `Rejected: ${reason}`,
        failed_at: new Date(),
        metadata: {
          ...(pendingRefund.metadata as object || {}),
          rejectedBy,
          rejectionReason: reason,
          rejectedAt: new Date().toISOString(),
        },
      },
    });

    logger.info({ refundId, rejectedBy, reason }, 'Refund rejected');

    return {
      success: true,
      refundId,
      status: 'failed',
      amount: toNumber(pendingRefund.amount),
      originalAmount: 0,
      message: `Refund rejected: ${reason}`,
    };
  }

  // ===========================================
  // AUTOMATED REFUNDS
  // ===========================================

  async processRideCancellationRefund(
    rideId: string,
    cancelledBy: 'rider' | 'driver',
    cancellationReason?: string
  ): Promise<RefundResult | null> {
    // Find the payment transaction for this ride
    const transaction = await prisma.transaction.findFirst({
      where: {
        ride_id: rideId,
        type: TransactionType.payment,
        status: TransactionStatus.captured,
      },
      include: {
        payment_method: {
          select: {
            id: true,
            provider: true,
            provider_customer_id: true,
          },
        },
      },
    });

    if (!transaction) {
      logger.info({ rideId }, 'No captured transaction found for ride cancellation refund');
      return null;
    }

    let refundAmount = toNumber(transaction.amount);
    let reason = RefundReason.RIDE_CANCELLED;

    // Apply cancellation policy
    if (cancelledBy === 'rider') {
      // Check metadata for ride status (would need to be passed or fetched)
      // For now, apply a standard cancellation fee
      const cancellationFee = Math.min(500, refundAmount * 0.2); // 20% or 500, whichever is less
      refundAmount = refundAmount - cancellationFee;
    } else if (cancelledBy === 'driver') {
      // Full refund for driver cancellation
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
      idempotencyKey: `ride-cancel-refund-${rideId}-${Date.now()}`,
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
        type: TransactionType.payment,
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
      notes: `Actual fare: ${actualAmount}, Charged: ${chargedAmount}`,
      requestedBy: 'system',
      requestedByRole: 'system',
      idempotencyKey: `overcharge-refund-${rideId}-${Date.now()}`,
    });
  }

  // ===========================================
  // WALLET REFUNDS
  // ===========================================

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

    const newBalance = toNumber(wallet.balance) + amount;

    await prisma.$transaction([
      prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: newBalance },
      }),
      prisma.walletLedger.create({
        data: {
          wallet_id: wallet.id,
          type: 'credit',
          amount,
          balance_after: newBalance,
          description: 'Refund credited to wallet',
          reference_type: 'refund',
          reference_id: transactionId,
        },
      }),
    ]);

    logger.info({ userId, amount, walletId: wallet.id }, 'Wallet refund credited');
  }

  // ===========================================
  // REFUND QUERIES
  // ===========================================

  async getRefundHistory(
    userId: string,
    params?: {
      limit?: number;
      offset?: number;
      status?: TransactionStatus;
    }
  ): Promise<{
    refunds: Array<{
      id: string;
      originalTransactionId: string | null;
      amount: number;
      taxRefundAmount: number;
      reason: string | null;
      status: TransactionStatus;
      createdAt: Date;
      processedAt: Date | null;
    }>;
    total: number;
  }> {
    const where: {
      user_id: string;
      type: TransactionType;
      status?: TransactionStatus;
    } = {
      user_id: userId,
      type: TransactionType.refund,
    };

    if (params?.status) {
      where.status = params.status;
    }

    const [refunds, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { created_at: 'desc' },
        take: params?.limit || 20,
        skip: params?.offset || 0,
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      refunds: refunds.map((r: typeof refunds[0]) => ({
        id: r.id,
        originalTransactionId: r.original_transaction_id,
        amount: toNumber(r.amount),
        taxRefundAmount: toNumber(r.tax_amount),
        reason: r.refund_reason,
        status: r.status,
        createdAt: r.created_at,
        processedAt: r.captured_at,
      })),
      total,
    };
  }

  async getPendingRefunds(params?: {
    limit?: number;
    offset?: number;
  }): Promise<{
    refunds: Array<{
      id: string;
      userId: string;
      rideId: string | null;
      originalTransactionId: string | null;
      amount: number;
      reason: string | null;
      createdAt: Date;
      metadata: unknown;
    }>;
    total: number;
  }> {
    const where = {
      type: TransactionType.refund,
      status: TransactionStatus.pending,
    };

    const [refunds, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { created_at: 'asc' },
        take: params?.limit || 50,
        skip: params?.offset || 0,
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      refunds: refunds.map((r: typeof refunds[0]) => ({
        id: r.id,
        userId: r.user_id,
        rideId: r.ride_id,
        originalTransactionId: r.original_transaction_id,
        amount: toNumber(r.amount),
        reason: r.refund_reason,
        createdAt: r.created_at,
        metadata: r.metadata,
      })),
      total,
    };
  }

  async getRefundStats(
    startDate?: Date,
    endDate?: Date
  ): Promise<{
    totalRefunds: number;
    totalAmount: number;
    totalTaxRefunded: number;
    byReason: Record<string, { count: number; amount: number }>;
    byStatus: Record<string, number>;
    averageRefundAmount: number;
  }> {
    const where: {
      type: TransactionType;
      created_at?: { gte?: Date; lte?: Date };
    } = {
      type: TransactionType.refund,
    };

    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = startDate;
      if (endDate) where.created_at.lte = endDate;
    }

    const refunds = await prisma.transaction.findMany({
      where,
      select: {
        amount: true,
        tax_amount: true,
        refund_reason: true,
        status: true,
      },
    });

    const byReason: Record<string, { count: number; amount: number }> = {};
    const byStatus: Record<string, number> = {};
    let totalAmount = 0;
    let totalTaxRefunded = 0;

    for (const refund of refunds) {
      const amount = toNumber(refund.amount);
      const taxAmount = toNumber(refund.tax_amount);
      totalAmount += amount;
      totalTaxRefunded += taxAmount;

      // By reason
      const reason = refund.refund_reason || 'unknown';
      if (!byReason[reason]) {
        byReason[reason] = { count: 0, amount: 0 };
      }
      byReason[reason].count++;
      byReason[reason].amount += amount;

      // By status
      byStatus[refund.status] = (byStatus[refund.status] || 0) + 1;
    }

    return {
      totalRefunds: refunds.length,
      totalAmount,
      totalTaxRefunded,
      byReason,
      byStatus,
      averageRefundAmount: refunds.length > 0 ? totalAmount / refunds.length : 0,
    };
  }

  /**
   * Get refund by ID with full details
   */
  async getRefundById(refundId: string): Promise<{
    refund: {
      id: string;
      userId: string;
      rideId: string | null;
      originalTransactionId: string | null;
      amount: number;
      taxRefundAmount: number;
      reason: string | null;
      status: TransactionStatus;
      provider: PaymentProvider | null;
      providerRefundId: string | null;
      createdAt: Date;
      processedAt: Date | null;
      metadata: unknown;
    } | null;
  }> {
    const refund = await prisma.transaction.findUnique({
      where: { id: refundId },
    });

    if (!refund || refund.type !== TransactionType.refund) {
      return { refund: null };
    }

    return {
      refund: {
        id: refund.id,
        userId: refund.user_id,
        rideId: refund.ride_id,
        originalTransactionId: refund.original_transaction_id,
        amount: toNumber(refund.amount),
        taxRefundAmount: toNumber(refund.tax_amount),
        reason: refund.refund_reason,
        status: refund.status,
        provider: refund.provider,
        providerRefundId: refund.provider_charge_id,
        createdAt: refund.created_at,
        processedAt: refund.captured_at,
        metadata: refund.metadata,
      },
    };
  }
}

export const refundService = new RefundService();
