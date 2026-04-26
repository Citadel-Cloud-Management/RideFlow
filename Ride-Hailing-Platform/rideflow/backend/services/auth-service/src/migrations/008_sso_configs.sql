-- Migration: Create SSO Configs Table
-- Description: Stores Single Sign-On provider configuration per tenant
-- Created: 2026-04-26
--
-- Rollback:
--   DROP TRIGGER IF EXISTS trigger_update_sso_configs_timestamp ON sso_configs;
--   DROP FUNCTION IF EXISTS update_sso_configs_updated_at();
--   DROP VIEW IF EXISTS active_sso_configs;
--   DROP INDEX IF EXISTS idx_sso_configs_domain;
--   DROP INDEX IF EXISTS idx_sso_configs_tenant;
--   DROP INDEX IF EXISTS idx_sso_configs_provider;
--   DROP INDEX IF EXISTS idx_sso_configs_enabled;
--   DROP TABLE IF EXISTS sso_configs;

-- SSO Configs Table
CREATE TABLE IF NOT EXISTS sso_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    provider VARCHAR(50) NOT NULL,  -- 'google', 'azure_ad', 'okta'
    client_id VARCHAR(500) NOT NULL,
    client_secret_encrypted TEXT NOT NULL,
    domain VARCHAR(253),
    issuer_url VARCHAR(500),
    enabled BOOLEAN DEFAULT true,
    metadata JSONB DEFAULT '{}'::JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    CONSTRAINT uq_sso_configs_tenant_provider UNIQUE (tenant_id, provider)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_sso_configs_tenant ON sso_configs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_sso_configs_domain ON sso_configs(domain);
CREATE INDEX IF NOT EXISTS idx_sso_configs_provider ON sso_configs(provider);
CREATE INDEX IF NOT EXISTS idx_sso_configs_enabled ON sso_configs(enabled);

-- Composite index for domain-based SSO lookup (login flow)
CREATE INDEX IF NOT EXISTS idx_sso_configs_domain_enabled ON sso_configs(domain, enabled)
    WHERE enabled = true;

-- Comments
COMMENT ON TABLE sso_configs IS 'SSO provider configurations per tenant for federated authentication';
COMMENT ON COLUMN sso_configs.tenant_id IS 'Tenant that owns this SSO configuration';
COMMENT ON COLUMN sso_configs.provider IS 'SSO provider identifier: google, azure_ad, okta';
COMMENT ON COLUMN sso_configs.client_id IS 'OAuth2 client ID registered with the SSO provider';
COMMENT ON COLUMN sso_configs.client_secret_encrypted IS 'Encrypted OAuth2 client secret (encrypted at application layer)';
COMMENT ON COLUMN sso_configs.domain IS 'Email domain associated with this SSO config for auto-discovery';
COMMENT ON COLUMN sso_configs.issuer_url IS 'OIDC issuer URL for token validation and metadata discovery';
COMMENT ON COLUMN sso_configs.metadata IS 'Additional provider-specific configuration (scopes, claims mapping, etc.)';

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_sso_configs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_sso_configs_timestamp
    BEFORE UPDATE ON sso_configs
    FOR EACH ROW
    EXECUTE FUNCTION update_sso_configs_updated_at();

-- View: Active SSO configurations
CREATE OR REPLACE VIEW active_sso_configs AS
SELECT
    id,
    tenant_id,
    provider,
    client_id,
    domain,
    issuer_url,
    metadata,
    created_at,
    updated_at
FROM sso_configs
WHERE enabled = true;

COMMENT ON VIEW active_sso_configs IS 'Currently enabled SSO configurations (excludes client_secret_encrypted)';

-- Function: Find SSO config by email domain
CREATE OR REPLACE FUNCTION find_sso_config_by_domain(p_domain VARCHAR)
RETURNS TABLE (
    config_id UUID,
    tenant_id UUID,
    provider VARCHAR,
    client_id VARCHAR,
    issuer_url VARCHAR,
    metadata JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        sc.id,
        sc.tenant_id,
        sc.provider,
        sc.client_id,
        sc.issuer_url,
        sc.metadata
    FROM sso_configs sc
    WHERE sc.domain = p_domain
        AND sc.enabled = true
    LIMIT 1;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION find_sso_config_by_domain IS 'Looks up the active SSO config for an email domain (used during login auto-discovery)';
