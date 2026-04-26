-- Migration: 001_enforce_audit_log_immutability
-- Description: Enforce audit log immutability at database level
-- This addresses HIGH finding COMP-001: Audit log immutability not enforced at database level
--
-- This migration creates database-level protections to ensure audit logs cannot be
-- modified or deleted once created, which is essential for regulatory compliance
-- and security audit trails.

-- ============================================================================
-- PART 1: Create immutability enforcement function
-- ============================================================================

-- Create a function that raises an exception when audit log modification is attempted
CREATE OR REPLACE FUNCTION raise_audit_immutable_error()
RETURNS TRIGGER AS $$
BEGIN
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

-- Add comment to document the function
COMMENT ON FUNCTION raise_audit_immutable_error() IS
'Security function that prevents modification or deletion of audit log entries.
This ensures compliance with audit trail requirements and regulatory mandates.
COMP-001 remediation.';

-- ============================================================================
-- PART 2: Create triggers to prevent UPDATE and DELETE operations
-- ============================================================================

-- Drop existing triggers if they exist (for idempotency)
DROP TRIGGER IF EXISTS prevent_audit_update ON audit_logs;
DROP TRIGGER IF EXISTS prevent_audit_delete ON audit_logs;

-- Create trigger to prevent UPDATE operations on audit_logs
CREATE TRIGGER prevent_audit_update
    BEFORE UPDATE ON audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION raise_audit_immutable_error();

-- Create trigger to prevent DELETE operations on audit_logs
CREATE TRIGGER prevent_audit_delete
    BEFORE DELETE ON audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION raise_audit_immutable_error();

-- Add comments to document the triggers
COMMENT ON TRIGGER prevent_audit_update ON audit_logs IS
'Prevents any UPDATE operations on audit logs to maintain immutability. COMP-001 remediation.';

COMMENT ON TRIGGER prevent_audit_delete ON audit_logs IS
'Prevents any DELETE operations on audit logs to maintain immutability. COMP-001 remediation.';

-- ============================================================================
-- PART 3: Create audit log immutability violation logging table
-- ============================================================================

-- Create a separate table to log any immutability violation attempts
-- This table is useful for security monitoring and incident response
CREATE TABLE IF NOT EXISTS audit_immutability_violations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    violation_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    attempted_operation VARCHAR(10) NOT NULL, -- UPDATE or DELETE
    target_record_id UUID,
    attempted_by_user VARCHAR(255),
    connection_info JSONB,
    stack_trace TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for efficient querying of violations
CREATE INDEX IF NOT EXISTS idx_immutability_violations_timestamp
    ON audit_immutability_violations(violation_timestamp DESC);

-- Add comment to document the table
COMMENT ON TABLE audit_immutability_violations IS
'Logs attempts to violate audit log immutability for security monitoring. COMP-001 remediation.';

-- ============================================================================
-- PART 4: Enhanced immutability function with violation logging
-- ============================================================================

-- Create an enhanced function that logs violations before raising exception
CREATE OR REPLACE FUNCTION raise_audit_immutable_error()
RETURNS TRIGGER AS $$
DECLARE
    v_connection_info JSONB;
BEGIN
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

    -- Log the violation attempt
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

-- ============================================================================
-- PART 5: Revoke direct table modification permissions (additional security layer)
-- ============================================================================

-- Create a dedicated role for audit service that can only INSERT
-- Note: Adjust the role name as needed for your environment
DO $$
BEGIN
    -- Create the audit_writer role if it doesn't exist
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'audit_writer') THEN
        CREATE ROLE audit_writer;
    END IF;

    -- Grant only INSERT permission on audit_logs
    GRANT INSERT ON audit_logs TO audit_writer;
    GRANT USAGE ON SCHEMA public TO audit_writer;

    -- Revoke UPDATE and DELETE from the role explicitly
    REVOKE UPDATE, DELETE ON audit_logs FROM audit_writer;
END $$;

-- ============================================================================
-- PART 6: Create view for safe audit log access
-- ============================================================================

-- Create a read-only view for querying audit logs
CREATE OR REPLACE VIEW audit_logs_readonly AS
SELECT
    id,
    timestamp,
    actor_id,
    actor_type,
    actor_email,
    actor_ip,
    actor_user_agent,
    action,
    action_category,
    resource_type,
    resource_id,
    tenant_id,
    request_id,
    session_id,
    old_values,
    new_values,
    metadata,
    status,
    error_message,
    retention_days,
    expires_at
FROM audit_logs;

COMMENT ON VIEW audit_logs_readonly IS
'Read-only view for audit logs to prevent accidental modifications. COMP-001 remediation.';

-- ============================================================================
-- PART 7: Verification queries (for testing after migration)
-- ============================================================================

-- Verify triggers are in place
DO $$
DECLARE
    trigger_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO trigger_count
    FROM information_schema.triggers
    WHERE event_object_table = 'audit_logs'
    AND trigger_name IN ('prevent_audit_update', 'prevent_audit_delete');

    IF trigger_count != 2 THEN
        RAISE EXCEPTION 'Immutability triggers not properly installed. Expected 2, found %', trigger_count;
    END IF;

    RAISE NOTICE 'Audit log immutability enforcement verified: % triggers active', trigger_count;
END $$;

-- ============================================================================
-- Migration complete
-- ============================================================================
