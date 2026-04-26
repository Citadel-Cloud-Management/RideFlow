-- RideFlow Database Schema
-- Migration: 006_row_level_security
-- Description: Implement Row-Level Security (RLS) for multi-tenant data isolation
-- Security Finding: DATA-001
-- Created: 2026-01-05
--
-- ROLLBACK INSTRUCTIONS:
-- Run the following to completely disable RLS:
-- DO $$
-- DECLARE
--     tbl RECORD;
-- BEGIN
--     FOR tbl IN
--         SELECT tablename FROM pg_tables
--         WHERE schemaname = 'public'
--         AND tablename NOT IN ('schema_migrations', 'spatial_ref_sys')
--     LOOP
--         EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl.tablename);
--         EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl.tablename);
--         EXECUTE format('DROP POLICY IF EXISTS tenant_insert_policy ON %I', tbl.tablename);
--         EXECUTE format('DROP POLICY IF EXISTS tenant_update_policy ON %I', tbl.tablename);
--         EXECUTE format('DROP POLICY IF EXISTS tenant_delete_policy ON %I', tbl.tablename);
--         EXECUTE format('DROP POLICY IF EXISTS system_bypass_policy ON %I', tbl.tablename);
--     END LOOP;
-- END $$;
-- DROP FUNCTION IF EXISTS get_current_tenant_id();
-- DROP FUNCTION IF EXISTS set_tenant_context(UUID);
-- DROP FUNCTION IF EXISTS clear_tenant_context();
-- DROP FUNCTION IF EXISTS is_system_user();

-- ===========================================
-- TENANT CONTEXT MANAGEMENT FUNCTIONS
-- ===========================================

-- Function to get current tenant ID from session variable
CREATE OR REPLACE FUNCTION get_current_tenant_id()
RETURNS UUID AS $$
BEGIN
    -- Try to get the tenant_id from the session variable
    -- Returns NULL if not set or if value is empty
    RETURN NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
