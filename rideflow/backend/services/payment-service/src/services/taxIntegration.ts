/**
 * Tax Integration Methods for UnifiedPaymentService
 *
 * This file contains helper methods and types for integrating tax calculations
 * into the payment flow. These methods are designed to be used by the
 * UnifiedPaymentService class.
 */

import { prisma } from '../database';
import { logger } from '../config/logger';
import { providerManager } from '../providers';
import {
  PaymentProvider,
  TransactionType,
  TransactionStatus,
  Currency,
  PaymentError,
  TaxBreakdown,
} from '../types';
import { v4 as uuidv4 } from 'uuid';
import { paymentCrypto } from '../utils/encryption';
import { fraudIntegration } from './fraudIntegration';
import { taxService } from './taxService';

// Re-export taxService for convenience
export { taxService };

/**
 * Audit context for tracking who performed transactions
 */
export interface AuditContext {
  performedBy?: string;
  ipAddress?: string;
  userAgent?: string;
  sessionId?: string;
}

/**
 * Parameters for creating a payment intent with tax
 */
export interface CreatePaymentWithTaxParams {
  userId: string;
  provider: PaymentProvider;
  amount: number;
  currency: Currency;
  countryCode: string;
  stateCode?: string;
  paymentMethodId?: string;
  description?: string;
  captureMethod?: 'automatic' | 'manual';
  metadata?: Record<string, string>;
  idempotencyKey?: string;
  auditContext?: AuditContext;
  isAmountInclusive?: boolean;
}

/**
 * Result of creating a payment intent with tax
 */
export interface PaymentWithTaxResult {
  transactionId: string | null;
  providerIntentId: string | null;
  clientSecret: string | null;
  status: TransactionStatus;
  requiresAction: boolean;
  requiresChallenge?: boolean;
  challengeType?: string;
  actionUrl?: string;
  riskScore: number;
  taxBreakdown: {
    totalAmount: number;
    taxableAmount: number;
    taxAmount: number;
    taxRate: number;
    taxName: string;
    countryCode: string;
    isInclusive: boolean;
  };
}

/**
 * Parameters for refunding with tax
 */
export interface RefundWithTaxParams {
  transactionId: string;
  amount?: number;
  reason?: string;
  requestedBy?: string;
  approvedBy?: string;
  forceApproval?: boolean;
}

/**
 * Result of refunding with tax
 */
export interface RefundWithTaxResult {
  refundId: string;
  status: string;
  amount: number;
  requiresApproval: boolean;
  totalRefunded?: number;
  remainingRefundable?: number;
  refundTaxAmount: number;
  taxRegion: string | null;
  message?: string;
}

const log = logger.child({ service: 'TaxIntegration' });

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
 * Create a payment intent with automatic tax calculation
 * This function calculates and includes tax based on the user's region
 */
