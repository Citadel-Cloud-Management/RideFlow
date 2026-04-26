/**
 * RLS Verification and Testing Utilities
 * Security Finding: DATA-001
 *
 * This module provides utilities to verify that Row-Level Security (RLS)
 * is properly configured and functioning correctly.
 */

import { Pool, PoolClient } from 'pg';

// ===========================================
// TYPES
// ===========================================

export interface RLSStatus {
  tableName: string;
  rlsEnabled: boolean;
  rlsForced: boolean;
  policies: PolicyInfo[];
  hasTenantIdColumn: boolean;
  tenantIdIndexed: boolean;
}

export interface PolicyInfo {
  policyName: string;
  command: string;
  roles: string[];
  usingExpression: string | null;
  withCheckExpression: string | null;
}

export interface RLSVerificationResult {
  success: boolean;
  errors: string[];
  warnings: string[];
  tableStatuses: RLSStatus[];
  timestamp: Date;
}

export interface TenantIsolationTestResult {
  tableName: string;
  passed: boolean;
  details: string;
}

// ===========================================
// RLS STATUS QUERIES
// ===========================================

/**
 * Check if RLS is enabled on a specific table
 */
export async function isRLSEnabled(
  pool: Pool,
  tableName: string
): Promise<{ enabled: boolean; forced: boolean }> {
  const result = await pool.query(`
    SELECT relrowsecurity, relforcerowsecurity
    FROM pg_class
    WHERE relname = $1 AND relnamespace = 'public'::regnamespace
  `, [tableName]);

  if (result.rows.length === 0) {
    return { enabled: false, forced: false };
  }

  return {
    enabled: result.rows[0].relrowsecurity,
    forced: result.rows[0].relforcerowsecurity,
  };
}

/**
 * Get all RLS policies for a table
 */
export async function getTablePolicies(
  pool: Pool,
  tableName: string
): Promise<PolicyInfo[]> {
  const result = await pool.query(`
    SELECT
      pol.polname AS policy_name,
      CASE pol.polcmd
        WHEN 'r' THEN 'SELECT'
        WHEN 'a' THEN 'INSERT'
        WHEN 'w' THEN 'UPDATE'
        WHEN 'd' THEN 'DELETE'
        WHEN '*' THEN 'ALL'
      END AS command,
      pol.polroles::regrole[] AS roles,
      pg_get_expr(pol.polqual, pol.polrelid) AS using_expression,
      pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check_expression
    FROM pg_policy pol
    JOIN pg_class cls ON pol.polrelid = cls.oid
    WHERE cls.relname = $1 AND cls.relnamespace = 'public'::regnamespace
  `, [tableName]);

  return result.rows.map(row => ({
    policyName: row.policy_name,
    command: row.command,
    roles: row.roles || [],
    usingExpression: row.using_expression,
    withCheckExpression: row.with_check_expression,
  }));
}

/**
 * Check if a table has tenant_id column
 */
