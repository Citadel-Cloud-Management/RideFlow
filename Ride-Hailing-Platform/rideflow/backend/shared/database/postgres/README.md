# RideFlow Database Migrations

This directory contains the PostgreSQL database schema migrations and seed data for the RideFlow ride-hailing platform.

## Directory Structure

```
postgres/
├── migrations/           # Schema migration files
│   ├── 001_initial_schema.sql      # Core tables (users, drivers, vehicles, trips, payments)
│   ├── 002_auth_schema.sql         # Authentication (OAuth, tokens, sessions, security)
│   ├── 003_ride_schema.sql         # Extended ride features (scheduling, matching, corporate)
│   ├── 004_payment_schema.sql      # Financial (transactions, refunds, payouts, pricing)
│   └── 005_subscription_schema.sql # Subscriptions and loyalty programs
│
├── seeds/                # Seed data files
│   ├── 001_demo_data.sql           # Demo data for development and demonstrations
│   └── 002_test_data.sql           # Test fixtures for unit/integration tests
│
└── README.md             # This file
```

## Prerequisites

- PostgreSQL 14+ with the following extensions:
  - `uuid-ossp` - UUID generation
  - `postgis` - Geographic data types and functions
  - `pg_trgm` - Trigram text search

## Running Migrations

### Development Environment

```bash
# Connect to your PostgreSQL instance
psql -h localhost -U postgres -d rideflow

# Run migrations in order
\i migrations/001_initial_schema.sql
\i migrations/002_auth_schema.sql
\i migrations/003_ride_schema.sql
\i migrations/004_payment_schema.sql
\i migrations/005_subscription_schema.sql

# Load demo data (optional)
\i seeds/001_demo_data.sql
```

### Using Docker

```bash
# If running PostgreSQL in Docker
docker exec -i rideflow-postgres psql -U postgres -d rideflow < migrations/001_initial_schema.sql
docker exec -i rideflow-postgres psql -U postgres -d rideflow < migrations/002_auth_schema.sql
docker exec -i rideflow-postgres psql -U postgres -d rideflow < migrations/003_ride_schema.sql
docker exec -i rideflow-postgres psql -U postgres -d rideflow < migrations/004_payment_schema.sql
docker exec -i rideflow-postgres psql -U postgres -d rideflow < migrations/005_subscription_schema.sql
```

### Using a Migration Script

```bash
#!/bin/bash
# run_migrations.sh

DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-5432}
DB_USER=${DB_USER:-postgres}
DB_NAME=${DB_NAME:-rideflow}

MIGRATIONS_DIR="./migrations"

for migration in $(ls $MIGRATIONS_DIR/*.sql | sort); do
    echo "Running migration: $migration"
    PGPASSWORD=$DB_PASSWORD psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME -f $migration
    if [ $? -ne 0 ]; then
        echo "Migration failed: $migration"
        exit 1
    fi
done

echo "All migrations completed successfully!"
```

## Rollback Procedures

Each migration file includes rollback instructions in the header comments. To rollback a specific migration:

### Rollback 005_subscription_schema.sql

```sql
DROP TRIGGER IF EXISTS update_subscription_plans_updated_at ON subscription_plans;
DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON subscriptions;
DROP TRIGGER IF EXISTS update_subscription_addons_updated_at ON subscription_addons;
DROP TRIGGER IF EXISTS update_loyalty_programs_updated_at ON loyalty_programs;
DROP TRIGGER IF EXISTS update_user_loyalty_updated_at ON user_loyalty;
DROP TABLE IF EXISTS gift_card_transactions CASCADE;
DROP TABLE IF EXISTS gift_cards CASCADE;
DROP TABLE IF EXISTS referrals CASCADE;
DROP TABLE IF EXISTS referral_program CASCADE;
DROP TABLE IF EXISTS user_rewards CASCADE;
DROP TABLE IF EXISTS loyalty_rewards CASCADE;
DROP TABLE IF EXISTS loyalty_transactions CASCADE;
DROP TABLE IF EXISTS user_loyalty CASCADE;
DROP TABLE IF EXISTS loyalty_tiers CASCADE;
DROP TABLE IF EXISTS loyalty_programs CASCADE;
DROP TABLE IF EXISTS subscription_trials CASCADE;
DROP TABLE IF EXISTS user_addons CASCADE;
DROP TABLE IF EXISTS subscription_addons CASCADE;
DROP TABLE IF EXISTS subscription_usage CASCADE;
DROP TABLE IF EXISTS subscription_history CASCADE;
DROP TABLE IF EXISTS subscriptions CASCADE;
DROP TABLE IF EXISTS subscription_plan_features CASCADE;
DROP TABLE IF EXISTS subscription_plans CASCADE;
DROP TYPE IF EXISTS gift_card_status CASCADE;
DROP TYPE IF EXISTS reward_status CASCADE;
DROP TYPE IF EXISTS loyalty_transaction_type CASCADE;
DROP TYPE IF EXISTS subscription_event_type CASCADE;
DROP TYPE IF EXISTS subscription_billing_interval CASCADE;
DROP TYPE IF EXISTS subscription_status CASCADE;
```

