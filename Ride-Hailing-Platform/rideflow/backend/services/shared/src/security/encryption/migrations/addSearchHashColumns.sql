-- ===========================================
-- Migration: Add Search Hash Columns for PII Fields
-- ===========================================
-- This migration adds hash columns for searchable encrypted fields.
-- These columns enable indexed lookups on encrypted PII data.
--
-- Addresses: DATA-003 - PII fields not encrypted at application level
--
-- Run this migration BEFORE encrypting existing data.
-- After running this migration:
--   1. Run the encryption migration script
--   2. Create indexes on the hash columns
--
-- NOTE: Run this for each service's database as applicable

-- ===========================================
-- USER SERVICE DATABASE
-- ===========================================

-- Users table - email and phone search hashes
ALTER TABLE users
ADD COLUMN IF NOT EXISTS email_hash VARCHAR(64),
ADD COLUMN IF NOT EXISTS phone_hash VARCHAR(64);

-- Create indexes for hash lookups
CREATE INDEX IF NOT EXISTS idx_users_email_hash ON users(email_hash);
CREATE INDEX IF NOT EXISTS idx_users_phone_hash ON users(phone_hash);

-- ===========================================
-- DRIVER SERVICE DATABASE
-- ===========================================

-- Drivers table - email, phone, license search hashes
ALTER TABLE drivers
ADD COLUMN IF NOT EXISTS email_hash VARCHAR(64),
ADD COLUMN IF NOT EXISTS phone_hash VARCHAR(64),
ADD COLUMN IF NOT EXISTS license_number_hash VARCHAR(64);

-- Create indexes for hash lookups
CREATE INDEX IF NOT EXISTS idx_drivers_email_hash ON drivers(email_hash);
CREATE INDEX IF NOT EXISTS idx_drivers_phone_hash ON drivers(phone_hash);
CREATE INDEX IF NOT EXISTS idx_drivers_license_number_hash ON drivers(license_number_hash);

-- Vehicles table - license plate search hash
ALTER TABLE vehicles
ADD COLUMN IF NOT EXISTS license_plate_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_vehicles_license_plate_hash ON vehicles(license_plate_hash);

-- ===========================================
-- AUTH SERVICE DATABASE
-- ===========================================

-- OTP codes table - phone search hash
ALTER TABLE otp_codes
ADD COLUMN IF NOT EXISTS phone_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_hash ON otp_codes(phone_hash);

-- Login attempts table - identifier and IP search hashes
ALTER TABLE login_attempts
ADD COLUMN IF NOT EXISTS identifier_hash VARCHAR(64),
ADD COLUMN IF NOT EXISTS ip_address_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_login_attempts_identifier_hash ON login_attempts(identifier_hash);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_address_hash ON login_attempts(ip_address_hash);

-- Account lockouts table - identifier search hash
ALTER TABLE account_lockouts
ADD COLUMN IF NOT EXISTS identifier_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_account_lockouts_identifier_hash ON account_lockouts(identifier_hash);

-- ===========================================
-- COMMENTS ON COLUMNS
-- ===========================================

COMMENT ON COLUMN users.email_hash IS 'HMAC-SHA256 hash of lowercase email for secure indexed lookups';
COMMENT ON COLUMN users.phone_hash IS 'HMAC-SHA256 hash of phone number for secure indexed lookups';

COMMENT ON COLUMN drivers.email_hash IS 'HMAC-SHA256 hash of lowercase email for secure indexed lookups';
COMMENT ON COLUMN drivers.phone_hash IS 'HMAC-SHA256 hash of phone number for secure indexed lookups';
COMMENT ON COLUMN drivers.license_number_hash IS 'HMAC-SHA256 hash of license number for secure indexed lookups';

COMMENT ON COLUMN vehicles.license_plate_hash IS 'HMAC-SHA256 hash of license plate for secure indexed lookups';

-- ===========================================
-- NOTES
-- ===========================================
--
-- The hash columns store HMAC-SHA256 hashes of the original values.
-- This enables:
--   1. Equality searches on encrypted fields
--   2. Unique constraint enforcement
--   3. Indexed lookups without exposing plaintext
--
-- Limitations:
--   - Cannot perform LIKE/pattern matching on hashes
--   - Cannot perform range queries
--   - Case-sensitivity depends on pre-hash normalization
--
-- Security Considerations:
--   - Hashes are computed using the encryption master key
--   - Rainbow table attacks are mitigated by the secret key
--   - Frequency analysis is possible; use salt for higher security
