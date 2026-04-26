-- RideFlow Demo Data
-- Description: Comprehensive seed data for development, testing, and demonstrations
-- Created: 2025-12-28
--
-- IMPORTANT: This script is idempotent - it can be run multiple times safely
-- Run after all migrations have been applied

BEGIN;

-- ===================
-- CLEAR EXISTING DEMO DATA (optional - uncomment if needed)
-- ===================
-- DELETE FROM loyalty_transactions WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@rideflow.demo');
-- DELETE FROM user_loyalty WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@rideflow.demo');
-- DELETE FROM referrals WHERE referrer_id IN (SELECT id FROM users WHERE email LIKE '%@rideflow.demo');
-- DELETE FROM subscriptions WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@rideflow.demo');
-- DELETE FROM users WHERE email LIKE '%@rideflow.demo';

-- ===================
-- ADMIN AND SUPPORT USERS
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status, timezone)
VALUES
    -- Super Admin
    ('10000000-0000-0000-0000-000000000001', 'admin@rideflow.demo', '+1800000001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q', -- password: Demo@123
     'Super', 'Admin', 'admin', 'active', 'America/New_York'),

    -- Support Staff
    ('10000000-0000-0000-0000-000000000002', 'support1@rideflow.demo', '+1800000002', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Sarah', 'Support', 'support', 'active', 'America/New_York'),

    ('10000000-0000-0000-0000-000000000003', 'support2@rideflow.demo', '+1800000003', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Mike', 'Helper', 'support', 'active', 'America/Los_Angeles'),

    -- Fleet Manager
    ('10000000-0000-0000-0000-000000000004', 'fleet@rideflow.demo', '+1800000004', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Fleet', 'Manager', 'fleet_manager', 'active', 'America/Chicago')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DEMO RIDERS
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status, timezone, preferred_language)
VALUES
    -- Premium Rider (San Francisco)
    ('20000000-0000-0000-0000-000000000001', 'rider.premium@rideflow.demo', '+1555100001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Emily', 'Premium', 'rider', 'active', 'America/Los_Angeles', 'en'),

    -- Regular Rider (New York)
    ('20000000-0000-0000-0000-000000000002', 'rider.regular@rideflow.demo', '+1555100002', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'John', 'Regular', 'rider', 'active', 'America/New_York', 'en'),

    -- Business Rider (Chicago)
    ('20000000-0000-0000-0000-000000000003', 'rider.business@rideflow.demo', '+1555100003', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Corporate', 'Commuter', 'rider', 'active', 'America/Chicago', 'en'),

    -- New User (Los Angeles)
    ('20000000-0000-0000-0000-000000000004', 'rider.new@rideflow.demo', '+1555100004', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'New', 'User', 'rider', 'active', 'America/Los_Angeles', 'en'),

    -- International Rider (London)
    ('20000000-0000-0000-0000-000000000005', 'rider.london@rideflow.demo', '+44770000001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'James', 'London', 'rider', 'active', 'Europe/London', 'en'),

    -- Frequent Rider (Miami)
    ('20000000-0000-0000-0000-000000000006', 'rider.frequent@rideflow.demo', '+1555100006', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Maria', 'Frequent', 'rider', 'active', 'America/New_York', 'es'),

    -- Accessibility Rider (Seattle)
    ('20000000-0000-0000-0000-000000000007', 'rider.accessible@rideflow.demo', '+1555100007', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Alex', 'Accessible', 'rider', 'active', 'America/Los_Angeles', 'en'),

    -- Student Rider (Boston)
    ('20000000-0000-0000-0000-000000000008', 'rider.student@rideflow.demo', '+1555100008', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Sam', 'Student', 'rider', 'active', 'America/New_York', 'en')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DEMO DRIVER USERS
-- ===================

INSERT INTO users (id, email, phone, phone_verified, email_verified, password_hash, first_name, last_name, role, status, timezone)
VALUES
    -- Top Rated Driver (San Francisco)
    ('30000000-0000-0000-0000-000000000001', 'driver.toprated@rideflow.demo', '+1555200001', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'David', 'TopDriver', 'driver', 'active', 'America/Los_Angeles'),

    -- New Driver (San Francisco)
    ('30000000-0000-0000-0000-000000000002', 'driver.new@rideflow.demo', '+1555200002', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Michelle', 'NewDriver', 'driver', 'active', 'America/Los_Angeles'),

    -- Premium Driver (New York)
    ('30000000-0000-0000-0000-000000000003', 'driver.premium@rideflow.demo', '+1555200003', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Robert', 'LuxuryDriver', 'driver', 'active', 'America/New_York'),

    -- XL Driver (Chicago)
    ('30000000-0000-0000-0000-000000000004', 'driver.xl@rideflow.demo', '+1555200004', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Carlos', 'XLDriver', 'driver', 'active', 'America/Chicago'),

    -- WAV Driver (Los Angeles)
    ('30000000-0000-0000-0000-000000000005', 'driver.wav@rideflow.demo', '+1555200005', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Linda', 'AccessibleDriver', 'driver', 'active', 'America/Los_Angeles'),

    -- Part-time Driver (Miami)
    ('30000000-0000-0000-0000-000000000006', 'driver.parttime@rideflow.demo', '+1555200006', TRUE, TRUE,
     '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4mRKDEqz.3ZCqG2q',
     'Kevin', 'WeekendDriver', 'driver', 'active', 'America/New_York')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DEMO VEHICLES
-- ===================

INSERT INTO vehicles (id, make, model, year, color, license_plate, vehicle_type, capacity, wheelchair_accessible, photo_url)
VALUES
    -- Economy vehicles
    ('40000000-0000-0000-0000-000000000001', 'Toyota', 'Prius', 2023, 'Silver', 'DEMO001', 'economy', 4, FALSE,
     'https://storage.rideflow.demo/vehicles/prius-silver.jpg'),

    ('40000000-0000-0000-0000-000000000002', 'Honda', 'Civic', 2024, 'Blue', 'DEMO002', 'economy', 4, FALSE,
     'https://storage.rideflow.demo/vehicles/civic-blue.jpg'),

    -- Comfort vehicles
    ('40000000-0000-0000-0000-000000000003', 'Toyota', 'Camry', 2024, 'Black', 'DEMO003', 'comfort', 4, FALSE,
     'https://storage.rideflow.demo/vehicles/camry-black.jpg'),

    -- Premium vehicles
    ('40000000-0000-0000-0000-000000000004', 'Mercedes-Benz', 'E-Class', 2024, 'Black', 'DEMO004', 'premium', 4, FALSE,
     'https://storage.rideflow.demo/vehicles/eclass-black.jpg'),

    ('40000000-0000-0000-0000-000000000005', 'BMW', '5 Series', 2024, 'White', 'DEMO005', 'premium', 4, FALSE,
     'https://storage.rideflow.demo/vehicles/bmw5-white.jpg'),

    -- XL vehicles
    ('40000000-0000-0000-0000-000000000006', 'Chevrolet', 'Suburban', 2024, 'Black', 'DEMO006', 'xl', 7, FALSE,
     'https://storage.rideflow.demo/vehicles/suburban-black.jpg'),

    -- WAV (Wheelchair Accessible Vehicle)
    ('40000000-0000-0000-0000-000000000007', 'Toyota', 'Sienna', 2024, 'White', 'DEMO007', 'wav', 5, TRUE,
     'https://storage.rideflow.demo/vehicles/sienna-wav.jpg')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DEMO DRIVERS
-- ===================

INSERT INTO drivers (id, user_id, vehicle_id, license_number, license_state, license_expiry, license_verified,
                    background_check_status, background_check_date, rating, total_trips, total_earnings,
                    acceptance_rate, cancellation_rate, status, current_location, stripe_connect_id, payout_enabled)
VALUES
    -- Top Rated Driver (San Francisco - Online)
    ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
     '40000000-0000-0000-0000-000000000001', 'DL-DEMO-001', 'CA', '2028-12-31', TRUE,
     'approved', '2024-01-15', 4.95, 1250, 45000.00,
     95.5, 2.1, 'online',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     'acct_demo_001', TRUE),

    -- New Driver (San Francisco - Online)
    ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002',
     '40000000-0000-0000-0000-000000000002', 'DL-DEMO-002', 'CA', '2029-06-30', TRUE,
     'approved', '2024-11-01', 4.70, 45, 1200.00,
     88.0, 5.0, 'online',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography,
     'acct_demo_002', TRUE),

    -- Premium Driver (New York - Online)
    ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003',
     '40000000-0000-0000-0000-000000000004', 'DL-DEMO-003', 'NY', '2027-09-15', TRUE,
     'approved', '2024-02-20', 4.92, 890, 85000.00,
     92.0, 1.5, 'online',
     ST_SetSRID(ST_MakePoint(-73.9857, 40.7484), 4326)::geography,
     'acct_demo_003', TRUE),

    -- XL Driver (Chicago - Online)
    ('50000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000004',
     '40000000-0000-0000-0000-000000000006', 'DL-DEMO-004', 'IL', '2028-03-20', TRUE,
     'approved', '2024-03-10', 4.85, 620, 38000.00,
     90.0, 3.0, 'online',
     ST_SetSRID(ST_MakePoint(-87.6298, 41.8781), 4326)::geography,
     'acct_demo_004', TRUE),

    -- WAV Driver (Los Angeles - Online)
    ('50000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000005',
     '40000000-0000-0000-0000-000000000007', 'DL-DEMO-005', 'CA', '2028-08-25', TRUE,
     'approved', '2024-04-05', 4.98, 420, 28000.00,
     97.0, 0.5, 'online',
     ST_SetSRID(ST_MakePoint(-118.2437, 34.0522), 4326)::geography,
     'acct_demo_005', TRUE),

    -- Part-time Driver (Miami - Offline)
    ('50000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000006',
     '40000000-0000-0000-0000-000000000003', 'DL-DEMO-006', 'FL', '2027-11-10', TRUE,
     'approved', '2024-05-15', 4.75, 180, 8500.00,
     85.0, 4.5, 'offline',
     ST_SetSRID(ST_MakePoint(-80.1918, 25.7617), 4326)::geography,
     'acct_demo_006', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DRIVER DOCUMENTS
-- ===================

INSERT INTO driver_documents (id, driver_id, document_type, document_url, document_number, expiry_date, status, verified_at)
VALUES
    -- Top Rated Driver documents
    ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
     'drivers_license', 'https://storage.rideflow.demo/docs/dl-demo-001.pdf', 'DL-DEMO-001', '2028-12-31', 'verified', NOW() - INTERVAL '30 days'),
    ('60000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001',
     'vehicle_registration', 'https://storage.rideflow.demo/docs/reg-demo-001.pdf', 'REG-001', '2025-06-30', 'verified', NOW() - INTERVAL '30 days'),
    ('60000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000001',
     'insurance', 'https://storage.rideflow.demo/docs/ins-demo-001.pdf', 'INS-001', '2025-12-31', 'verified', NOW() - INTERVAL '30 days'),

    -- Premium Driver documents
    ('60000000-0000-0000-0000-000000000004', '50000000-0000-0000-0000-000000000003',
     'drivers_license', 'https://storage.rideflow.demo/docs/dl-demo-003.pdf', 'DL-DEMO-003', '2027-09-15', 'verified', NOW() - INTERVAL '60 days'),
    ('60000000-0000-0000-0000-000000000005', '50000000-0000-0000-0000-000000000003',
     'vehicle_registration', 'https://storage.rideflow.demo/docs/reg-demo-003.pdf', 'REG-003', '2025-09-15', 'verified', NOW() - INTERVAL '60 days'),
    ('60000000-0000-0000-0000-000000000006', '50000000-0000-0000-0000-000000000003',
     'insurance', 'https://storage.rideflow.demo/docs/ins-demo-003.pdf', 'INS-003', '2025-09-15', 'verified', NOW() - INTERVAL '60 days')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- USER ADDRESSES (Saved Places)
-- ===================

INSERT INTO user_addresses (id, user_id, label, name, address, location, is_default)
VALUES
    -- Premium Rider addresses
    ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
     'home', 'Home', '123 Market St, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography, TRUE),
    ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
     'work', 'Office', '500 Howard St, San Francisco, CA 94105',
     ST_SetSRID(ST_MakePoint(-122.3959, 37.7879), 4326)::geography, FALSE),

    -- Business Rider addresses
    ('70000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003',
     'home', 'Home', '100 N State St, Chicago, IL 60602',
     ST_SetSRID(ST_MakePoint(-87.6298, 41.8827), 4326)::geography, TRUE),
    ('70000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000003',
     'work', 'Corporate HQ', '233 S Wacker Dr, Chicago, IL 60606',
     ST_SetSRID(ST_MakePoint(-87.6359, 41.8789), 4326)::geography, FALSE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- PAYMENT METHODS
-- ===================

INSERT INTO payment_methods (id, user_id, type, is_default, stripe_payment_method_id, card_last_four, card_brand, card_exp_month, card_exp_year, is_active)
VALUES
    -- Premium Rider - Multiple cards
    ('80000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
     'card', TRUE, 'pm_demo_visa_001', '4242', 'visa', 12, 2027, TRUE),
    ('80000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
     'card', FALSE, 'pm_demo_amex_001', '0005', 'amex', 6, 2028, TRUE),

    -- Regular Rider
    ('80000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002',
     'card', TRUE, 'pm_demo_mastercard_001', '5555', 'mastercard', 9, 2026, TRUE),

    -- Business Rider
    ('80000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000003',
     'card', TRUE, 'pm_demo_visa_002', '1234', 'visa', 3, 2027, TRUE),

    -- Frequent Rider - Apple Pay
    ('80000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000006',
     'apple_pay', TRUE, 'pm_demo_applepay_001', NULL, NULL, NULL, NULL, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- WALLETS
-- ===================

INSERT INTO wallets (id, user_id, balance, currency, is_active)
VALUES
    ('90000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 150.00, 'USD', TRUE),
    ('90000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 25.00, 'USD', TRUE),
    ('90000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 500.00, 'USD', TRUE),
    ('90000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000004', 0.00, 'USD', TRUE),
    ('90000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000006', 75.50, 'USD', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- PROMO CODES
-- ===================

INSERT INTO promo_codes (id, code, description, discount_type, discount_value, max_discount, min_trip_amount, max_uses, max_uses_per_user, valid_from, valid_until, is_active, first_ride_only)
VALUES
    ('A0000000-0000-0000-0000-000000000001', 'WELCOME25', '25% off your first ride',
     'percentage', 25.00, 15.00, 5.00, NULL, 1, NOW(), NOW() + INTERVAL '365 days', TRUE, TRUE),

    ('A0000000-0000-0000-0000-000000000002', 'SAVE10', '$10 off rides over $20',
     'fixed', 10.00, NULL, 20.00, 5000, 3, NOW(), NOW() + INTERVAL '90 days', TRUE, FALSE),

    ('A0000000-0000-0000-0000-000000000003', 'HOLIDAY50', 'Holiday special - 50% off (max $20)',
     'percentage', 50.00, 20.00, 10.00, 1000, 2, NOW(), NOW() + INTERVAL '30 days', TRUE, FALSE),

    ('A0000000-0000-0000-0000-000000000004', 'PREMIUM15', '15% off Premium rides',
     'percentage', 15.00, 25.00, NULL, NULL, 5, NOW(), NOW() + INTERVAL '180 days', TRUE, FALSE),

    ('A0000000-0000-0000-0000-000000000005', 'FREERIDE', 'Free ride up to $25',
     'fixed', 25.00, NULL, NULL, 100, 1, NOW(), NOW() + INTERVAL '30 days', TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Update PREMIUM15 to only apply to premium vehicles
UPDATE promo_codes SET applicable_vehicle_types = ARRAY['premium']::vehicle_type[] WHERE code = 'PREMIUM15';

-- ===================
-- SURGE ZONES
-- ===================

INSERT INTO surge_zones (id, name, boundary, base_multiplier, current_multiplier, max_multiplier, is_active)
VALUES
    -- San Francisco Downtown
    ('B0000000-0000-0000-0000-000000000001', 'SF Downtown',
     ST_GeomFromText('POLYGON((-122.42 37.77, -122.39 37.77, -122.39 37.80, -122.42 37.80, -122.42 37.77))', 4326)::geography,
     1.00, 1.20, 3.00, TRUE),

    -- San Francisco Financial District
    ('B0000000-0000-0000-0000-000000000002', 'SF Financial',
     ST_GeomFromText('POLYGON((-122.41 37.79, -122.39 37.79, -122.39 37.80, -122.41 37.80, -122.41 37.79))', 4326)::geography,
     1.10, 1.50, 2.50, TRUE),

    -- SFO Airport
    ('B0000000-0000-0000-0000-000000000003', 'SFO Airport',
     ST_GeomFromText('POLYGON((-122.40 37.61, -122.37 37.61, -122.37 37.63, -122.40 37.63, -122.40 37.61))', 4326)::geography,
     1.20, 1.30, 2.00, TRUE),

    -- NYC Times Square
    ('B0000000-0000-0000-0000-000000000004', 'Times Square',
     ST_GeomFromText('POLYGON((-73.99 40.75, -73.98 40.75, -73.98 40.76, -73.99 40.76, -73.99 40.75))', 4326)::geography,
     1.00, 1.80, 3.50, TRUE),

    -- Chicago Loop
    ('B0000000-0000-0000-0000-000000000005', 'Chicago Loop',
     ST_GeomFromText('POLYGON((-87.64 41.87, -87.62 41.87, -87.62 41.89, -87.64 41.89, -87.64 41.87))', 4326)::geography,
     1.00, 1.10, 2.50, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- SUBSCRIPTION PLANS
-- ===================

INSERT INTO subscription_plans (id, plan_code, name, description, tagline, user_type, tier, price, currency, billing_interval, trial_days, is_featured, is_popular, sort_order)
VALUES
    -- Rider Plans
    ('C0000000-0000-0000-0000-000000000001', 'RIDER_BASIC', 'RideFlow Basic', 'Essential benefits for everyday riders', 'Save on every ride', 'rider', 'basic', 4.99, 'USD', 'monthly', 14, FALSE, FALSE, 1),
    ('C0000000-0000-0000-0000-000000000002', 'RIDER_PLUS', 'RideFlow Plus', 'More savings, more perks', 'Most popular choice', 'rider', 'premium', 14.99, 'USD', 'monthly', 7, TRUE, TRUE, 2),
    ('C0000000-0000-0000-0000-000000000003', 'RIDER_PLATINUM', 'RideFlow Platinum', 'Ultimate ride experience', 'VIP treatment every ride', 'rider', 'platinum', 29.99, 'USD', 'monthly', 7, FALSE, FALSE, 3),

    -- Driver Plans
    ('C0000000-0000-0000-0000-000000000004', 'DRIVER_PRO', 'Driver Pro', 'Maximize your earnings', 'Earn more, keep more', 'driver', 'premium', 19.99, 'USD', 'monthly', 14, TRUE, TRUE, 1),
    ('C0000000-0000-0000-0000-000000000005', 'DRIVER_ELITE', 'Driver Elite', 'Top tier driver benefits', 'Elite status unlocked', 'driver', 'platinum', 39.99, 'USD', 'monthly', 7, FALSE, FALSE, 2)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- SUBSCRIPTION PLAN FEATURES
-- ===================

INSERT INTO subscription_plan_features (id, plan_id, feature_code, feature_name, feature_description, value_type, value_number, highlight, sort_order)
VALUES
    -- RideFlow Basic features
    ('D0000000-0000-0000-0000-000000000001', 'C0000000-0000-0000-0000-000000000001', 'discount_percent', 'Ride Discount', 'Discount on all rides', 'percentage', 5.00, TRUE, 1),
    ('D0000000-0000-0000-0000-000000000002', 'C0000000-0000-0000-0000-000000000001', 'free_cancellations', 'Free Cancellations', 'Free cancellations per month', 'number', 2.00, FALSE, 2),

    -- RideFlow Plus features
    ('D0000000-0000-0000-0000-000000000003', 'C0000000-0000-0000-0000-000000000002', 'discount_percent', 'Ride Discount', 'Discount on all rides', 'percentage', 10.00, TRUE, 1),
    ('D0000000-0000-0000-0000-000000000004', 'C0000000-0000-0000-0000-000000000002', 'surge_cap', 'Surge Cap', 'Maximum surge multiplier', 'number', 1.50, TRUE, 2),
    ('D0000000-0000-0000-0000-000000000005', 'C0000000-0000-0000-0000-000000000002', 'free_cancellations', 'Free Cancellations', 'Free cancellations per month', 'number', 5.00, FALSE, 3),
    ('D0000000-0000-0000-0000-000000000006', 'C0000000-0000-0000-0000-000000000002', 'priority_matching', 'Priority Matching', 'Get matched faster', 'boolean', NULL, TRUE, 4),

    -- RideFlow Platinum features
    ('D0000000-0000-0000-0000-000000000007', 'C0000000-0000-0000-0000-000000000003', 'discount_percent', 'Ride Discount', 'Discount on all rides', 'percentage', 15.00, TRUE, 1),
    ('D0000000-0000-0000-0000-000000000008', 'C0000000-0000-0000-0000-000000000003', 'surge_cap', 'Surge Cap', 'Maximum surge multiplier', 'number', 1.25, TRUE, 2),
    ('D0000000-0000-0000-0000-000000000009', 'C0000000-0000-0000-0000-000000000003', 'free_cancellations', 'Free Cancellations', 'Free cancellations per month', 'number', 10.00, FALSE, 3),
    ('D0000000-0000-0000-0000-000000000010', 'C0000000-0000-0000-0000-000000000003', 'priority_matching', 'Priority Matching', 'Get matched faster', 'boolean', NULL, TRUE, 4),
    ('D0000000-0000-0000-0000-000000000011', 'C0000000-0000-0000-0000-000000000003', 'premium_support', 'Premium Support', '24/7 priority support', 'boolean', NULL, TRUE, 5)
ON CONFLICT (id) DO NOTHING;

-- Set boolean values for features
UPDATE subscription_plan_features SET value_boolean = TRUE WHERE feature_code IN ('priority_matching', 'premium_support');

-- ===================
-- DEMO SUBSCRIPTIONS
-- ===================

INSERT INTO subscriptions (id, user_id, plan_id, status, billing_interval, current_period_start, current_period_end, payment_method_id, provider)
VALUES
    -- Premium rider with Plus subscription
    ('E0000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'C0000000-0000-0000-0000-000000000002',
     'active', 'monthly', NOW() - INTERVAL '15 days', NOW() + INTERVAL '15 days',
     '80000000-0000-0000-0000-000000000001', 'stripe'),

    -- Business rider with Platinum subscription
    ('E0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', 'C0000000-0000-0000-0000-000000000003',
     'active', 'monthly', NOW() - INTERVAL '10 days', NOW() + INTERVAL '20 days',
     '80000000-0000-0000-0000-000000000004', 'stripe')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- LOYALTY PROGRAMS
-- ===================

INSERT INTO loyalty_programs (id, name, description, program_code, user_type, points_name, points_per_currency_unit, points_expire_after_months, is_active)
VALUES
    ('F0000000-0000-0000-0000-000000000001', 'RideFlow Rewards', 'Earn points on every ride and redeem for rewards', 'REWARDS', 'rider', 'Points', 1.00, 24, TRUE),
    ('F0000000-0000-0000-0000-000000000002', 'Driver Rewards', 'Rewards program for our valued drivers', 'DRIVER_REWARDS', 'driver', 'Driver Points', 0.50, 12, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- LOYALTY TIERS
-- ===================

INSERT INTO loyalty_tiers (id, program_id, name, tier_level, description, min_points, min_rides, points_multiplier, discount_percent, priority_support, color_hex, is_active)
VALUES
    -- Rider Tiers
    ('F1000000-0000-0000-0000-000000000001', 'F0000000-0000-0000-0000-000000000001', 'Bronze', 1, 'Starting tier', 0, NULL, 1.00, 0, FALSE, '#CD7F32', TRUE),
    ('F1000000-0000-0000-0000-000000000002', 'F0000000-0000-0000-0000-000000000001', 'Silver', 2, 'For active riders', 500, 10, 1.25, 2, FALSE, '#C0C0C0', TRUE),
    ('F1000000-0000-0000-0000-000000000003', 'F0000000-0000-0000-0000-000000000001', 'Gold', 3, 'For frequent riders', 2000, 50, 1.50, 5, TRUE, '#FFD700', TRUE),
    ('F1000000-0000-0000-0000-000000000004', 'F0000000-0000-0000-0000-000000000001', 'Platinum', 4, 'Elite status', 10000, 200, 2.00, 10, TRUE, '#E5E4E2', TRUE),

    -- Driver Tiers
    ('F1000000-0000-0000-0000-000000000005', 'F0000000-0000-0000-0000-000000000002', 'Bronze Driver', 1, 'New drivers', 0, NULL, 1.00, 0, FALSE, '#CD7F32', TRUE),
    ('F1000000-0000-0000-0000-000000000006', 'F0000000-0000-0000-0000-000000000002', 'Silver Driver', 2, 'Experienced drivers', 1000, 100, 1.25, 0, FALSE, '#C0C0C0', TRUE),
    ('F1000000-0000-0000-0000-000000000007', 'F0000000-0000-0000-0000-000000000002', 'Gold Driver', 3, 'Top performers', 5000, 500, 1.50, 0, TRUE, '#FFD700', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- USER LOYALTY ENROLLMENT
-- ===================

INSERT INTO user_loyalty (id, user_id, program_id, current_tier_id, current_points, lifetime_points, total_rides, total_spend, enrolled_at)
VALUES
    -- Premium rider - Gold tier
    ('F2000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'F0000000-0000-0000-0000-000000000001',
     'F1000000-0000-0000-0000-000000000003', 2500, 5200, 120, 2500.00, NOW() - INTERVAL '6 months'),

    -- Frequent rider - Silver tier
    ('F2000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000006', 'F0000000-0000-0000-0000-000000000001',
     'F1000000-0000-0000-0000-000000000002', 750, 1200, 35, 850.00, NOW() - INTERVAL '3 months'),

    -- Top rated driver - Gold Driver tier
    ('F2000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001', 'F0000000-0000-0000-0000-000000000002',
     'F1000000-0000-0000-0000-000000000007', 8500, 22500, 1250, 45000.00, NOW() - INTERVAL '1 year')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- LOYALTY REWARDS
-- ===================

INSERT INTO loyalty_rewards (id, program_id, name, description, reward_code, points_required, reward_type, reward_value, min_tier_level, is_active, is_featured)
VALUES
    ('F3000000-0000-0000-0000-000000000001', 'F0000000-0000-0000-0000-000000000001', '$5 Ride Credit', 'Get $5 off your next ride', 'CREDIT5', 500, 'ride_credit', 5.00, 1, TRUE, FALSE),
    ('F3000000-0000-0000-0000-000000000002', 'F0000000-0000-0000-0000-000000000001', '$10 Ride Credit', 'Get $10 off your next ride', 'CREDIT10', 900, 'ride_credit', 10.00, 1, TRUE, TRUE),
    ('F3000000-0000-0000-0000-000000000003', 'F0000000-0000-0000-0000-000000000001', 'Free Premium Upgrade', 'Upgrade your next ride to Premium', 'UPGRADE', 1500, 'upgrade', NULL, 2, TRUE, FALSE),
    ('F3000000-0000-0000-0000-000000000004', 'F0000000-0000-0000-0000-000000000001', '$25 Ride Credit', 'Get $25 off your next ride', 'CREDIT25', 2000, 'ride_credit', 25.00, 3, TRUE, TRUE),
    ('F3000000-0000-0000-0000-000000000005', 'F0000000-0000-0000-0000-000000000001', 'Airport Lounge Access', 'One-time airport lounge access', 'LOUNGE', 5000, 'partner_reward', NULL, 4, TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- REFERRAL PROGRAM
-- ===================

INSERT INTO referral_program (id, name, program_code, user_type, referrer_reward_type, referrer_reward_value, referee_reward_type, referee_reward_value, referee_min_rides, max_referrals_per_user, is_active)
VALUES
    ('F4000000-0000-0000-0000-000000000001', 'Invite Friends', 'INVITE_FRIENDS', 'rider', 'credit', 10.00, 'credit', 5.00, 1, 50, TRUE),
    ('F4000000-0000-0000-0000-000000000002', 'Driver Referral', 'DRIVER_REFER', 'driver', 'credit', 200.00, 'credit', 100.00, 25, 20, TRUE)
ON CONFLICT (id) DO NOTHING;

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
    -- Trip 1: Premium rider in SF
    ('F5000000-0000-0000-0000-000000000001',
     '20000000-0000-0000-0000-000000000001',
     '50000000-0000-0000-0000-000000000001',
     '40000000-0000-0000-0000-000000000001',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
     '123 Market St, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.3959, 37.7879), 4326)::geography,
     '500 Howard St, San Francisco, CA',
     NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days' + INTERVAL '45 seconds',
     NOW() - INTERVAL '7 days' + INTERVAL '5 minutes', NOW() - INTERVAL '7 days' + INTERVAL '6 minutes',
     NOW() - INTERVAL '7 days' + INTERVAL '15 minutes',
     3200, 540, 3350, 580,
     3.00, 4.02, 2.90, 10.92,
     '80000000-0000-0000-0000-000000000001', 'completed', 5, 5,
     NOW() - INTERVAL '7 days'),

    -- Trip 2: Regular rider in SF
    ('F5000000-0000-0000-0000-000000000002',
     '20000000-0000-0000-0000-000000000002',
     '50000000-0000-0000-0000-000000000002',
     '40000000-0000-0000-0000-000000000002',
     'completed', 'economy',
     ST_SetSRID(ST_MakePoint(-122.4089, 37.7855), 4326)::geography,
     'Union Square, San Francisco, CA',
     ST_SetSRID(ST_MakePoint(-122.4334, 37.7879), 4326)::geography,
     'Fisherman''s Wharf, San Francisco, CA',
     NOW() - INTERVAL '5 days', NOW() - INTERVAL '5 days' + INTERVAL '60 seconds',
     NOW() - INTERVAL '5 days' + INTERVAL '8 minutes', NOW() - INTERVAL '5 days' + INTERVAL '9 minutes',
     NOW() - INTERVAL '5 days' + INTERVAL '25 minutes',
     4500, 960, 4720, 1020,
     3.00, 5.66, 5.10, 15.76,
     '80000000-0000-0000-0000-000000000003', 'completed', 4, 5,
     NOW() - INTERVAL '5 days'),

    -- Trip 3: Business rider premium ride in NYC
    ('F5000000-0000-0000-0000-000000000003',
     '20000000-0000-0000-0000-000000000003',
     '50000000-0000-0000-0000-000000000003',
     '40000000-0000-0000-0000-000000000004',
     'completed', 'premium',
     ST_SetSRID(ST_MakePoint(-73.9857, 40.7484), 4326)::geography,
     'Empire State Building, NYC',
     ST_SetSRID(ST_MakePoint(-73.9712, 40.7614), 4326)::geography,
     'Rockefeller Center, NYC',
     NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days' + INTERVAL '30 seconds',
     NOW() - INTERVAL '3 days' + INTERVAL '4 minutes', NOW() - INTERVAL '3 days' + INTERVAL '5 minutes',
     NOW() - INTERVAL '3 days' + INTERVAL '18 minutes',
     2100, 780, 2250, 820,
     7.00, 5.40, 6.83, 22.23,
     '80000000-0000-0000-0000-000000000004', 'completed', 5, 5,
     NOW() - INTERVAL '3 days'),

    -- Trip 4: Frequent rider in Miami
    ('F5000000-0000-0000-0000-000000000004',
     '20000000-0000-0000-0000-000000000006',
     '50000000-0000-0000-0000-000000000006',
     '40000000-0000-0000-0000-000000000003',
     'completed', 'comfort',
     ST_SetSRID(ST_MakePoint(-80.1918, 25.7617), 4326)::geography,
     'Downtown Miami, FL',
     ST_SetSRID(ST_MakePoint(-80.1300, 25.7907), 4326)::geography,
     'Miami Beach, FL',
     NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '50 seconds',
     NOW() - INTERVAL '2 days' + INTERVAL '6 minutes', NOW() - INTERVAL '2 days' + INTERVAL '7 minutes',
     NOW() - INTERVAL '2 days' + INTERVAL '22 minutes',
     8500, 900, 8900, 960,
     4.50, 10.68, 4.80, 21.98,
     '80000000-0000-0000-0000-000000000005', 'completed', 5, 4,
     NOW() - INTERVAL '2 days'),

    -- Trip 5: WAV ride in LA
    ('F5000000-0000-0000-0000-000000000005',
     '20000000-0000-0000-0000-000000000007',
     '50000000-0000-0000-0000-000000000005',
     '40000000-0000-0000-0000-000000000007',
     'completed', 'wav',
     ST_SetSRID(ST_MakePoint(-118.2437, 34.0522), 4326)::geography,
     'Downtown Los Angeles, CA',
     ST_SetSRID(ST_MakePoint(-118.4085, 34.0102), 4326)::geography,
     'Santa Monica, CA',
     NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '40 seconds',
     NOW() - INTERVAL '1 day' + INTERVAL '7 minutes', NOW() - INTERVAL '1 day' + INTERVAL '8 minutes',
     NOW() - INTERVAL '1 day' + INTERVAL '45 minutes',
     22000, 2400, 23500, 2580,
     5.00, 28.20, 21.50, 56.70,
     '80000000-0000-0000-0000-000000000003', 'completed', 5, 5,
     NOW() - INTERVAL '1 day')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- SAMPLE PAYMENTS
-- ===================

INSERT INTO payments (id, trip_id, user_id, driver_id, amount, currency, status, payment_method_type, payment_method_id,
                     stripe_payment_intent_id, driver_payout_amount, platform_fee)
VALUES
    ('F6000000-0000-0000-0000-000000000001', 'F5000000-0000-0000-0000-000000000001',
     '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
     10.92, 'USD', 'completed', 'card', '80000000-0000-0000-0000-000000000001',
     'pi_demo_001', 8.74, 2.18),

    ('F6000000-0000-0000-0000-000000000002', 'F5000000-0000-0000-0000-000000000002',
     '20000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002',
     15.76, 'USD', 'completed', 'card', '80000000-0000-0000-0000-000000000003',
     'pi_demo_002', 12.61, 3.15),

    ('F6000000-0000-0000-0000-000000000003', 'F5000000-0000-0000-0000-000000000003',
     '20000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000003',
     22.23, 'USD', 'completed', 'card', '80000000-0000-0000-0000-000000000004',
     'pi_demo_003', 17.78, 4.45),

    ('F6000000-0000-0000-0000-000000000004', 'F5000000-0000-0000-0000-000000000004',
     '20000000-0000-0000-0000-000000000006', '50000000-0000-0000-0000-000000000006',
     21.98, 'USD', 'completed', 'apple_pay', '80000000-0000-0000-0000-000000000005',
     'pi_demo_004', 17.58, 4.40),

    ('F6000000-0000-0000-0000-000000000005', 'F5000000-0000-0000-0000-000000000005',
     '20000000-0000-0000-0000-000000000007', '50000000-0000-0000-0000-000000000005',
     56.70, 'USD', 'completed', 'card', '80000000-0000-0000-0000-000000000003',
     'pi_demo_005', 45.36, 11.34)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- SAMPLE RATINGS
-- ===================

INSERT INTO ratings (id, trip_id, rater_id, ratee_id, rater_role, rating, feedback, tags)
VALUES
    -- Trip 1 ratings
    ('F7000000-0000-0000-0000-000000000001', 'F5000000-0000-0000-0000-000000000001',
     '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
     'rider', 5, 'Excellent driver, very professional and friendly!',
     ARRAY['clean_car', 'friendly', 'good_navigation', 'safe_driving']),
    ('F7000000-0000-0000-0000-000000000002', 'F5000000-0000-0000-0000-000000000001',
     '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
     'driver', 5, 'Great passenger, ready on time',
     ARRAY['friendly', 'on_time', 'respectful']),

    -- Trip 3 ratings
    ('F7000000-0000-0000-0000-000000000003', 'F5000000-0000-0000-0000-000000000003',
     '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003',
     'rider', 5, 'Luxury experience, highly recommend!',
     ARRAY['clean_car', 'professional', 'smooth_ride', 'premium_service']),
    ('F7000000-0000-0000-0000-000000000004', 'F5000000-0000-0000-0000-000000000003',
     '30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003',
     'driver', 5, 'Perfect passenger, great conversation',
     ARRAY['friendly', 'respectful', 'good_conversation']),

    -- Trip 5 ratings (WAV)
    ('F7000000-0000-0000-0000-000000000005', 'F5000000-0000-0000-0000-000000000005',
     '20000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000005',
     'rider', 5, 'Amazing driver, so helpful with wheelchair!',
     ARRAY['helpful', 'patient', 'accessible', 'caring'])
ON CONFLICT (id) DO NOTHING;

-- ===================
-- SUPPORT TICKETS
-- ===================

INSERT INTO support_tickets (id, user_id, trip_id, category, subject, description, status, priority)
VALUES
    ('F8000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'F5000000-0000-0000-0000-000000000002',
     'general', 'Question about receipt', 'Hi, I need an itemized receipt for my trip for expense reporting. Can you help?',
     'resolved', 'normal'),

    ('F8000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004', NULL,
     'payment', 'Unable to add payment method', 'I keep getting an error when trying to add my new credit card.',
     'open', 'normal'),

    ('F8000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', NULL,
     'driver', 'Document upload issue', 'My insurance document upload keeps failing. File size is under the limit.',
     'in_progress', 'high')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- NOTIFICATIONS
-- ===================

INSERT INTO notifications (id, user_id, type, title, body, data, status, sent_at, delivered_at)
VALUES
    -- Ride notifications
    ('F9000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
     'push', 'Your ride is complete!', 'Thanks for riding with RideFlow. Rate your driver to earn bonus points.',
     '{"trip_id": "F5000000-0000-0000-0000-000000000001", "type": "trip_completed"}',
     'delivered', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days' + INTERVAL '5 seconds'),

    -- Promo notification
    ('F9000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004',
     'push', 'Welcome to RideFlow!', 'Use code WELCOME25 for 25% off your first ride!',
     '{"promo_code": "WELCOME25", "type": "promo"}',
     'delivered', NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '3 seconds'),

    -- Loyalty points notification
    ('F9000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001',
     'push', 'You earned 50 points!', 'Your last ride earned you 50 points. You now have 2,550 points.',
     '{"points_earned": 50, "total_points": 2550, "type": "loyalty"}',
     'delivered', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days' + INTERVAL '2 seconds')
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DEVICE TOKENS
-- ===================

INSERT INTO device_tokens (id, user_id, device_id, fcm_token, platform, app_version, device_model, is_active)
VALUES
    ('FA000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
     'device_demo_001', 'fcm_demo_token_001', 'ios', '3.2.1', 'iPhone 15 Pro', TRUE),

    ('FA000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002',
     'device_demo_002', 'fcm_demo_token_002', 'android', '3.2.0', 'Samsung Galaxy S24', TRUE),

    ('FA000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001',
     'device_demo_003', 'fcm_demo_token_003', 'android', '3.2.1', 'Google Pixel 8', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ===================
-- DRIVER BALANCES
-- ===================

INSERT INTO driver_balances (id, driver_id, available_balance, pending_balance, currency, lifetime_earnings, lifetime_tips, lifetime_payouts, instant_payout_enabled, auto_payout_enabled)
VALUES
    ('FB000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
     350.25, 45.00, 'USD', 45000.00, 3200.00, 44750.00, TRUE, TRUE),

    ('FB000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002',
     125.50, 12.61, 'USD', 1200.00, 85.00, 1075.00, FALSE, TRUE),

    ('FB000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000003',
     890.00, 0.00, 'USD', 85000.00, 7500.00, 84110.00, TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ===================
-- VERIFICATION SUMMARY
-- ===================
-- After running this script, you should have:
--
-- Users:
--   - 4 admin/support users
--   - 8 demo riders
--   - 6 demo drivers
--
-- Vehicles: 7 demo vehicles (economy, comfort, premium, xl, wav)
--
-- Drivers: 6 verified drivers with documents
--
-- Payment Methods: 5 demo payment methods
--
-- Wallets: 5 user wallets with balances
--
-- Promo Codes: 5 active promotional codes
--
-- Surge Zones: 5 configured zones (SF, NYC, Chicago)
--
-- Subscription Plans: 5 plans (3 rider, 2 driver)
--
-- Loyalty Program: 2 programs with tiers and rewards
--
-- Trips: 5 completed sample trips
--
-- Payments: 5 completed payments
--
-- Ratings: 5 sample ratings
--
-- Support Tickets: 3 sample tickets
--
-- To verify, run:
-- SELECT 'users' as table_name, COUNT(*) as count FROM users WHERE email LIKE '%@rideflow.demo'
-- UNION ALL SELECT 'drivers', COUNT(*) FROM drivers WHERE id LIKE '50000000%'
-- UNION ALL SELECT 'vehicles', COUNT(*) FROM vehicles WHERE id LIKE '40000000%'
-- UNION ALL SELECT 'trips', COUNT(*) FROM trips WHERE id LIKE 'F5000000%';
