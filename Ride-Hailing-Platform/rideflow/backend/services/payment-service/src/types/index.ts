// Define enums locally to avoid Prisma client generation issues
export enum PaymentProvider {
  stripe = 'stripe',
  paypal = 'paypal',
  braintree = 'braintree',
  flutterwave = 'flutterwave',
  paystack = 'paystack',
  apple_iap = 'apple_iap',
  google_play = 'google_play',
  wallet = 'wallet',
}

export enum PaymentMethodType {
  card = 'card',
  bank_account = 'bank_account',
  paypal = 'paypal',
  apple_pay = 'apple_pay',
  google_pay = 'google_pay',
  ach = 'ach',
  mobile_money = 'mobile_money',
  ussd = 'ussd',
  wallet = 'wallet',
}

export enum TransactionType {
  payment = 'payment',
  refund = 'refund',
  payout = 'payout',
  tip = 'tip',
  cancellation_fee = 'cancellation_fee',
  subscription = 'subscription',
  wallet_topup = 'wallet_topup',
  iap_purchase = 'iap_purchase',
}

export enum TransactionStatus {
  pending = 'pending',
  requires_action = 'requires_action',
  authorized = 'authorized',
  captured = 'captured',
  failed = 'failed',
  refunded = 'refunded',
  partially_refunded = 'partially_refunded',
  cancelled = 'cancelled',
  expired = 'expired',
}

export enum SubscriptionStatus {
  trialing = 'trialing',
  active = 'active',
  past_due = 'past_due',
  unpaid = 'unpaid',
  cancelled = 'cancelled',
  paused = 'paused',
  expired = 'expired',
}

export enum BillingInterval {
  monthly = 'monthly',
  yearly = 'yearly',
  weekly = 'weekly',
  one_time = 'one_time',
}

export enum Currency {
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  NGN = 'NGN',
  GHS = 'GHS',
  KES = 'KES',
  ZAR = 'ZAR',
  CAD = 'CAD',
  AUD = 'AUD',
}

// ===========================================
// PAYMENT PROVIDER INTERFACE
// ===========================================

export interface PaymentProviderInterface {
  readonly name: PaymentProvider;
  readonly isEnabled: boolean;

  // Payment Methods
  createPaymentMethod(params: CreatePaymentMethodParams): Promise<PaymentMethodResult>;
  deletePaymentMethod(providerToken: string): Promise<void>;

  // One-time Payments
  createPaymentIntent(params: CreatePaymentIntentParams): Promise<PaymentIntentResult>;
  capturePayment(paymentIntentId: string, amount?: number): Promise<CaptureResult>;
  cancelPayment(paymentIntentId: string): Promise<void>;

  // Refunds
  createRefund(params: CreateRefundParams): Promise<RefundResult>;

  // Subscriptions
  createSubscription(params: CreateSubscriptionParams): Promise<SubscriptionResult>;
  cancelSubscription(subscriptionId: string, cancelImmediately?: boolean): Promise<void>;
  updateSubscription(subscriptionId: string, params: UpdateSubscriptionParams): Promise<SubscriptionResult>;

  // Checkout Sessions (hosted checkout)
  createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSessionResult>;

  // Webhooks
  verifyWebhook(payload: string | Buffer, signature: string): Promise<WebhookEvent>;
  handleWebhook(event: WebhookEvent): Promise<WebhookHandlerResult>;

  // Customer management
  createCustomer(params: CreateCustomerParams): Promise<CustomerResult>;
  getCustomer(customerId: string): Promise<CustomerResult | null>;
}

// ===========================================
// PAYMENT METHOD TYPES
// ===========================================

export interface CreatePaymentMethodParams {
  userId: string;
  type: PaymentMethodType;
  token?: string; // For tokenized payments
  returnUrl?: string; // For redirect flows

  // Card details (only for direct card input - prefer tokenization)
  card?: {
    number: string;
    expMonth: number;
    expYear: number;
    cvc: string;
  };

  // Billing info
  billingDetails?: BillingDetails;

  // Make default
  setAsDefault?: boolean;
}

export interface PaymentMethodResult {
  id: string;
  providerPaymentMethodId: string;
  providerCustomerId?: string;
  type: PaymentMethodType;
  lastFour?: string;
  brand?: string;
  expMonth?: number;
  expYear?: number;
  bankName?: string;
}

export interface BillingDetails {
  name?: string;
  email?: string;
  phone?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
}

// ===========================================
// PAYMENT INTENT TYPES
// ===========================================

export interface CreatePaymentIntentParams {
  userId: string;
  amount: number;
  currency: Currency;
  paymentMethodId?: string;
  customerId?: string;
  description?: string;
  metadata?: Record<string, string>;

