-- Migration: Create RBAC Tables
-- Description: Role-Based Access Control with permissions, role_permissions, and user_roles
-- Created: 2026-04-26
--
-- Rollback:
--   DROP INDEX IF EXISTS idx_role_permissions_role;
--   DROP INDEX IF EXISTS idx_user_roles_tenant_id;
--   DROP INDEX IF EXISTS idx_user_roles_user_id;
--   DROP TRIGGER IF EXISTS trigger_update_user_roles_timestamp ON user_roles;
--   DROP FUNCTION IF EXISTS update_user_roles_updated_at();
--   DROP TABLE IF EXISTS user_roles;
--   DROP TABLE IF EXISTS role_permissions;
--   DROP TABLE IF EXISTS permissions;
--   DROP TYPE IF EXISTS app_role;

-- Role enum type
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
        CREATE TYPE app_role AS ENUM ('SUPER_ADMIN', 'ADMIN', 'USER', 'GUEST');
    END IF;
END
$$;

COMMENT ON TYPE app_role IS 'Application-level roles for RBAC';

-- Permissions Table
CREATE TABLE IF NOT EXISTS permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resource VARCHAR(100) NOT NULL,
    action VARCHAR(50) NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    CONSTRAINT uq_permissions_resource_action UNIQUE (resource, action)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_permissions_resource ON permissions(resource);
CREATE INDEX IF NOT EXISTS idx_permissions_action ON permissions(action);

-- Comments
COMMENT ON TABLE permissions IS 'Defines granular permissions as resource-action pairs';
COMMENT ON COLUMN permissions.resource IS 'The resource this permission applies to (e.g. tenants, users, rides)';
COMMENT ON COLUMN permissions.action IS 'The action allowed on the resource (e.g. read, create, update, delete)';

-- Role Permissions Table
CREATE TABLE IF NOT EXISTS role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role VARCHAR(50) NOT NULL,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    CONSTRAINT uq_role_permissions_role_permission UNIQUE (role, permission_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id ON role_permissions(permission_id);

-- Comments
COMMENT ON TABLE role_permissions IS 'Maps roles to their granted permissions';
COMMENT ON COLUMN role_permissions.role IS 'Role name (SUPER_ADMIN, ADMIN, USER, GUEST)';
COMMENT ON COLUMN role_permissions.permission_id IS 'Reference to the permission granted to this role';

-- User Roles Table
CREATE TABLE IF NOT EXISTS user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    tenant_id UUID NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'USER',
    assigned_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    CONSTRAINT uq_user_roles_user_tenant_role UNIQUE (user_id, tenant_id, role)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_tenant_id ON user_roles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_tenant ON user_roles(user_id, tenant_id);

-- Comments
COMMENT ON TABLE user_roles IS 'Assigns roles to users within a tenant context';
COMMENT ON COLUMN user_roles.user_id IS 'The user receiving the role assignment';
COMMENT ON COLUMN user_roles.tenant_id IS 'The tenant scope for this role assignment';
COMMENT ON COLUMN user_roles.role IS 'Assigned role (SUPER_ADMIN, ADMIN, USER, GUEST)';
COMMENT ON COLUMN user_roles.assigned_by IS 'UUID of the user who assigned this role';

-- Trigger for updated_at on user_roles
CREATE OR REPLACE FUNCTION update_user_roles_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_user_roles_timestamp
    BEFORE UPDATE ON user_roles
    FOR EACH ROW
    EXECUTE FUNCTION update_user_roles_updated_at();

-- View: Effective permissions for a user in a tenant
CREATE OR REPLACE VIEW user_effective_permissions AS
SELECT
    ur.user_id,
    ur.tenant_id,
    ur.role,
    p.resource,
    p.action,
    p.id AS permission_id
FROM user_roles ur
JOIN role_permissions rp ON rp.role = ur.role
JOIN permissions p ON p.id = rp.permission_id;

COMMENT ON VIEW user_effective_permissions IS 'Resolved permissions per user per tenant based on their assigned roles';

-- Function: Check if a user has a specific permission in a tenant
CREATE OR REPLACE FUNCTION user_has_permission(
    p_user_id UUID,
    p_tenant_id UUID,
    p_resource VARCHAR,
    p_action VARCHAR
)
RETURNS BOOLEAN AS $$
DECLARE
    has_perm BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1
        FROM user_roles ur
        JOIN role_permissions rp ON rp.role = ur.role
        JOIN permissions p ON p.id = rp.permission_id
        WHERE ur.user_id = p_user_id
            AND ur.tenant_id = p_tenant_id
            AND p.resource = p_resource
            AND p.action = p_action
    ) INTO has_perm;

    RETURN has_perm;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION user_has_permission IS 'Checks whether a user has a specific resource-action permission within a tenant';
