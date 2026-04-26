/**
 * Auth Service — Seed Permissions, Role Mappings, and Default Super Admin
 *
 * Inserts all RBAC permissions, maps them to roles, and creates a default
 * SUPER_ADMIN user for development. Uses ON CONFLICT DO NOTHING for idempotency.
 *
 * Requires the RBAC tables from migration 007_rbac_tables.sql.
 *
 * Usage: npx ts-node src/migrations/seed-permissions.ts
 *   or:  node -r ts-node/register src/migrations/seed-permissions.ts
 */

import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://localhost:5432/rideflow';

// 11 resources x 4 base actions + special permissions
const RESOURCES = [
  'tenants',
  'users',
  'rides',
  'drivers',
  'payments',
  'subscriptions',
  'invoices',
  'analytics',
  'notifications',
  'settings',
  'api_keys',
] as const;

const BASE_ACTIONS = ['create', 'read', 'update', 'delete'] as const;

// Special permissions beyond standard CRUD
const SPECIAL_PERMISSIONS: ReadonlyArray<{ readonly resource: string; readonly action: string; readonly description: string }> = [
  { resource: 'users', action: 'impersonate', description: 'Impersonate another user' },
  { resource: 'users', action: 'export', description: 'Export user data' },
  { resource: 'rides', action: 'cancel', description: 'Cancel any ride' },
  { resource: 'rides', action: 'reassign', description: 'Reassign ride to different driver' },
  { resource: 'payments', action: 'refund', description: 'Issue payment refunds' },
  { resource: 'payments', action: 'export', description: 'Export payment reports' },
  { resource: 'drivers', action: 'suspend', description: 'Suspend a driver account' },
  { resource: 'drivers', action: 'approve', description: 'Approve driver onboarding' },
  { resource: 'subscriptions', action: 'cancel', description: 'Cancel a subscription' },
  { resource: 'analytics', action: 'export', description: 'Export analytics data' },
  { resource: 'settings', action: 'manage', description: 'Manage system settings' },
  { resource: 'api_keys', action: 'revoke', description: 'Revoke API keys' },
  { resource: 'tenants', action: 'manage_billing', description: 'Manage tenant billing' },
  { resource: 'tenants', action: 'manage_members', description: 'Manage tenant members' },
] as const;

// Role-permission mappings
// SUPER_ADMIN: all permissions
// ADMIN: most permissions (no impersonate, no manage system settings)
// USER: read + limited write on own resources
// GUEST: read-only on public resources
const ROLE_GRANTS: Readonly<Record<string, ReadonlyArray<{ readonly resource: string; readonly action: string }>>> = {
  SUPER_ADMIN: [], // Dynamically granted ALL permissions
  ADMIN: [
    // Full CRUD on most resources
    ...RESOURCES.filter(r => r !== 'settings').flatMap(r => BASE_ACTIONS.map(a => ({ resource: r, action: a }))),
    // Settings: read only
    { resource: 'settings', action: 'read' },
    // Special permissions for admins
    { resource: 'rides', action: 'cancel' },
    { resource: 'rides', action: 'reassign' },
    { resource: 'payments', action: 'refund' },
    { resource: 'payments', action: 'export' },
    { resource: 'drivers', action: 'suspend' },
    { resource: 'drivers', action: 'approve' },
    { resource: 'subscriptions', action: 'cancel' },
    { resource: 'analytics', action: 'export' },
    { resource: 'api_keys', action: 'revoke' },
    { resource: 'tenants', action: 'manage_members' },
    { resource: 'users', action: 'export' },
  ],
  USER: [
    // Read on most resources
    ...['users', 'rides', 'drivers', 'payments', 'notifications', 'analytics'].map(r => ({ resource: r, action: 'read' })),
    // Limited write
    { resource: 'rides', action: 'create' },
    { resource: 'rides', action: 'update' },
    { resource: 'rides', action: 'cancel' },
    { resource: 'users', action: 'update' }, // own profile
    { resource: 'notifications', action: 'update' }, // mark as read
    { resource: 'payments', action: 'create' },
  ],
  GUEST: [
    { resource: 'rides', action: 'read' },
    { resource: 'drivers', action: 'read' },
    { resource: 'analytics', action: 'read' },
  ],
};

