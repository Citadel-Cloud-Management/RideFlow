/**
 * Tenant Service Seed Script
 *
 * Creates default development tenant, demo tenants, members, API keys, and usage records.
 * Idempotent — safe to run multiple times via prisma.upsert.
 *
 * Usage: npx ts-node prisma/seed.ts
 */

import { PrismaClient, TenantStatus, TenantPlan, TenantIsolation, MemberRole } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';

const prisma = new PrismaClient();

// Deterministic UUIDs for repeatable seeding
const TENANT_IDS = {
  rideflowDev: '10000000-0000-0000-0000-000000000001',
  metroRidesLagos: '10000000-0000-0000-0000-000000000002',
  cityMoveBangkok: '10000000-0000-0000-0000-000000000003',
  quickCabNairobi: '10000000-0000-0000-0000-000000000004',
} as const;

const MEMBER_IDS = {
  devSuperAdmin: '20000000-0000-0000-0000-000000000001',
  devAdmin: '20000000-0000-0000-0000-000000000002',
  lagosAdmin: '20000000-0000-0000-0000-000000000003',
  lagosUser: '20000000-0000-0000-0000-000000000004',
  bangkokAdmin: '20000000-0000-0000-0000-000000000005',
  bangkokUser: '20000000-0000-0000-0000-000000000006',
  nairobiAdmin: '20000000-0000-0000-0000-000000000007',
} as const;

const USER_IDS = {
  superAdmin: '30000000-0000-0000-0000-000000000001',
  devAdmin: '30000000-0000-0000-0000-000000000002',
  lagosAdmin: '30000000-0000-0000-0000-000000000003',
  lagosUser: '30000000-0000-0000-0000-000000000004',
  bangkokAdmin: '30000000-0000-0000-0000-000000000005',
  bangkokUser: '30000000-0000-0000-0000-000000000006',
  nairobiAdmin: '30000000-0000-0000-0000-000000000007',
} as const;

const API_KEY_IDS = {
  devPrimary: '40000000-0000-0000-0000-000000000001',
  devReadOnly: '40000000-0000-0000-0000-000000000002',
  lagosProduction: '40000000-0000-0000-0000-000000000003',
  bangkokProduction: '40000000-0000-0000-0000-000000000004',
} as const;

const USAGE_RECORD_IDS = {
  devRidesJan: '50000000-0000-0000-0000-000000000001',
  devRidesFeb: '50000000-0000-0000-0000-000000000002',
  devDriversJan: '50000000-0000-0000-0000-000000000003',
  lagosRidesJan: '50000000-0000-0000-0000-000000000004',
  lagosRidesFeb: '50000000-0000-0000-0000-000000000005',
  bangkokRidesJan: '50000000-0000-0000-0000-000000000006',
  nairobiRidesJan: '50000000-0000-0000-0000-000000000007',
} as const;

function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

