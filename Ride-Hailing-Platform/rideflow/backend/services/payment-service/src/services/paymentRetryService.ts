/**
 * Payment Retry Service
 *
 * Handles automatic retry logic for failed payments to prevent revenue leakage.
 * Implements exponential backoff and smart retry strategies based on failure reasons.
 */

import { prisma } from '../database/index';
import { logger } from '../config/logger';
import { providerManager } from '../providers';
import { PaymentProvider, TransactionStatus, Currency } from '../types';
import { paymentCrypto } from '../utils/encryption';

// ===========================================
// RETRY CONFIGURATION
// ===========================================

interface RetryConfig {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  retryableErrorCodes: string[];
  nonRetryableErrorCodes: string[];
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelayMs: 5 * 60 * 1000, // 5 minutes
  maxDelayMs: 24 * 60 * 60 * 1000, // 24 hours
  backoffMultiplier: 2,
  retryableErrorCodes: [
    'insufficient_funds',
    'processing_error',
    'gateway_timeout',
    'network_error',
    'temporarily_unavailable',
    'rate_limit_exceeded',
    'card_declined_temporarily',
  ],
  nonRetryableErrorCodes: [
    'card_expired',
    'card_stolen',
    'card_lost',
    'invalid_card',
    'fraud_detected',
    'account_closed',
    'do_not_honor',
    'invalid_account',
  ],
};

// ===========================================
// RETRY RESULT TYPES
// ===========================================

interface RetryResult {
  success: boolean;
  transactionId: string;
  retryCount: number;
  nextRetryAt?: Date;
  status: 'completed' | 'scheduled' | 'max_retries_exceeded' | 'non_retryable' | 'failed';
  message?: string;
  providerTransactionId?: string;
}

interface FailedPaymentRecord {
  id: string;
  transactionId: string;
  userId: string;
  rideId: string | null;
  amount: number;
  currency: string;
  provider: PaymentProvider | null;
  paymentMethodId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date | null;
  lastRetryAt: Date | null;
  status: 'pending' | 'retrying' | 'completed' | 'exhausted' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

// ===========================================
// PAYMENT RETRY SERVICE
// ===========================================

class PaymentRetryService {
  private config: RetryConfig;

  constructor(config: Partial<RetryConfig> = {}) {
    this.config = { ...DEFAULT_RETRY_CONFIG, ...config };
  }

  /**
   * Queue a failed payment for retry
   */
  async queueForRetry(
    transactionId: string,
    errorCode?: string,
    errorMessage?: string
  ): Promise<RetryResult> {
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { payment_method: true },
    });

    if (!transaction) {
      return {
        success: false,
        transactionId,
        retryCount: 0,
        status: 'failed',
        message: 'Transaction not found',
      };
    }

    // Check if error is non-retryable
    if (errorCode && this.config.nonRetryableErrorCodes.includes(errorCode)) {
      logger.warn(
        { transactionId, errorCode },
        'Payment error is non-retryable - not queueing for retry'
      );

      await this.markTransactionNonRetryable(transactionId, errorCode, errorMessage);

      return {
        success: false,
        transactionId,
        retryCount: 0,
        status: 'non_retryable',
        message: `Error code ${errorCode} is not retryable`,
      };
    }

    // Check if already queued
    const existingRetry = await prisma.failedPaymentRetry.findFirst({
      where: {
        transaction_id: transactionId,
        status: { in: ['pending', 'retrying'] },
      },
    });

    if (existingRetry) {
      logger.info(
        { transactionId, existingRetryId: existingRetry.id },
        'Payment already queued for retry'
      );

      return {
        success: true,
        transactionId,
        retryCount: existingRetry.retry_count,
        nextRetryAt: existingRetry.next_retry_at || undefined,
        status: 'scheduled',
        message: 'Payment already scheduled for retry',
      };
    }

    // Calculate first retry time
    const nextRetryAt = new Date(Date.now() + this.config.initialDelayMs);

    // Create retry record
    const retryRecord = await prisma.failedPaymentRetry.create({
      data: {
        transaction_id: transactionId,
        user_id: transaction.user_id,
        ride_id: transaction.ride_id,
        amount: transaction.amount,
        currency: transaction.currency,
        provider: transaction.provider,
        payment_method_id: transaction.payment_method_id,
        error_code: errorCode,
        error_message: errorMessage,
        retry_count: 0,
        max_retries: this.config.maxRetries,
        next_retry_at: nextRetryAt,
        status: 'pending',
      },
    });

