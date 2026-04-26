import { z } from 'zod';
import {
  uuidSchema,
  amountSchema,
  currencyCodeSchema,
  paginationQuerySchema,
  datetimeSchema,
} from './common';

// ===========================================
// ENUMS
// ===========================================

export const paymentMethodTypeEnum = z.enum([
  'card',
  'bank_account',
  'wallet',
  'paypal',
  'apple_pay',
  'google_pay',
]);

export const paymentStatusEnum = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
  'refunded',
  'cancelled',
]);

export const transactionTypeEnum = z.enum([
  'ride_payment',
  'tip',
  'refund',
  'wallet_topup',
  'wallet_withdrawal',
  'promo_credit',
  'subscription',
  'penalty',
]);

// ===========================================
// PAYMENT METHOD SCHEMAS
// ===========================================

/**
 * Add card payment method schema
 */
export const addCardSchema = z.object({
  cardNumber: z.string()
    .regex(/^\d{13,19}$/, 'Invalid card number')
    .transform((val) => val.slice(-4)), // Only store last 4 digits
  expiryMonth: z.number().int().min(1).max(12),
  expiryYear: z.number().int().min(new Date().getFullYear()).max(new Date().getFullYear() + 20),
  cvv: z.string().regex(/^\d{3,4}$/, 'Invalid CVV'),
  cardholderName: z.string().min(1).max(100),
  billingAddress: z.object({
    line1: z.string().max(200),
    line2: z.string().max(200).optional(),
    city: z.string().max(100),
    state: z.string().max(100).optional(),
    postalCode: z.string().max(20),
    country: z.string().length(2),
  }).optional(),
  setAsDefault: z.boolean().optional().default(false),
  nickname: z.string().max(50).optional(),
});

/**
 * Add bank account schema
 */
export const addBankAccountSchema = z.object({
  accountNumber: z.string().min(5).max(30),
  routingNumber: z.string().min(5).max(20),
  accountType: z.enum(['checking', 'savings']),
  accountHolderName: z.string().min(1).max(100),
  bankName: z.string().max(100).optional(),
  setAsDefault: z.boolean().optional().default(false),
  nickname: z.string().max(50).optional(),
});

/**
 * Update payment method schema
 */
export const updatePaymentMethodSchema = z.object({
  setAsDefault: z.boolean().optional(),
  nickname: z.string().max(50).optional(),
  billingAddress: z.object({
    line1: z.string().max(200),
    line2: z.string().max(200).optional(),
    city: z.string().max(100),
    state: z.string().max(100).optional(),
    postalCode: z.string().max(20),
    country: z.string().length(2),
  }).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
});

// ===========================================
// PAYMENT SCHEMAS
// ===========================================

/**
 * Process payment schema
 */
export const processPaymentSchema = z.object({
  amount: amountSchema,
  currency: currencyCodeSchema.optional().default('USD'),
  paymentMethodId: uuidSchema,
  rideId: uuidSchema.optional(),
  description: z.string().max(200).optional(),
  metadata: z.record(z.string()).optional(),
});

/**
 * Refund payment schema
 */
export const refundPaymentSchema = z.object({
  paymentId: uuidSchema,
  amount: amountSchema.optional(), // Partial refund if not full amount
  reason: z.enum([
    'rider_request',
    'driver_no_show',
    'service_issue',
    'overcharge',
    'duplicate',
    'fraud',
    'other',
  ]),
  notes: z.string().max(500).optional(),
});

// ===========================================
// WALLET SCHEMAS
// ===========================================

/**
 * Top up wallet schema
 */
export const topUpWalletSchema = z.object({
  amount: amountSchema.refine((val) => val >= 5, {
    message: 'Minimum top-up amount is $5',
  }),
  paymentMethodId: uuidSchema,
  currency: currencyCodeSchema.optional().default('USD'),
});

/**
 * Wallet transfer schema
 */
export const walletTransferSchema = z.object({
  recipientId: uuidSchema,
  amount: amountSchema,
  note: z.string().max(200).optional(),
});

/**
 * Withdraw from wallet schema
 */
export const walletWithdrawalSchema = z.object({
  amount: amountSchema.refine((val) => val >= 10, {
    message: 'Minimum withdrawal amount is $10',
  }),
  bankAccountId: uuidSchema,
  notes: z.string().max(200).optional(),
});

// ===========================================
// PROMO CODE SCHEMAS
// ===========================================

/**
 * Apply promo code schema
 */
