/**
 * Billing Service Seed Script
 *
 * Creates mock subscriptions, invoices, and usage meters for demo tenants.
 * Idempotent — safe to run multiple times via prisma.upsert.
 * Uses deterministic UUIDs so seed is repeatable.
 *
 * Usage: npx ts-node prisma/seed.ts
 */

import { PrismaClient, SubscriptionStatus, InvoiceStatus } from '@prisma/client';

const prisma = new PrismaClient();

// Deterministic UUIDs matching tenant-service seed
const TENANT_IDS = {
  rideflowDev: '10000000-0000-0000-0000-000000000001',
  metroRidesLagos: '10000000-0000-0000-0000-000000000002',
  cityMoveBangkok: '10000000-0000-0000-0000-000000000003',
  quickCabNairobi: '10000000-0000-0000-0000-000000000004',
} as const;

const SUBSCRIPTION_IDS = {
  rideflowDev: '60000000-0000-0000-0000-000000000001',
  metroRidesLagos: '60000000-0000-0000-0000-000000000002',
  cityMoveBangkok: '60000000-0000-0000-0000-000000000003',
  quickCabNairobi: '60000000-0000-0000-0000-000000000004',
} as const;

const INVOICE_IDS = {
  devJan: '70000000-0000-0000-0000-000000000001',
  devFeb: '70000000-0000-0000-0000-000000000002',
  devMar: '70000000-0000-0000-0000-000000000003',
  lagosJan: '70000000-0000-0000-0000-000000000004',
  lagosFeb: '70000000-0000-0000-0000-000000000005',
  bangkokJan: '70000000-0000-0000-0000-000000000006',
  bangkokFeb: '70000000-0000-0000-0000-000000000007',
  bangkokMar: '70000000-0000-0000-0000-000000000008',
  nairobiTrial: '70000000-0000-0000-0000-000000000009',
} as const;

const USAGE_METER_IDS = {
  devRidesJan: '80000000-0000-0000-0000-000000000001',
  devRidesFeb: '80000000-0000-0000-0000-000000000002',
  devApiCallsJan: '80000000-0000-0000-0000-000000000003',
  lagosRidesJan: '80000000-0000-0000-0000-000000000004',
  lagosRidesFeb: '80000000-0000-0000-0000-000000000005',
  bangkokRidesJan: '80000000-0000-0000-0000-000000000006',
  bangkokRidesFeb: '80000000-0000-0000-0000-000000000007',
  nairobiRidesApr: '80000000-0000-0000-0000-000000000008',
} as const;

async function seedSubscriptions(): Promise<void> {
  console.log('Seeding subscriptions...');

  const subscriptions = [
    {
      id: SUBSCRIPTION_IDS.rideflowDev,
      tenantId: TENANT_IDS.rideflowDev,
      stripeCustomerId: 'cus_dev_rideflow_001',
      stripeSubscriptionId: 'sub_dev_rideflow_001',
      stripePriceId: 'price_enterprise_monthly',
      plan: 'ENTERPRISE',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date('2026-04-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-05-01T00:00:00Z'),
      cancelAtPeriodEnd: false,
    },
    {
      id: SUBSCRIPTION_IDS.metroRidesLagos,
      tenantId: TENANT_IDS.metroRidesLagos,
      stripeCustomerId: 'cus_lagos_metro_002',
      stripeSubscriptionId: 'sub_lagos_metro_002',
      stripePriceId: 'price_growth_monthly',
      plan: 'GROWTH',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date('2026-04-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-05-01T00:00:00Z'),
      cancelAtPeriodEnd: false,
    },
    {
      id: SUBSCRIPTION_IDS.cityMoveBangkok,
      tenantId: TENANT_IDS.cityMoveBangkok,
      stripeCustomerId: 'cus_bkk_citymove_003',
      stripeSubscriptionId: 'sub_bkk_citymove_003',
      stripePriceId: 'price_enterprise_monthly',
      plan: 'ENTERPRISE',
      status: SubscriptionStatus.PAST_DUE,
      currentPeriodStart: new Date('2026-03-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-04-01T00:00:00Z'),
      cancelAtPeriodEnd: false,
    },
    {
      id: SUBSCRIPTION_IDS.quickCabNairobi,
      tenantId: TENANT_IDS.quickCabNairobi,
      stripeCustomerId: 'cus_nrb_quickcab_004',
      stripeSubscriptionId: 'sub_nrb_quickcab_004',
      stripePriceId: 'price_starter_monthly',
      plan: 'STARTER',
      status: SubscriptionStatus.TRIALING,
      currentPeriodStart: new Date('2026-04-15T00:00:00Z'),
      currentPeriodEnd: new Date('2026-05-15T00:00:00Z'),
      cancelAtPeriodEnd: false,
      trialEnd: new Date('2026-05-15T00:00:00Z'),
    },
  ];

  for (const sub of subscriptions) {
    await prisma.subscription.upsert({
      where: { id: sub.id },
      update: {
        plan: sub.plan,
        status: sub.status,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
      },
      create: sub,
    });
    console.log(`  Subscription: ${sub.plan} (${sub.status}) for tenant ${sub.tenantId.slice(-1)}`);
  }
}

