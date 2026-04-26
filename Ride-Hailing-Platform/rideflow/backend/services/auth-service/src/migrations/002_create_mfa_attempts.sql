-- Migration: Create MFA Attempts Logging Table
-- Description: Logs all MFA verification attempts for security monitoring
-- Created: 2025-12-02

-- MFA Attempts Table
CREATE TABLE IF NOT EXISTS mfa_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,

    -- Attempt Details
    method VARCHAR(50) NOT NULL,
    attempt_type VARCHAR(50) NOT NULL, -- 'login', 'setup', 'verification', 'recovery'
    success BOOLEAN NOT NULL,

    -- Request Details
    ip_address INET,
    user_agent TEXT,
    device_fingerprint VARCHAR(255),

    -- Location Data (optional)
    country_code VARCHAR(2),
    city VARCHAR(100),

    -- Failure Details
    failure_reason VARCHAR(255),
    attempts_count INTEGER DEFAULT 1,

    -- Metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Foreign key constraint
    CONSTRAINT fk_mfa_attempts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX idx_mfa_attempts_user_id ON mfa_attempts(user_id);
CREATE INDEX idx_mfa_attempts_created_at ON mfa_attempts(created_at);
CREATE INDEX idx_mfa_attempts_success ON mfa_attempts(success);
CREATE INDEX idx_mfa_attempts_method ON mfa_attempts(method);
CREATE INDEX idx_mfa_attempts_ip_address ON mfa_attempts(ip_address);
CREATE INDEX idx_mfa_attempts_user_success ON mfa_attempts(user_id, success);

-- Composite index for security analysis
CREATE INDEX idx_mfa_attempts_security ON mfa_attempts(user_id, ip_address, created_at DESC);

-- Comments
COMMENT ON TABLE mfa_attempts IS 'Audit log for all MFA verification attempts';
COMMENT ON COLUMN mfa_attempts.method IS 'MFA method used: totp, sms, email, webauthn, backup_code';
COMMENT ON COLUMN mfa_attempts.attempt_type IS 'Type of attempt: login, setup, verification, recovery';
COMMENT ON COLUMN mfa_attempts.device_fingerprint IS 'Browser/device fingerprint for tracking';

-- View for failed attempts analysis
CREATE OR REPLACE VIEW mfa_failed_attempts_summary AS
SELECT
    user_id,
    method,
    ip_address,
    COUNT(*) as failed_count,
    MAX(created_at) as last_failed_at,
    MIN(created_at) as first_failed_at
FROM mfa_attempts
WHERE success = FALSE
    AND created_at > NOW() - INTERVAL '24 hours'
GROUP BY user_id, method, ip_address
HAVING COUNT(*) >= 3;

COMMENT ON VIEW mfa_failed_attempts_summary IS 'Summary of suspicious failed MFA attempts in last 24 hours';

-- View for successful attempts by method
CREATE OR REPLACE VIEW mfa_success_by_method AS
SELECT
    method,
    attempt_type,
    DATE(created_at) as attempt_date,
    COUNT(*) as success_count
FROM mfa_attempts
WHERE success = TRUE
GROUP BY method, attempt_type, DATE(created_at)
ORDER BY attempt_date DESC, method;

COMMENT ON VIEW mfa_success_by_method IS 'Daily statistics of successful MFA attempts by method';

-- Function to clean old attempts (keep 90 days)
CREATE OR REPLACE FUNCTION cleanup_old_mfa_attempts()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM mfa_attempts
    WHERE created_at < NOW() - INTERVAL '90 days';

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION cleanup_old_mfa_attempts IS 'Deletes MFA attempt records older than 90 days';
