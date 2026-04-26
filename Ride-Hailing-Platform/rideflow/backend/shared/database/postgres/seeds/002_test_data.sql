-- RideFlow Test Data
-- Description: Test fixtures for unit tests, integration tests, and end-to-end testing
-- Created: 2025-12-28
--
-- IMPORTANT: This script is designed for test environments ONLY
-- DO NOT run in production!
-- All test data uses specific UUID prefixes for easy cleanup
--
-- Test Data UUID Prefixes:
--   - Test Users: T1xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Drivers: T2xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Vehicles: T3xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Trips: T4xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Payments: T5xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Subscriptions: T6xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Promo Codes: T7xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Notifications: T8xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
--   - Test Support Tickets: T9xxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

BEGIN;

-- ===================
-- CLEANUP FUNCTION
-- Call this before/after tests to ensure clean state
-- ===================

CREATE OR REPLACE FUNCTION cleanup_test_data()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER := 0;
    temp_count INTEGER;
BEGIN
    -- Delete in order to respect foreign key constraints

    -- Payments and transactions first
    DELETE FROM payments WHERE id::text LIKE 'T5%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Trips
    DELETE FROM trips WHERE id::text LIKE 'T4%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Subscriptions
    DELETE FROM subscriptions WHERE id::text LIKE 'T6%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Promo codes
    DELETE FROM promo_codes WHERE id::text LIKE 'T7%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Notifications
    DELETE FROM notifications WHERE id::text LIKE 'T8%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Support tickets
    DELETE FROM support_tickets WHERE id::text LIKE 'T9%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Drivers
    DELETE FROM drivers WHERE id::text LIKE 'T2%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Vehicles
    DELETE FROM vehicles WHERE id::text LIKE 'T3%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    -- Users (this cascades to payment_methods, wallets, etc.)
    DELETE FROM users WHERE id::text LIKE 'T1%';
    GET DIAGNOSTICS temp_count = ROW_COUNT;
    deleted_count := deleted_count + temp_count;

    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION cleanup_test_data() IS 'Removes all test data created by 002_test_data.sql. Safe to call multiple times.';

-- ===================
-- TEST USERS - Various States
-- ===================

