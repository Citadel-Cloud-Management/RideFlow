// ===========================================
// PAYMENT SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Money, CurrencyCode } from './common.js';

/**
 * Payment status
 */
export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  PARTIALLY_REFUNDED = 'partially_refunded',
  CANCELLED = 'cancelled',
}

/**
 * Transaction type
 */
export enum TransactionType {
  RIDE_PAYMENT = 'ride_payment',
  WALLET_TOPUP = 'wallet_topup',
  WALLET_WITHDRAWAL = 'wallet_withdrawal',
  REFUND = 'refund',
  TIP = 'tip',
  PROMO_CREDIT = 'promo_credit',
  DRIVER_PAYOUT = 'driver_payout',
  SUBSCRIPTION = 'subscription',
  CANCELLATION_FEE = 'cancellation_fee',
}

/**
 * Payment method type
 */
export enum PaymentMethodType {
  CARD = 'card',
  BANK_ACCOUNT = 'bank_account',
  WALLET = 'wallet',
  MOBILE_MONEY = 'mobile_money',
}

/**
 * Card brand
 */
export type CardBrand = 'visa' | 'mastercard' | 'verve' | 'amex' | 'unknown';

/**
 * Saved payment method
 */
export interface PaymentMethodEntity extends BaseEntity {
  userId: UUID;
  type: PaymentMethodType;
  isDefault: boolean;
  isVerified: boolean;

  // Card details (masked)
  cardBrand?: CardBrand;
  cardLast4?: string;
  cardExpMonth?: number;
  cardExpYear?: number;

  // Bank details
  bankCode?: string;
  bankName?: string;
  accountLast4?: string;
  accountName?: string;

  // Provider token
  providerToken: string;
  provider: 'paystack' | 'flutterwave' | 'stripe';

  nickname?: string;
}

/**
 * Wallet
 */
export interface Wallet extends BaseEntity {
  userId: UUID;
  balance: Money;
  pendingBalance: Money;
  currency: CurrencyCode;
  isActive: boolean;
  lastTransactionAt?: Date;
}

/**
 * Wallet transaction
 */
export interface WalletTransaction extends BaseEntity {
  walletId: UUID;
  userId: UUID;
  type: 'credit' | 'debit';
  amount: Money;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  reference: string;
  relatedEntityType?: 'ride' | 'refund' | 'topup' | 'withdrawal' | 'promo';
  relatedEntityId?: UUID;
}

/**
 * Transaction
 */
export interface Transaction extends BaseEntity {
  userId: UUID;
  type: TransactionType;
  amount: Money;
  status: PaymentStatus;
  reference: string;
  providerReference?: string;
  provider: 'paystack' | 'flutterwave' | 'stripe' | 'internal';
  paymentMethodId?: UUID;
  description: string;
  metadata?: Record<string, unknown>;
  failureReason?: string;
  refundedAmount?: number;
  relatedEntityType?: string;
  relatedEntityId?: UUID;
}

/**
 * Payment intent (for processing payments)
 */
export interface PaymentIntent {
  id: UUID;
  userId: UUID;
  amount: Money;
  status: 'requires_payment_method' | 'requires_confirmation' | 'processing' | 'succeeded' | 'failed' | 'cancelled';
  paymentMethodId?: UUID;
  clientSecret?: string;
  metadata?: Record<string, unknown>;
  expiresAt: Date;
  createdAt: Date;
}

/**
 * Charge request
 */
export interface ChargeRequest {
  userId: UUID;
  amount: Money;
  paymentMethodId: UUID;
  description: string;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
}

/**
 * Charge response
 */
export interface ChargeResponse {
  transactionId: UUID;
  status: PaymentStatus;
  amount: Money;
  reference: string;
  authorizationUrl?: string;
  requiresAction: boolean;
}

/**
 * Refund request
 */
export interface RefundRequest {
  transactionId: UUID;
  amount?: Money;
  reason: string;
}

/**
 * Refund response
 */
export interface RefundResponse {
  refundId: UUID;
  originalTransactionId: UUID;
  amount: Money;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

/**
 * Wallet topup request
 */
export interface WalletTopupRequest {
  userId: UUID;
  amount: Money;
  paymentMethodId: UUID;
}

/**
 * Payment summary
 */
export interface PaymentSummary {
  userId: UUID;
  period: 'daily' | 'weekly' | 'monthly' | 'all_time';
  totalSpent: Money;
  totalTransactions: number;
  averageTransactionAmount: Money;
  byType: {
    type: TransactionType;
    total: Money;
    count: number;
  }[];
}

/**
 * Promo code
 */
export interface PromoCode extends BaseEntity {
  code: string;
  type: 'percentage' | 'fixed' | 'free_ride';
  value: number;
  maxDiscount?: number;
  minRideAmount?: number;
  maxUsesTotal?: number;
  maxUsesPerUser: number;
  usedCount: number;
  validFrom: Date;
  validUntil: Date;
  isActive: boolean;
  applicableVehicleTypes?: string[];
  applicableCities?: string[];
  firstRideOnly: boolean;
}

/**
 * Promo code usage
 */
export interface PromoCodeUsage extends BaseEntity {
  promoCodeId: UUID;
  userId: UUID;
  rideId: UUID;
  discountAmount: Money;
}

/**
 * Invoice
 */
export interface Invoice extends BaseEntity {
  userId: UUID;
  invoiceNumber: string;
  period: {
    start: Date;
    end: Date;
  };
  items: {
    description: string;
    amount: Money;
    quantity: number;
    total: Money;
  }[];
  subtotal: Money;
  tax: Money;
  total: Money;
  status: 'draft' | 'issued' | 'paid' | 'void';
  issuedAt?: Date;
  paidAt?: Date;
  dueDate: Date;
  pdfUrl?: string;
}

/**
 * Bank account for withdrawals
 */
export interface BankAccount extends BaseEntity {
  userId: UUID;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  isVerified: boolean;
  isDefault: boolean;
}