  // For authorize-then-capture flow
  captureMethod?: 'automatic' | 'manual';

  // For idempotency
  idempotencyKey?: string;

  // Return URLs for redirect flows
  returnUrl?: string;
  cancelUrl?: string;
}

export interface PaymentIntentResult {
  id: string;
  providerPaymentIntentId: string;
  clientSecret?: string;
  status: TransactionStatus;
  amount: number;
  currency: Currency;
  requiresAction?: boolean;
  actionUrl?: string;
}

export interface CaptureResult {
  id: string;
  status: TransactionStatus;
  amount: number;
  currency: Currency;
  capturedAt: Date;
}

// ===========================================
// REFUND TYPES
// ===========================================

export interface CreateRefundParams {
  transactionId: string;
  providerChargeId: string;
  amount?: number; // Partial refund if specified
  reason?: string;
  metadata?: Record<string, string>;
}

export interface RefundResult {
  id: string;
  providerRefundId: string;
  status: 'pending' | 'succeeded' | 'failed';
  amount: number;
  currency: Currency;
}

// ===========================================
// SUBSCRIPTION TYPES
// ===========================================

export interface CreateSubscriptionParams {
  userId: string;
  customerId: string;
  priceId: string; // Provider's price ID
  planId: string; // Our internal plan ID
  paymentMethodId?: string;
  trialDays?: number;
  metadata?: Record<string, string>;
  promoCode?: string;
}

export interface SubscriptionResult {
  id: string;
  providerSubscriptionId: string;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  trialStart?: Date;
  trialEnd?: Date;
  cancelAtPeriodEnd: boolean;
}

export interface UpdateSubscriptionParams {
  priceId?: string;
  paymentMethodId?: string;
  prorationBehavior?: 'create_prorations' | 'none' | 'always_invoice';
  cancelAtPeriodEnd?: boolean;
}

// ===========================================
// CHECKOUT SESSION TYPES
// ===========================================

export interface CreateCheckoutSessionParams {
  userId: string;
  customerId?: string;

  // What to buy
  lineItems: CheckoutLineItem[];

  // Type of checkout
  mode: 'payment' | 'subscription' | 'setup';

  // URLs
  successUrl: string;
  cancelUrl: string;

  // Options
  allowPromotionCodes?: boolean;
  collectBillingAddress?: boolean;
  collectShippingAddress?: boolean;

  // Subscription specific
  subscriptionData?: {
    trialDays?: number;
    metadata?: Record<string, string>;
  };

  metadata?: Record<string, string>;
}

export interface CheckoutLineItem {
  priceId?: string; // Provider price ID
  quantity?: number;

  // Or dynamic pricing
  name?: string;
  description?: string;
  amount?: number;
  currency?: Currency;
  images?: string[];
}

export interface CheckoutSessionResult {
  id: string;
  providerSessionId: string;
  url: string;
  expiresAt?: Date;
}

// ===========================================
// CUSTOMER TYPES
// ===========================================

export interface CreateCustomerParams {
  userId: string;
  email: string;
  name?: string;
  phone?: string;
  metadata?: Record<string, string>;
}

export interface CustomerResult {
  id: string;
  providerCustomerId: string;
  email: string;
  name?: string;
}

// ===========================================
// WEBHOOK TYPES
// ===========================================

export interface WebhookEvent {
  id: string;
  type: string;
  provider: PaymentProvider;
  data: any;
  created: Date;
}

export interface WebhookHandlerResult {
  handled: boolean;
  action?: string;
  transactionId?: string;
  subscriptionId?: string;
  error?: string;
}

// ===========================================
// IAP TYPES (Apple/Google)
// ===========================================

export interface IAPValidationParams {
  userId: string;
  receipt: string;
  productId: string;
  platform: 'ios' | 'android';
  isSubscription: boolean;
}

export interface IAPValidationResult {
  valid: boolean;
  productId: string;
  transactionId: string;
  originalTransactionId?: string;
  purchaseDate: Date;
  expirationDate?: Date;
  isTrialPeriod?: boolean;
  autoRenewStatus?: boolean;
  cancellationDate?: Date;
  environment: 'sandbox' | 'production';
}

export interface AppleNotification {
  notificationType: string;
  subtype?: string;
  notificationUUID: string;
  data: {
    signedTransactionInfo: string;
    signedRenewalInfo?: string;
  };
  signedDate: number;
}

export interface GoogleNotification {
  version: string;
  packageName: string;
  eventTimeMillis: string;
  subscriptionNotification?: {
    version: string;
    notificationType: number;
    purchaseToken: string;
    subscriptionId: string;
  };
  oneTimeProductNotification?: {
    version: string;
    notificationType: number;
    purchaseToken: string;
    sku: string;
  };
}