export async function createPaymentIntentWithTax(
  params: CreatePaymentWithTaxParams
): Promise<PaymentWithTaxResult> {
  log.info({
    userId: params.userId,
    amount: params.amount,
    countryCode: params.countryCode,
  }, 'Creating payment intent with tax');

  // Validate country code
  if (!taxService.validateCountryCode(params.countryCode)) {
    throw new PaymentError(
      `Invalid country code: ${params.countryCode}`,
      'INVALID_COUNTRY_CODE'
    );
  }

  // Calculate tax based on region
  const taxBreakdown = taxService.calculateTransactionTax(
    params.amount,
    params.countryCode,
    params.currency,
    params.isAmountInclusive
  );

  log.info({
    countryCode: params.countryCode,
    taxRate: taxBreakdown.taxRate,
    taxAmount: taxBreakdown.taxAmount,
    totalAmount: taxBreakdown.totalAmount,
    isInclusive: taxBreakdown.isInclusive,
  }, 'Tax calculated for payment');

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
      providerPaymentMethodId = paymentCrypto.decrypt(method.provider_token);
      providerCustomerId = method.provider_customer_id || undefined;
      cardLastFour = method.last_four || undefined;
    }
  }

  // Fraud check with full amount including tax
  const fraudCheckResult = await fraudIntegration.checkPayment({
    userId: params.userId,
    paymentId: params.idempotencyKey || uuidv4(),
    amount: taxBreakdown.totalAmount,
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
      countryCode: params.countryCode,
      taxRegion: params.countryCode,
    },
  });

  if (!fraudCheckResult.allowed) {
    log.warn({
      userId: params.userId,
      amount: taxBreakdown.totalAmount,
      riskScore: fraudCheckResult.riskScore,
      blockReason: fraudCheckResult.blockReason,
    }, 'Payment with tax blocked by fraud detection');

    throw new PaymentError(
      fraudCheckResult.blockReason || 'Payment declined for security reasons',
      'FRAUD_DETECTED'
    );
  }

  if (fraudCheckResult.requiresChallenge) {
    return {
      transactionId: null,
      providerIntentId: null,
      clientSecret: null,
      status: TransactionStatus.pending,
      requiresAction: true,
      requiresChallenge: true,
      challengeType: fraudCheckResult.challengeType,
      riskScore: fraudCheckResult.riskScore,
      taxBreakdown: {
        totalAmount: taxBreakdown.totalAmount,
        taxableAmount: taxBreakdown.taxableAmount,
        taxAmount: taxBreakdown.taxAmount,
        taxRate: taxBreakdown.taxRate,
        taxName: taxBreakdown.taxName,
        countryCode: taxBreakdown.countryCode,
        isInclusive: taxBreakdown.isInclusive,
      },
    };
  }

  const provider = providerManager.getProvider(params.provider);

  // Create payment intent with total amount (including tax)
  const intent = await provider.createPaymentIntent({
    userId: params.userId,
    amount: taxBreakdown.totalAmount,
    currency: params.currency,
    paymentMethodId: providerPaymentMethodId,
    customerId: providerCustomerId,
    description: params.description,
    captureMethod: params.captureMethod || 'automatic',
    metadata: {
      ...params.metadata,
      fraudRiskScore: String(fraudCheckResult.riskScore),
      fraudRiskLevel: fraudCheckResult.riskLevel,
      taxAmount: String(taxBreakdown.taxAmount),
      taxRate: String(taxBreakdown.taxRate),
      taxRegion: params.countryCode,
      taxName: taxBreakdown.taxName,
    },
    idempotencyKey: params.idempotencyKey,
  });

  // Create transaction record with tax fields populated
  const transaction = await prisma.transaction.create({
    data: {
      user_id: params.userId,
      type: TransactionType.payment,
      status: intent.status,
      amount: taxBreakdown.totalAmount,
      currency: params.currency,
      tax_amount: taxBreakdown.taxAmount,
      tax_rate: taxBreakdown.taxRate,
      tax_region: params.countryCode,
      net_amount: taxBreakdown.taxableAmount,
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
        taxCalculation: {
          taxName: taxBreakdown.taxName,
          taxRate: taxBreakdown.taxRate,
          taxAmount: taxBreakdown.taxAmount,
          isInclusive: taxBreakdown.isInclusive,
          countryCode: params.countryCode,
          stateCode: params.stateCode,
          calculatedAt: taxBreakdown.calculatedAt.toISOString(),
        },
      },
      authorized_at: intent.status === TransactionStatus.authorized ? new Date() : null,
      ...getAuditFields(params.auditContext),
    },
  });

  log.info({
    transactionId: transaction.id,
    amount: taxBreakdown.totalAmount,
    taxAmount: taxBreakdown.taxAmount,
    taxRegion: params.countryCode,
  }, 'Payment intent with tax created successfully');

  return {
    transactionId: transaction.id,
    providerIntentId: intent.providerPaymentIntentId,
    clientSecret: intent.clientSecret || null,
    status: intent.status,
    requiresAction: intent.requiresAction || false,
    actionUrl: intent.actionUrl,
    riskScore: fraudCheckResult.riskScore,
    taxBreakdown: {
      totalAmount: taxBreakdown.totalAmount,
      taxableAmount: taxBreakdown.taxableAmount,
      taxAmount: taxBreakdown.taxAmount,
      taxRate: taxBreakdown.taxRate,
      taxName: taxBreakdown.taxName,
      countryCode: taxBreakdown.countryCode,
      isInclusive: taxBreakdown.isInclusive,
    },
  };
}

/**
 * Calculate tax reversal for a refund
 */
export function calculateRefundTax(
  originalTaxAmount: number,
  refundAmount: number,
  originalAmount: number,
  taxRegion: string
) {
  return taxService.reverseTax(
    originalTaxAmount,
    refundAmount,
    originalAmount,
    taxRegion
  );
}

/**
 * Get tax rate for a specific region
 */
export function getTaxRateForRegion(countryCode: string, stateCode?: string) {
  return taxService.getTaxRateForRegion(countryCode, stateCode);
}

/**
 * Calculate tax preview for a given amount and region
 */
export function calculateTaxPreview(
  amount: number,
  countryCode: string,
  currency: Currency = Currency.USD,
  isAmountInclusive?: boolean
) {
  return taxService.calculateTransactionTax(
    amount,
    countryCode,
    currency,
    isAmountInclusive
  );
}

/**
 * Generate a tax report for compliance purposes
 */
export async function generateTaxReport(
  startDate: Date,
  endDate: Date,
  region?: string
) {
  return taxService.generateTaxReport(startDate, endDate, region);
}

/**
 * Get all supported tax regions
 */
export function getSupportedTaxRegions() {
  return taxService.getSupportedRegions();
}

/**
 * Validate a country code
 */
export function validateCountryCode(countryCode: string) {
  return taxService.validateCountryCode(countryCode);
}

/**
 * Check if a region is supported for tax calculation
 */
export function isRegionSupported(countryCode: string) {
  return taxService.isRegionSupported(countryCode);
}