-- Standard password hash for all test users: "Test@123"
-- BCrypt hash: $2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status, timezone)
VALUES
    -- Active verified rider
    ('T1000001-0000-0000-0000-000000000001', 'test.rider.verified@test.rideflow.io', '+15550001001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Verified', 'Rider', 'rider', 'active', 'America/New_York'),

    -- Unverified rider (pending verification)
    ('T1000001-0000-0000-0000-000000000002', 'test.rider.unverified@test.rideflow.io', '+15550001002', FALSE, FALSE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Unverified', 'Rider', 'rider', 'pending_verification', 'America/New_York'),

    -- Suspended rider
    ('T1000001-0000-0000-0000-000000000003', 'test.rider.suspended@test.rideflow.io', '+15550001003', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Suspended', 'Rider', 'rider', 'suspended', 'America/New_York'),

    -- Rider with no payment methods
    ('T1000001-0000-0000-0000-000000000004', 'test.rider.nopayment@test.rideflow.io', '+15550001004', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'NoPayment', 'Rider', 'rider', 'active', 'America/New_York'),

    -- Rider with high balance wallet
    ('T1000001-0000-0000-0000-000000000005', 'test.rider.richwalket@test.rideflow.io', '+15550001005', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Rich', 'Wallet', 'rider', 'active', 'America/New_York'),

    -- Driver user (for driver tests)
    ('T1000001-0000-0000-0000-000000000010', 'test.driver.verified@test.rideflow.io', '+15550001010', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Verified', 'Driver', 'driver', 'active', 'America/New_York'),

    -- New driver (pending verification)
    ('T1000001-0000-0000-0000-000000000011', 'test.driver.new@test.rideflow.io', '+15550001011', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'New', 'Driver', 'driver', 'active', 'America/Los_Angeles'),

    -- Offline driver
    ('T1000001-0000-0000-0000-000000000012', 'test.driver.offline@test.rideflow.io', '+15550001012', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Offline', 'Driver', 'driver', 'active', 'America/Chicago'),

    -- Test admin
    ('T1000001-0000-0000-0000-000000000020', 'test.admin@test.rideflow.io', '+15550001020', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Test', 'Admin', 'admin', 'active', 'America/New_York'),

    -- Test support
    ('T1000001-0000-0000-0000-000000000021', 'test.support@test.rideflow.io', '+15550001021', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Test', 'Support', 'support', 'active', 'America/New_York'),

    -- Rider for edge cases (null fields)
    ('T1000001-0000-0000-0000-000000000030', NULL, '+15550001030', TRUE, FALSE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     NULL, NULL, 'rider', 'pending_verification', 'UTC'),

    -- Deactivated user
    ('T1000001-0000-0000-0000-000000000031', 'test.deactivated@test.rideflow.io', '+15550001031', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Deactivated', 'User', 'rider', 'deactivated', 'America/New_York')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST VEHICLES
-- ===================

INSERT INTO vehicles (id, make, model, year, color, license_plate, vehicle_type, capacity, wheelchair_accessible, is_active)
VALUES
    -- Economy vehicle - active
    ('T3000001-0000-0000-0000-000000000001', 'Toyota', 'Corolla', 2022, 'White', 'TEST001', 'economy', 4, FALSE, TRUE),

    -- Comfort vehicle - active
    ('T3000001-0000-0000-0000-000000000002', 'Honda', 'Accord', 2023, 'Silver', 'TEST002', 'comfort', 4, FALSE, TRUE),

    -- Premium vehicle - active
    ('T3000001-0000-0000-0000-000000000003', 'BMW', '3 Series', 2024, 'Black', 'TEST003', 'premium', 4, FALSE, TRUE),

    -- XL vehicle - active
    ('T3000001-0000-0000-0000-000000000004', 'Toyota', 'Highlander', 2023, 'Gray', 'TEST004', 'xl', 7, FALSE, TRUE),

    -- WAV vehicle - active
    ('T3000001-0000-0000-0000-000000000005', 'Ford', 'Transit', 2023, 'White', 'TEST005', 'wav', 5, TRUE, TRUE),

    -- Inactive vehicle
    ('T3000001-0000-0000-0000-000000000006', 'Nissan', 'Sentra', 2021, 'Blue', 'TEST006', 'economy', 4, FALSE, FALSE),

    -- Vehicle for new driver
    ('T3000001-0000-0000-0000-000000000007', 'Hyundai', 'Elantra', 2024, 'Red', 'TEST007', 'economy', 4, FALSE, TRUE),

    -- Vehicle for offline driver
    ('T3000001-0000-0000-0000-000000000008', 'Kia', 'Optima', 2023, 'Green', 'TEST008', 'comfort', 4, FALSE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST DRIVERS
-- ===================

INSERT INTO drivers (id, user_id, vehicle_id, license_number, license_state, license_expiry, license_verified,
                    background_check_status, background_check_date, rating, total_trips, total_earnings,
                    acceptance_rate, cancellation_rate, status, current_location, stripe_connect_id, payout_enabled)
VALUES
    -- Verified online driver (San Francisco)
    ('T2000001-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000010',
     'T3000001-0000-0000-0000-000000000001', 'TEST-DL-001', 'CA', '2028-12-31', TRUE,
     'approved', '2024-01-15', 4.85, 500, 15000.00,
     92.0, 3.0, 'online',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'acct_test_001', TRUE),

    -- New driver (pending verification)
    ('T2000001-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000011',
     'T3000001-0000-0000-0000-000000000007', 'TEST-DL-002', 'CA', '2029-06-30', FALSE,
     'pending', NULL, 5.00, 0, 0.00,
     100.0, 0.0, 'offline',
     NULL,
     NULL, FALSE),

    -- Offline driver
    ('T2000001-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000012',
     'T3000001-0000-0000-0000-000000000008', 'TEST-DL-003', 'IL', '2027-09-15', TRUE,
     'approved', '2024-02-20', 4.70, 250, 8500.00,
     88.0, 5.0, 'offline',
     ST_SetSRID(ST_MakePoint(-87.6298, 41.8781), 4326)::geography,
     'acct_test_003', TRUE),

    -- Driver with low rating
    ('T2000001-0000-0000-0000-000000000004', 'T1000001-0000-0000-0000-000000000010',
     'T3000001-0000-0000-0000-000000000002', 'TEST-DL-004', 'NY', '2028-03-20', TRUE,
     'approved', '2024-03-10', 3.50, 100, 3200.00,
     75.0, 15.0, 'offline',
     ST_SetSRID(ST_MakePoint(-73.9857, 40.7484), 4326)::geography,
     'acct_test_004', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST PAYMENT METHODS
-- ===================

INSERT INTO payment_methods (id, user_id, type, is_default, stripe_payment_method_id, card_last_four, card_brand, card_exp_month, card_exp_year, is_active)
VALUES
    -- Verified rider - Visa card (default)
    ('T1PMETH1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001',
     'card', TRUE, 'pm_test_visa_001', '4242', 'visa', 12, 2028, TRUE),

    -- Verified rider - Mastercard (backup)
    ('T1PMETH1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000001',
     'card', FALSE, 'pm_test_mc_001', '5555', 'mastercard', 6, 2027, TRUE),

    -- Expired card
    ('T1PMETH1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000001',
     'card', FALSE, 'pm_test_expired_001', '1111', 'visa', 1, 2024, FALSE),

    -- Rich wallet rider - card
    ('T1PMETH1-0000-0000-0000-000000000004', 'T1000001-0000-0000-0000-000000000005',
     'card', TRUE, 'pm_test_amex_001', '0005', 'amex', 9, 2029, TRUE),

    -- Apple Pay
    ('T1PMETH1-0000-0000-0000-000000000005', 'T1000001-0000-0000-0000-000000000001',
     'apple_pay', FALSE, 'pm_test_applepay_001', NULL, NULL, NULL, NULL, TRUE),

    -- Google Pay
    ('T1PMETH1-0000-0000-0000-000000000006', 'T1000001-0000-0000-0000-000000000002',
     'google_pay', TRUE, 'pm_test_googlepay_001', NULL, NULL, NULL, NULL, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST WALLETS
-- ===================

INSERT INTO wallets (id, user_id, balance, currency, is_active)
VALUES
    ('T1WALET1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001', 50.00, 'USD', TRUE),
    ('T1WALET1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000002', 0.00, 'USD', TRUE),
    ('T1WALET1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000003', 25.00, 'USD', FALSE), -- Suspended user
    ('T1WALET1-0000-0000-0000-000000000005', 'T1000001-0000-0000-0000-000000000005', 1000.00, 'USD', TRUE) -- Rich wallet
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST PROMO CODES
-- ===================

INSERT INTO promo_codes (id, code, description, discount_type, discount_value, max_discount, min_trip_amount, max_uses, max_uses_per_user, current_uses, valid_from, valid_until, is_active, first_ride_only)
VALUES
    -- Active percentage discount
    ('T7PROMO1-0000-0000-0000-000000000001', 'TEST20', '20% off for testing',
     'percentage', 20.00, 10.00, 5.00, NULL, 5, 0, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', TRUE, FALSE),

    -- Active fixed discount
    ('T7PROMO1-0000-0000-0000-000000000002', 'TESTFLAT5', '$5 off for testing',
     'fixed', 5.00, NULL, 10.00, 1000, 3, 0, NOW() - INTERVAL '1 day', NOW() + INTERVAL '90 days', TRUE, FALSE),

    -- First ride only
    ('T7PROMO1-0000-0000-0000-000000000003', 'TESTFIRST', 'First ride 50% off',
     'percentage', 50.00, 15.00, NULL, NULL, 1, 0, NOW() - INTERVAL '1 day', NOW() + INTERVAL '180 days', TRUE, TRUE),

    -- Expired promo
    ('T7PROMO1-0000-0000-0000-000000000004', 'TESTEXPIRED', 'Expired promo code',
     'percentage', 25.00, 20.00, NULL, NULL, 1, 0, NOW() - INTERVAL '30 days', NOW() - INTERVAL '1 day', TRUE, FALSE),

    -- Inactive promo
    ('T7PROMO1-0000-0000-0000-000000000005', 'TESTINACTIVE', 'Inactive promo code',
     'fixed', 10.00, NULL, NULL, NULL, 1, 0, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', FALSE, FALSE),

    -- Max uses reached
    ('T7PROMO1-0000-0000-0000-000000000006', 'TESTMAXED', 'Max uses reached',
     'fixed', 15.00, NULL, NULL, 5, 1, 5, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days', TRUE, FALSE),

    -- Premium vehicle only
    ('T7PROMO1-0000-0000-0000-000000000007', 'TESTPREMIUM', 'Premium rides only',
     'percentage', 15.00, 25.00, NULL, NULL, 3, 0, NOW() - INTERVAL '1 day', NOW() + INTERVAL '60 days', TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Set applicable vehicle types for premium promo
UPDATE promo_codes SET applicable_vehicle_types = ARRAY['premium']::vehicle_type[] WHERE code = 'TESTPREMIUM';

-- ===================
-- TEST TRIPS - Various States
-- ===================

INSERT INTO trips (id, rider_id, driver_id, vehicle_id, status, vehicle_type,
                  pickup_location, pickup_address, dropoff_location, dropoff_address,
                  requested_at, matched_at, driver_arrived_at, started_at, completed_at,
                  estimated_distance_meters, estimated_duration_seconds,
                  actual_distance_meters, actual_duration_seconds,
                  base_fare, distance_fare, time_fare, surge_multiplier, total_fare,
                  payment_method_id, payment_status, rider_rating, driver_rating, created_at)
VALUES
    -- Completed trip
    ('T4TRIP01-0000-0000-0000-000000000001',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     '123 Test St, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography,
     '456 Test Ave, San Francisco, CA',
     NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days' + INTERVAL '30 seconds',
     NOW() - INTERVAL '7 days' + INTERVAL '4 minutes', NOW() - INTERVAL '7 days' + INTERVAL '5 minutes',
     NOW() - INTERVAL '7 days' + INTERVAL '15 minutes',
     3000, 600, 3200, 640,
     2.50, 3.20, 3.20, 1.00, 10.90,
     'T1PMETH1-0000-0000-0000-000000000001', 'completed', 5, 5,
     NOW() - INTERVAL '7 days'),

    -- Completed trip with tip
    ('T4TRIP01-0000-0000-0000-000000000002',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography,
     '456 Test Ave, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4334, 37.7879), 4326)::geography,
     '789 Test Blvd, San Francisco, CA',
     NOW() - INTERVAL '5 days', NOW() - INTERVAL '5 days' + INTERVAL '45 seconds',
     NOW() - INTERVAL '5 days' + INTERVAL '6 minutes', NOW() - INTERVAL '5 days' + INTERVAL '7 minutes',
     NOW() - INTERVAL '5 days' + INTERVAL '20 minutes',
     4500, 780, 4700, 820,
     2.50, 4.70, 4.10, 1.00, 14.30,
     'T1PMETH1-0000-0000-0000-000000000001', 'completed', 5, 4,
     NOW() - INTERVAL '5 days'),

    -- Completed trip with surge
    ('T4TRIP01-0000-0000-0000-000000000003',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     '123 Test St, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4500, 37.7600), 4326)::geography,
     '999 Surge Ave, San Francisco, CA',
     NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days' + INTERVAL '20 seconds',
     NOW() - INTERVAL '3 days' + INTERVAL '3 minutes', NOW() - INTERVAL '3 days' + INTERVAL '4 minutes',
     NOW() - INTERVAL '3 days' + INTERVAL '18 minutes',
     5500, 840, 5800, 900,
     2.50, 5.80, 4.50, 1.50, 19.20,
     'T1PMETH1-0000-0000-0000-000000000001', 'completed', 4, 5,
     NOW() - INTERVAL '3 days'),

    -- In-progress trip
    ('T4TRIP01-0000-0000-0000-000000000004',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'in_progress', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'Current Trip Start, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4600, 37.7900), 4326)::geography,
     'Current Trip End, San Francisco, CA',
     NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '9 minutes',
     NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '4 minutes', NULL,
     8000, 1200, NULL, NULL,
     2.50, 8.00, NULL, 1.00, NULL,
     'T1PMETH1-0000-0000-0000-000000000001', 'pending', NULL, NULL,
     NOW() - INTERVAL '10 minutes'),

    -- Pending trip (waiting for driver)
    ('T4TRIP01-0000-0000-0000-000000000005',
     'T1000001-0000-0000-0000-000000000001',
     NULL, NULL,
     'pending', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'Pending Trip, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4100, 37.7800), 4326)::geography,
     'Pending Destination, San Francisco, CA',
     NOW() - INTERVAL '2 minutes', NULL, NULL, NULL, NULL,
     2000, 360, NULL, NULL,
     2.50, 2.00, NULL, 1.00, 6.50,
     'T1PMETH1-0000-0000-0000-000000000001', 'pending', NULL, NULL,
     NOW() - INTERVAL '2 minutes'),

    -- Matched trip (driver assigned)
    ('T4TRIP01-0000-0000-0000-000000000006',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'matched', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'Matched Trip, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4200, 37.7850), 4326)::geography,
     'Matched Destination, San Francisco, CA',
     NOW() - INTERVAL '3 minutes', NOW() - INTERVAL '2 minutes', NULL, NULL, NULL,
     1500, 300, NULL, NULL,
     2.50, 1.50, NULL, 1.00, 5.50,
     'T1PMETH1-0000-0000-0000-000000000001', 'pending', NULL, NULL,
     NOW() - INTERVAL '3 minutes'),

    -- Cancelled trip (by rider)
    ('T4TRIP01-0000-0000-0000-000000000007',
     'T1000001-0000-0000-0000-000000000001',
     'T2000001-0000-0000-0000-000000000001',
     'T3000001-0000-0000-0000-000000000001',
     'cancelled', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'Cancelled Trip, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4300, 37.7700), 4326)::geography,
     'Cancelled Destination, San Francisco, CA',
     NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '30 seconds',
     NULL, NULL, NULL,
     3500, 540, NULL, NULL,
     2.50, 3.50, NULL, 1.00, 8.00,
     'T1PMETH1-0000-0000-0000-000000000001', 'completed', NULL, NULL,
     NOW() - INTERVAL '1 day'),

    -- Scheduled trip (future)
    ('T4TRIP01-0000-0000-0000-000000000008',
     'T1000001-0000-0000-0000-000000000001',
     NULL, NULL,
     'pending', 'premium',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'Scheduled Trip, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.3800, 37.6200), 4326)::geography,
     'SFO Airport, San Francisco, CA',
     NOW(), NULL, NULL, NULL, NULL,
     25000, 1800, NULL, NULL,
     5.00, 25.00, NULL, 1.00, 35.00,
     'T1PMETH1-0000-0000-0000-000000000001', 'pending', NULL, NULL,
     NOW())
ON CONFLICT DO NOTHING;

-- Update cancelled trip with cancellation details
UPDATE trips SET
    cancelled_at = NOW() - INTERVAL '1 day' + INTERVAL '2 minutes',
    cancellation_reason = 'rider_cancelled',
    cancellation_notes = 'Changed plans',
    cancelled_by = 'T1000001-0000-0000-0000-000000000001'
WHERE id = 'T4TRIP01-0000-0000-0000-000000000007';

-- Update scheduled trip
UPDATE trips SET
    scheduled_at = NOW() + INTERVAL '2 days'
WHERE id = 'T4TRIP01-0000-0000-0000-000000000008';

-- Add tip to trip 2
UPDATE trips SET
    tip_amount = 3.00,
    total_fare = total_fare + 3.00
WHERE id = 'T4TRIP01-0000-0000-0000-000000000002';

-- ===================
-- TEST PAYMENTS
-- ===================

INSERT INTO payments (id, trip_id, user_id, driver_id, amount, currency, status, payment_method_type, payment_method_id,
                     stripe_payment_intent_id, driver_payout_amount, platform_fee)
VALUES
    -- Completed payment
    ('T5PAYMT1-0000-0000-0000-000000000001', 'T4TRIP01-0000-0000-0000-000000000001',
     'T1000001-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     10.90, 'USD', 'completed', 'card', 'T1PMETH1-0000-0000-0000-000000000001',
     'pi_test_001', 8.72, 2.18),

    -- Completed payment with tip
    ('T5PAYMT1-0000-0000-0000-000000000002', 'T4TRIP01-0000-0000-0000-000000000002',
     'T1000001-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     17.30, 'USD', 'completed', 'card', 'T1PMETH1-0000-0000-0000-000000000001',
     'pi_test_002', 14.84, 2.46),

    -- Completed payment with surge
    ('T5PAYMT1-0000-0000-0000-000000000003', 'T4TRIP01-0000-0000-0000-000000000003',
     'T1000001-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     19.20, 'USD', 'completed', 'card', 'T1PMETH1-0000-0000-0000-000000000001',
     'pi_test_003', 15.36, 3.84),

    -- Pending payment
    ('T5PAYMT1-0000-0000-0000-000000000004', 'T4TRIP01-0000-0000-0000-000000000004',
     'T1000001-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     12.50, 'USD', 'pending', 'card', 'T1PMETH1-0000-0000-0000-000000000001',
     'pi_test_004', NULL, NULL),

    -- Failed payment (for testing error handling)
    ('T5PAYMT1-0000-0000-0000-000000000005', 'T4TRIP01-0000-0000-0000-000000000007',
     'T1000001-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     5.00, 'USD', 'failed', 'card', 'T1PMETH1-0000-0000-0000-000000000003',
     'pi_test_005_failed', NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- Add failure reason to failed payment
UPDATE payments SET
    failure_reason = 'card_declined'
WHERE id = 'T5PAYMT1-0000-0000-0000-000000000005';

-- ===================
-- TEST RATINGS
-- ===================

INSERT INTO ratings (id, trip_id, rater_id, ratee_id, rater_role, rating, feedback, tags)
VALUES
    -- Trip 1 ratings
    ('T1RATNG1-0000-0000-0000-000000000001', 'T4TRIP01-0000-0000-0000-000000000001',
     'T1000001-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000010',
     'rider', 5, 'Great driver, very professional!', ARRAY['clean_car', 'friendly', 'safe_driving']),
    ('T1RATNG1-0000-0000-0000-000000000002', 'T4TRIP01-0000-0000-0000-000000000001',
     'T1000001-0000-0000-0000-000000000010', 'T1000001-0000-0000-0000-000000000001',
     'driver', 5, 'Pleasant passenger', ARRAY['friendly', 'on_time']),

    -- Trip 2 ratings
    ('T1RATNG1-0000-0000-0000-000000000003', 'T4TRIP01-0000-0000-0000-000000000002',
     'T1000001-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000010',
     'rider', 4, 'Good ride, took a slightly longer route', ARRAY['friendly']),
    ('T1RATNG1-0000-0000-0000-000000000004', 'T4TRIP01-0000-0000-0000-000000000002',
     'T1000001-0000-0000-0000-000000000010', 'T1000001-0000-0000-0000-000000000001',
     'driver', 4, 'Good passenger, was on phone the whole time', ARRAY['on_time']),

    -- Trip 3 ratings
    ('T1RATNG1-0000-0000-0000-000000000005', 'T4TRIP01-0000-0000-0000-000000000003',
     'T1000001-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000010',
     'rider', 4, 'Surge pricing was high but driver was good', ARRAY['clean_car', 'safe_driving'])
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST NOTIFICATIONS
-- ===================

INSERT INTO notifications (id, user_id, type, title, body, data, status, sent_at, delivered_at, read_at)
VALUES
    -- Unread notification
    ('T8NOTIF1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001',
     'push', 'Your ride is on the way!', 'Driver will arrive in 5 minutes',
     '{"trip_id": "T4TRIP01-0000-0000-0000-000000000006", "type": "driver_en_route"}',
     'delivered', NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '5 minutes', NULL),

    -- Read notification
    ('T8NOTIF1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000001',
     'push', 'Trip completed!', 'Thanks for riding with RideFlow',
     '{"trip_id": "T4TRIP01-0000-0000-0000-000000000001", "type": "trip_completed"}',
     'delivered', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days' + INTERVAL '1 hour'),

    -- Failed notification
    ('T8NOTIF1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000002',
     'push', 'Welcome to RideFlow!', 'Start your first ride today',
     '{"type": "welcome"}',
     'failed', NOW() - INTERVAL '1 day', NULL, NULL),

    -- Pending notification
    ('T8NOTIF1-0000-0000-0000-000000000004', 'T1000001-0000-0000-0000-000000000001',
     'push', 'Special offer!', 'Use code TEST20 for 20% off your next ride',
     '{"promo_code": "TEST20", "type": "promo"}',
     'pending', NULL, NULL, NULL),

    -- Email notification
    ('T8NOTIF1-0000-0000-0000-000000000005', 'T1000001-0000-0000-0000-000000000001',
     'email', 'Your receipt', 'Receipt for trip on Dec 21, 2025',
     '{"trip_id": "T4TRIP01-0000-0000-0000-000000000001", "type": "receipt"}',
     'delivered', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days', NOW() - INTERVAL '6 days')
ON CONFLICT (id) DO NOTHING;

-- Add error message to failed notification
UPDATE notifications SET
    error_message = 'Invalid FCM token'
WHERE id = 'T8NOTIF1-0000-0000-0000-000000000003';

-- ===================
-- TEST SUPPORT TICKETS
-- ===================

INSERT INTO support_tickets (id, user_id, trip_id, category, subject, description, status, priority, assigned_to)
VALUES
    -- Open ticket
    ('T9TICKT1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001', 'T4TRIP01-0000-0000-0000-000000000003',
     'payment', 'Surge pricing question', 'Why was I charged surge pricing at 2pm on a weekday?',
     'open', 'normal', NULL),

    -- In progress ticket
    ('T9TICKT1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000001', NULL,
     'general', 'Account settings issue', 'Cannot update my phone number in the app',
     'in_progress', 'normal', 'T1000001-0000-0000-0000-000000000021'),

    -- Resolved ticket
    ('T9TICKT1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000001', 'T4TRIP01-0000-0000-0000-000000000001',
     'driver', 'Great driver feedback', 'Just wanted to compliment my driver, they were amazing!',
     'resolved', 'low', 'T1000001-0000-0000-0000-000000000021'),

    -- Urgent ticket
    ('T9TICKT1-0000-0000-0000-000000000004', 'T1000001-0000-0000-0000-000000000001', NULL,
     'safety', 'Left item in car', 'I left my laptop in the car! Please help me retrieve it ASAP',
     'open', 'urgent', NULL)
ON CONFLICT (id) DO NOTHING;

-- Update resolved ticket
UPDATE support_tickets SET
    resolved_at = NOW() - INTERVAL '6 days',
    resolution_notes = 'Forwarded compliment to driver. Added bonus points to driver account.'
WHERE id = 'T9TICKT1-0000-0000-0000-000000000003';

-- ===================
-- TEST SUBSCRIPTION PLANS (if not already created in demo data)
-- ===================

-- These use demo data plan IDs since tests might need to reference them

-- ===================
-- TEST USER ADDRESSES
-- ===================

INSERT INTO user_addresses (id, user_id, label, name, address, location, is_default)
VALUES
    ('T1UADDR1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001',
     'home', 'Home', '100 Test Home St, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography, TRUE),
    ('T1UADDR1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000001',
     'work', 'Work', '200 Test Work Ave, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.3959, 37.7879), 4326)::geography, FALSE),
    ('T1UADDR1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000001',
     'gym', 'Gym', '300 Fitness Blvd, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography, FALSE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST DRIVER DOCUMENTS
-- ===================

INSERT INTO driver_documents (id, driver_id, document_type, document_url, document_number, expiry_date, status, verified_at)
VALUES
    -- Verified driver documents
    ('T1DDOC01-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     'drivers_license', 'https://test.storage/docs/test-dl-001.pdf', 'TEST-DL-001', '2028-12-31', 'verified', NOW() - INTERVAL '30 days'),
    ('T1DDOC01-0000-0000-0000-000000000002', 'T2000001-0000-0000-0000-000000000001',
     'vehicle_registration', 'https://test.storage/docs/test-reg-001.pdf', 'TEST-REG-001', '2025-12-31', 'verified', NOW() - INTERVAL '30 days'),
    ('T1DDOC01-0000-0000-0000-000000000003', 'T2000001-0000-0000-0000-000000000001',
     'insurance', 'https://test.storage/docs/test-ins-001.pdf', 'TEST-INS-001', '2025-12-31', 'verified', NOW() - INTERVAL '30 days'),

    -- New driver documents (pending)
    ('T1DDOC01-0000-0000-0000-000000000004', 'T2000001-0000-0000-0000-000000000002',
     'drivers_license', 'https://test.storage/docs/test-dl-002.pdf', 'TEST-DL-002', '2029-06-30', 'pending', NULL),
    ('T1DDOC01-0000-0000-0000-000000000005', 'T2000001-0000-0000-0000-000000000002',
     'vehicle_registration', 'https://test.storage/docs/test-reg-002.pdf', 'TEST-REG-002', '2025-06-30', 'pending', NULL),

    -- Expired document
    ('T1DDOC01-0000-0000-0000-000000000006', 'T2000001-0000-0000-0000-000000000003',
     'insurance', 'https://test.storage/docs/test-ins-expired.pdf', 'TEST-INS-EXP', '2024-01-01', 'expired', NOW() - INTERVAL '1 year'),

    -- Rejected document
    ('T1DDOC01-0000-0000-0000-000000000007', 'T2000001-0000-0000-0000-000000000003',
     'profile_photo', 'https://test.storage/docs/test-photo-bad.jpg', NULL, NULL, 'rejected', NULL)
ON CONFLICT (id) DO NOTHING;

-- Add rejection reason
UPDATE driver_documents SET
    rejection_reason = 'Photo is blurry and face is not clearly visible'
WHERE id = 'T1DDOC01-0000-0000-0000-000000000007';

-- ===================
-- TEST DEVICE TOKENS
-- ===================

INSERT INTO device_tokens (id, user_id, device_id, fcm_token, platform, app_version, device_model, is_active)
VALUES
    -- Active iOS device
    ('T1DEVTK1-0000-0000-0000-000000000001', 'T1000001-0000-0000-0000-000000000001',
     'test_device_ios_001', 'fcm_test_token_ios_001', 'ios', '3.2.1', 'iPhone 15 Pro', TRUE),

    -- Active Android device
    ('T1DEVTK1-0000-0000-0000-000000000002', 'T1000001-0000-0000-0000-000000000001',
     'test_device_android_001', 'fcm_test_token_android_001', 'android', '3.2.0', 'Samsung Galaxy S24', TRUE),

    -- Inactive device
    ('T1DEVTK1-0000-0000-0000-000000000003', 'T1000001-0000-0000-0000-000000000001',
     'test_device_old_001', 'fcm_test_token_old_001', 'ios', '2.0.0', 'iPhone 12', FALSE),

    -- Driver device
    ('T1DEVTK1-0000-0000-0000-000000000004', 'T1000001-0000-0000-0000-000000000010',
     'test_device_driver_001', 'fcm_test_token_driver_001', 'android', '3.2.1', 'Google Pixel 8', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- TEST DRIVER BALANCES
-- ===================

INSERT INTO driver_balances (id, driver_id, available_balance, pending_balance, currency, lifetime_earnings, lifetime_tips, lifetime_payouts, instant_payout_enabled, auto_payout_enabled)
VALUES
    ('T1DRBAL1-0000-0000-0000-000000000001', 'T2000001-0000-0000-0000-000000000001',
     250.50, 38.92, 'USD', 15000.00, 1200.00, 14750.00, TRUE, TRUE),

    ('T1DRBAL1-0000-0000-0000-000000000002', 'T2000001-0000-0000-0000-000000000002',
     0.00, 0.00, 'USD', 0.00, 0.00, 0.00, FALSE, TRUE),

    ('T1DRBAL1-0000-0000-0000-000000000003', 'T2000001-0000-0000-0000-000000000003',
     850.00, 0.00, 'USD', 8500.00, 650.00, 7650.00, TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ===================
-- VERIFICATION QUERIES
-- Run these to verify test data was inserted correctly
-- ===================

/*
-- Count test data
SELECT 'users' as table_name, COUNT(*) as count FROM users WHERE id::text LIKE 'T1%'
UNION ALL SELECT 'drivers', COUNT(*) FROM drivers WHERE id::text LIKE 'T2%'
UNION ALL SELECT 'vehicles', COUNT(*) FROM vehicles WHERE id::text LIKE 'T3%'
UNION ALL SELECT 'trips', COUNT(*) FROM trips WHERE id::text LIKE 'T4%'
UNION ALL SELECT 'payments', COUNT(*) FROM payments WHERE id::text LIKE 'T5%'
UNION ALL SELECT 'promo_codes', COUNT(*) FROM promo_codes WHERE id::text LIKE 'T7%'
UNION ALL SELECT 'notifications', COUNT(*) FROM notifications WHERE id::text LIKE 'T8%'
UNION ALL SELECT 'support_tickets', COUNT(*) FROM support_tickets WHERE id::text LIKE 'T9%';

-- Verify test users
SELECT id, email, role, status FROM users WHERE id::text LIKE 'T1%' ORDER BY id;

-- Verify test trips
SELECT id, status, vehicle_type, total_fare FROM trips WHERE id::text LIKE 'T4%' ORDER BY id;

-- Clean up all test data
SELECT cleanup_test_data();
*/

-- ===================
-- TEST DATA SUMMARY
-- ===================
--
-- After running this script, you will have:
--
-- Users: 12 test users
--   - 5 riders (verified, unverified, suspended, no payment, rich wallet)
--   - 3 drivers (verified, new, offline)
--   - 2 admin/support users
--   - 2 edge case users (null fields, deactivated)
--
-- Vehicles: 8 test vehicles (various types and states)
--
-- Drivers: 4 test drivers (online, offline, new, low rating)
--
-- Payment Methods: 6 test payment methods (visa, mastercard, amex, apple pay, google pay, expired)
--
-- Wallets: 4 test wallets (various balances)
--
-- Promo Codes: 7 test promo codes (active, expired, inactive, maxed, premium-only)
--
-- Trips: 8 test trips (completed, in-progress, pending, matched, cancelled, scheduled)
--
-- Payments: 5 test payments (completed, pending, failed)
--
-- Ratings: 5 test ratings
--
-- Notifications: 5 test notifications (read, unread, failed, pending)
--
-- Support Tickets: 4 test tickets (open, in-progress, resolved, urgent)
--
-- Driver Documents: 7 test documents (verified, pending, expired, rejected)
--
-- Device Tokens: 4 test device tokens (iOS, Android, inactive)
--
-- Driver Balances: 3 test driver balances
--
-- All test data can be cleaned up by calling: SELECT cleanup_test_data();
