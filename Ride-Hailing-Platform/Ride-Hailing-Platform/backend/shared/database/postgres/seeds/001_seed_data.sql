-- RideFlow Seed Data
-- Description: Initial seed data for development and testing
-- Created: 2025-11-26

-- ===================
-- ADMIN USER
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status)
VALUES
    ('00000000-0000-0000-0000-000000000001', 'admin@rideflow.io', '+1234567890', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q', -- password: Admin123!
     'System', 'Admin', 'admin', 'active');

-- ===================
-- TEST RIDERS
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status)
VALUES
    ('00000000-0000-0000-0000-000000000010', 'rider1@test.com', '+1555000001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'John', 'Rider', 'rider', 'active'),
    ('00000000-0000-0000-0000-000000000011', 'rider2@test.com', '+1555000002', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Jane', 'Smith', 'rider', 'active'),
    ('00000000-0000-0000-0000-000000000012', 'rider3@test.com', '+1555000003', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Bob', 'Johnson', 'rider', 'active');

-- ===================
-- TEST DRIVER USERS
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status)
VALUES
    ('00000000-0000-0000-0000-000000000020', 'driver1@test.com', '+1555000010', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Mike', 'Driver', 'driver', 'active'),
    ('00000000-0000-0000-0000-000000000021', 'driver2@test.com', '+1555000011', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Sarah', 'Connor', 'driver', 'active'),
    ('00000000-0000-0000-0000-000000000022', 'driver3@test.com', '+1555000012', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'James', 'Wilson', 'driver', 'active');

-- ===================
-- TEST VEHICLES
-- ===================

INSERT INTO vehicles (id, make, model, year, color, license_plate, vehicle_type, capacity)
VALUES
    ('00000000-0000-0000-0000-000000000100', 'Toyota', 'Camry', 2022, 'Silver', 'ABC123', 'economy', 4),
    ('00000000-0000-0000-0000-000000000101', 'Honda', 'Accord', 2023, 'Black', 'XYZ789', 'comfort', 4),
    ('00000000-0000-0000-0000-000000000102', 'Mercedes', 'E-Class', 2024, 'White', 'LUX456', 'premium', 4),
    ('00000000-0000-0000-0000-000000000103', 'Toyota', 'Sienna', 2023, 'Blue', 'XL7890', 'xl', 7),
    ('00000000-0000-0000-0000-000000000104', 'Chrysler', 'Pacifica', 2023, 'Gray', 'WAV123', 'wav', 5, TRUE);

-- Update vehicle 104 for wheelchair accessibility
UPDATE vehicles SET wheelchair_accessible = TRUE WHERE id = '00000000-0000-0000-0000-000000000104';

-- ===================
-- TEST DRIVERS
-- ===================

INSERT INTO drivers (id, user_id, vehicle_id, license_number, license_state, license_expiry, license_verified,
                    background_check_status, rating, total_trips, status,
                    current_location)
VALUES
    ('00000000-0000-0000-0000-000000000200', '00000000-0000-0000-0000-000000000020',
     '00000000-0000-0000-0000-000000000100', 'DL123456', 'CA', '2027-12-31', TRUE,
     'approved', 4.85, 250, 'online',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography), -- San Francisco

    ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000021',
     '00000000-0000-0000-0000-000000000101', 'DL789012', 'CA', '2028-06-30', TRUE,
     'approved', 4.92, 180, 'online',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography), -- Near Union Square

    ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000022',
     '00000000-0000-0000-0000-000000000102', 'DL345678', 'CA', '2026-09-15', TRUE,
     'approved', 4.78, 320, 'offline',
     ST_SetSRID(ST_MakePoint(-122.4334, 37.7879), 4326)::geography); -- Near Fisherman's Wharf

-- ===================
-- USER ADDRESSES (Saved Places)
-- ===================

INSERT INTO user_addresses (user_id, label, name, address, location, is_default)
VALUES
    ('00000000-0000-0000-0000-000000000010', 'home', 'Home', '123 Main St, San Francisco, CA 94102',
     ST_SetSRID(ST_MakePoint(-122.4107, 37.7799), 4326)::geography, TRUE),
    ('00000000-0000-0000-0000-000000000010', 'work', 'Work', '500 Market St, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.4003, 37.7909), 4326)::geography, FALSE),
    ('00000000-0000-0000-0000-000000000011', 'home', 'Home', '456 Oak Ave, San Francisco, CA 94117',
     ST_SetSRID(ST_MakePoint(-122.4442, 37.7695), 4326)::geography, TRUE);

-- ===================
-- PAYMENT METHODS
-- ===================

INSERT INTO payment_methods (id, user_id, type, is_default, stripe_payment_method_id, card_last_four, card_brand, card_exp_month, card_exp_year)
VALUES
    ('00000000-0000-0000-0000-000000000300', '00000000-0000-0000-0000-000000000010',
     'card', TRUE, 'pm_test_visa_1234', '4242', 'visa', 12, 2027),
    ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000010',
     'card', FALSE, 'pm_test_mastercard_5678', '5555', 'mastercard', 6, 2026),
    ('00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000011',
     'card', TRUE, 'pm_test_visa_9012', '1234', 'visa', 3, 2028);

-- ===================
-- WALLETS
-- ===================

INSERT INTO wallets (user_id, balance, currency)
VALUES
    ('00000000-0000-0000-0000-000000000010', 50.00, 'USD'),
    ('00000000-0000-0000-0000-000000000011', 25.50, 'USD'),
    ('00000000-0000-0000-0000-000000000012', 0.00, 'USD');

-- ===================
-- PROMO CODES
-- ===================

INSERT INTO promo_codes (id, code, description, discount_type, discount_value, max_discount, max_uses, valid_from, valid_until, is_active)
VALUES
    ('00000000-0000-0000-0000-000000000400', 'WELCOME20', 'Welcome discount for new users', 'percentage', 20.00, 10.00, 1000, NOW(), NOW() + INTERVAL '90 days', TRUE),
    ('00000000-0000-0000-0000-000000000401', 'SAVE5', '$5 off your ride', 'fixed', 5.00, NULL, 500, NOW(), NOW() + INTERVAL '30 days', TRUE),
    ('00000000-0000-0000-0000-000000000402', 'FIRSTRIDE', 'First ride free (up to $15)', 'fixed', 15.00, 15.00, NULL, NOW(), NOW() + INTERVAL '365 days', TRUE);

UPDATE promo_codes SET first_ride_only = TRUE WHERE code = 'FIRSTRIDE';

-- ===================
-- SURGE ZONES
-- ===================

-- Downtown San Francisco zone
INSERT INTO surge_zones (id, name, boundary, base_multiplier, current_multiplier, max_multiplier)
VALUES
    ('00000000-0000-0000-0000-000000000500', 'Downtown SF',
     ST_GeomFromText('POLYGON((-122.42 37.78, -122.40 37.78, -122.40 37.80, -122.42 37.80, -122.42 37.78))', 4326)::geography,
     1.00, 1.00, 3.00),
    ('00000000-0000-0000-0000-000000000501', 'SFO Airport',
     ST_GeomFromText('POLYGON((-122.40 37.61, -122.37 37.61, -122.37 37.63, -122.40 37.63, -122.40 37.61))', 4326)::geography,
     1.20, 1.50, 2.50);

-- ===================
-- SAMPLE COMPLETED TRIPS
-- ===================

INSERT INTO trips (id, rider_id, driver_id, vehicle_id, status, vehicle_type,
                  pickup_location, pickup_address, dropoff_location, dropoff_address,
                  requested_at, matched_at, driver_arrived_at, started_at, completed_at,
                  estimated_distance_meters, estimated_duration_seconds,
                  actual_distance_meters, actual_duration_seconds,
                  base_fare, distance_fare, time_fare, total_fare,
                  payment_method_id, payment_status, rider_rating, driver_rating, created_at)
VALUES
    ('00000000-0000-0000-0000-000000000600',
     '00000000-0000-0000-0000-000000000010',
     '00000000-0000-0000-0000-000000000200',
     '00000000-0000-0000-0000-000000000100',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4107, 37.7799), 4326)::geography,
     '123 Main St, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4003, 37.7909), 4326)::geography,
     '500 Market St, San Francisco, CA',
     NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '30 seconds',
     NOW() - INTERVAL '2 days' + INTERVAL '5 minutes', NOW() - INTERVAL '2 days' + INTERVAL '6 minutes',
     NOW() - INTERVAL '2 days' + INTERVAL '18 minutes',
     2800, 720, 2950, 780,
     2.50, 3.54, 3.25, 10.79,
     '00000000-0000-0000-0000-000000000300', 'completed', 5, 5,
     NOW() - INTERVAL '2 days'),

    ('00000000-0000-0000-0000-000000000601',
     '00000000-0000-0000-0000-000000000011',
     '00000000-0000-0000-0000-000000000201',
     '00000000-0000-0000-0000-000000000101',
     'completed', 'comfort',
     ST_SetSRID(ST_MakePoint(-122.4442, 37.7695), 4326)::geography,
     '456 Oak Ave, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography,
     'Union Square, San Francisco, CA',
     NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '45 seconds',
     NOW() - INTERVAL '1 day' + INTERVAL '7 minutes', NOW() - INTERVAL '1 day' + INTERVAL '8 minutes',
     NOW() - INTERVAL '1 day' + INTERVAL '22 minutes',
     4200, 900, 4350, 950,
     4.00, 7.83, 5.54, 19.37,
     '00000000-0000-0000-0000-000000000302', 'completed', 4, 5,
     NOW() - INTERVAL '1 day');