async function seedTenants(): Promise<void> {
  console.log('Seeding tenants...');

  const tenants = [
    {
      id: TENANT_IDS.rideflowDev,
      name: 'RideFlow Dev',
      slug: 'rideflow-dev',
      domain: 'dev.rideflow.local',
      status: TenantStatus.ACTIVE,
      plan: TenantPlan.ENTERPRISE,
      isolation: TenantIsolation.RLS,
      maxDrivers: 500,
      maxRidesPerMonth: 50000,
      activatedAt: new Date('2026-01-01T00:00:00Z'),
      settings: JSON.stringify({ timezone: 'UTC', currency: 'USD' }),
      featureFlags: JSON.stringify({ surgeEnabled: true, poolingEnabled: true, aiMatching: true }),
      metadata: JSON.stringify({ environment: 'development' }),
    },
    {
      id: TENANT_IDS.metroRidesLagos,
      name: 'Metro Rides Lagos',
      slug: 'metro-rides-lagos',
      domain: 'metro.rides.ng',
      status: TenantStatus.ACTIVE,
      plan: TenantPlan.GROWTH,
      isolation: TenantIsolation.RLS,
      maxDrivers: 100,
      maxRidesPerMonth: 10000,
      activatedAt: new Date('2026-02-15T00:00:00Z'),
      settings: JSON.stringify({ timezone: 'Africa/Lagos', currency: 'NGN' }),
      featureFlags: JSON.stringify({ surgeEnabled: true, poolingEnabled: false, aiMatching: false }),
      metadata: JSON.stringify({ region: 'west-africa' }),
    },
    {
      id: TENANT_IDS.cityMoveBangkok,
      name: 'CityMove Bangkok',
      slug: 'citymove-bangkok',
      domain: 'citymove.co.th',
      status: TenantStatus.ACTIVE,
      plan: TenantPlan.ENTERPRISE,
      isolation: TenantIsolation.SCHEMA,
      maxDrivers: 300,
      maxRidesPerMonth: 30000,
      activatedAt: new Date('2026-01-20T00:00:00Z'),
      settings: JSON.stringify({ timezone: 'Asia/Bangkok', currency: 'THB' }),
      featureFlags: JSON.stringify({ surgeEnabled: true, poolingEnabled: true, aiMatching: true }),
      metadata: JSON.stringify({ region: 'southeast-asia' }),
    },
    {
      id: TENANT_IDS.quickCabNairobi,
      name: 'QuickCab Nairobi',
      slug: 'quickcab-nairobi',
      domain: null,
      status: TenantStatus.TRIAL,
      plan: TenantPlan.STARTER,
      isolation: TenantIsolation.RLS,
      maxDrivers: 25,
      maxRidesPerMonth: 1000,
      trialEndsAt: new Date('2026-05-15T00:00:00Z'),
      settings: JSON.stringify({ timezone: 'Africa/Nairobi', currency: 'KES' }),
      featureFlags: JSON.stringify({ surgeEnabled: false, poolingEnabled: false, aiMatching: false }),
      metadata: JSON.stringify({ region: 'east-africa' }),
    },
  ];

  for (const tenant of tenants) {
    await prisma.tenant.upsert({
      where: { id: tenant.id },
      update: {
        name: tenant.name,
        slug: tenant.slug,
        domain: tenant.domain,
        status: tenant.status,
        plan: tenant.plan,
        isolation: tenant.isolation,
        maxDrivers: tenant.maxDrivers,
        maxRidesPerMonth: tenant.maxRidesPerMonth,
        settings: tenant.settings,
        featureFlags: tenant.featureFlags,
        metadata: tenant.metadata,
      },
      create: tenant,
    });
    console.log(`  Tenant: ${tenant.name} (${tenant.slug})`);
  }
}

async function seedMembers(): Promise<void> {
  console.log('Seeding tenant members...');

  const members = [
    // RideFlow Dev
    {
      id: MEMBER_IDS.devSuperAdmin,
      tenantId: TENANT_IDS.rideflowDev,
      userId: USER_IDS.superAdmin,
      role: MemberRole.SUPER_ADMIN,
    },
    {
      id: MEMBER_IDS.devAdmin,
      tenantId: TENANT_IDS.rideflowDev,
      userId: USER_IDS.devAdmin,
      role: MemberRole.ADMIN,
    },
    // Metro Rides Lagos
    {
      id: MEMBER_IDS.lagosAdmin,
      tenantId: TENANT_IDS.metroRidesLagos,
      userId: USER_IDS.lagosAdmin,
      role: MemberRole.ADMIN,
    },
    {
      id: MEMBER_IDS.lagosUser,
      tenantId: TENANT_IDS.metroRidesLagos,
      userId: USER_IDS.lagosUser,
      role: MemberRole.USER,
    },
    // CityMove Bangkok
    {
      id: MEMBER_IDS.bangkokAdmin,
      tenantId: TENANT_IDS.cityMoveBangkok,
      userId: USER_IDS.bangkokAdmin,
      role: MemberRole.ADMIN,
    },
    {
      id: MEMBER_IDS.bangkokUser,
      tenantId: TENANT_IDS.cityMoveBangkok,
      userId: USER_IDS.bangkokUser,
      role: MemberRole.USER,
    },
    // QuickCab Nairobi
    {
      id: MEMBER_IDS.nairobiAdmin,
      tenantId: TENANT_IDS.quickCabNairobi,
      userId: USER_IDS.nairobiAdmin,
      role: MemberRole.ADMIN,
    },
  ];

  for (const member of members) {
    await prisma.tenantMember.upsert({
      where: {
        tenantId_userId: {
          tenantId: member.tenantId,
          userId: member.userId,
        },
      },
      update: { role: member.role },
      create: member,
    });
    console.log(`  Member: ${member.userId} -> ${member.role} in tenant ${member.tenantId.slice(-1)}`);
  }
}