EXCEPTION
    WHEN invalid_text_representation THEN
        RETURN NULL;
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Function to set tenant context for the current session
CREATE OR REPLACE FUNCTION set_tenant_context(p_tenant_id UUID)
RETURNS VOID AS $$
BEGIN
    -- Use SET LOCAL so the setting only applies to the current transaction
    PERFORM set_config('app.current_tenant_id', p_tenant_id::TEXT, true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to clear tenant context
CREATE OR REPLACE FUNCTION clear_tenant_context()
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('app.current_tenant_id', '', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if current user is a system/service user (bypass RLS)
CREATE OR REPLACE FUNCTION is_system_user()
RETURNS BOOLEAN AS $$
BEGIN
    -- System users can bypass RLS (e.g., for migrations, admin operations)
    -- Check for system role marker in session
    RETURN COALESCE(current_setting('app.is_system_user', true), 'false') = 'true';
EXCEPTION
    WHEN OTHERS THEN
        RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Function to enable system mode for the current transaction
CREATE OR REPLACE FUNCTION enable_system_mode()
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('app.is_system_user', 'true', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to disable system mode
CREATE OR REPLACE FUNCTION disable_system_mode()
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('app.is_system_user', 'false', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ===========================================
-- ADD TENANT_ID COLUMN TO CORE TABLES
-- ===========================================

-- Add tenant_id to users table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'users' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE users ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_users_tenant ON users(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to drivers table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'drivers' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE drivers ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_drivers_tenant ON drivers(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to vehicles table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'vehicles' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE vehicles ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_vehicles_tenant ON vehicles(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to trips table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'trips' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE trips ADD COLUMN tenant_id UUID;
        -- Note: For partitioned tables, index will be on each partition
    END IF;
END $$;

-- Add tenant_id to payments table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'payments' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE payments ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_payments_tenant ON payments(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to payment_methods table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'payment_methods' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE payment_methods ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_payment_methods_tenant ON payment_methods(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to wallets table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'wallets' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE wallets ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_wallets_tenant ON wallets(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to wallet_transactions table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'wallet_transactions' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE wallet_transactions ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_wallet_transactions_tenant ON wallet_transactions(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to user_addresses table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'user_addresses' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE user_addresses ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_user_addresses_tenant ON user_addresses(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to driver_documents table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'driver_documents' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE driver_documents ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_driver_documents_tenant ON driver_documents(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to promo_codes table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'promo_codes' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE promo_codes ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_promo_codes_tenant ON promo_codes(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to promo_code_usage table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'promo_code_usage' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE promo_code_usage ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_promo_code_usage_tenant ON promo_code_usage(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to ratings table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'ratings' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE ratings ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_ratings_tenant ON ratings(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to support_tickets table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'support_tickets' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE support_tickets ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_support_tickets_tenant ON support_tickets(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to support_ticket_messages table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'support_ticket_messages' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE support_ticket_messages ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_support_ticket_messages_tenant ON support_ticket_messages(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to notifications table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'notifications' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE notifications ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_notifications_tenant ON notifications(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to device_tokens table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'device_tokens' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE device_tokens ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_device_tokens_tenant ON device_tokens(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to sessions table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE sessions ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_sessions_tenant ON sessions(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to audit_logs table if not exists (already has tenant_id from audit service)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'audit_logs' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE audit_logs ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_audit_logs_tenant ON audit_logs(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- Add tenant_id to surge_zones table if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'surge_zones' AND column_name = 'tenant_id'
    ) THEN
        ALTER TABLE surge_zones ADD COLUMN tenant_id UUID;
        CREATE INDEX idx_surge_zones_tenant ON surge_zones(tenant_id) WHERE tenant_id IS NOT NULL;
    END IF;
END $$;

-- ===========================================
-- ADD TENANT_ID TO EXTENDED RIDE TABLES (003_ride_schema.sql)
-- ===========================================

-- Add tenant_id to trip_location_history table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_location_history') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'trip_location_history' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE trip_location_history ADD COLUMN tenant_id UUID;
        END IF;
    END IF;
END $$;

-- Add tenant_id to trip_routes table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_routes') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'trip_routes' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE trip_routes ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_trip_routes_tenant ON trip_routes(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to trip_stops table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_stops') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'trip_stops' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE trip_stops ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_trip_stops_tenant ON trip_stops(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to trip_events_extended table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_events_extended') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'trip_events_extended' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE trip_events_extended ADD COLUMN tenant_id UUID;
        END IF;
    END IF;
END $$;

-- Add tenant_id to trip_chat_messages table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_chat_messages') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'trip_chat_messages' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE trip_chat_messages ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_trip_chat_messages_tenant ON trip_chat_messages(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to scheduled_trips table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'scheduled_trips') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'scheduled_trips' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE scheduled_trips ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_scheduled_trips_tenant ON scheduled_trips(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to recurring_rides table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'recurring_rides') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'recurring_rides' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE recurring_rides ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_recurring_rides_tenant ON recurring_rides(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to ride_preferences table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_preferences') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'ride_preferences' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE ride_preferences ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_ride_preferences_tenant ON ride_preferences(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to favorite_routes table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'favorite_routes') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'favorite_routes' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE favorite_routes ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_favorite_routes_tenant ON favorite_routes(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to ride_estimates table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_estimates') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'ride_estimates' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE ride_estimates ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_ride_estimates_tenant ON ride_estimates(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to ride_matching_queue table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_matching_queue') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'ride_matching_queue' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE ride_matching_queue ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_ride_matching_queue_tenant ON ride_matching_queue(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to driver_ride_offers table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'driver_ride_offers') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'driver_ride_offers' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE driver_ride_offers ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_driver_ride_offers_tenant ON driver_ride_offers(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to corporate_accounts table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_accounts') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'corporate_accounts' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE corporate_accounts ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_corporate_accounts_tenant ON corporate_accounts(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to corporate_employees table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_employees') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'corporate_employees' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE corporate_employees ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_corporate_employees_tenant ON corporate_employees(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to corporate_bookings table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_bookings') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'corporate_bookings' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE corporate_bookings ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_corporate_bookings_tenant ON corporate_bookings(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to corporate_policies table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_policies') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'corporate_policies' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE corporate_policies ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_corporate_policies_tenant ON corporate_policies(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to safety_incidents table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'safety_incidents') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'safety_incidents' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE safety_incidents ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_safety_incidents_tenant ON safety_incidents(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- Add tenant_id to ride_shares table if exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_shares') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'ride_shares' AND column_name = 'tenant_id'
        ) THEN
            ALTER TABLE ride_shares ADD COLUMN tenant_id UUID;
            CREATE INDEX idx_ride_shares_tenant ON ride_shares(tenant_id) WHERE tenant_id IS NOT NULL;
        END IF;
    END IF;
END $$;

-- ===========================================
-- CREATE RLS POLICIES FOR ALL TENANT-SCOPED TABLES
-- ===========================================

-- Helper function to create standard RLS policies for a table
CREATE OR REPLACE FUNCTION create_tenant_rls_policies(table_name TEXT)
RETURNS VOID AS $$
BEGIN
    -- Enable RLS on the table
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);

    -- Force RLS even for table owners (important for security)
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);

    -- Drop existing policies if they exist
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_insert_policy ON %I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_update_policy ON %I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_delete_policy ON %I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS system_bypass_policy ON %I', table_name);

    -- Create SELECT policy: Allow access only to rows matching current tenant
    -- Also allow access when tenant_id is NULL (for backward compatibility during migration)
    -- System users can bypass RLS
    EXECUTE format($policy$
        CREATE POLICY tenant_isolation_policy ON %I
        FOR SELECT
        USING (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        )
    $policy$, table_name);

    -- Create INSERT policy: Ensure new rows have correct tenant_id
    EXECUTE format($policy$
        CREATE POLICY tenant_insert_policy ON %I
        FOR INSERT
        WITH CHECK (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        )
    $policy$, table_name);

    -- Create UPDATE policy: Can only update own tenant's rows
    EXECUTE format($policy$
        CREATE POLICY tenant_update_policy ON %I
        FOR UPDATE
        USING (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        )
        WITH CHECK (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        )
    $policy$, table_name);

    -- Create DELETE policy: Can only delete own tenant's rows
    EXECUTE format($policy$
        CREATE POLICY tenant_delete_policy ON %I
        FOR DELETE
        USING (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        )
    $policy$, table_name);

    RAISE NOTICE 'Created RLS policies for table: %', table_name;
END;
$$ LANGUAGE plpgsql;

-- ===========================================
-- ENABLE RLS ON ALL CORE TABLES
-- ===========================================

-- Core user tables
SELECT create_tenant_rls_policies('users');
SELECT create_tenant_rls_policies('user_addresses');
SELECT create_tenant_rls_policies('sessions');
SELECT create_tenant_rls_policies('device_tokens');
SELECT create_tenant_rls_policies('notifications');

-- Driver tables
SELECT create_tenant_rls_policies('drivers');
SELECT create_tenant_rls_policies('driver_documents');
SELECT create_tenant_rls_policies('vehicles');

-- Payment tables
SELECT create_tenant_rls_policies('payments');
SELECT create_tenant_rls_policies('payment_methods');
SELECT create_tenant_rls_policies('wallets');
SELECT create_tenant_rls_policies('wallet_transactions');

-- Trip tables (handle partitioned table separately)
SELECT create_tenant_rls_policies('trips');
SELECT create_tenant_rls_policies('ratings');

-- Promo tables
SELECT create_tenant_rls_policies('promo_codes');
SELECT create_tenant_rls_policies('promo_code_usage');

-- Support tables
SELECT create_tenant_rls_policies('support_tickets');
SELECT create_tenant_rls_policies('support_ticket_messages');

-- Audit and zone tables
SELECT create_tenant_rls_policies('surge_zones');

-- ===========================================
-- ENABLE RLS ON EXTENDED RIDE TABLES (if they exist)
-- ===========================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_location_history') THEN
        PERFORM create_tenant_rls_policies('trip_location_history');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_routes') THEN
        PERFORM create_tenant_rls_policies('trip_routes');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_stops') THEN
        PERFORM create_tenant_rls_policies('trip_stops');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_events_extended') THEN
        PERFORM create_tenant_rls_policies('trip_events_extended');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trip_chat_messages') THEN
        PERFORM create_tenant_rls_policies('trip_chat_messages');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'scheduled_trips') THEN
        PERFORM create_tenant_rls_policies('scheduled_trips');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'recurring_rides') THEN
        PERFORM create_tenant_rls_policies('recurring_rides');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_preferences') THEN
        PERFORM create_tenant_rls_policies('ride_preferences');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'favorite_routes') THEN
        PERFORM create_tenant_rls_policies('favorite_routes');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_estimates') THEN
        PERFORM create_tenant_rls_policies('ride_estimates');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_matching_queue') THEN
        PERFORM create_tenant_rls_policies('ride_matching_queue');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'driver_ride_offers') THEN
        PERFORM create_tenant_rls_policies('driver_ride_offers');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_accounts') THEN
        PERFORM create_tenant_rls_policies('corporate_accounts');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_employees') THEN
        PERFORM create_tenant_rls_policies('corporate_employees');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_bookings') THEN
        PERFORM create_tenant_rls_policies('corporate_bookings');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'corporate_policies') THEN
        PERFORM create_tenant_rls_policies('corporate_policies');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'safety_incidents') THEN
        PERFORM create_tenant_rls_policies('safety_incidents');
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ride_shares') THEN
        PERFORM create_tenant_rls_policies('ride_shares');
    END IF;
END $$;

-- ===========================================
-- AUDIT LOG TABLE - Special handling (system should always have access)
-- ===========================================

-- Enable RLS on audit_logs with different policy (read-only for tenants)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'audit_logs') THEN
        ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS audit_tenant_read_policy ON audit_logs;
        DROP POLICY IF EXISTS audit_system_policy ON audit_logs;

        -- Tenants can only read their own audit logs
        CREATE POLICY audit_tenant_read_policy ON audit_logs
        FOR SELECT
        USING (
            is_system_user()
            OR tenant_id IS NULL
            OR tenant_id = get_current_tenant_id()
        );

        -- Only system can insert/update/delete audit logs
        CREATE POLICY audit_system_policy ON audit_logs
        FOR ALL
        USING (is_system_user())
        WITH CHECK (is_system_user());
    END IF;
END $$;

-- ===========================================
-- CREATE TRIGGER TO AUTO-SET TENANT_ID ON INSERT
-- ===========================================

CREATE OR REPLACE FUNCTION set_tenant_id_on_insert()
RETURNS TRIGGER AS $$
BEGIN
    -- Only set tenant_id if it's NULL and we have a current tenant
    IF NEW.tenant_id IS NULL THEN
        NEW.tenant_id := get_current_tenant_id();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers on all tables to auto-populate tenant_id
DO $$
DECLARE
    tbl TEXT;
    trigger_name TEXT;
BEGIN
    FOR tbl IN
        SELECT unnest(ARRAY[
            'users', 'user_addresses', 'sessions', 'device_tokens', 'notifications',
            'drivers', 'driver_documents', 'vehicles',
            'payments', 'payment_methods', 'wallets', 'wallet_transactions',
            'trips', 'ratings',
            'promo_codes', 'promo_code_usage',
            'support_tickets', 'support_ticket_messages',
            'surge_zones'
        ])
    LOOP
        trigger_name := 'set_tenant_id_' || tbl;

        -- Drop existing trigger if exists
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', trigger_name, tbl);

        -- Create new trigger
        EXECUTE format($trigger$
            CREATE TRIGGER %I
            BEFORE INSERT ON %I
            FOR EACH ROW
            EXECUTE FUNCTION set_tenant_id_on_insert()
        $trigger$, trigger_name, tbl);

        RAISE NOTICE 'Created tenant_id trigger for table: %', tbl;
    END LOOP;
END $$;

-- ===========================================
-- VERIFICATION QUERIES
-- ===========================================

-- Verify RLS is enabled on all tables
DO $$
DECLARE
    tbl RECORD;
    rls_enabled BOOLEAN;
BEGIN
    RAISE NOTICE '=== RLS Status Verification ===';

    FOR tbl IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
        AND tablename IN (
            'users', 'user_addresses', 'sessions', 'device_tokens', 'notifications',
            'drivers', 'driver_documents', 'vehicles',
            'payments', 'payment_methods', 'wallets', 'wallet_transactions',
            'trips', 'ratings',
            'promo_codes', 'promo_code_usage',
            'support_tickets', 'support_ticket_messages',
            'surge_zones', 'audit_logs'
        )
        ORDER BY tablename
    LOOP
        SELECT relrowsecurity INTO rls_enabled
        FROM pg_class
        WHERE relname = tbl.tablename;

        RAISE NOTICE 'Table: % - RLS Enabled: %', tbl.tablename, COALESCE(rls_enabled, FALSE);
    END LOOP;
END $$;

-- ===========================================
-- COMMENTS
-- ===========================================

COMMENT ON FUNCTION get_current_tenant_id() IS 'Returns the current tenant ID from session context for RLS policies';
COMMENT ON FUNCTION set_tenant_context(UUID) IS 'Sets the tenant ID in session context for RLS. Call at start of each request.';
COMMENT ON FUNCTION clear_tenant_context() IS 'Clears the tenant ID from session context';
COMMENT ON FUNCTION is_system_user() IS 'Checks if current session is running as system user (bypasses RLS)';
COMMENT ON FUNCTION enable_system_mode() IS 'Enables system mode for current transaction (bypasses RLS)';
COMMENT ON FUNCTION disable_system_mode() IS 'Disables system mode for current transaction';
COMMENT ON FUNCTION create_tenant_rls_policies(TEXT) IS 'Creates standard tenant isolation RLS policies for a table';
COMMENT ON FUNCTION set_tenant_id_on_insert() IS 'Trigger function to auto-populate tenant_id on insert';
