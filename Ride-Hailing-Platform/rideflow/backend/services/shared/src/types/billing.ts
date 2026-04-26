/**
 * Shared Billing Types
 *
 * Canonical type definitions for billing and subscription domain objects
 * used across billing-service, tenant-service, and onboarding-service.
 *
 * These types mirror the Prisma schema in billing-service and should
 * be kept in sync with prisma/schema.prisma enums and models.
 */

import type { TenantPlan } from './tenant';

// --- Enums (string literal unions for portability) ---

export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'CANCELLED',
  'UNPAID',
  'PAUSED',
] as const;
export type SubscriptionStatus = typeof SUBSCRIPTION_STATUSES[number];

export const INVOICE_STATUSES = ['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'] as const;
export type InvoiceStatus = typeof INVOICE_STATUSES[number];

export const BILLING_INTERVALS = ['monthly', 'annual'] as const;
export type BillingInterval = typeof BILLING_INTERVALS[number];

// --- Core Interfaces ---

export interface Subscription {
  readonly id: string;
  readonly tenantId: string;
  readonly stripeCustomerId: string;
  readonly stripeSubscriptionId: string;
  readonly stripePriceId: string;
  readonly plan: string;
  readonly status: SubscriptionStatus;
  readonly currentPeriodStart: Date;
  readonly currentPeriodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  readonly trialEnd: Date | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface Invoice {
  readonly id: string;
  readonly tenantId: string;
  readonly subscriptionId: string | null;
  readonly stripeInvoiceId: string;
  readonly amountDue: number;
  readonly amountPaid: number;
  readonly currency: string;
  readonly status: InvoiceStatus;
  readonly invoiceUrl: string | null;
  readonly invoicePdf: string | null;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly paidAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UsageMeter {
  readonly id: string;
  readonly tenantId: string;
  readonly metric: string;
  readonly quantity: number;
  readonly period: string;
  readonly reportedToStripe: boolean;
  readonly stripeUsageRecordId: string | null;
  readonly createdAt: Date;
}

// --- DTOs ---

export interface CreateSubscriptionDto {
  readonly tenantId: string;
  readonly email: string;
  readonly name: string;
  readonly plan: TenantPlan;
  readonly interval: BillingInterval;
  readonly paymentMethodId?: string;
}

export interface UpgradeSubscriptionDto {
  readonly tenantId: string;
  readonly newPlan: TenantPlan;
  readonly interval: BillingInterval;
}

// --- Billing Plan Configuration ---

export interface PricingTier {
  readonly name: TenantPlan;
  readonly monthlyPriceId: string;
  readonly annualPriceId: string;
  readonly monthlyPriceCents: number;
  readonly annualPriceCents: number;
  readonly maxDrivers: number;
  readonly maxRidesPerMonth: number;
  readonly features: readonly string[];
}

export interface BillingPlan {
  readonly tiers: readonly PricingTier[];
  readonly trialDays: number;
  readonly currency: string;
}

// --- Webhook ---

export interface WebhookEvent {
  readonly id: string;
  readonly stripeEventId: string;
  readonly eventType: string;
  readonly processed: boolean;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly error: string | null;
  readonly processedAt: Date | null;
  readonly createdAt: Date;
}
