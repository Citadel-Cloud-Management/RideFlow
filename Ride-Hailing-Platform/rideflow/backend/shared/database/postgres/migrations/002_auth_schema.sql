-- RideFlow Database Schema
-- Migration: 002_auth_schema
-- Description: Extended authentication schema with OAuth, sessions, tokens, and security features
-- Created: 2025-12-28
--
-- ROLLBACK INSTRUCTIONS:
-- DROP TRIGGER IF EXISTS update_oauth_accounts_updated_at ON oauth_accounts;
-- DROP TRIGGER IF EXISTS update_refresh_tokens_updated_at ON refresh_tokens;
-- DROP TRIGGER IF EXISTS update_api_keys_updated_at ON api_keys;
-- DROP TRIGGER IF EXISTS update_user_security_updated_at ON user_security;
-- DROP TRIGGER IF EXISTS update_password_history_updated_at ON password_history;
-- DROP TABLE IF EXISTS login_attempts CASCADE;
-- DROP TABLE IF EXISTS password_reset_tokens CASCADE;
-- DROP TABLE IF EXISTS email_verification_tokens CASCADE;
-- DROP TABLE IF EXISTS phone_verification_codes CASCADE;
-- DROP TABLE IF EXISTS oauth_accounts CASCADE;
-- DROP TABLE IF EXISTS oauth_states CASCADE;
-- DROP TABLE IF EXISTS refresh_tokens CASCADE;
-- DROP TABLE IF EXISTS api_keys CASCADE;
-- DROP TABLE IF EXISTS user_security CASCADE;
-- DROP TABLE IF EXISTS password_history CASCADE;
-- DROP TABLE IF EXISTS trusted_devices CASCADE;
-- DROP TABLE IF EXISTS security_events CASCADE;
-- DROP TYPE IF EXISTS oauth_provider CASCADE;
-- DROP TYPE IF EXISTS token_type CASCADE;
-- DROP TYPE IF EXISTS security_event_type CASCADE;

-- ===================
-- ENUM TYPES
-- ===================

-- OAuth provider types
CREATE TYPE oauth_provider AS ENUM (
    'google',
    'apple',
    'facebook',
    'twitter',
    'microsoft',
    'github'
);

-- Token types for various authentication flows
CREATE TYPE token_type AS ENUM (
    'access',
    'refresh',
    'api_key',
    'password_reset',
    'email_verification',
    'phone_verification',
    'magic_link',
    'device_link'
);

-- Security event types for audit logging
CREATE TYPE security_event_type AS ENUM (
    'login_success',
    'login_failed',
    'logout',
    'password_changed',
    'password_reset_requested',
    'password_reset_completed',
    'mfa_enabled',
    'mfa_disabled',
    'mfa_challenge_passed',
    'mfa_challenge_failed',
    'email_verified',
    'phone_verified',
    'oauth_linked',
    'oauth_unlinked',
    'session_revoked',
    'api_key_created',
    'api_key_revoked',
    'suspicious_activity',
    'account_locked',
    'account_unlocked'
);

-- ===================
-- OAUTH ACCOUNTS TABLE
-- Links users to external OAuth providers
-- ===================

CREATE TABLE oauth_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider oauth_provider NOT NULL,
    provider_account_id VARCHAR(255) NOT NULL,
    provider_email VARCHAR(255),

    -- OAuth tokens (encrypted at application level)
    access_token TEXT,
    refresh_token TEXT,
    token_expires_at TIMESTAMPTZ,

    -- Provider-specific profile data
    provider_profile JSONB DEFAULT '{}',

    -- Metadata
    scope VARCHAR(500),
    id_token TEXT,

    -- Audit columns
    linked_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- Ensure one account per provider per user
    UNIQUE(user_id, provider),
    -- Ensure unique provider account across all users
    UNIQUE(provider, provider_account_id)
);

CREATE INDEX idx_oauth_accounts_user ON oauth_accounts(user_id);
CREATE INDEX idx_oauth_accounts_provider ON oauth_accounts(provider);
CREATE INDEX idx_oauth_accounts_provider_email ON oauth_accounts(provider_email) WHERE provider_email IS NOT NULL;