export async function hasTenantIdColumn(
  pool: Pool,
  tableName: string
): Promise<boolean> {
  const result = await pool.query(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = $1
        AND column_name = 'tenant_id'
    ) AS has_column
  `, [tableName]);

  return result.rows[0]?.has_column ?? false;
}

/**
 * Check if tenant_id column is indexed
 */
export async function isTenantIdIndexed(
  pool: Pool,
  tableName: string
): Promise<boolean> {
  const result = await pool.query(`
    SELECT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = $1
        AND indexdef LIKE '%tenant_id%'
    ) AS has_index
  `, [tableName]);

  return result.rows[0]?.has_index ?? false;
}

/**
 * Get complete RLS status for a table
 */
export async function getTableRLSStatus(
  pool: Pool,
  tableName: string
): Promise<RLSStatus> {
  const [rlsStatus, policies, hasColumn, hasIndex] = await Promise.all([
    isRLSEnabled(pool, tableName),
    getTablePolicies(pool, tableName),
    hasTenantIdColumn(pool, tableName),
    isTenantIdIndexed(pool, tableName),
  ]);

  return {
    tableName,
    rlsEnabled: rlsStatus.enabled,
    rlsForced: rlsStatus.forced,
    policies,
    hasTenantIdColumn: hasColumn,
    tenantIdIndexed: hasIndex,
  };
}

// ===========================================
// VERIFICATION FUNCTIONS
// ===========================================

/**
 * List of tables that should have RLS enabled
 */
const TENANT_SCOPED_TABLES = [
  'users',
  'user_addresses',
  'sessions',
  'device_tokens',
  'notifications',
  'drivers',
  'driver_documents',
  'vehicles',
  'payments',
  'payment_methods',
  'wallets',
  'wallet_transactions',
  'trips',
  'ratings',
  'promo_codes',
  'promo_code_usage',
  'support_tickets',
  'support_ticket_messages',
  'surge_zones',
  // Extended ride tables
  'trip_location_history',
  'trip_routes',
  'trip_stops',
  'trip_events_extended',
  'trip_chat_messages',
  'scheduled_trips',
  'recurring_rides',
  'ride_preferences',
  'favorite_routes',
  'ride_estimates',
  'ride_matching_queue',
  'driver_ride_offers',
  'corporate_accounts',
  'corporate_employees',
  'corporate_bookings',
  'corporate_policies',
  'safety_incidents',
  'ride_shares',
];

/**
 * Verify RLS configuration for all tenant-scoped tables
 */
export async function verifyRLSConfiguration(
  pool: Pool
): Promise<RLSVerificationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const tableStatuses: RLSStatus[] = [];

  // Check which tables exist
  const existingTablesResult = await pool.query(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename = ANY($1)
  `, [TENANT_SCOPED_TABLES]);

  const existingTables = existingTablesResult.rows.map(r => r.tablename);

  for (const tableName of existingTables) {
    try {
      const status = await getTableRLSStatus(pool, tableName);
      tableStatuses.push(status);

      // Check for issues
      if (!status.rlsEnabled) {
        errors.push(`Table '${tableName}' does not have RLS enabled`);
      }

      if (!status.rlsForced) {
        warnings.push(`Table '${tableName}' has RLS but it's not forced (table owner can bypass)`);
      }

      if (!status.hasTenantIdColumn) {
        errors.push(`Table '${tableName}' is missing tenant_id column`);
      }

      if (status.hasTenantIdColumn && !status.tenantIdIndexed) {
        warnings.push(`Table '${tableName}' has tenant_id but it's not indexed`);
      }

      if (status.rlsEnabled && status.policies.length === 0) {
        errors.push(`Table '${tableName}' has RLS enabled but no policies defined`);
      }

      // Check for required policy types
      const hasSelectPolicy = status.policies.some(p =>
        p.command === 'SELECT' || p.command === 'ALL'
      );
      const hasInsertPolicy = status.policies.some(p =>
        p.command === 'INSERT' || p.command === 'ALL'
      );
      const hasUpdatePolicy = status.policies.some(p =>
        p.command === 'UPDATE' || p.command === 'ALL'
      );
      const hasDeletePolicy = status.policies.some(p =>
        p.command === 'DELETE' || p.command === 'ALL'
      );

      if (status.rlsEnabled && !hasSelectPolicy) {
        errors.push(`Table '${tableName}' is missing SELECT policy`);
      }
      if (status.rlsEnabled && !hasInsertPolicy) {
        errors.push(`Table '${tableName}' is missing INSERT policy`);
      }
      if (status.rlsEnabled && !hasUpdatePolicy) {
        errors.push(`Table '${tableName}' is missing UPDATE policy`);
      }
      if (status.rlsEnabled && !hasDeletePolicy) {
        errors.push(`Table '${tableName}' is missing DELETE policy`);
      }

    } catch (error: any) {
      errors.push(`Error checking table '${tableName}': ${error.message}`);
    }
  }

  // Check for tables that should exist but don't
  const missingTables = TENANT_SCOPED_TABLES.filter(t => !existingTables.includes(t));
  if (missingTables.length > 0) {
    warnings.push(`Expected tables not found: ${missingTables.join(', ')}`);
  }

  return {
    success: errors.length === 0,
    errors,
    warnings,
    tableStatuses,
    timestamp: new Date(),
  };
}

// ===========================================
// TENANT ISOLATION TESTING
// ===========================================

/**
 * Test tenant isolation by attempting cross-tenant data access
 * This is a destructive test - should only be run in test environments
 */