async function seedApiKeys(): Promise<void> {
  console.log('Seeding API keys...');

  const apiKeys = [
    {
      id: API_KEY_IDS.devPrimary,
      tenantId: TENANT_IDS.rideflowDev,
      name: 'Development Primary',
      rawKey: 'rf_dev_pk_00000000000000000000000000000001',
      scopes: ['read', 'write', 'admin'],
      rateLimit: 1000,
    },
    {
      id: API_KEY_IDS.devReadOnly,
      tenantId: TENANT_IDS.rideflowDev,
      name: 'Development Read-Only',
      rawKey: 'rf_dev_ro_00000000000000000000000000000002',
      scopes: ['read'],
      rateLimit: 500,
    },
    {
      id: API_KEY_IDS.lagosProduction,
      tenantId: TENANT_IDS.metroRidesLagos,
      name: 'Lagos Production',
      rawKey: 'rf_lagos_pk_000000000000000000000000000003',
      scopes: ['read', 'write'],
      rateLimit: 200,
    },
    {
      id: API_KEY_IDS.bangkokProduction,
      tenantId: TENANT_IDS.cityMoveBangkok,
      name: 'Bangkok Production',
      rawKey: 'rf_bkk_pk_0000000000000000000000000000004',
      scopes: ['read', 'write', 'admin'],
      rateLimit: 500,
    },
  ];

  for (const apiKey of apiKeys) {
    const keyHash = hashApiKey(apiKey.rawKey);
    const keyPrefix = apiKey.rawKey.slice(0, 12);

    await prisma.apiKey.upsert({
      where: { id: apiKey.id },
      update: {
        name: apiKey.name,
        scopes: apiKey.scopes,
        rateLimit: apiKey.rateLimit,
      },
      create: {
        id: apiKey.id,
        tenantId: apiKey.tenantId,
        name: apiKey.name,
        keyHash,
        keyPrefix,
        scopes: apiKey.scopes,
        rateLimit: apiKey.rateLimit,
      },
    });
    console.log(`  API Key: ${apiKey.name} (${keyPrefix}...)`);
  }
}

async function seedUsageRecords(): Promise<void> {
  console.log('Seeding usage records...');

  const records = [
    {
      id: USAGE_RECORD_IDS.devRidesJan,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'rides',
      quantity: 4500,
      period: '2026-01',
      recordedAt: new Date('2026-01-31T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.devRidesFeb,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'rides',
      quantity: 5200,
      period: '2026-02',
      recordedAt: new Date('2026-02-28T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.devDriversJan,
      tenantId: TENANT_IDS.rideflowDev,
      metric: 'active_drivers',
      quantity: 120,
      period: '2026-01',
      recordedAt: new Date('2026-01-31T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.lagosRidesJan,
      tenantId: TENANT_IDS.metroRidesLagos,
      metric: 'rides',
      quantity: 3200,
      period: '2026-01',
      recordedAt: new Date('2026-01-31T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.lagosRidesFeb,
      tenantId: TENANT_IDS.metroRidesLagos,
      metric: 'rides',
      quantity: 3800,
      period: '2026-02',
      recordedAt: new Date('2026-02-28T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.bangkokRidesJan,
      tenantId: TENANT_IDS.cityMoveBangkok,
      metric: 'rides',
      quantity: 12000,
      period: '2026-01',
      recordedAt: new Date('2026-01-31T23:59:59Z'),
    },
    {
      id: USAGE_RECORD_IDS.nairobiRidesJan,
      tenantId: TENANT_IDS.quickCabNairobi,
      metric: 'rides',
      quantity: 150,
      period: '2026-04',
      recordedAt: new Date('2026-04-15T23:59:59Z'),
    },
  ];

  for (const record of records) {
    await prisma.usageRecord.upsert({
      where: { id: record.id },
      update: { quantity: record.quantity },
      create: record,
    });
    console.log(`  Usage: ${record.metric} = ${record.quantity} for ${record.period} (tenant ${record.tenantId.slice(-1)})`);
  }
}

async function main(): Promise<void> {
  console.log('=== Tenant Service Seed ===\n');

  try {
    await seedTenants();
    console.log('');
    await seedMembers();
    console.log('');
    await seedApiKeys();
    console.log('');
    await seedUsageRecords();
    console.log('\n=== Seed complete ===');
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
