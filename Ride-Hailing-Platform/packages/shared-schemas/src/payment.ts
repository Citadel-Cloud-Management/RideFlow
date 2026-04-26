import { z } from 'zod';
import { amountSchema } from './common.js';

// ===========================================
// PAYMENT SCHEMAS
// ===========================================

/**
 * Payment providers
 */
export const paymentProviderSchema = z.enum([
  'stripe',
  'paystack',
  'flutterwave',
  'paypal',
]);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;

/**
 * Payment method types
 */
export const paymentMethodTypeSchema = z.enum(['card', 'bank_account', 'wallet']);
export type PaymentMethodType = z.infer<typeof paymentMethodTypeSchema>;

/**
 * Transaction types
 */
export const transactionTypeSchema = z.enum([
  'payment',
  'refund',
  'payout',
  'tip',
  'cancellation_fee',
  'subscription',
]);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

/**
 * Transaction status
 */
export const transactionStatusSchema = z.enum([
  'pending',
  'authorized',
  'captured',
  'failed',
  'refunded',
  'cancelled',
]);
export type TransactionStatus = z.infer<typeof transactionStatusSchema>;

/**
 * Add card schema
 */
export const addCardSchema = z.object({
  token: z.string().min(1, 'Card token is required'),
  provider: paymentProviderSchema,
  lastFour: z.string().length(4).optional(),
  brand: z.string().optional(),
  expMonth: z.number().int().min(1).max(12).optional(),
  expYear: z.number().int().min(new Date().getFullYear()).optional(),
  isDefault: z.boolean().default(false),
});

/**
 * Add bank account schema
 */
export const addBankAccountSchema = z.object({
  token: z.string().min(1),
  provider: paymentProviderSchema,
  bankName: z.string().min(1).max(100),
  lastFour: z.string().length(4).optional(),
  isDefault: z.boolean().default(false),
});

/**
 * Set default payment method schema
 */
export const setDefaultPaymentMethodSchema = z.object({
  paymentMethodId: z.string().uuid(),
});

/**
 * Process payment schema
 */
export const processPaymentSchema = z.object({
  rideId: z.string().uuid(),
  amount: amountSchema,
  paymentMethodId: z.string().uuid().optional(),
  currency: z.string().length(3).default('NGN'),
});

/**
 * Refund schema
 */
export const refundSchema = z.object({
  transactionId: z.string().uuid(),
  amount: amountSchema.optional(), // Partial refund
  reason: z.string().min(1).max(500),
});

/**
 * Top up wallet schema
 */
export const topUpWalletSchema = z.object({
  amount: z.number().positive().min(100, 'Minimum top-up is ₦100'),
  paymentMethodId: z.string().uuid(),
});

/**
 * Promo code schema
 */
export const promoCodeSchema = z.object({
  code: z.string().min(1).max(50).toUpperCase(),
});

/**
 * Apply promo schema
 */
export const applyPromoSchema = z.object({
  code: z.string().min(1).max(50).toUpperCase(),
  rideId: z.string().uuid().optional(),
});

/**
 * Create promo schema (admin)
 */
export const createPromoSchema = z.object({
  code: z.string().min(3).max(20).toUpperCase(),
  description: z.string().max(500),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number().positive(),
  maxDiscount: z.number().positive().optional(),
  minOrderAmount: z.number().positive().optional(),
  usageLimit: z.number().int().positive().optional(),
  perUserLimit: z.number().int().positive().default(1),
  validFrom: z.coerce.date(),
  validUntil: z.coerce.date(),
  vehicleTypes: z.array(z.string()).optional(),
  isActive: z.boolean().default(true),
});

/**
 * Transaction history query schema
 */
export const transactionHistoryQuerySchema = z.object({
  type: transactionTypeSchema.optional(),
  status: transactionStatusSchema.optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// ===========================================
// TYPE EXPORTS
// ===========================================
export type AddCardInput = z.infer<typeof addCardSchema>;
export type AddBankAccountInput = z.infer<typeof addBankAccountSchema>;
export type SetDefaultPaymentMethodInput = z.infer<typeof setDefaultPaymentMethodSchema>;
export type ProcessPaymentInput = z.infer<typeof processPaymentSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
export type TopUpWalletInput = z.infer<typeof topUpWalletSchema>;
export type PromoCodeInput = z.infer<typeof promoCodeSchema>;
export type ApplyPromoInput = z.infer<typeof applyPromoSchema>;
export type CreatePromoInput = z.infer<typeof createPromoSchema>;
export type TransactionHistoryQuery = z.infer<typeof transactionHistoryQuerySchema>;
