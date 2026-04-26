// ===========================================
// SUBSCRIPTION SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Money } from './common.js';

/**
 * Subscription tier
 */
export enum SubscriptionTier {
  FREE = 'free',
  BASIC = 'basic',
  PREMIUM = 'premium',
  VIP = 'vip',
}

/**
 * Billing interval
 */
export enum BillingInterval {
  WEEKLY = 'weekly',
  MONTHLY = 'monthly',
  QUARTERLY = 'quarterly',
  YEARLY = 'yearly',
}

/**
 * Subscription status
 */
export enum SubscriptionStatus {
  ACTIVE = 'active',
  PAUSED = 'paused',
  CANCELLED = 'cancelled',
  EXPIRED = 'expired',
  PAST_DUE = 'past_due',
  TRIALING = 'trialing',
}

/**
 * Plan change type
 */
export enum PlanChangeType {
  UPGRADE = 'upgrade',
  DOWNGRADE = 'downgrade',
  SAME_TIER = 'same_tier',
  INTERVAL_CHANGE = 'interval_change',
}

/**
 * Subscription plan
 */
export interface SubscriptionPlan extends BaseEntity {
  name: string;
  tier: SubscriptionTier;
  interval: BillingInterval;
  price: Money;
  description: string;
  features: string[];
  benefits: PlanBenefit[];
  trialDays: number;
  isPopular: boolean;
  isActive: boolean;
  stripePriceId?: string;
  maxCancellationsPerMonth?: number;
  discountPercentage?: number;
  prioritySupport: boolean;
  exclusiveOffers: boolean;
}

/**
 * Plan benefit
 */
export interface PlanBenefit {
  id: string;
  name: string;
  description: string;
  value: string | number | boolean;
  type: 'discount' | 'feature' | 'limit' | 'access';
}

/**
 * User subscription
 */
export interface Subscription extends BaseEntity {
  userId: UUID;
  planId: UUID;
  plan?: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: Date;
  cancellationReason?: string;
  trialStart?: Date;
  trialEnd?: Date;
  pausedAt?: Date;
  resumesAt?: Date;
  stripeSubscriptionId?: string;
  stripeCustomerId?: string;
  paymentMethodId?: UUID;
  nextBillingAmount?: Money;
}

/**
 * Subscription invoice
 */
export interface SubscriptionInvoice extends BaseEntity {
  subscriptionId: UUID;
  userId: UUID;
  invoiceNumber: string;
  amount: Money;
  status: 'draft' | 'open' | 'paid' | 'void' | 'uncollectible';
  periodStart: Date;
  periodEnd: Date;
  dueDate: Date;
  paidAt?: Date;
  stripeInvoiceId?: string;
  pdfUrl?: string;
  items: {
    description: string;
    amount: Money;
    quantity: number;
  }[];
}

/**
 * Proration details
 */
export interface ProrationDetails {
  currentPlanDaysRemaining: number;
  currentPlanDailyRate: number;
  currentPlanCredit: number;
  newPlanDailyRate: number;
  newPlanCharge: number;
  netAmount: number;
  effectiveDate: Date;
}

/**
 * Benefits comparison for plan change
 */
export interface BenefitsComparison {
  benefitName: string;
  currentValue: string | number | boolean;
  newValue: string | number | boolean;
  change: 'improved' | 'reduced' | 'unchanged' | 'added' | 'removed';
}

/**
 * Plan change preview
 */
export interface PlanChangePreview {
  currentPlan: SubscriptionPlan;
  newPlan: SubscriptionPlan;
  changeType: PlanChangeType;
  proration: ProrationDetails;
  benefitsChanges: BenefitsComparison[];
  immediateCharge?: Money;
  nextBillingDate: Date;
  nextBillingAmount: Money;
  warnings: string[];
}

/**
 * Plan change request
 */
export interface PlanChangeRequest {
  userId: UUID;
  newPlanId: UUID;
  immediate?: boolean;
}

/**
 * Plan change result
 */
export interface PlanChangeResult {
  subscription: Subscription;
  previousPlan: SubscriptionPlan;
  newPlan: SubscriptionPlan;
  changeType: PlanChangeType;
  proration?: ProrationDetails;
  chargeAmount?: Money;
  effectiveDate: Date;
}

/**
 * Subscription usage
 */
export interface SubscriptionUsage extends BaseEntity {
  subscriptionId: UUID;
  userId: UUID;
  period: {
    start: Date;
    end: Date;
  };
  ridesWithDiscount: number;
  cancellationsUsed: number;
  savingsAmount: Money;
  benefitsUsed: {
    benefitId: string;
    usageCount: number;
    savingsAmount: Money;
  }[];
}

/**
 * Subscription statistics
 */
export interface SubscriptionStats {
  userId: UUID;
  currentPlan: string;
  memberSince: Date;
  totalSaved: Money;
  ridesWithBenefits: number;
  currentPeriodUsage: SubscriptionUsage;
  lifetimeUsage: {
    totalRides: number;
    totalSavings: Money;
    avgMonthlySavings: Money;
  };
}

/**
 * Pause subscription request
 */
export interface PauseSubscriptionRequest {
  userId: UUID;
  resumeDate?: Date;
  reason?: string;
}

/**
 * Cancel subscription request
 */
export interface CancelSubscriptionRequest {
  userId: UUID;
  reason?: string;
  feedback?: string;
  immediate?: boolean;
}

/**
 * Subscription event record (database entity)
 */
export interface SubscriptionEventRecord extends BaseEntity {
  subscriptionId: UUID;
  userId: UUID;
  type: 'created' | 'renewed' | 'upgraded' | 'downgraded' | 'paused' | 'resumed' | 'cancelled' | 'expired' | 'payment_failed';
  previousPlanId?: UUID;
  newPlanId?: UUID;
  metadata?: Record<string, unknown>;
}
