// ===========================================
// SUBSCRIPTION TYPES
// ===========================================

export enum SubscriptionPlan {
  // Rider Plans
  RIDER_PASS = 'rider_pass',
  RIDER_PLUS = 'rider_plus',
  RIDER_UNLIMITED = 'rider_unlimited',
  // Driver Plans
  DRIVER_PRO = 'driver_pro',
}

export enum SubscriptionStatus {
  ACTIVE = 'active',
  CANCELLED = 'cancelled',
  PAST_DUE = 'past_due',
  UNPAID = 'unpaid',
  TRIALING = 'trialing',
  PAUSED = 'paused',
}

export enum UserType {
  RIDER = 'rider',
  DRIVER = 'driver',
}

export enum BillingInterval {
  MONTHLY = 'month',
  YEARLY = 'year',
}

// ===========================================
// PLAN DEFINITIONS
// ===========================================

export interface PlanBenefits {
  discountPercentage: number;
  surgeCap: number | null; // null = no surge pricing
  priorityMatching: boolean;
  freeCancellations: boolean;
  premiumSupport: boolean;
  unlimitedRidesUnderMiles: number | null; // null = not applicable
  priorityVisibility: boolean; // driver-specific
  analyticsAccess: boolean;
  earningsPredictions: boolean;
}

export interface PlanDefinition {
  id: SubscriptionPlan;
  name: string;
  description: string;
  userType: UserType;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  benefits: PlanBenefits;
  stripePriceIdMonthly?: string;
  stripePriceIdYearly?: string;
  stripeProductId?: string;
}

// ===========================================
// SUBSCRIPTION ENTITIES
// ===========================================

export interface Subscription {
  id: string;
  userId: string;
  userType: UserType;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;

  // Stripe IDs
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;

  // Dates
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;

  // Trial
  trialStart?: Date;
  trialEnd?: Date;

  // Metadata
  metadata?: Record<string, string>;
}

export interface SubscriptionUsage {
  subscriptionId: string;
  userId: string;
  period: string; // YYYY-MM

  // Rider metrics
  ridesCompleted: number;
  totalSavings: number;
  surgeSavings: number;
  cancellationsSaved: number;
  unlimitedRidesUsed: number;

  // Driver metrics
  priorityMatchesReceived: number;
  analyticsViews: number;

  updatedAt: Date;
}

// ===========================================
// PAYMENT HISTORY
// ===========================================

export interface PaymentRecord {
  id: string;
  subscriptionId: string;
  userId: string;
  stripePaymentIntentId: string;
  stripeInvoiceId: string;
  amount: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'pending' | 'refunded';
  paidAt?: Date;
  failureReason?: string;
  createdAt: Date;
}

// ===========================================
// PLAN CHANGE (UPGRADE/DOWNGRADE)
// ===========================================

export enum PlanChangeType {
  UPGRADE = 'upgrade',
  DOWNGRADE = 'downgrade',
  SAME_TIER = 'same_tier',
  INTERVAL_CHANGE = 'interval_change',
}

export interface PlanTier {
  plan: SubscriptionPlan;
  tier: number; // Higher number = better plan
  monthlyPrice: number;
}

export interface ProrationDetails {
  currentPlanDaysRemaining: number;
  currentPlanDailyRate: number;
  currentPlanCredit: number; // Amount credited from current plan
  newPlanDailyRate: number;
  newPlanCharge: number; // Prorated charge for new plan
  netAmount: number; // Positive = charge, negative = credit
  effectiveDate: Date;
}

export interface BenefitsComparison {
  benefit: keyof PlanBenefits;
  currentValue: number | boolean | null;
  newValue: number | boolean | null;
  improved: boolean;
}

export interface PlanChangePreview {
  currentPlan: SubscriptionPlan;
  newPlan: SubscriptionPlan;
  changeType: PlanChangeType;
  currentBillingInterval: BillingInterval;
  newBillingInterval: BillingInterval;

  // Pricing
  currentPrice: number;
  newPrice: number;
  proration: ProrationDetails;

  // Benefits comparison
  benefitsChanges: BenefitsComparison[];
  newBenefits: PlanBenefits;

  // Timing
  effectiveDate: Date; // When change takes effect
  nextBillingDate: Date;

  // Warnings
  warnings: string[];
}

export interface UpgradeDowngradeRequest {
  subscriptionId: string;
  newPlan: SubscriptionPlan;
  newBillingInterval?: BillingInterval;
  prorationBehavior: 'create_prorations' | 'none' | 'always_invoice';
  effectiveDate?: 'now' | 'next_billing_cycle';
}

export interface UpgradeDowngradeResponse {
  success: boolean;
  subscription: Subscription;
  changeType: PlanChangeType;
  proration?: ProrationDetails;
  invoiceId?: string;
  amountCharged?: number;
  amountCredited?: number;
  effectiveDate: Date;
  message: string;
}

// ===========================================
// API REQUESTS/RESPONSES
// ===========================================

export interface CreateSubscriptionRequest {
  userId: string;
  userType: UserType;
  plan: SubscriptionPlan;
  billingInterval: BillingInterval;
  paymentMethodId?: string;
}

export interface CreateSubscriptionResponse {
  subscription: Subscription;
  clientSecret?: string; // For payment confirmation if needed
}

export interface UpdateSubscriptionRequest {
  plan?: SubscriptionPlan;
  billingInterval?: BillingInterval;
}

export interface CancelSubscriptionRequest {
  immediate: boolean; // true = cancel now, false = cancel at period end
  reason?: string;
}

export interface ApplyBenefitsRequest {
  userId: string;
  rideId: string;
  baseFare: number;
  surgeMultiplier: number;
  distanceMiles: number;
}

export interface ApplyBenefitsResponse {
  originalFare: number;
  discountedFare: number;
  discountAmount: number;
  discountPercentage: number;
  surgeCapped: boolean;
  originalSurge: number;
  appliedSurge: number;
  isFreeRide: boolean;
  benefitsApplied: string[];
}

// ===========================================
// EVENTS
// ===========================================

export interface SubscriptionCreatedEvent {
  subscriptionId: string;
  userId: string;
  userType: UserType;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodEnd: Date;
}

export interface SubscriptionCancelledEvent {
  subscriptionId: string;
  userId: string;
  plan: SubscriptionPlan;
  cancelledAt: Date;
  reason?: string;
}

export interface SubscriptionRenewedEvent {
  subscriptionId: string;
  userId: string;
  plan: SubscriptionPlan;
  newPeriodEnd: Date;
  amountPaid: number;
}

export interface PaymentFailedEvent {
  subscriptionId: string;
  userId: string;
  amount: number;
  failureReason: string;
  retryDate?: Date;
}

export interface PlanChangedEvent {
  subscriptionId: string;
  userId: string;
  oldPlan: SubscriptionPlan;
  newPlan: SubscriptionPlan;
  changeType: PlanChangeType;
  proration: ProrationDetails;
}

// ===========================================
// STRIPE WEBHOOK EVENTS
// ===========================================

export type StripeWebhookEvent =
  | 'customer.subscription.created'
  | 'customer.subscription.updated'
  | 'customer.subscription.deleted'
  | 'customer.subscription.paused'
  | 'customer.subscription.resumed'
  | 'invoice.paid'
  | 'invoice.payment_failed'
  | 'invoice.upcoming'
  | 'payment_intent.succeeded'
  | 'payment_intent.payment_failed';
