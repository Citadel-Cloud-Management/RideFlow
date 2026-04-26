-- Migration: Create Trusted Devices Table
-- Description: Implements device trust/remember me functionality
-- Created: 2025-12-02

-- Trusted Devices Table
CREATE TABLE IF NOT EXISTS trusted_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,

    -- Device Identification
    device_fingerprint VARCHAR(255) NOT NULL,
    device_name VARCHAR(255),
    device_type VARCHAR(50), -- 'mobile', 'tablet', 'desktop'
    browser VARCHAR(100),
    operating_system VARCHAR(100),

    -- Trust Token
    trust_token VARCHAR(512) NOT NULL UNIQUE,
    trust_token_hash VARCHAR(512) NOT NULL,

    -- Network Information
    ip_address INET NOT NULL,
    country_code VARCHAR(2),
    city VARCHAR(100),

    -- Trust Status
    trusted BOOLEAN DEFAULT TRUE,
    trust_level VARCHAR(20) DEFAULT 'partial', -- 'partial', 'full'

    -- Expiry
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked BOOLEAN DEFAULT FALSE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    revoked_reason VARCHAR(255),

    -- Last Activity
    last_used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_ip_address INET,

    -- Security
    mfa_skipped_count INTEGER DEFAULT 0,
    max_mfa_skip INTEGER DEFAULT 30, -- Skip MFA for 30 days

    -- Metadata
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Foreign key constraint
    CONSTRAINT fk_trusted_devices_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_trusted_devices_user_id ON trusted_devices(user_id);
CREATE INDEX idx_trusted_devices_trust_token ON trusted_devices(trust_token);
CREATE INDEX idx_trusted_devices_fingerprint ON trusted_devices(device_fingerprint);
CREATE INDEX idx_trusted_devices_expires_at ON trusted_devices(expires_at);
CREATE INDEX idx_trusted_devices_revoked ON trusted_devices(revoked);
CREATE INDEX idx_trusted_devices_user_active ON trusted_devices(user_id, trusted, revoked, expires_at);

-- Composite index for device lookup
CREATE INDEX idx_trusted_devices_lookup ON trusted_devices(user_id, device_fingerprint, trusted);

-- Comments
COMMENT ON TABLE trusted_devices IS 'Tracks trusted devices for remember me functionality';
COMMENT ON COLUMN trusted_devices.device_fingerprint IS 'Unique browser/device fingerprint';
COMMENT ON COLUMN trusted_devices.trust_token IS 'Token stored in cookie for device recognition';
COMMENT ON COLUMN trusted_devices.trust_level IS 'Level of trust: partial (skip MFA sometimes), full (skip MFA always)';
COMMENT ON COLUMN trusted_devices.mfa_skipped_count IS 'Number of times MFA was skipped for this device';

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_trusted_devices_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_trusted_devices_timestamp
    BEFORE UPDATE ON trusted_devices
    FOR EACH ROW
    EXECUTE FUNCTION update_trusted_devices_updated_at();

-- View for active trusted devices
CREATE OR REPLACE VIEW active_trusted_devices AS
SELECT
    id,
    user_id,
    device_name,
    device_type,
    browser,
    operating_system,
    ip_address,
    country_code,
    city,
    trust_level,
    last_used_at,
    expires_at,
    created_at
FROM trusted_devices
WHERE trusted = TRUE
    AND revoked = FALSE
    AND expires_at > NOW();

COMMENT ON VIEW active_trusted_devices IS 'View of currently active and trusted devices';

-- View for suspicious device activity
CREATE OR REPLACE VIEW suspicious_device_activity AS
SELECT
    user_id,
    device_fingerprint,
    COUNT(DISTINCT ip_address) as unique_ips,
    COUNT(DISTINCT country_code) as unique_countries,
    MAX(last_used_at) as last_activity,
    COUNT(*) as device_count
FROM trusted_devices
WHERE created_at > NOW() - INTERVAL '7 days'
GROUP BY user_id, device_fingerprint
HAVING COUNT(DISTINCT ip_address) > 3
    OR COUNT(DISTINCT country_code) > 2;

COMMENT ON VIEW suspicious_device_activity IS 'Devices with suspicious activity patterns in last 7 days';

-- Function to cleanup expired devices
CREATE OR REPLACE FUNCTION cleanup_expired_devices()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM trusted_devices
    WHERE expires_at < NOW() - INTERVAL '30 days'
        AND revoked = TRUE;

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION cleanup_expired_devices IS 'Deletes expired and revoked devices older than 30 days';

-- Function to revoke all user devices
CREATE OR REPLACE FUNCTION revoke_user_devices(p_user_id UUID, p_reason VARCHAR)
RETURNS INTEGER AS $$
DECLARE
    revoked_count INTEGER;
BEGIN
    UPDATE trusted_devices
    SET
        revoked = TRUE,
        revoked_at = NOW(),
        revoked_reason = p_reason,
        trusted = FALSE
    WHERE user_id = p_user_id
        AND revoked = FALSE;

    GET DIAGNOSTICS revoked_count = ROW_COUNT;
    RETURN revoked_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION revoke_user_devices IS 'Revokes all trusted devices for a user';

-- Function to check device trust
CREATE OR REPLACE FUNCTION is_device_trusted(
    p_user_id UUID,
    p_trust_token VARCHAR
)
RETURNS BOOLEAN AS $$
DECLARE
    is_trusted BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1
        FROM trusted_devices
        WHERE user_id = p_user_id
            AND trust_token = p_trust_token
            AND trusted = TRUE
            AND revoked = FALSE
            AND expires_at > NOW()
    ) INTO is_trusted;

    RETURN is_trusted;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION is_device_trusted IS 'Checks if a device is currently trusted';