    logger.info(
      {
        transactionId,
        retryId: retryRecord.id,
        nextRetryAt,
        errorCode,
      },
      'Payment queued for retry'
    );

    return {
      success: true,
      transactionId,
      retryCount: 0,
      nextRetryAt,
      status: 'scheduled',
      message: `Retry scheduled for ${nextRetryAt.toISOString()}`,
    };
  }

  /**
   * Process a single retry attempt
   */
  async processRetry(retryId: string): Promise<RetryResult> {
    const retryRecord = await prisma.failedPaymentRetry.findUnique({
      where: { id: retryId },
      include: {
        transaction: {
          include: { payment_method: true },
        },
      },
    });

    if (!retryRecord) {
      return {
        success: false,
        transactionId: '',
        retryCount: 0,
        status: 'failed',
        message: 'Retry record not found',
      };
    }

    if (retryRecord.status === 'completed') {
      return {
        success: true,
        transactionId: retryRecord.transaction_id,
        retryCount: retryRecord.retry_count,
        status: 'completed',
        message: 'Payment already completed',
      };
    }

    if (retryRecord.status === 'exhausted' || retryRecord.status === 'cancelled') {
      return {
        success: false,
        transactionId: retryRecord.transaction_id,
        retryCount: retryRecord.retry_count,
        status: 'max_retries_exceeded',
        message: `Retry status: ${retryRecord.status}`,
      };
    }

    const transaction = retryRecord.transaction;
    if (!transaction || !transaction.payment_method) {
      await this.markRetryFailed(retryId, 'Payment method not found');
      return {
        success: false,
        transactionId: retryRecord.transaction_id,
        retryCount: retryRecord.retry_count,
        status: 'failed',
        message: 'Payment method not found',
      };
    }

    // Update status to retrying
    await prisma.failedPaymentRetry.update({
      where: { id: retryId },
      data: {
        status: 'retrying',
        last_retry_at: new Date(),
        retry_count: { increment: 1 },
      },
    });

    // Attempt the payment
    try {
      // Decrypt token
      let decryptedToken: string;
      try {
        decryptedToken = paymentCrypto.decrypt(transaction.payment_method.provider_token);
      } catch (error) {
        throw new Error('Failed to decrypt payment method token');
      }

      const provider = providerManager.getProvider(transaction.payment_method.provider);

      // Create new payment intent
      const result = await provider.createPaymentIntent({
        userId: transaction.user_id,
        amount: Number(retryRecord.amount),
        currency: retryRecord.currency as Currency,
        paymentMethodId: decryptedToken,
        customerId: transaction.payment_method.provider_customer_id || undefined,
        description: `Retry payment for ride: ${transaction.ride_id}`,
        captureMethod: 'automatic',
        metadata: {
          originalTransactionId: transaction.id,
          retryId: retryId,
          retryCount: retryRecord.retry_count + 1,
        },
        idempotencyKey: `retry-${retryId}-${retryRecord.retry_count + 1}`,
      });

      // Check if successful
      if (result.status === TransactionStatus.captured || (result.status as string) === 'completed') {
        // Update original transaction
        await prisma.transaction.update({
          where: { id: transaction.id },
          data: {
            status: TransactionStatus.captured,
            provider_transaction_id: result.providerPaymentIntentId,
            captured_at: new Date(),
            error_code: null,
            error_message: null,
          },
        });

        // Mark retry as completed
        await prisma.failedPaymentRetry.update({
          where: { id: retryId },
          data: {
            status: 'completed',
            completed_at: new Date(),
          },
        });

        logger.info(
          {
            transactionId: transaction.id,
            retryId,
            retryCount: retryRecord.retry_count + 1,
            providerTransactionId: result.providerPaymentIntentId,
          },
          'Payment retry successful'
        );

        return {
          success: true,
          transactionId: transaction.id,
          retryCount: retryRecord.retry_count + 1,
          status: 'completed',
          providerTransactionId: result.providerPaymentIntentId,
        };
      }

      // Payment still pending or requires action
      throw new Error(result.requiresAction ? 'Payment requires additional authentication' : 'Payment not completed');
    } catch (error: any) {
      const newRetryCount = retryRecord.retry_count + 1;
      const errorCode = error.code || 'unknown_error';
      const errorMessage = error.message || 'Unknown error';

      logger.error(
        {
          transactionId: transaction.id,
          retryId,
          retryCount: newRetryCount,
          error: errorMessage,
          errorCode,
        },
        'Payment retry failed'
      );

      // Check if we've exhausted retries
      if (newRetryCount >= this.config.maxRetries) {
        await this.markRetryExhausted(retryId, errorCode, errorMessage);

        return {
          success: false,
          transactionId: transaction.id,
          retryCount: newRetryCount,
          status: 'max_retries_exceeded',
          message: `Max retries (${this.config.maxRetries}) exceeded`,
        };
      }

      // Check if error is non-retryable
      if (this.config.nonRetryableErrorCodes.includes(errorCode)) {
        await this.markRetryFailed(retryId, `Non-retryable error: ${errorCode}`);

        return {
          success: false,
          transactionId: transaction.id,
          retryCount: newRetryCount,
          status: 'non_retryable',
          message: `Error code ${errorCode} is not retryable`,
        };
      }

      // Schedule next retry with exponential backoff
      const delay = Math.min(
        this.config.initialDelayMs * Math.pow(this.config.backoffMultiplier, newRetryCount),
        this.config.maxDelayMs
      );
      const nextRetryAt = new Date(Date.now() + delay);

      await prisma.failedPaymentRetry.update({
        where: { id: retryId },
        data: {
          status: 'pending',
          next_retry_at: nextRetryAt,
          error_code: errorCode,
          error_message: errorMessage,
        },
      });

      return {
        success: false,
        transactionId: transaction.id,
        retryCount: newRetryCount,
        nextRetryAt,
        status: 'scheduled',
        message: `Retry ${newRetryCount}/${this.config.maxRetries} failed, next retry at ${nextRetryAt.toISOString()}`,
      };
    }
  }

  /**
   * Process all pending retries that are due
   */
  async processPendingRetries(): Promise<{
    processed: number;
    successful: number;
    failed: number;
    scheduled: number;
  }> {
    const now = new Date();

    const pendingRetries = await prisma.failedPaymentRetry.findMany({
      where: {
        status: 'pending',
        next_retry_at: { lte: now },
      },
      orderBy: { next_retry_at: 'asc' },
      take: 100, // Process in batches
    });

    let successful = 0;
    let failed = 0;
    let scheduled = 0;

    for (const retry of pendingRetries) {
      const result = await this.processRetry(retry.id);

      if (result.status === 'completed') {
        successful++;
      } else if (result.status === 'scheduled') {
        scheduled++;
      } else {
        failed++;
      }
    }

    logger.info(
      {
        processed: pendingRetries.length,
        successful,
        failed,
        scheduled,
      },
      'Processed pending payment retries'
    );

    return {
      processed: pendingRetries.length,
      successful,
      failed,
      scheduled,
    };
  }

  /**
   * Cancel a pending retry
   */
  async cancelRetry(retryId: string, reason?: string): Promise<boolean> {
    const retryRecord = await prisma.failedPaymentRetry.findUnique({
      where: { id: retryId },
    });

    if (!retryRecord || retryRecord.status === 'completed') {
      return false;
    }

    await prisma.failedPaymentRetry.update({
      where: { id: retryId },
      data: {
        status: 'cancelled',
        cancelled_at: new Date(),
        cancellation_reason: reason,
      },
    });

    logger.info({ retryId, reason }, 'Payment retry cancelled');

    return true;
  }

  /**
   * Get retry statistics
   */
  async getRetryStats(startDate?: Date, endDate?: Date): Promise<{
    totalRetries: number;
    successfulRetries: number;
    failedRetries: number;
    pendingRetries: number;
    exhaustedRetries: number;
    cancelledRetries: number;
    totalAmountRecovered: number;
    averageRetriesPerSuccess: number;
  }> {
    const where: any = {};
    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = startDate;
      if (endDate) where.created_at.lte = endDate;
    }

    const [stats, completedRetries] = await Promise.all([
      prisma.failedPaymentRetry.groupBy({
        by: ['status'],
        where,
        _count: true,
      }),
      prisma.failedPaymentRetry.findMany({
        where: { ...where, status: 'completed' },
        select: {
          amount: true,
          retry_count: true,
        },
      }),
    ]);

    const statusCounts = stats.reduce(
      (acc: Record<string, number>, s: { status: string; _count: number }) => {
        acc[s.status] = s._count;
        return acc;
      },
      {} as Record<string, number>
    );

    const totalAmountRecovered = completedRetries.reduce(
      (sum: number, r: { amount: unknown; retry_count: number }) => sum + Number(r.amount),
      0
    );

    const totalRetryAttempts = completedRetries.reduce(
      (sum: number, r: { amount: unknown; retry_count: number }) => sum + r.retry_count,
      0
    );

    return {
      totalRetries:
        (statusCounts['pending'] || 0) +
        (statusCounts['retrying'] || 0) +
        (statusCounts['completed'] || 0) +
        (statusCounts['exhausted'] || 0) +
        (statusCounts['cancelled'] || 0),
      successfulRetries: statusCounts['completed'] || 0,
      failedRetries: statusCounts['exhausted'] || 0,
      pendingRetries: (statusCounts['pending'] || 0) + (statusCounts['retrying'] || 0),
      exhaustedRetries: statusCounts['exhausted'] || 0,
      cancelledRetries: statusCounts['cancelled'] || 0,
      totalAmountRecovered,
      averageRetriesPerSuccess:
        completedRetries.length > 0 ? totalRetryAttempts / completedRetries.length : 0,
    };
  }

  /**
   * Get pending retries for a user
   */
  async getUserPendingRetries(userId: string): Promise<FailedPaymentRecord[]> {
    const retries = await prisma.failedPaymentRetry.findMany({
      where: {
        user_id: userId,
        status: { in: ['pending', 'retrying'] },
      },
      orderBy: { next_retry_at: 'asc' },
    });

    return retries.map((r: {
      id: string;
      transaction_id: string;
      user_id: string;
      ride_id: string | null;
      amount: unknown;
      currency: string;
      provider: PaymentProvider | null;
      payment_method_id: string | null;
      error_code: string | null;
      error_message: string | null;
      retry_count: number;
      max_retries: number;
      next_retry_at: Date | null;
      last_retry_at: Date | null;
      status: string;
      created_at: Date;
      updated_at: Date;
    }) => ({
      id: r.id,
      transactionId: r.transaction_id,
      userId: r.user_id,
      rideId: r.ride_id,
      amount: Number(r.amount),
      currency: r.currency,
      provider: r.provider,
      paymentMethodId: r.payment_method_id,
      errorCode: r.error_code,
      errorMessage: r.error_message,
      retryCount: r.retry_count,
      maxRetries: r.max_retries,
      nextRetryAt: r.next_retry_at,
      lastRetryAt: r.last_retry_at,
      status: r.status as any,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  // ===========================================
  // PRIVATE HELPERS
  // ===========================================

  private async markTransactionNonRetryable(
    transactionId: string,
    errorCode?: string,
    errorMessage?: string
  ): Promise<void> {
    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        error_code: errorCode,
        error_message: errorMessage,
        metadata: {
          nonRetryable: true,
          markedAt: new Date().toISOString(),
        },
      },
    });
  }

  private async markRetryExhausted(
    retryId: string,
    errorCode: string,
    errorMessage: string
  ): Promise<void> {
    await prisma.failedPaymentRetry.update({
      where: { id: retryId },
      data: {
        status: 'exhausted',
        exhausted_at: new Date(),
        error_code: errorCode,
        error_message: errorMessage,
      },
    });
  }

  private async markRetryFailed(retryId: string, reason: string): Promise<void> {
    await prisma.failedPaymentRetry.update({
      where: { id: retryId },
      data: {
        status: 'exhausted',
        exhausted_at: new Date(),
        error_message: reason,
      },
    });
  }
}

// ===========================================
// EXPORTS
// ===========================================

export const paymentRetryService = new PaymentRetryService();

// For custom configurations
export { PaymentRetryService, RetryConfig, RetryResult, FailedPaymentRecord };