### Rollback 004_payment_schema.sql

```sql
DROP TRIGGER IF EXISTS update_transactions_updated_at ON transactions;
DROP TRIGGER IF EXISTS update_refunds_updated_at ON refunds;
DROP TRIGGER IF EXISTS update_invoices_updated_at ON invoices;
DROP TRIGGER IF EXISTS update_payouts_updated_at ON payouts;
DROP TRIGGER IF EXISTS update_payment_disputes_updated_at ON payment_disputes;
DROP TRIGGER IF EXISTS update_tax_rates_updated_at ON tax_rates;
DROP TABLE IF EXISTS fare_adjustments CASCADE;
DROP TABLE IF EXISTS surge_history CASCADE;
DROP TABLE IF EXISTS pricing_rules CASCADE;
DROP TABLE IF EXISTS payment_webhooks CASCADE;
DROP TABLE IF EXISTS tax_calculations CASCADE;
DROP TABLE IF EXISTS tax_rates CASCADE;
DROP TABLE IF EXISTS dispute_evidence CASCADE;
DROP TABLE IF EXISTS payment_disputes CASCADE;
DROP TABLE IF EXISTS driver_balance_transactions CASCADE;
DROP TABLE IF EXISTS driver_balances CASCADE;
DROP TABLE IF EXISTS payout_items CASCADE;
DROP TABLE IF EXISTS payouts CASCADE;
DROP TABLE IF EXISTS invoice_line_items CASCADE;
DROP TABLE IF EXISTS invoices CASCADE;
DROP TABLE IF EXISTS refunds CASCADE;
DROP TABLE IF EXISTS transaction_fees CASCADE;
DROP TABLE IF EXISTS transactions CASCADE;
DROP TYPE IF EXISTS fee_type CASCADE;
DROP TYPE IF EXISTS dispute_reason CASCADE;
DROP TYPE IF EXISTS dispute_status CASCADE;
DROP TYPE IF EXISTS payout_status CASCADE;
DROP TYPE IF EXISTS invoice_status CASCADE;
DROP TYPE IF EXISTS refund_reason CASCADE;
DROP TYPE IF EXISTS refund_status CASCADE;
DROP TYPE IF EXISTS transaction_status CASCADE;
DROP TYPE IF EXISTS transaction_type CASCADE;
```

### Rollback 003_ride_schema.sql

```sql
DROP TRIGGER IF EXISTS update_trip_routes_updated_at ON trip_routes;
DROP TRIGGER IF EXISTS update_ride_preferences_updated_at ON ride_preferences;
DROP TRIGGER IF EXISTS update_favorite_routes_updated_at ON favorite_routes;
DROP TRIGGER IF EXISTS update_corporate_accounts_updated_at ON corporate_accounts;
DROP TRIGGER IF EXISTS update_corporate_bookings_updated_at ON corporate_bookings;
DROP TABLE IF EXISTS ride_shares CASCADE;
DROP TABLE IF EXISTS safety_incidents CASCADE;
DROP TABLE IF EXISTS corporate_policies CASCADE;
DROP TABLE IF EXISTS corporate_bookings CASCADE;
DROP TABLE IF EXISTS corporate_employees CASCADE;
DROP TABLE IF EXISTS corporate_accounts CASCADE;
DROP TABLE IF EXISTS driver_ride_offers CASCADE;
DROP TABLE IF EXISTS ride_matching_queue CASCADE;
DROP TABLE IF EXISTS ride_estimates CASCADE;
DROP TABLE IF EXISTS favorite_routes CASCADE;
DROP TABLE IF EXISTS ride_preferences CASCADE;
DROP TABLE IF EXISTS recurring_rides CASCADE;
DROP TABLE IF EXISTS scheduled_trips CASCADE;
DROP TABLE IF EXISTS trip_chat_messages CASCADE;
DROP TABLE IF EXISTS trip_events_extended CASCADE;
DROP TABLE IF EXISTS trip_stops CASCADE;
DROP TABLE IF EXISTS trip_routes CASCADE;
DROP TABLE IF EXISTS trip_location_history CASCADE;
DROP TYPE IF EXISTS share_status CASCADE;
DROP TYPE IF EXISTS incident_severity CASCADE;
DROP TYPE IF EXISTS matching_status CASCADE;
DROP TYPE IF EXISTS recurring_frequency CASCADE;
DROP TYPE IF EXISTS ride_preference_type CASCADE;
DROP TYPE IF EXISTS stop_status CASCADE;
```

