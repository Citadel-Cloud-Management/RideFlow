-- Migration: Create MFA Settings Table
-- Description: Stores user MFA configuration and secrets
-- Created: 2025-12-02

-- MFA Settings Table
CREATE TABLE IF NOT EXISTS mfa_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE,
    enabled BOOLEAN DEFAULT FALSE,
    primary_method VARCHAR(50),
    methods JSONB DEFAULT '[]'::JSONB,

    -- TOTP Settings
    totp_secret TEXT,
    totp_enabled BOOLEAN DEFAULT FALSE,
    totp_verified_at TIMESTAMP WITH TIME ZONE,

    -- SMS Settings
    sms_phone_number VARCHAR(20),
    sms_enabled BOOLEAN DEFAULT FALSE,
    sms_verified_at TIMESTAMP WITH TIME ZONE,

    -- Email Settings
    email_address VARCHAR(255),
    email_enabled BOOLEAN DEFAULT FALSE,
    email_verified_at TIMESTAMP WITH TIME ZONE,

    -- WebAuthn Settings
    webauthn_enabled BOOLEAN DEFAULT FALSE,
    webauthn_credentials JSONB DEFAULT '[]'::JSONB,

    -- Backup Codes
    backup_codes_generated BOOLEAN DEFAULT FALSE,
    backup_codes_generated_at TIMESTAMP WITH TIME ZONE,
    backup_codes_hashed JSONB DEFAULT '[]'::JSONB,

    -- Metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Foreign key constraint (assumes users table exists)
    CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_mfa_settings_user_id ON mfa_settings(user_id);
CREATE INDEX idx_mfa_settings_enabled ON mfa_settings(enabled);
CREATE INDEX idx_mfa_settings_primary_method ON mfa_settings(primary_method);

-- Comments
COMMENT ON TABLE mfa_settings IS 'Stores multi-factor authentication settings for users';
COMMENT ON COLUMN mfa_settings.totp_secret IS 'Encrypted TOTP secret key';
COMMENT ON COLUMN mfa_settings.methods IS 'Array of enabled MFA methods';
COMMENT ON COLUMN mfa_settings.webauthn_credentials IS 'Array of registered WebAuthn credentials';
COMMENT ON COLUMN mfa_settings.backup_codes_hashed IS 'Array of hashed backup codes';

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_mfa_settings_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_mfa_settings_timestamp
    BEFORE UPDATE ON mfa_settings
    FOR EACH ROW
    EXECUTE FUNCTION update_mfa_settings_updated_at();
