-- Migration: 002_retention_cleanup_authorization
-- Description: Add authorized retention cleanup support to immutability triggers
-- This migration updates the immutability triggers to allow authorized deletion
-- of expired audit logs during retention policy enforcement.

-- ============================================================================
-- PART 1: Update the immutability function to allow authorized cleanup
-- ============================================================================

CREATE OR REPLACE FUNCTION raise_audit_immutable_error()
RETURNS TRIGGER AS $$
DECLARE
    v_connection_info JSONB;
    v_retention_cleanup TEXT;
    v_backfill_expiration TEXT;
BEGIN
    -- Check for authorized retention cleanup session variable
    BEGIN
        v_retention_cleanup := current_setting('audit.retention_cleanup', true);
    EXCEPTION WHEN OTHERS THEN
        v_retention_cleanup := NULL;
    END;

    -- Check for authorized expiration backfill session variable
    BEGIN
        v_backfill_expiration := current_setting('audit.backfill_expiration', true);
    EXCEPTION WHEN OTHERS THEN
        v_backfill_expiration := NULL;
    END;

    -- Allow authorized retention cleanup DELETE operations
    IF TG_OP = 'DELETE' AND v_retention_cleanup = 'true' THEN
        -- Verify the record is actually expired
        IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= NOW() THEN
            -- Log authorized deletion
            INSERT INTO audit_immutability_violations (
                attempted_operation,
                target_record_id,
                attempted_by_user,
                connection_info
            ) VALUES (
                'AUTHORIZED_DELETE',
                OLD.id,
                current_user,
                jsonb_build_object(
                    'reason', 'retention_policy_enforcement',
                    'expires_at', OLD.expires_at,
                    'authorized', true
                )
            );
            RETURN OLD; -- Allow the deletion
        END IF;
    END IF;

    -- Allow authorized expiration backfill UPDATE operations
    IF TG_OP = 'UPDATE' AND v_backfill_expiration = 'true' THEN
        -- Only allow updating expires_at and retention_days fields
        IF OLD.id = NEW.id
            AND OLD.timestamp = NEW.timestamp
            AND OLD.actor_id IS NOT DISTINCT FROM NEW.actor_id
            AND OLD.actor_type = NEW.actor_type
            AND OLD.actor_email IS NOT DISTINCT FROM NEW.actor_email
            AND OLD.action = NEW.action
            AND OLD.action_category = NEW.action_category
            AND OLD.resource_type = NEW.resource_type
            AND OLD.resource_id IS NOT DISTINCT FROM NEW.resource_id
            AND OLD.tenant_id IS NOT DISTINCT FROM NEW.tenant_id
            AND OLD.old_values IS NOT DISTINCT FROM NEW.old_values
            AND OLD.new_values IS NOT DISTINCT FROM NEW.new_values
            AND OLD.metadata IS NOT DISTINCT FROM NEW.metadata
            AND OLD.status = NEW.status
            AND OLD.error_message IS NOT DISTINCT FROM NEW.error_message
        THEN
            -- Allow update of only expires_at and retention_days
            RETURN NEW;
        END IF;
    END IF;

    -- Gather connection information for security logging
    v_connection_info := jsonb_build_object(
        'application_name', current_setting('application_name', true),
        'client_addr', inet_client_addr(),
        'client_port', inet_client_port(),
        'backend_pid', pg_backend_pid(),
        'session_user', session_user,
        'current_user', current_user,
        'transaction_timestamp', transaction_timestamp()
    );

    -- Log the unauthorized violation attempt
    INSERT INTO audit_immutability_violations (
        attempted_operation,
        target_record_id,
        attempted_by_user,
        connection_info
    ) VALUES (
        TG_OP,
        CASE
            WHEN TG_OP = 'DELETE' THEN OLD.id
            WHEN TG_OP = 'UPDATE' THEN OLD.id
            ELSE NULL
        END,
        current_user,
        v_connection_info
    );

    -- Raise the exception after logging
    RAISE EXCEPTION 'AUDIT_IMMUTABILITY_VIOLATION: Audit logs are immutable and cannot be modified or deleted. Attempted operation: %. Record ID: %. This violation has been logged for security review.',
        TG_OP,
        CASE
            WHEN TG_OP = 'DELETE' THEN OLD.id::text
            WHEN TG_OP = 'UPDATE' THEN OLD.id::text
            ELSE 'unknown'
        END
    USING ERRCODE = 'integrity_constraint_violation';

    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Update function comment