export const applyPromoCodeSchema = z.object({
  code: z.string()
    .min(3, 'Promo code must be at least 3 characters')
    .max(50, 'Promo code must be less than 50 characters')
    .toUpperCase(),
  rideId: uuidSchema.optional(),
});

/**
 * Create promo code schema (admin)
 */
export const createPromoCodeSchema = z.object({
  code: z.string().min(3).max(50).toUpperCase(),
  type: z.enum(['percentage', 'fixed', 'free_ride']),
  value: z.number().positive(),
  maxUses: z.number().int().positive().optional(),
  maxUsesPerUser: z.number().int().positive().optional().default(1),
  minOrderAmount: amountSchema.optional(),
  maxDiscount: amountSchema.optional(),
  validFrom: datetimeSchema,
  validUntil: datetimeSchema,
  applicableVehicleTypes: z.array(z.string()).optional(),
  applicableCities: z.array(z.string()).optional(),
  isFirstRideOnly: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  description: z.string().max(500).optional(),
});

// ===========================================
// SUBSCRIPTION SCHEMAS
// ===========================================

/**
 * Subscribe to plan schema
 */
export const subscribeToPlanSchema = z.object({
  planId: uuidSchema,
  paymentMethodId: uuidSchema,
  promoCode: z.string().max(50).optional(),
});

/**
 * Update subscription schema
 */
export const updateSubscriptionSchema = z.object({
  paymentMethodId: uuidSchema.optional(),
  autoRenew: z.boolean().optional(),
});

/**
 * Cancel subscription schema
 */
export const cancelSubscriptionSchema = z.object({
  reason: z.enum([
    'too_expensive',
    'not_using_enough',
    'found_alternative',
    'poor_service',
    'temporary_break',
    'other',
  ]),
  feedback: z.string().max(1000).optional(),
  cancelImmediately: z.boolean().optional().default(false),
});

// ===========================================
// PAYMENT QUERY SCHEMAS
// ===========================================

/**
 * Payment history query
 */
export const paymentHistoryQuerySchema = paginationQuerySchema.extend({
  status: paymentStatusEnum.optional(),
  type: transactionTypeEnum.optional(),
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  sortBy: z.enum(['createdAt', 'amount']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

/**
 * Transaction search query
 */
export const transactionSearchQuerySchema = paginationQuerySchema.extend({
  query: z.string().max(200).optional(),
  rideId: uuidSchema.optional(),
  paymentMethodId: uuidSchema.optional(),
});

// ===========================================
// PAYMENT PARAMS SCHEMAS
// ===========================================

/**
 * Payment ID parameter
 */
export const paymentIdParamSchema = z.object({
  paymentId: uuidSchema,
});

/**
 * Payment method ID parameter
 */
export const paymentMethodIdParamSchema = z.object({
  methodId: uuidSchema,
});

/**
 * Promo code parameter
 */
export const promoCodeParamSchema = z.object({
  code: z.string().min(3).max(50),
});

/**
 * Subscription ID parameter
 */
export const subscriptionIdParamSchema = z.object({
  subscriptionId: uuidSchema,
});

// ===========================================
// INVOICE SCHEMAS
// ===========================================

/**
 * Request invoice schema
 */
export const requestInvoiceSchema = z.object({
  rideId: uuidSchema.optional(),
  paymentIds: z.array(uuidSchema).min(1).max(100).optional(),
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
  format: z.enum(['pdf', 'csv']).optional().default('pdf'),
  email: z.string().email().optional(),
  businessDetails: z.object({
    companyName: z.string().max(200),
    taxId: z.string().max(50).optional(),
    address: z.string().max(500),
  }).optional(),
}).refine((data) => data.rideId || data.paymentIds || (data.startDate && data.endDate), {
  message: 'Must provide rideId, paymentIds, or date range',
});

// ===========================================
// TYPE EXPORTS
// ===========================================

export type PaymentMethodType = z.infer<typeof paymentMethodTypeEnum>;
export type PaymentStatus = z.infer<typeof paymentStatusEnum>;
export type TransactionType = z.infer<typeof transactionTypeEnum>;
export type AddCardRequest = z.infer<typeof addCardSchema>;
export type ProcessPaymentRequest = z.infer<typeof processPaymentSchema>;
export type RefundPaymentRequest = z.infer<typeof refundPaymentSchema>;
export type TopUpWalletRequest = z.infer<typeof topUpWalletSchema>;
export type ApplyPromoCodeRequest = z.infer<typeof applyPromoCodeSchema>;
export type PaymentHistoryQuery = z.infer<typeof paymentHistoryQuerySchema>;