// Default dev super admin
const DEV_SUPER_ADMIN = {
  userId: '30000000-0000-0000-0000-000000000001',
  tenantId: '10000000-0000-0000-0000-000000000001',
  role: 'SUPER_ADMIN',
} as const;

async function seedPermissions(client: Client): Promise<void> {
  console.log('Seeding permissions...');

  // Base CRUD permissions
  for (const resource of RESOURCES) {
    for (const action of BASE_ACTIONS) {
      const description = `${action} ${resource}`;
      await client.query(
        `INSERT INTO permissions (resource, action, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (resource, action) DO NOTHING`,
        [resource, action, description]
      );
    }
  }

  // Special permissions
  for (const perm of SPECIAL_PERMISSIONS) {
    await client.query(
      `INSERT INTO permissions (resource, action, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (resource, action) DO NOTHING`,
      [perm.resource, perm.action, perm.description]
    );
  }

  const result = await client.query('SELECT COUNT(*) as count FROM permissions');
  console.log(`  Total permissions: ${result.rows[0].count}`);
}

async function seedRolePermissions(client: Client): Promise<void> {
  console.log('Seeding role-permission mappings...');

  // SUPER_ADMIN gets all permissions
  const allPerms = await client.query('SELECT id, resource, action FROM permissions');
  for (const perm of allPerms.rows) {
    await client.query(
      `INSERT INTO role_permissions (role, permission_id)
       VALUES ($1, $2)
       ON CONFLICT (role, permission_id) DO NOTHING`,
      ['SUPER_ADMIN', perm.id]
    );
  }
  console.log(`  SUPER_ADMIN: ${allPerms.rows.length} permissions`);

  // Other roles: map specific permissions
  for (const [role, grants] of Object.entries(ROLE_GRANTS)) {
    if (role === 'SUPER_ADMIN') continue;

    let mapped = 0;
    for (const grant of grants) {
      const permResult = await client.query(
        'SELECT id FROM permissions WHERE resource = $1 AND action = $2',
        [grant.resource, grant.action]
      );
      if (permResult.rows.length > 0) {
        await client.query(
          `INSERT INTO role_permissions (role, permission_id)
           VALUES ($1, $2)
           ON CONFLICT (role, permission_id) DO NOTHING`,
          [role, permResult.rows[0].id]
        );
        mapped++;
      }
    }
    console.log(`  ${role}: ${mapped} permissions`);
  }
}

async function seedDevSuperAdmin(client: Client): Promise<void> {
  console.log('Seeding default SUPER_ADMIN user role...');

  await client.query(
    `INSERT INTO user_roles (user_id, tenant_id, role)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, tenant_id, role) DO NOTHING`,
    [DEV_SUPER_ADMIN.userId, DEV_SUPER_ADMIN.tenantId, DEV_SUPER_ADMIN.role]
  );
  console.log(`  Dev SUPER_ADMIN: user=${DEV_SUPER_ADMIN.userId} tenant=${DEV_SUPER_ADMIN.tenantId}`);
}

async function main(): Promise<void> {
  console.log('=== Auth Service — Seed Permissions ===\n');

  const client = new Client({ connectionString: DATABASE_URL });

  try {
    await client.connect();
    console.log(`Connected to: ${DATABASE_URL.replace(/\/\/.*@/, '//***@')}\n`);

    await seedPermissions(client);
    console.log('');
    await seedRolePermissions(client);
    console.log('');
    await seedDevSuperAdmin(client);

    console.log('\n=== Seed complete ===');
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