### Rollback 002_auth_schema.sql

```sql
DROP TRIGGER IF EXISTS update_oauth_accounts_updated_at ON oauth_accounts;
DROP TRIGGER IF EXISTS update_refresh_tokens_updated_at ON refresh_tokens;
DROP TRIGGER IF EXISTS update_api_keys_updated_at ON api_keys;
DROP TRIGGER IF EXISTS update_user_security_updated_at ON user_security;
DROP TABLE IF EXISTS security_events CASCADE;
DROP TABLE IF EXISTS trusted_devices CASCADE;
DROP TABLE IF EXISTS password_history CASCADE;
DROP TABLE IF EXISTS user_security CASCADE;
DROP TABLE IF EXISTS login_attempts CASCADE;
DROP TABLE IF EXISTS phone_verification_codes CASCADE;
DROP TABLE IF EXISTS email_verification_tokens CASCADE;
DROP TABLE IF EXISTS password_reset_tokens CASCADE;
DROP TABLE IF EXISTS api_keys CASCADE;
DROP TABLE IF EXISTS refresh_tokens CASCADE;
DROP TABLE IF EXISTS oauth_states CASCADE;
DROP TABLE IF EXISTS oauth_accounts CASCADE;
DROP TYPE IF EXISTS security_event_type CASCADE;
DROP TYPE IF EXISTS token_type CASCADE;
DROP TYPE IF EXISTS oauth_provider CASCADE;
```

### Rollback 001_initial_schema.sql

```sql
-- WARNING: This will drop ALL tables and data!
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
DROP TRIGGER IF EXISTS update_drivers_updated_at ON drivers;
DROP TRIGGER IF EXISTS update_vehicles_updated_at ON vehicles;
DROP TRIGGER IF EXISTS update_payment_methods_updated_at ON payment_methods;
DROP TRIGGER IF EXISTS update_wallets_updated_at ON wallets;
DROP TRIGGER IF EXISTS update_trips_updated_at ON trips;
DROP TRIGGER IF EXISTS update_payments_updated_at ON payments;
DROP TRIGGER IF EXISTS update_promo_codes_updated_at ON promo_codes;
DROP TRIGGER IF EXISTS update_support_tickets_updated_at ON support_tickets;
DROP TRIGGER IF EXISTS update_device_tokens_updated_at ON device_tokens;
DROP TRIGGER IF EXISTS update_surge_zones_updated_at ON surge_zones;
DROP FUNCTION IF EXISTS update_updated_at_column() CASCADE;
DROP FUNCTION IF EXISTS calculate_driver_rating(UUID) CASCADE;
DROP FUNCTION IF EXISTS is_driver_available(UUID) CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS surge_zones CASCADE;
DROP TABLE IF EXISTS device_tokens CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS support_ticket_messages CASCADE;
DROP TABLE IF EXISTS support_tickets CASCADE;
DROP TABLE IF EXISTS ratings CASCADE;
DROP TABLE IF EXISTS promo_code_usage CASCADE;
DROP TABLE IF EXISTS promo_codes CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS trips CASCADE;
DROP TABLE IF EXISTS wallet_transactions CASCADE;
DROP TABLE IF EXISTS wallets CASCADE;
DROP TABLE IF EXISTS payment_methods CASCADE;
DROP TABLE IF EXISTS driver_documents CASCADE;
DROP TABLE IF EXISTS drivers CASCADE;
DROP TABLE IF EXISTS vehicles CASCADE;
DROP TABLE IF EXISTS user_addresses CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TYPE IF EXISTS notification_status CASCADE;
DROP TYPE IF EXISTS notification_type CASCADE;
DROP TYPE IF EXISTS payment_method_type CASCADE;
DROP TYPE IF EXISTS payment_status CASCADE;
DROP TYPE IF EXISTS cancellation_reason CASCADE;
DROP TYPE IF EXISTS trip_status CASCADE;
DROP TYPE IF EXISTS vehicle_type CASCADE;
DROP TYPE IF EXISTS document_status CASCADE;
DROP TYPE IF EXISTS document_type CASCADE;
DROP TYPE IF EXISTS background_check_status CASCADE;
DROP TYPE IF EXISTS driver_status CASCADE;
DROP TYPE IF EXISTS user_status CASCADE;
DROP TYPE IF EXISTS user_role CASCADE;
DROP EXTENSION IF EXISTS pg_trgm;
DROP EXTENSION IF EXISTS postgis;
DROP EXTENSION IF EXISTS "uuid-ossp";
```