async function seedInvoices(): Promise<void> {
  console.log('Seeding invoices...');

  const invoices = [
    // RideFlow Dev — paid invoices
    {
      id: INVOICE_IDS.devJan,
      tenantId: TENANT_IDS.rideflowDev,
      subscriptionId: SUBSCRIPTION_IDS.rideflowDev,
      stripeInvoiceId: 'in_dev_2026_01',
      amountDue: 49900,
      amountPaid: 49900,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      periodStart: new Date('2026-01-01T00:00:00Z'),
      periodEnd: new Date('2026-02-01T00:00:00Z'),
      paidAt: new Date('2026-01-01T00:05:00Z'),
    },
    {
      id: INVOICE_IDS.devFeb,
      tenantId: TENANT_IDS.rideflowDev,
      subscriptionId: SUBSCRIPTION_IDS.rideflowDev,
      stripeInvoiceId: 'in_dev_2026_02',
      amountDue: 49900,
      amountPaid: 49900,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      periodStart: new Date('2026-02-01T00:00:00Z'),
      periodEnd: new Date('2026-03-01T00:00:00Z'),
      paidAt: new Date('2026-02-01T00:05:00Z'),
    },
    // RideFlow Dev — open invoice (current period)
    {
      id: INVOICE_IDS.devMar,
      tenantId: TENANT_IDS.rideflowDev,
      subscriptionId: SUBSCRIPTION_IDS.rideflowDev,
      stripeInvoiceId: 'in_dev_2026_03',
      amountDue: 49900,
      amountPaid: 0,
      currency: 'usd',
      status: InvoiceStatus.OPEN,
      periodStart: new Date('2026-03-01T00:00:00Z'),
      periodEnd: new Date('2026-04-01T00:00:00Z'),
    },
    // Metro Rides Lagos — paid and open
    {
      id: INVOICE_IDS.lagosJan,
      tenantId: TENANT_IDS.metroRidesLagos,
      subscriptionId: SUBSCRIPTION_IDS.metroRidesLagos,
      stripeInvoiceId: 'in_lagos_2026_01',
      amountDue: 19900,
      amountPaid: 19900,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      periodStart: new Date('2026-02-15T00:00:00Z'),
      periodEnd: new Date('2026-03-15T00:00:00Z'),
      paidAt: new Date('2026-02-15T00:05:00Z'),
    },
    {
      id: INVOICE_IDS.lagosFeb,
      tenantId: TENANT_IDS.metroRidesLagos,
      subscriptionId: SUBSCRIPTION_IDS.metroRidesLagos,
      stripeInvoiceId: 'in_lagos_2026_02',
      amountDue: 19900,
      amountPaid: 0,
      currency: 'usd',
      status: InvoiceStatus.OPEN,
      periodStart: new Date('2026-03-15T00:00:00Z'),
      periodEnd: new Date('2026-04-15T00:00:00Z'),
    },
    // CityMove Bangkok — paid, open, and draft
    {
      id: INVOICE_IDS.bangkokJan,
      tenantId: TENANT_IDS.cityMoveBangkok,
      subscriptionId: SUBSCRIPTION_IDS.cityMoveBangkok,
      stripeInvoiceId: 'in_bkk_2026_01',
      amountDue: 49900,
      amountPaid: 49900,
      currency: 'usd',
      status: InvoiceStatus.PAID,
      periodStart: new Date('2026-01-20T00:00:00Z'),
      periodEnd: new Date('2026-02-20T00:00:00Z'),
      paidAt: new Date('2026-01-20T00:05:00Z'),
    },
    {
      id: INVOICE_IDS.bangkokFeb,
      tenantId: TENANT_IDS.cityMoveBangkok,
      subscriptionId: SUBSCRIPTION_IDS.cityMoveBangkok,
      stripeInvoiceId: 'in_bkk_2026_02',
      amountDue: 49900,
      amountPaid: 0,
      currency: 'usd',
      status: InvoiceStatus.OPEN,
      periodStart: new Date('2026-02-20T00:00:00Z'),
      periodEnd: new Date('2026-03-20T00:00:00Z'),
    },
    {
      id: INVOICE_IDS.bangkokMar,
      tenantId: TENANT_IDS.cityMoveBangkok,
      subscriptionId: SUBSCRIPTION_IDS.cityMoveBangkok,
      stripeInvoiceId: 'in_bkk_2026_03',
      amountDue: 49900,
      amountPaid: 0,
      currency: 'usd',
      status: InvoiceStatus.DRAFT,
      periodStart: new Date('2026-03-20T00:00:00Z'),
      periodEnd: new Date('2026-04-20T00:00:00Z'),
    },
    // QuickCab Nairobi — draft (trial)
    {
      id: INVOICE_IDS.nairobiTrial,
      tenantId: TENANT_IDS.quickCabNairobi,
      subscriptionId: SUBSCRIPTION_IDS.quickCabNairobi,
      stripeInvoiceId: 'in_nrb_2026_trial',
      amountDue: 0,
      amountPaid: 0,
      currency: 'usd',
      status: InvoiceStatus.DRAFT,
      periodStart: new Date('2026-04-15T00:00:00Z'),
      periodEnd: new Date('2026-05-15T00:00:00Z'),
    },
  ];

  for (const invoice of invoices) {
    await prisma.invoice.upsert({
      where: { id: invoice.id },
      update: {
        amountDue: invoice.amountDue,
        amountPaid: invoice.amountPaid,
        status: invoice.status,
      },
      create: invoice,
    });
    console.log(`  Invoice: ${invoice.stripeInvoiceId} — ${invoice.status} ($${(invoice.amountDue / 100).toFixed(2)})`);
  }
}