-- ===================
-- SAMPLE RATINGS
-- ===================

INSERT INTO ratings (trip_id, rater_id, ratee_id, rater_role, rating, feedback, tags)
VALUES
    ('00000000-0000-0000-0000-000000000600', '00000000-0000-0000-0000-000000000010',
     '00000000-0000-0000-0000-000000000020', 'rider', 5, 'Great driver, very professional!',
     ARRAY['clean_car', 'friendly', 'good_navigation']),
    ('00000000-0000-0000-0000-000000000600', '00000000-0000-0000-0000-000000000020',
     '00000000-0000-0000-0000-000000000010', 'driver', 5, 'Polite rider',
     ARRAY['friendly', 'on_time']);

-- ===================
-- SAMPLE PAYMENTS
-- ===================

INSERT INTO payments (trip_id, user_id, driver_id, amount, status, payment_method_type, payment_method_id,
                     stripe_payment_intent_id, driver_payout_amount, platform_fee)
VALUES
    ('00000000-0000-0000-0000-000000000600', '00000000-0000-0000-0000-000000000010',
     '00000000-0000-0000-0000-000000000200', 10.79, 'completed', 'card',
     '00000000-0000-0000-0000-000000000300', 'pi_test_123456', 8.63, 2.16),
    ('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000011',
     '00000000-0000-0000-0000-000000000201', 19.37, 'completed', 'card',
     '00000000-0000-0000-0000-000000000302', 'pi_test_789012', 15.50, 3.87);

COMMIT;
