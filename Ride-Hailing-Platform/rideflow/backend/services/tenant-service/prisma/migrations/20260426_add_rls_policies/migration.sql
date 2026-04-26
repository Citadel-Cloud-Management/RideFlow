-- Migration: 20260426_add_rls_policies
-- Purpose: Add Row-Level Security (RLS) policies for multi-tenant isolation
-- Affects: tenant tables (tenants, tenant_members, api_keys, usage_records)
--          and existing tables (users, rides, payments)
--
-- Prerequisites:
--   - Application sets: SET LOCAL app.current_tenant_id = '<uuid>' within transactions
--   - PgBouncer configured in transaction pooling mode
--   - Service accounts connect as the table owner role
--
-- Rollback: See DOWN section at the bottom of this file

BEGIN;

-- ============================================================
-- 1. HELPER FUNCTIONS
-- ============================================================

-- Function to safely retrieve the current tenant ID from the session.
-- Returns NULL when no tenant context is set, preventing errors in
-- policies when the variable has not been initialized.
CREATE OR REPLACE FUNCTION get_current_tenant_id()
RETURNS uuid AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
  WHEN undefined_object THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Function to check if the current session is running as a system user.
-- System users bypass tenant-scoped policies for cross-tenant operations
-- such as migrations, background jobs, and admin tooling.
CREATE OR REPLACE FUNCTION is_rls_system_user()
RETURNS boolean AS $$
BEGIN
  RETURN COALESCE(current_setting('app.is_system_user', true), 'false') = 'true';
EXCEPTION
  WHEN undefined_object THEN
    RETURN false;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================
-- 2. ADD tenant_id TO EXISTING TABLES
-- ============================================================

-- We use a default tenant ID for existing rows that predate multi-tenancy.
-- This "legacy" UUID is deterministic so it can be referenced in seed scripts
-- and data migrations. Replace with a real tenant ID via a data migration.
DO $$
DECLARE
  legacy_tenant_id uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  -- users table
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE users ADD COLUMN tenant_id uuid;
    UPDATE users SET tenant_id = legacy_tenant_id WHERE tenant_id IS NULL;
    ALTER TABLE users ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE users ALTER COLUMN tenant_id SET DEFAULT legacy_tenant_id;
  END IF;

  -- rides table
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rides' AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE rides ADD COLUMN tenant_id uuid;
    UPDATE rides SET tenant_id = legacy_tenant_id WHERE tenant_id IS NULL;
    ALTER TABLE rides ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE rides ALTER COLUMN tenant_id SET DEFAULT legacy_tenant_id;
  END IF;

  -- payments table
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE payments ADD COLUMN tenant_id uuid;
    UPDATE payments SET tenant_id = legacy_tenant_id WHERE tenant_id IS NULL;
    ALTER TABLE payments ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE payments ALTER COLUMN tenant_id SET DEFAULT legacy_tenant_id;
  END IF;
END $$;

-- ============================================================
-- 3. INDEXES ON tenant_id COLUMNS
-- ============================================================

-- Existing tables
CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON users (tenant_id);
CREATE INDEX IF NOT EXISTS idx_rides_tenant_id ON rides (tenant_id);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_id ON payments (tenant_id);