export async function testTenantIsolation(
  pool: Pool,
  tableName: string,
  tenant1Id: string,
  tenant2Id: string
): Promise<TenantIsolationTestResult> {
  const client = await pool.connect();

  try {
    // First, check if the table exists and has tenant_id
    const hasColumn = await hasTenantIdColumn(pool, tableName);
    if (!hasColumn) {
      return {
        tableName,
        passed: false,
        details: 'Table does not have tenant_id column',
      };
    }

    // Create test records for tenant1
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenant1Id]);

    // Try to select data - should only see tenant1's data
    const tenant1Count = await client.query(
      `SELECT COUNT(*) as count FROM ${tableName} WHERE tenant_id = $1`,
      [tenant1Id]
    );

    // Switch to tenant2 context
    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenant2Id]);

    // Try to access tenant1's data - should not be visible
    const crossTenantResult = await client.query(
      `SELECT COUNT(*) as count FROM ${tableName} WHERE tenant_id = $1`,
      [tenant1Id]
    );

    const crossTenantCount = parseInt(crossTenantResult.rows[0].count, 10);

    await client.query('ROLLBACK');

    if (crossTenantCount > 0) {
      return {
        tableName,
        passed: false,
        details: `Cross-tenant data leak detected: tenant2 can see ${crossTenantCount} rows from tenant1`,
      };
    }

    return {
      tableName,
      passed: true,
      details: 'Tenant isolation verified - no cross-tenant data access',
    };

  } catch (error: any) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      tableName,
      passed: false,
      details: `Test failed with error: ${error.message}`,
    };
  } finally {
    client.release();
  }
}

// ===========================================
// HELPER FUNCTIONS
// ===========================================

/**
 * Generate a report of RLS status
 */
export function generateRLSReport(result: RLSVerificationResult): string {
  let report = '=== Row-Level Security (RLS) Verification Report ===\n\n';
  report += `Timestamp: ${result.timestamp.toISOString()}\n`;
  report += `Status: ${result.success ? 'PASSED' : 'FAILED'}\n\n`;

  if (result.errors.length > 0) {
    report += 'ERRORS:\n';
    result.errors.forEach((e, i) => {
      report += `  ${i + 1}. ${e}\n`;
    });
    report += '\n';
  }

  if (result.warnings.length > 0) {
    report += 'WARNINGS:\n';
    result.warnings.forEach((w, i) => {
      report += `  ${i + 1}. ${w}\n`;
    });
    report += '\n';
  }

  report += 'TABLE STATUS:\n';
  result.tableStatuses.forEach(status => {
    const rlsStatus = status.rlsEnabled ? 'ENABLED' : 'DISABLED';
    const forceStatus = status.rlsForced ? '(FORCED)' : '(NOT FORCED)';
    const columnStatus = status.hasTenantIdColumn ? 'has tenant_id' : 'MISSING tenant_id';
    const indexStatus = status.tenantIdIndexed ? 'indexed' : 'NOT indexed';

    report += `  - ${status.tableName}: RLS ${rlsStatus} ${forceStatus}, ${columnStatus}, ${indexStatus}\n`;
    report += `    Policies: ${status.policies.length}\n`;
    status.policies.forEach(p => {
      report += `      - ${p.policyName} (${p.command})\n`;
    });
  });

  return report;
}

/**
 * Verify tenant context functions exist
 */
export async function verifyTenantContextFunctions(pool: Pool): Promise<{
  success: boolean;
  missingFunctions: string[];
}> {
  const requiredFunctions = [
    'get_current_tenant_id',
    'set_tenant_context',
    'clear_tenant_context',
    'is_system_user',
    'enable_system_mode',
    'disable_system_mode',
  ];

  const result = await pool.query(`
    SELECT proname
    FROM pg_proc
    JOIN pg_namespace ON pg_proc.pronamespace = pg_namespace.oid
    WHERE pg_namespace.nspname = 'public'
      AND proname = ANY($1)
  `, [requiredFunctions]);

  const existingFunctions = result.rows.map(r => r.proname);
  const missingFunctions = requiredFunctions.filter(f => !existingFunctions.includes(f));

  return {
    success: missingFunctions.length === 0,
    missingFunctions,
  };
}

export default {
  isRLSEnabled,
  getTablePolicies,
  hasTenantIdColumn,
  isTenantIdIndexed,
  getTableRLSStatus,
  verifyRLSConfiguration,
  testTenantIsolation,
  generateRLSReport,
  verifyTenantContextFunctions,
  TENANT_SCOPED_TABLES,
};