// ===========================================
// WALLET TYPES
// ===========================================

export interface WalletTopUpParams {
  userId: string;
  amount: number;
  currency: Currency;
  provider: PaymentProvider;
  paymentMethodId?: string;
  returnUrl?: string;
}

export interface WalletTopUpResult {
  transactionId: string;
  status: TransactionStatus;
  amount: number;
  currency: Currency;
  requiresAction?: boolean;
  actionUrl?: string;
  clientSecret?: string;
}

// ===========================================
// COIN/CONSUMABLE TYPES
// ===========================================

export interface PurchaseCoinsParams {
  userId: string;
  packageId: string;
  provider: PaymentProvider;
  paymentMethodId?: string;
  iapReceipt?: string; // For IAP purchases
}

export interface PurchaseCoinsResult {
  transactionId: string;
  coins: number;
  bonusCoins: number;
  totalCoins: number;
  newBalance: number;
}

// ===========================================
// PAYOUT TYPES
// ===========================================

export interface CreatePayoutParams {
  userId: string;
  amount: number;
  currency: Currency;
  destination: {
    type: 'bank_account' | 'paypal' | 'mobile_money';
    bankName?: string;
    accountNumber?: string;
    routingNumber?: string;
    accountHolderName?: string;
    paypalEmail?: string;
    mobileNumber?: string;
  };
}

export interface PayoutResult {
  id: string;
  providerPayoutId?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  amount: number;
  currency: Currency;
  estimatedArrival?: Date;
}

// ===========================================
// ERROR TYPES
// ===========================================

export class PaymentError extends Error {
  constructor(
    message: string,
    public code: string,
    public provider?: PaymentProvider,
    public providerCode?: string,
    public isRetryable: boolean = false
  ) {
    super(message);
    this.name = 'PaymentError';
  }
}

export class ProviderNotEnabledError extends PaymentError {
  constructor(provider: PaymentProvider) {
    super(`Payment provider ${provider} is not enabled`, 'PROVIDER_NOT_ENABLED', provider);
  }
}

export class InvalidPaymentMethodError extends PaymentError {
  constructor(message: string = 'Invalid payment method') {
    super(message, 'INVALID_PAYMENT_METHOD');
  }
}

export class InsufficientFundsError extends PaymentError {
  constructor() {
    super('Insufficient funds', 'INSUFFICIENT_FUNDS');
  }
}

export class PaymentDeclinedError extends PaymentError {
  constructor(reason?: string) {
    super(reason || 'Payment was declined', 'PAYMENT_DECLINED');
  }
}

// ===========================================
// TAX TYPES
// ===========================================

/**
 * Tax rate configuration for a region
 */
export interface TaxRate {
  rate: number;
  name: string;
  countryCode: string;
  isInclusive: boolean;
}

/**
 * Result of tax calculation (exclusive)
 */
export interface TaxResult {
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: Currency;
  calculatedAt: Date;
}

/**
 * Breakdown of tax from an inclusive amount
 */
export interface TaxBreakdown {
  totalAmount: number;
  taxableAmount: number;
  taxAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: Currency;
  isInclusive: boolean;
  calculatedAt: Date;
}

/**
 * Tax reversal calculation for refunds
 */
export interface TaxReversal {
  originalTaxAmount: number;
  reversedAmount: number;
  refundTaxAmount: number;
  taxRate: number;
  countryCode: string;
  calculatedAt: Date;
}

/**
 * Individual entry in a tax report
 */
export interface TaxReportEntry {
  date: Date;
  transactionId: string;
  transactionType: string;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: string;
}

/**
 * Complete tax report for a period
 */
export interface TaxReport {
  startDate: Date;
  endDate: Date;
  region: string | null;
  generatedAt: Date;
  summary: {
    totalGrossRevenue: number;
    totalTaxCollected: number;
    totalNetRevenue: number;
    transactionCount: number;
    refundCount: number;
    refundTaxAmount: number;
  };
  byRegion: Record<string, {
    countryCode: string;
    taxName: string;
    taxRate: number;
    grossRevenue: number;
    taxCollected: number;
    netRevenue: number;
    transactionCount: number;
  }>;
  transactions: TaxReportEntry[];
}

/**
 * Error thrown during tax calculations
 */
export class TaxCalculationError extends Error {
  constructor(
    message: string,
    public code: string,
    public countryCode?: string
  ) {
    super(message);
    this.name = 'TaxCalculationError';
  }
}

/**
 * Payment with tax information
 */
export interface PaymentWithTax {
  amount: number;
  taxAmount: number;
  taxRate: number;
  taxRegion: string;
  totalAmount: number;
  currency: Currency;
}