-- ===================
-- OAUTH STATES TABLE
-- Temporary storage for OAuth state parameters (CSRF protection)
-- ===================

CREATE TABLE oauth_states (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    state_token VARCHAR(255) NOT NULL UNIQUE,
    provider oauth_provider NOT NULL,
    redirect_uri TEXT NOT NULL,
    code_verifier VARCHAR(128), -- For PKCE

    -- Optional user context
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    client_ip INET,
    user_agent TEXT,

    -- State data
    state_data JSONB DEFAULT '{}',

    -- Validity
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes'),
    used_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_oauth_states_token ON oauth_states(state_token);
CREATE INDEX idx_oauth_states_expires ON oauth_states(expires_at) WHERE used_at IS NULL;

-- ===================
-- REFRESH TOKENS TABLE
-- Long-lived tokens for obtaining new access tokens
-- ===================

CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,

    -- Token data (hashed)
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    token_family UUID NOT NULL, -- For refresh token rotation detection

    -- Device/client info
    device_id VARCHAR(255),
    device_name VARCHAR(100),
    device_type VARCHAR(50), -- 'mobile_ios', 'mobile_android', 'web', 'desktop'
    client_ip INET,
    user_agent TEXT,

    -- Location (optional, for security alerts)
    location_city VARCHAR(100),
    location_country VARCHAR(100),
    location_lat DECIMAL(9,6),
    location_lng DECIMAL(9,6),

    -- Validity
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_reason VARCHAR(100),

    -- Token rotation tracking
    rotated_at TIMESTAMPTZ,
    replaced_by_id UUID REFERENCES refresh_tokens(id),

    -- Metadata
    scopes TEXT[], -- JWT scopes/permissions
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_token ON refresh_tokens(token_hash);
CREATE INDEX idx_refresh_tokens_session ON refresh_tokens(session_id) WHERE session_id IS NOT NULL;
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(token_family);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_refresh_tokens_device ON refresh_tokens(user_id, device_id) WHERE device_id IS NOT NULL;

-- ===================
-- API KEYS TABLE
-- For server-to-server authentication and third-party integrations
-- ===================

CREATE TABLE api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,

    -- Key identification
    name VARCHAR(100) NOT NULL,
    description TEXT,
    key_prefix VARCHAR(8) NOT NULL, -- First 8 chars for identification (e.g., "rf_live_")
    key_hash VARCHAR(255) NOT NULL UNIQUE,

    -- Permissions
    scopes TEXT[] NOT NULL DEFAULT '{}',
    permissions JSONB DEFAULT '{}', -- Granular permissions

    -- Rate limiting
    rate_limit_per_minute INTEGER DEFAULT 60,
    rate_limit_per_day INTEGER DEFAULT 10000,

    -- IP restrictions
    allowed_ips INET[],
    allowed_origins TEXT[],

    -- Environment
    environment VARCHAR(20) DEFAULT 'production' CHECK (environment IN ('development', 'staging', 'production')),

    -- Usage tracking
    last_used_at TIMESTAMPTZ,
    last_used_ip INET,
    total_requests BIGINT DEFAULT 0,

    -- Validity
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    revoked_reason TEXT,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_api_keys_user ON api_keys(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_api_keys_prefix ON api_keys(key_prefix);
CREATE INDEX idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX idx_api_keys_active ON api_keys(is_active, expires_at) WHERE is_active = TRUE;

-- ===================
-- PASSWORD RESET TOKENS TABLE
-- ===================

CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Token (hashed)
    token_hash VARCHAR(255) NOT NULL UNIQUE,

    -- Request context
    requested_ip INET,
    requested_user_agent TEXT,

    -- Validity
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '1 hour'),
    used_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens(user_id);
CREATE INDEX idx_password_reset_tokens_token ON password_reset_tokens(token_hash);
CREATE INDEX idx_password_reset_tokens_expires ON password_reset_tokens(expires_at) WHERE used_at IS NULL;

-- ===================
-- EMAIL VERIFICATION TOKENS TABLE
-- ===================

CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,

    -- Token (hashed)
    token_hash VARCHAR(255) NOT NULL UNIQUE,

    -- Validity
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
    verified_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_email_verification_user ON email_verification_tokens(user_id);
CREATE INDEX idx_email_verification_token ON email_verification_tokens(token_hash);
CREATE INDEX idx_email_verification_expires ON email_verification_tokens(expires_at) WHERE verified_at IS NULL;

-- ===================
-- PHONE VERIFICATION CODES TABLE
-- ===================

CREATE TABLE phone_verification_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    phone VARCHAR(20) NOT NULL,

    -- Code (hashed for security)
    code_hash VARCHAR(255) NOT NULL,

    -- Rate limiting
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 5,

    -- Provider info
    provider VARCHAR(50), -- 'twilio', 'vonage', etc.
    provider_message_id VARCHAR(255),

    -- Validity
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes'),
    verified_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_phone_verification_user ON phone_verification_codes(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_phone_verification_phone ON phone_verification_codes(phone);
CREATE INDEX idx_phone_verification_expires ON phone_verification_codes(expires_at) WHERE verified_at IS NULL;

-- ===================
-- LOGIN ATTEMPTS TABLE
-- For tracking failed login attempts and brute force protection
-- ===================

CREATE TABLE login_attempts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Identifier (can be email, phone, or user_id)
    identifier VARCHAR(255) NOT NULL,
    identifier_type VARCHAR(20) NOT NULL CHECK (identifier_type IN ('email', 'phone', 'user_id')),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,

    -- Attempt details
    success BOOLEAN NOT NULL,
    failure_reason VARCHAR(100),

    -- Context
    ip_address INET NOT NULL,
    user_agent TEXT,

    -- Location data
    location_city VARCHAR(100),
    location_country VARCHAR(100),
    location_lat DECIMAL(9,6),
    location_lng DECIMAL(9,6),

    -- Method
    auth_method VARCHAR(50) DEFAULT 'password', -- 'password', 'oauth', 'magic_link', 'otp'
    oauth_provider oauth_provider,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_login_attempts_identifier ON login_attempts(identifier, identifier_type);
CREATE INDEX idx_login_attempts_user ON login_attempts(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_login_attempts_ip ON login_attempts(ip_address);
CREATE INDEX idx_login_attempts_created ON login_attempts(created_at DESC);
-- For rate limiting queries
CREATE INDEX idx_login_attempts_rate_limit ON login_attempts(identifier, created_at DESC) WHERE success = FALSE;

-- ===================
-- USER SECURITY TABLE
-- Additional security settings per user
-- ===================

CREATE TABLE user_security (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,

    -- Multi-Factor Authentication
    mfa_enabled BOOLEAN DEFAULT FALSE,
    mfa_method VARCHAR(20), -- 'totp', 'sms', 'email', 'authenticator'
    mfa_secret_encrypted TEXT, -- TOTP secret (encrypted)
    mfa_backup_codes_hash TEXT[], -- Hashed backup codes
    mfa_enabled_at TIMESTAMPTZ,

    -- Account lockout
    is_locked BOOLEAN DEFAULT FALSE,
    locked_at TIMESTAMPTZ,
    locked_reason VARCHAR(255),
    locked_until TIMESTAMPTZ,
    failed_login_count INTEGER DEFAULT 0,
    last_failed_login_at TIMESTAMPTZ,

    -- Password policies
    password_changed_at TIMESTAMPTZ,
    password_expires_at TIMESTAMPTZ,
    force_password_change BOOLEAN DEFAULT FALSE,

    -- Session policies
    max_sessions INTEGER DEFAULT 5,
    session_timeout_minutes INTEGER DEFAULT 1440, -- 24 hours
    require_reauth_for_sensitive BOOLEAN DEFAULT TRUE,

    -- Security preferences
    login_notification_enabled BOOLEAN DEFAULT TRUE,
    suspicious_login_notification BOOLEAN DEFAULT TRUE,
    new_device_notification BOOLEAN DEFAULT TRUE,

    -- Recovery
    recovery_email VARCHAR(255),
    recovery_phone VARCHAR(20),
    security_questions JSONB, -- Encrypted Q&A pairs

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_user_security_user ON user_security(user_id);
CREATE INDEX idx_user_security_locked ON user_security(is_locked) WHERE is_locked = TRUE;

-- ===================
-- PASSWORD HISTORY TABLE
-- Prevent password reuse
-- ===================

CREATE TABLE password_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    password_hash VARCHAR(255) NOT NULL,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_password_history_user ON password_history(user_id);

-- ===================
-- TRUSTED DEVICES TABLE
-- Remember trusted devices for MFA skip
-- ===================

CREATE TABLE trusted_devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Device fingerprint
    device_fingerprint VARCHAR(255) NOT NULL,
    device_name VARCHAR(100),
    device_type VARCHAR(50),

    -- Browser/app info
    browser_name VARCHAR(50),
    browser_version VARCHAR(20),
    os_name VARCHAR(50),
    os_version VARCHAR(20),

    -- Trust info
    trusted_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),

    -- Location when trusted
    trusted_ip INET,
    trusted_location_city VARCHAR(100),
    trusted_location_country VARCHAR(100),

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    revoked_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(user_id, device_fingerprint)
);

CREATE INDEX idx_trusted_devices_user ON trusted_devices(user_id);
CREATE INDEX idx_trusted_devices_fingerprint ON trusted_devices(device_fingerprint);
CREATE INDEX idx_trusted_devices_active ON trusted_devices(user_id, is_active) WHERE is_active = TRUE;

-- ===================
-- SECURITY EVENTS TABLE
-- Comprehensive security audit log
-- ===================

CREATE TABLE security_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,

    event_type security_event_type NOT NULL,
    event_description TEXT,

    -- Context
    ip_address INET,
    user_agent TEXT,
    device_id VARCHAR(255),
    session_id UUID,

    -- Location
    location_city VARCHAR(100),
    location_country VARCHAR(100),

    -- Event data
    event_data JSONB DEFAULT '{}',

    -- Risk assessment
    risk_level VARCHAR(20) DEFAULT 'low' CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
    is_suspicious BOOLEAN DEFAULT FALSE,

    -- Follow-up
    requires_action BOOLEAN DEFAULT FALSE,
    action_taken VARCHAR(255),
    action_taken_at TIMESTAMPTZ,
    action_taken_by UUID REFERENCES users(id),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_security_events_user ON security_events(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_security_events_type ON security_events(event_type);
CREATE INDEX idx_security_events_created ON security_events(created_at DESC);
CREATE INDEX idx_security_events_suspicious ON security_events(is_suspicious, created_at DESC) WHERE is_suspicious = TRUE;
CREATE INDEX idx_security_events_ip ON security_events(ip_address);

-- ===================
-- TRIGGERS
-- ===================

CREATE TRIGGER update_oauth_accounts_updated_at
    BEFORE UPDATE ON oauth_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_refresh_tokens_updated_at
    BEFORE UPDATE ON refresh_tokens
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_api_keys_updated_at
    BEFORE UPDATE ON api_keys
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_security_updated_at
    BEFORE UPDATE ON user_security
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===================
-- FUNCTIONS
-- ===================

-- Function to check if a device is trusted for a user
CREATE OR REPLACE FUNCTION is_device_trusted(p_user_id UUID, p_device_fingerprint VARCHAR)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM trusted_devices
        WHERE user_id = p_user_id
        AND device_fingerprint = p_device_fingerprint
        AND is_active = TRUE
        AND expires_at > NOW()
        AND revoked_at IS NULL
    );
END;
$$ LANGUAGE plpgsql;

-- Function to check if account is locked
CREATE OR REPLACE FUNCTION is_account_locked(p_user_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    security_record RECORD;
BEGIN
    SELECT is_locked, locked_until
    INTO security_record
    FROM user_security
    WHERE user_id = p_user_id;

    IF security_record IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Check if locked and lock hasn't expired
    RETURN security_record.is_locked = TRUE
        AND (security_record.locked_until IS NULL OR security_record.locked_until > NOW());
END;
$$ LANGUAGE plpgsql;

-- Function to record login attempt
CREATE OR REPLACE FUNCTION record_login_attempt(
    p_identifier VARCHAR,
    p_identifier_type VARCHAR,
    p_success BOOLEAN,
    p_ip_address INET,
    p_user_agent TEXT DEFAULT NULL,
    p_failure_reason VARCHAR DEFAULT NULL,
    p_auth_method VARCHAR DEFAULT 'password'
)
RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_attempt_id UUID;
BEGIN
    -- Try to find user_id
    IF p_identifier_type = 'email' THEN
        SELECT id INTO v_user_id FROM users WHERE email = p_identifier AND deleted_at IS NULL;
    ELSIF p_identifier_type = 'phone' THEN
        SELECT id INTO v_user_id FROM users WHERE phone = p_identifier AND deleted_at IS NULL;
    ELSIF p_identifier_type = 'user_id' THEN
        v_user_id := p_identifier::UUID;
    END IF;

    -- Insert attempt record
    INSERT INTO login_attempts (
        identifier, identifier_type, user_id, success, failure_reason,
        ip_address, user_agent, auth_method
    ) VALUES (
        p_identifier, p_identifier_type, v_user_id, p_success, p_failure_reason,
        p_ip_address, p_user_agent, p_auth_method
    ) RETURNING id INTO v_attempt_id;

    -- Update failed login count in user_security if applicable
    IF v_user_id IS NOT NULL AND p_success = FALSE THEN
        INSERT INTO user_security (user_id, failed_login_count, last_failed_login_at)
        VALUES (v_user_id, 1, NOW())
        ON CONFLICT (user_id) DO UPDATE SET
            failed_login_count = user_security.failed_login_count + 1,
            last_failed_login_at = NOW();
    ELSIF v_user_id IS NOT NULL AND p_success = TRUE THEN
        -- Reset failed count on successful login
        UPDATE user_security
        SET failed_login_count = 0
        WHERE user_id = v_user_id;
    END IF;

    RETURN v_attempt_id;
END;
$$ LANGUAGE plpgsql;

-- Function to clean up expired tokens (for scheduled job)
CREATE OR REPLACE FUNCTION cleanup_expired_auth_tokens()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER := 0;
    temp_count INTEGER;
BEGIN
    -- Clean expired OAuth states
    DELETE FROM oauth_states WHERE expires_at < NOW();
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Clean expired password reset tokens
    DELETE FROM password_reset_tokens WHERE expires_at < NOW();
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Clean expired email verification tokens (keep for 7 days after expiry)
    DELETE FROM email_verification_tokens WHERE expires_at < NOW() - INTERVAL '7 days';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Clean expired phone verification codes
    DELETE FROM phone_verification_codes WHERE expires_at < NOW();
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Clean old login attempts (keep 90 days)
    DELETE FROM login_attempts WHERE created_at < NOW() - INTERVAL '90 days';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- ===================
-- COMMENTS
-- ===================

COMMENT ON TABLE oauth_accounts IS 'Stores OAuth/social login connections for users';
COMMENT ON TABLE oauth_states IS 'Temporary OAuth state tokens for CSRF protection';
COMMENT ON TABLE refresh_tokens IS 'Long-lived refresh tokens for JWT authentication';
COMMENT ON TABLE api_keys IS 'API keys for server-to-server and third-party integrations';
COMMENT ON TABLE password_reset_tokens IS 'One-time tokens for password reset flows';
COMMENT ON TABLE email_verification_tokens IS 'Tokens for email address verification';
COMMENT ON TABLE phone_verification_codes IS 'SMS/OTP codes for phone verification';
COMMENT ON TABLE login_attempts IS 'Audit log of all login attempts for security monitoring';
COMMENT ON TABLE user_security IS 'Extended security settings and MFA configuration per user';
COMMENT ON TABLE password_history IS 'Historical password hashes to prevent reuse';
COMMENT ON TABLE trusted_devices IS 'Devices trusted to skip MFA challenges';
COMMENT ON TABLE security_events IS 'Comprehensive security event audit log';