-- Tenant-service tables (tenant_members, api_keys, usage_records already have
-- tenant_id via Prisma schema; add explicit single-column indexes if missing)
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant_id ON tenant_members (tenant_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_tenant_id ON api_keys (tenant_id);
CREATE INDEX IF NOT EXISTS idx_usage_records_tenant_id ON usage_records (tenant_id);

-- Composite indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_rides_tenant_status ON rides (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_created ON payments (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_users_tenant_email ON users (tenant_id, email);

-- ============================================================
-- 4. ENABLE RLS ON ALL TABLES
-- ============================================================

-- Tenant-service tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;

ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_members FORCE ROW LEVEL SECURITY;

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys FORCE ROW LEVEL SECURITY;

ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records FORCE ROW LEVEL SECURITY;

-- Existing tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE rides FORCE ROW LEVEL SECURITY;

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

-- ============================================================
-- 5. RLS POLICIES — TENANTS TABLE
-- ============================================================
-- The tenants table is special: rows are scoped by their own id column,
-- not a foreign key. A tenant can only see its own row.

DROP POLICY IF EXISTS tenants_system_bypass ON tenants;
CREATE POLICY tenants_system_bypass ON tenants
  USING (is_rls_system_user());

DROP POLICY IF EXISTS tenants_tenant_select ON tenants;
CREATE POLICY tenants_tenant_select ON tenants
  FOR SELECT
  USING (id = get_current_tenant_id());

DROP POLICY IF EXISTS tenants_tenant_update ON tenants;
CREATE POLICY tenants_tenant_update ON tenants
  FOR UPDATE
  USING (id = get_current_tenant_id())
  WITH CHECK (id = get_current_tenant_id());

-- Tenants cannot INSERT or DELETE their own row via the application.
-- Those operations require system-level access (handled by system_bypass).

-- ============================================================
-- 6. RLS POLICIES — TENANT_MEMBERS TABLE
-- ============================================================

DROP POLICY IF EXISTS tenant_members_system_bypass ON tenant_members;
CREATE POLICY tenant_members_system_bypass ON tenant_members
  USING (is_rls_system_user());

DROP POLICY IF EXISTS tenant_members_tenant_select ON tenant_members;
CREATE POLICY tenant_members_tenant_select ON tenant_members
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS tenant_members_tenant_insert ON tenant_members;
CREATE POLICY tenant_members_tenant_insert ON tenant_members
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS tenant_members_tenant_update ON tenant_members;
CREATE POLICY tenant_members_tenant_update ON tenant_members
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS tenant_members_tenant_delete ON tenant_members;
CREATE POLICY tenant_members_tenant_delete ON tenant_members
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 7. RLS POLICIES — API_KEYS TABLE
-- ============================================================

DROP POLICY IF EXISTS api_keys_system_bypass ON api_keys;
CREATE POLICY api_keys_system_bypass ON api_keys
  USING (is_rls_system_user());

DROP POLICY IF EXISTS api_keys_tenant_select ON api_keys;
CREATE POLICY api_keys_tenant_select ON api_keys
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS api_keys_tenant_insert ON api_keys;
CREATE POLICY api_keys_tenant_insert ON api_keys
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS api_keys_tenant_update ON api_keys;
CREATE POLICY api_keys_tenant_update ON api_keys
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS api_keys_tenant_delete ON api_keys;
CREATE POLICY api_keys_tenant_delete ON api_keys
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 8. RLS POLICIES — USAGE_RECORDS TABLE
-- ============================================================

DROP POLICY IF EXISTS usage_records_system_bypass ON usage_records;
CREATE POLICY usage_records_system_bypass ON usage_records
  USING (is_rls_system_user());

DROP POLICY IF EXISTS usage_records_tenant_select ON usage_records;
CREATE POLICY usage_records_tenant_select ON usage_records
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS usage_records_tenant_insert ON usage_records;
CREATE POLICY usage_records_tenant_insert ON usage_records
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS usage_records_tenant_update ON usage_records;
CREATE POLICY usage_records_tenant_update ON usage_records
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS usage_records_tenant_delete ON usage_records;
CREATE POLICY usage_records_tenant_delete ON usage_records
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 9. RLS POLICIES — USERS TABLE
-- ============================================================

DROP POLICY IF EXISTS users_system_bypass ON users;
CREATE POLICY users_system_bypass ON users
  USING (is_rls_system_user());

DROP POLICY IF EXISTS users_tenant_select ON users;
CREATE POLICY users_tenant_select ON users
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS users_tenant_insert ON users;
CREATE POLICY users_tenant_insert ON users
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS users_tenant_update ON users;
CREATE POLICY users_tenant_update ON users
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS users_tenant_delete ON users;
CREATE POLICY users_tenant_delete ON users
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 10. RLS POLICIES — RIDES TABLE
-- ============================================================

DROP POLICY IF EXISTS rides_system_bypass ON rides;
CREATE POLICY rides_system_bypass ON rides
  USING (is_rls_system_user());

DROP POLICY IF EXISTS rides_tenant_select ON rides;
CREATE POLICY rides_tenant_select ON rides
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS rides_tenant_insert ON rides;
CREATE POLICY rides_tenant_insert ON rides
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS rides_tenant_update ON rides;
CREATE POLICY rides_tenant_update ON rides
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS rides_tenant_delete ON rides;
CREATE POLICY rides_tenant_delete ON rides
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 11. RLS POLICIES — PAYMENTS TABLE
-- ============================================================

DROP POLICY IF EXISTS payments_system_bypass ON payments;
CREATE POLICY payments_system_bypass ON payments
  USING (is_rls_system_user());

DROP POLICY IF EXISTS payments_tenant_select ON payments;
CREATE POLICY payments_tenant_select ON payments
  FOR SELECT
  USING (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS payments_tenant_insert ON payments;
CREATE POLICY payments_tenant_insert ON payments
  FOR INSERT
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS payments_tenant_update ON payments;
CREATE POLICY payments_tenant_update ON payments
  FOR UPDATE
  USING (tenant_id = get_current_tenant_id())
  WITH CHECK (tenant_id = get_current_tenant_id());

DROP POLICY IF EXISTS payments_tenant_delete ON payments;
CREATE POLICY payments_tenant_delete ON payments
  FOR DELETE
  USING (tenant_id = get_current_tenant_id());

-- ============================================================
-- 12. VERIFICATION QUERY (informational, does not affect migration)
-- ============================================================

DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'tenants', 'tenant_members', 'api_keys', 'usage_records',
    'users', 'rides', 'payments'
  ];
  rls_ok boolean;
BEGIN
  FOREACH tbl IN ARRAY tables
  LOOP
    SELECT relrowsecurity AND relforcerowsecurity INTO rls_ok
    FROM pg_class
    WHERE relname = tbl AND relnamespace = 'public'::regnamespace;

    IF NOT COALESCE(rls_ok, false) THEN
      RAISE WARNING 'RLS verification failed for table: %', tbl;
    END IF;
  END LOOP;
END $$;

COMMIT;

-- ============================================================
-- DOWN / ROLLBACK
-- ============================================================
-- To rollback this migration, run the following in a transaction:
--
-- BEGIN;
--
-- -- Drop all RLS policies
-- DROP POLICY IF EXISTS tenants_system_bypass ON tenants;
-- DROP POLICY IF EXISTS tenants_tenant_select ON tenants;
-- DROP POLICY IF EXISTS tenants_tenant_update ON tenants;
--
-- DROP POLICY IF EXISTS tenant_members_system_bypass ON tenant_members;
-- DROP POLICY IF EXISTS tenant_members_tenant_select ON tenant_members;
-- DROP POLICY IF EXISTS tenant_members_tenant_insert ON tenant_members;
-- DROP POLICY IF EXISTS tenant_members_tenant_update ON tenant_members;
-- DROP POLICY IF EXISTS tenant_members_tenant_delete ON tenant_members;
--
-- DROP POLICY IF EXISTS api_keys_system_bypass ON api_keys;
-- DROP POLICY IF EXISTS api_keys_tenant_select ON api_keys;
-- DROP POLICY IF EXISTS api_keys_tenant_insert ON api_keys;
-- DROP POLICY IF EXISTS api_keys_tenant_update ON api_keys;
-- DROP POLICY IF EXISTS api_keys_tenant_delete ON api_keys;
--
-- DROP POLICY IF EXISTS usage_records_system_bypass ON usage_records;
-- DROP POLICY IF EXISTS usage_records_tenant_select ON usage_records;
-- DROP POLICY IF EXISTS usage_records_tenant_insert ON usage_records;
-- DROP POLICY IF EXISTS usage_records_tenant_update ON usage_records;
-- DROP POLICY IF EXISTS usage_records_tenant_delete ON usage_records;
--
-- DROP POLICY IF EXISTS users_system_bypass ON users;
-- DROP POLICY IF EXISTS users_tenant_select ON users;
-- DROP POLICY IF EXISTS users_tenant_insert ON users;
-- DROP POLICY IF EXISTS users_tenant_update ON users;
-- DROP POLICY IF EXISTS users_tenant_delete ON users;
--
-- DROP POLICY IF EXISTS rides_system_bypass ON rides;
-- DROP POLICY IF EXISTS rides_tenant_select ON rides;
-- DROP POLICY IF EXISTS rides_tenant_insert ON rides;
-- DROP POLICY IF EXISTS rides_tenant_update ON rides;
-- DROP POLICY IF EXISTS rides_tenant_delete ON rides;
--
-- DROP POLICY IF EXISTS payments_system_bypass ON payments;
-- DROP POLICY IF EXISTS payments_tenant_select ON payments;
-- DROP POLICY IF EXISTS payments_tenant_insert ON payments;
-- DROP POLICY IF EXISTS payments_tenant_update ON payments;
-- DROP POLICY IF EXISTS payments_tenant_delete ON payments;
--
-- -- Disable RLS
-- ALTER TABLE tenants DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE tenant_members DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE api_keys DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE usage_records DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE users DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE rides DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE payments DISABLE ROW LEVEL SECURITY;
--
-- -- Remove tenant_id from existing tables
-- ALTER TABLE users DROP COLUMN IF EXISTS tenant_id;
-- ALTER TABLE rides DROP COLUMN IF EXISTS tenant_id;
-- ALTER TABLE payments DROP COLUMN IF EXISTS tenant_id;
--
-- -- Drop indexes
-- DROP INDEX IF EXISTS idx_users_tenant_id;
-- DROP INDEX IF EXISTS idx_rides_tenant_id;
-- DROP INDEX IF EXISTS idx_payments_tenant_id;
-- DROP INDEX IF EXISTS idx_tenant_members_tenant_id;
-- DROP INDEX IF EXISTS idx_api_keys_tenant_id;
-- DROP INDEX IF EXISTS idx_usage_records_tenant_id;
-- DROP INDEX IF EXISTS idx_rides_tenant_status;
-- DROP INDEX IF EXISTS idx_payments_tenant_created;
-- DROP INDEX IF EXISTS idx_users_tenant_email;
--
-- -- Drop helper functions
-- DROP FUNCTION IF EXISTS get_current_tenant_id();
-- DROP FUNCTION IF EXISTS is_rls_system_user();
--
-- COMMIT;