async function seedUsageMeters(): Promise<void> {
  console.log('Seeding usage meters...');

  const meters = [
    {
      id: USAGE_METER_IDS.devRidesJan,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'rides',
      quantity: 4500,
      period: '2026-01',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_dev_rides_jan',
    },
    {
      id: USAGE_METER_IDS.devRidesFeb,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'rides',
      quantity: 5200,
      period: '2026-02',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_dev_rides_feb',
    },
    {
      id: USAGE_METER_IDS.devApiCallsJan,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'api_calls',
      quantity: 125000,
      period: '2026-01',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_dev_api_jan',
    },
    {
      id: USAGE_METER_IDS.lagosRidesJan,
      tenantId: TENANT_IDS.metroRidesLagos,
      metric: 'rides',
      quantity: 3200,
      period: '2026-01',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_lagos_rides_jan',
    },
    {
      id: USAGE_METER_IDS.lagosRidesFeb,
      tenantId: TENANT_IDS.metroRidesLagos,
      metric: 'rides',
      quantity: 3800,
      period: '2026-02',
      reportedToStripe: false,
    },
    {
      id: USAGE_METER_IDS.bangkokRidesJan,
      tenantId: TENANT_IDS.cityMoveBangkok,
      metric: 'rides',
      quantity: 12000,
      period: '2026-01',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_bkk_rides_jan',
    },
    {
      id: USAGE_METER_IDS.bangkokRidesFeb,
      tenantId: TENANT_IDS.cityMoveBangkok,
      metric: 'rides',
      quantity: 14500,
      period: '2026-02',
      reportedToStripe: true,
      stripeUsageRecordId: 'mbur_bkk_rides_feb',
    },
    {
      id: USAGE_METER_IDS.nairobiRidesApr,
      tenantId: TENANT_IDS.quickCabNairobi,
      metric: 'rides',
      quantity: 150,
      period: '2026-04',
      reportedToStripe: false,
    },
  ];

  for (const meter of meters) {
    await prisma.usageMeter.upsert({
      where: { id: meter.id },
      update: {
        quantity: meter.quantity,
        reportedToStripe: meter.reportedToStripe,
      },
      create: {
        id: meter.id,
        tenantId: meter.tenantId,
        metric: meter.metric,
        quantity: meter.quantity,
        period: meter.period,
        reportedToStripe: meter.reportedToStripe,
        stripeUsageRecordId: meter.stripeUsageRecordId ?? null,
      },
    });
    console.log(`  Meter: ${meter.metric} = ${meter.quantity} (${meter.period}) reported=${meter.reportedToStripe}`);
  }
}

async function main(): Promise<void> {
  console.log('=== Billing Service Seed ===\n');

  try {
    await seedSubscriptions();
    console.log('');
    await seedInvoices();
    console.log('');
    await seedUsageMeters();
    console.log('\n=== Seed complete ===');
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
