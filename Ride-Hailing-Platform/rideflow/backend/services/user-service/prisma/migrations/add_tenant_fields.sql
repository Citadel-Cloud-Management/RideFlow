-- Migration: Add tenant fields to user-service
-- Adds tenant_id to users table and creates tenant_memberships table
-- for multi-tenant user management.

-- ===========================================
-- 1. ADD TENANT_ID TO USERS TABLE
-- ===========================================

-- Nullable for backwards compatibility with existing users
ALTER TABLE users
  ADD COLUMN tenant_id VARCHAR(64);

-- Index for filtering users by tenant
CREATE INDEX idx_users_tenant_id ON users (tenant_id)
  WHERE tenant_id IS NOT NULL;

-- Composite index for tenant-scoped queries with soft-delete filter
CREATE INDEX idx_users_tenant_id_deleted_at ON users (tenant_id, deleted_at)
  WHERE tenant_id IS NOT NULL;

-- ===========================================
-- 2. CREATE TENANT MEMBERSHIPS TABLE
-- ===========================================

-- Enum for membership status
CREATE TYPE tenant_membership_status AS ENUM ('active', 'invited', 'removed');

-- Enum for tenant-level roles
CREATE TYPE tenant_role AS ENUM ('owner', 'admin', 'member', 'viewer');

CREATE TABLE tenant_memberships (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  tenant_id       VARCHAR(64) NOT NULL,
  role            tenant_role NOT NULL DEFAULT 'member',
  status          tenant_membership_status NOT NULL DEFAULT 'invited',
  invited_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  invited_email   VARCHAR(320),
  joined_at       TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Allow user_id to be null for invitations where the user hasn't signed up yet
-- (invited_email stores the pending invite target)

COMMENT ON TABLE tenant_memberships IS 'Tracks user membership in tenants with role and invitation state';
COMMENT ON COLUMN tenant_memberships.invited_email IS 'Email address used for invitation when user does not yet exist in the system';

-- ===========================================
-- 3. INDEXES ON TENANT_MEMBERSHIPS
-- ===========================================

-- Primary lookup: find members of a tenant
CREATE INDEX idx_tenant_memberships_tenant_id ON tenant_memberships (tenant_id);

-- Find memberships for a specific user
CREATE INDEX idx_tenant_memberships_user_id ON tenant_memberships (user_id)
  WHERE user_id IS NOT NULL;

-- Unique active membership per user per tenant
-- A user can only have one non-removed membership per tenant
CREATE UNIQUE INDEX idx_tenant_memberships_unique_active
  ON tenant_memberships (tenant_id, user_id)
  WHERE status IN ('active', 'invited') AND user_id IS NOT NULL;

-- Lookup pending invitations by email (for matching on signup)
CREATE INDEX idx_tenant_memberships_invited_email
  ON tenant_memberships (invited_email)
  WHERE status = 'invited' AND invited_email IS NOT NULL;

-- Composite: tenant + status for filtered listing
CREATE INDEX idx_tenant_memberships_tenant_status
  ON tenant_memberships (tenant_id, status);

-- ===========================================
-- 4. ROW LEVEL SECURITY (RLS)
-- ===========================================

-- Enable RLS on both tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only see rows matching their tenant_id
-- The application sets the session variable 'app.current_tenant_id' at connection time
CREATE POLICY tenant_isolation_users ON users
  USING (
    tenant_id IS NULL
    OR tenant_id = current_setting('app.current_tenant_id', true)
  );

-- Policy: Memberships visible only within the current tenant
CREATE POLICY tenant_isolation_memberships ON tenant_memberships
  USING (
    tenant_id = current_setting('app.current_tenant_id', true)
  );

-- Service role bypasses RLS (for cross-tenant operations, migrations, admin)
-- The service account role name should match your PostgreSQL service user
-- Uncomment and adjust the role name for your environment:
-- ALTER TABLE users FORCE ROW LEVEL SECURITY;
-- ALTER TABLE tenant_memberships FORCE ROW LEVEL SECURITY;
-- GRANT ALL ON users TO service_role;
-- GRANT ALL ON tenant_memberships TO service_role;

-- ===========================================
-- 5. TRIGGER FOR updated_at ON TENANT_MEMBERSHIPS
-- ===========================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_tenant_memberships_updated_at
  BEFORE UPDATE ON tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