## Environment-Specific Considerations

### Development

- Run all migrations and load demo data
- Use `001_demo_data.sql` for realistic test scenarios
- Safe to reset database frequently

```bash
# Reset and reload
dropdb rideflow && createdb rideflow
# Run all migrations and demo data
```

### Testing

- Use `002_test_data.sql` for predictable test fixtures
- Test data uses specific UUID prefixes (T1, T2, etc.) for easy identification
- Call `cleanup_test_data()` to remove test data without affecting other data

```sql
-- Before tests
\i seeds/002_test_data.sql

-- After tests
SELECT cleanup_test_data();
```

### Staging

- Run all migrations
- Optionally load demo data for QA testing
- Use realistic but fake data

### Production

- Run migrations only (no seed data)
- Use proper migration versioning
- Always backup before running new migrations
- Consider using a migration tool for tracking applied migrations

```bash
# Backup before migration
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME > backup_$(date +%Y%m%d_%H%M%S).sql

# Run migration
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f migrations/005_subscription_schema.sql
```

## Migration Versioning

We recommend using a migration tracking table in production:

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMPTZ DEFAULT NOW()
);

-- Before running a migration, check if it's already applied
SELECT * FROM schema_migrations WHERE version = '001_initial_schema';

-- After running a migration, record it
INSERT INTO schema_migrations (version) VALUES ('001_initial_schema');
```

## Table Partitioning

Several tables use PostgreSQL native partitioning for better performance:

- `trips` - Partitioned by `created_at` (monthly)
- `trip_location_history` - Partitioned by `created_at` (monthly)
- `trip_events_extended` - Partitioned by `created_at` (monthly)
- `transactions` - Partitioned by `created_at` (monthly)
- `surge_history` - Partitioned by `created_at` (monthly)

### Creating Future Partitions

Add new partitions before they're needed:

```sql
-- Example: Create partition for July 2026
CREATE TABLE trips_2026_07 PARTITION OF trips
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');

CREATE TABLE trip_location_history_2026_07 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');

CREATE TABLE transactions_2026_07 PARTITION OF transactions
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
```

## PostGIS Requirements

The schema uses PostGIS for geographic data:

```sql
-- Location columns use GEOGRAPHY type
pickup_location GEOGRAPHY(POINT, 4326)
current_location GEOGRAPHY(POINT, 4326)

-- Geofence boundaries use POLYGON
boundary GEOGRAPHY(POLYGON, 4326)

-- Spatial queries example
SELECT * FROM drivers
WHERE ST_DWithin(current_location, ST_MakePoint(-122.4194, 37.7749)::geography, 5000);
```

## Common Operations

### Creating a New User

```sql
INSERT INTO users (email, phone, password_hash, first_name, last_name, role, status)
VALUES ('user@example.com', '+15551234567', '$2b$12$...', 'John', 'Doe', 'rider', 'active')
RETURNING id;
```

### Finding Nearby Drivers

```sql
SELECT * FROM find_nearby_drivers(
    ST_MakePoint(-122.4194, 37.7749)::geography,  -- pickup location
    'economy',                                      -- vehicle type
    5000,                                           -- radius in meters
    10                                              -- limit
);
```

### Updating Driver Location

```sql
UPDATE drivers
SET
    current_location = ST_SetSRID(ST_MakePoint(-122.4194, 37.7749), 4326)::geography,
    current_heading = 45.0,
    last_location_update = NOW()
WHERE id = 'driver-uuid-here';
```

## Troubleshooting

### Extension Not Found

```sql
-- If extensions fail to create, ensure they're installed
sudo apt-get install postgresql-14-postgis-3
```

### Partition Not Found

```sql
-- Error: no partition of relation "trips" found for row
-- Create missing partition
CREATE TABLE trips_YYYY_MM PARTITION OF trips
    FOR VALUES FROM ('YYYY-MM-01') TO ('YYYY-MM+1-01');
```

### Permission Denied

```sql
-- Grant necessary permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO your_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO your_user;
```

## Support

For questions or issues with the database schema, please contact the RideFlow platform team.
