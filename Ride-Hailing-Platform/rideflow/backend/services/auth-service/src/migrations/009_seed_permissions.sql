-- Migration: Seed Default Permissions and Role Mappings
-- Description: Populates permissions table with default resource-action pairs and maps them to roles
-- Created: 2026-04-26
--
-- Rollback:
--   DELETE FROM role_permissions WHERE role IN ('SUPER_ADMIN', 'ADMIN', 'USER', 'GUEST');
--   DELETE FROM permissions WHERE resource IN (
--     'tenants', 'users', 'rides', 'drivers', 'payments',
--     'billing', 'analytics', 'notifications', 'settings',
--     'api_keys', 'feature_flags'
--   );

-- ============================================================================
-- Step 1: Seed permissions (resource + action pairs)
-- ============================================================================

-- Standard CRUD actions for all resources
INSERT INTO permissions (resource, action, description) VALUES
    -- tenants
    ('tenants', 'read', 'View tenant details and configuration'),
    ('tenants', 'create', 'Create new tenants'),
    ('tenants', 'update', 'Update tenant configuration and settings'),
    ('tenants', 'delete', 'Delete or deactivate a tenant'),
    ('tenants', 'impersonate', 'Impersonate a tenant for support and debugging'),

    -- users
    ('users', 'read', 'View user profiles and details'),
    ('users', 'create', 'Create new user accounts'),
    ('users', 'update', 'Update user profiles and settings'),
    ('users', 'delete', 'Delete or deactivate user accounts'),

    -- rides
    ('rides', 'read', 'View ride details and history'),
    ('rides', 'create', 'Request new rides'),
    ('rides', 'update', 'Update ride status and details'),
    ('rides', 'delete', 'Cancel or remove ride records'),

    -- drivers
    ('drivers', 'read', 'View driver profiles, status, and locations'),
    ('drivers', 'create', 'Onboard new drivers'),
    ('drivers', 'update', 'Update driver profiles and status'),
    ('drivers', 'delete', 'Deactivate or remove driver accounts'),

    -- payments
    ('payments', 'read', 'View payment transactions and history'),
    ('payments', 'create', 'Initiate payment transactions'),
    ('payments', 'update', 'Update payment status (refunds, adjustments)'),
    ('payments', 'delete', 'Void or remove payment records'),

    -- billing
    ('billing', 'read', 'View billing information and invoices'),
    ('billing', 'create', 'Create billing entries and invoices'),
    ('billing', 'update', 'Update billing configuration and plans'),
    ('billing', 'delete', 'Remove billing records'),

    -- analytics
    ('analytics', 'read', 'View analytics dashboards and reports'),
    ('analytics', 'create', 'Create custom analytics reports'),
    ('analytics', 'update', 'Update analytics configuration'),
    ('analytics', 'delete', 'Delete custom analytics reports'),
    ('analytics', 'export', 'Export analytics data and reports'),

    -- notifications
    ('notifications', 'read', 'View notification history and templates'),
    ('notifications', 'create', 'Send notifications to users'),
    ('notifications', 'update', 'Update notification templates and preferences'),
    ('notifications', 'delete', 'Delete notification records and templates'),

    -- settings
    ('settings', 'read', 'View system and application settings'),
    ('settings', 'create', 'Create new configuration entries'),
    ('settings', 'update', 'Modify system and application settings'),
    ('settings', 'delete', 'Remove configuration entries'),

    -- api_keys
    ('api_keys', 'read', 'View API key metadata (not the secret)'),
    ('api_keys', 'create', 'Generate new API keys'),
    ('api_keys', 'update', 'Update API key scopes and expiration'),
    ('api_keys', 'delete', 'Revoke API keys'),

    -- feature_flags
    ('feature_flags', 'read', 'View feature flag states'),
    ('feature_flags', 'create', 'Create new feature flags'),
    ('feature_flags', 'update', 'Toggle feature flags on/off'),
    ('feature_flags', 'delete', 'Remove feature flags'),
    ('feature_flags', 'manage', 'Full management of feature flags including rollout rules')
ON CONFLICT (resource, action) DO NOTHING;

-- ============================================================================
-- Step 2: Map permissions to roles
-- ============================================================================

-- SUPER_ADMIN: Gets ALL permissions
INSERT INTO role_permissions (role, permission_id)
SELECT 'SUPER_ADMIN', p.id
FROM permissions p
ON CONFLICT (role, permission_id) DO NOTHING;

-- ADMIN: Gets all permissions EXCEPT tenants.impersonate
INSERT INTO role_permissions (role, permission_id)
SELECT 'ADMIN', p.id
FROM permissions p
WHERE NOT (p.resource = 'tenants' AND p.action = 'impersonate')
ON CONFLICT (role, permission_id) DO NOTHING;

-- USER: read on most resources + limited create
INSERT INTO role_permissions (role, permission_id)
SELECT 'USER', p.id
FROM permissions p
WHERE
    -- Users can read most resources
    (p.action = 'read' AND p.resource IN (
        'users', 'rides', 'drivers', 'payments', 'billing',
        'analytics', 'notifications', 'settings', 'feature_flags'
    ))
    -- Users can create rides and payments (core rider actions)
    OR (p.action = 'create' AND p.resource IN ('rides', 'payments'))
    -- Users can update their own profile and notification preferences
    OR (p.action = 'update' AND p.resource IN ('users', 'notifications'))
ON CONFLICT (role, permission_id) DO NOTHING;

-- GUEST: read-only on a limited set of resources
INSERT INTO role_permissions (role, permission_id)
SELECT 'GUEST', p.id
FROM permissions p
WHERE p.action = 'read'
    AND p.resource IN ('rides', 'drivers', 'settings', 'feature_flags')
ON CONFLICT (role, permission_id) DO NOTHING;

-- ============================================================================
-- Verification view: permission count per role
-- ============================================================================

CREATE OR REPLACE VIEW rbac_role_permission_counts AS
SELECT
    rp.role,
    COUNT(*) AS permission_count
FROM role_permissions rp
GROUP BY rp.role
ORDER BY permission_count DESC;

COMMENT ON VIEW rbac_role_permission_counts IS 'Summary of how many permissions each role has for quick auditing';

-- ============================================================================
-- Verification view: full role-permission matrix
-- ============================================================================

CREATE OR REPLACE VIEW rbac_permission_matrix AS
SELECT
    p.resource,
    p.action,
    BOOL_OR(rp.role = 'SUPER_ADMIN') AS super_admin,
    BOOL_OR(rp.role = 'ADMIN') AS admin,
    BOOL_OR(rp.role = 'USER') AS "user",
    BOOL_OR(rp.role = 'GUEST') AS guest
FROM permissions p
LEFT JOIN role_permissions rp ON rp.permission_id = p.id
GROUP BY p.resource, p.action
ORDER BY p.resource, p.action;

COMMENT ON VIEW rbac_permission_matrix IS 'Full matrix showing which roles have which resource-action permissions';