COMMENT ON FUNCTION raise_audit_immutable_error() IS
'Security function that prevents modification or deletion of audit log entries,
with exceptions for authorized retention policy enforcement and expiration backfill.
COMP-001 remediation - Updated to support retention enforcement.';

-- ============================================================================
-- PART 2: Create retention enforcement audit table
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_retention_enforcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    enforcement_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tenant_id UUID,
    logs_expired INTEGER NOT NULL DEFAULT 0,
    logs_archived INTEGER NOT NULL DEFAULT 0,
    logs_deleted INTEGER NOT NULL DEFAULT 0,
    archival_errors INTEGER NOT NULL DEFAULT 0,
    cleanup_errors INTEGER NOT NULL DEFAULT 0,
    execution_time_ms INTEGER,
    archive_location TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'success',
    error_details TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for efficient querying
CREATE INDEX IF NOT EXISTS idx_retention_enforcements_timestamp
    ON audit_retention_enforcements(enforcement_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_retention_enforcements_tenant
    ON audit_retention_enforcements(tenant_id);

COMMENT ON TABLE audit_retention_enforcements IS
'Tracks retention policy enforcement runs for compliance reporting. COMP-001 remediation.';

-- ============================================================================
-- PART 3: Create function to log retention enforcement
-- ============================================================================

CREATE OR REPLACE FUNCTION log_retention_enforcement(
    p_tenant_id UUID,
    p_logs_expired INTEGER,
    p_logs_archived INTEGER,
    p_logs_deleted INTEGER,
    p_archival_errors INTEGER,
    p_cleanup_errors INTEGER,
    p_execution_time_ms INTEGER,
    p_archive_location TEXT,
    p_status VARCHAR(20),
    p_error_details TEXT
) RETURNS UUID AS $$
DECLARE
    v_id UUID;
BEGIN
    INSERT INTO audit_retention_enforcements (
        tenant_id,
        logs_expired,
        logs_archived,
        logs_deleted,
        archival_errors,
        cleanup_errors,
        execution_time_ms,
        archive_location,
        status,
        error_details
    ) VALUES (
        p_tenant_id,
        p_logs_expired,
        p_logs_archived,
        p_logs_deleted,
        p_archival_errors,
        p_cleanup_errors,
        p_execution_time_ms,
        p_archive_location,
        p_status,
        p_error_details
    ) RETURNING id INTO v_id;

    RETURN v_id;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION log_retention_enforcement IS
'Logs retention enforcement runs for compliance tracking. COMP-001 remediation.';

-- ============================================================================
-- PART 4: Create compliance reporting view
-- ============================================================================

CREATE OR REPLACE VIEW audit_compliance_summary AS
SELECT
    tenant_id,
    COUNT(*) as total_logs,
    COUNT(*) FILTER (WHERE expires_at IS NULL) as logs_without_expiration,
    COUNT(*) FILTER (WHERE expires_at <= NOW() + INTERVAL '30 days' AND expires_at > NOW()) as expiring_in_30_days,
    COUNT(*) FILTER (WHERE expires_at <= NOW() + INTERVAL '90 days' AND expires_at > NOW()) as expiring_in_90_days,
    COUNT(*) FILTER (WHERE expires_at <= NOW()) as expired_logs,
    MIN(timestamp) as oldest_log,
    MAX(timestamp) as newest_log,
    COUNT(DISTINCT action_category) as category_count
FROM audit_logs
GROUP BY tenant_id;

COMMENT ON VIEW audit_compliance_summary IS
'Provides compliance summary for audit log retention. COMP-001 remediation.';

-- ============================================================================
-- PART 5: Verification
-- ============================================================================

DO $$
BEGIN
    RAISE NOTICE 'Retention cleanup authorization migration completed successfully';
END $$;
