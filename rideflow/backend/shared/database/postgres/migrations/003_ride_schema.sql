-- RideFlow Database Schema
-- Migration: 003_ride_schema
-- Description: Extended ride/booking schema with real-time tracking, scheduling, and route management
-- Created: 2025-12-28
--
-- ROLLBACK INSTRUCTIONS:
-- DROP TRIGGER IF EXISTS update_trip_routes_updated_at ON trip_routes;
-- DROP TRIGGER IF EXISTS update_ride_preferences_updated_at ON ride_preferences;
-- DROP TRIGGER IF EXISTS update_favorite_routes_updated_at ON favorite_routes;
-- DROP TRIGGER IF EXISTS update_corporate_accounts_updated_at ON corporate_accounts;
-- DROP TRIGGER IF EXISTS update_corporate_bookings_updated_at ON corporate_bookings;
-- DROP TABLE IF EXISTS trip_location_history CASCADE;
-- DROP TABLE IF EXISTS trip_routes CASCADE;
-- DROP TABLE IF EXISTS trip_stops CASCADE;
-- DROP TABLE IF EXISTS trip_events_extended CASCADE;
-- DROP TABLE IF EXISTS trip_chat_messages CASCADE;
-- DROP TABLE IF EXISTS scheduled_trips CASCADE;
-- DROP TABLE IF EXISTS recurring_rides CASCADE;
-- DROP TABLE IF EXISTS ride_preferences CASCADE;
-- DROP TABLE IF EXISTS favorite_routes CASCADE;
-- DROP TABLE IF EXISTS ride_estimates CASCADE;
-- DROP TABLE IF EXISTS ride_matching_queue CASCADE;
-- DROP TABLE IF EXISTS driver_ride_offers CASCADE;
-- DROP TABLE IF EXISTS corporate_accounts CASCADE;
-- DROP TABLE IF EXISTS corporate_employees CASCADE;
-- DROP TABLE IF EXISTS corporate_bookings CASCADE;
-- DROP TABLE IF EXISTS corporate_policies CASCADE;
-- DROP TABLE IF EXISTS safety_incidents CASCADE;
-- DROP TABLE IF EXISTS ride_shares CASCADE;
-- DROP TYPE IF EXISTS stop_status CASCADE;
-- DROP TYPE IF EXISTS ride_preference_type CASCADE;
-- DROP TYPE IF EXISTS recurring_frequency CASCADE;
-- DROP TYPE IF EXISTS matching_status CASCADE;
-- DROP TYPE IF EXISTS incident_severity CASCADE;
-- DROP TYPE IF EXISTS share_status CASCADE;

-- ===================
-- ENUM TYPES
-- ===================

-- Stop status for multi-stop rides
CREATE TYPE stop_status AS ENUM (
    'pending',
    'approaching',
    'arrived',
    'completed',
    'skipped'
);

-- Ride preference types
CREATE TYPE ride_preference_type AS ENUM (
    'temperature',
    'music',
    'conversation',
    'luggage',
    'pet_friendly',
    'child_seat',
    'wheelchair',
    'quiet_ride',
    'preferred_route'
);

-- Recurring ride frequency
CREATE TYPE recurring_frequency AS ENUM (
    'daily',
    'weekdays',
    'weekends',
    'weekly',
    'biweekly',
    'monthly',
    'custom'
);

-- Matching queue status
CREATE TYPE matching_status AS ENUM (
    'queued',
    'searching',
    'offered',
    'matched',
    'expired',
    'cancelled'
);

-- Incident severity levels
CREATE TYPE incident_severity AS ENUM (
    'low',
    'medium',
    'high',
    'critical'
);

-- Ride share status
CREATE TYPE share_status AS ENUM (
    'active',
    'viewed',
    'expired',
    'revoked'
);

-- ===================
-- TRIP LOCATION HISTORY TABLE
-- Real-time location tracking during trips
-- ===================

CREATE TABLE trip_location_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Location data
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    latitude DECIMAL(9,6) NOT NULL,
    longitude DECIMAL(9,6) NOT NULL,
    altitude DECIMAL(10,2),

    -- Motion data
    speed DECIMAL(6,2), -- km/h
    heading DECIMAL(5,2), -- degrees from north
    accuracy DECIMAL(8,2), -- meters

    -- Status at this point
    trip_status trip_status,

    -- Source of location update
    source VARCHAR(20) DEFAULT 'gps' CHECK (source IN ('gps', 'network', 'fused', 'manual')),

    -- For battery optimization
    is_significant_change BOOLEAN DEFAULT FALSE,

    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Create monthly partitions for location history
CREATE TABLE trip_location_history_2025_12 PARTITION OF trip_location_history
    FOR VALUES FROM ('2025-12-01') TO ('2026-01-01');
CREATE TABLE trip_location_history_2026_01 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE trip_location_history_2026_02 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE trip_location_history_2026_03 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
CREATE TABLE trip_location_history_2026_04 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');
CREATE TABLE trip_location_history_2026_05 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');
CREATE TABLE trip_location_history_2026_06 PARTITION OF trip_location_history
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');

CREATE INDEX idx_trip_location_history_trip ON trip_location_history(trip_id, recorded_at DESC);
CREATE INDEX idx_trip_location_history_location ON trip_location_history USING GIST(location);
CREATE INDEX idx_trip_location_history_time ON trip_location_history(recorded_at DESC);

-- ===================
-- TRIP ROUTES TABLE
-- Stores route polylines and navigation data
-- ===================

CREATE TABLE trip_routes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Route type
    route_type VARCHAR(20) DEFAULT 'primary' CHECK (route_type IN ('primary', 'alternative', 'actual')),

    -- Encoded polyline (Google format)
    polyline TEXT NOT NULL,

    -- Route summary
    distance_meters INTEGER NOT NULL,
    duration_seconds INTEGER NOT NULL,

    -- Traffic-aware estimates
    duration_in_traffic_seconds INTEGER,
    traffic_model VARCHAR(20), -- 'best_guess', 'pessimistic', 'optimistic'

    -- Route details
    summary TEXT, -- e.g., "via I-280 S"
    warnings TEXT[],

    -- Waypoints
    waypoints JSONB DEFAULT '[]',

    -- Turn-by-turn navigation (compressed JSON)
    navigation_steps JSONB,

    -- Provider info
    provider VARCHAR(50) DEFAULT 'google', -- 'google', 'mapbox', 'here', 'osrm'
    provider_route_id VARCHAR(255),

    -- Toll information
    has_tolls BOOLEAN DEFAULT FALSE,
    toll_amount DECIMAL(10,2),
    toll_currency VARCHAR(3),

    -- Highway usage
    has_highways BOOLEAN,
    has_ferries BOOLEAN DEFAULT FALSE,

    -- Metadata
    calculated_at TIMESTAMPTZ DEFAULT NOW(),
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_trip_routes_trip ON trip_routes(trip_id);
CREATE INDEX idx_trip_routes_type ON trip_routes(trip_id, route_type);

-- ===================
-- TRIP STOPS TABLE
-- For multi-stop rides
-- ===================

CREATE TABLE trip_stops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Stop order (0 = pickup, last = final destination)
    stop_order INTEGER NOT NULL,

    -- Location details
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    address TEXT NOT NULL,
    place_id VARCHAR(255),
    place_name VARCHAR(255),

    -- Contact at stop
    contact_name VARCHAR(100),
    contact_phone VARCHAR(20),

    -- Stop instructions
    instructions TEXT,

    -- Wait time
    estimated_wait_minutes INTEGER DEFAULT 0,
    actual_wait_minutes INTEGER,

    -- Status tracking
    status stop_status DEFAULT 'pending',

    -- Timestamps
    estimated_arrival_at TIMESTAMPTZ,
    actual_arrival_at TIMESTAMPTZ,
    departed_at TIMESTAMPTZ,

    -- Pricing impact
    additional_fare DECIMAL(10,2) DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(trip_id, stop_order)
);

CREATE INDEX idx_trip_stops_trip ON trip_stops(trip_id);
CREATE INDEX idx_trip_stops_status ON trip_stops(trip_id, status);

-- ===================
-- TRIP EVENTS EXTENDED TABLE
-- Detailed event log for trip lifecycle
-- ===================

CREATE TABLE trip_events_extended (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Event classification
    event_type VARCHAR(50) NOT NULL,
    event_category VARCHAR(30) NOT NULL, -- 'status', 'location', 'payment', 'safety', 'communication'

    -- Actor information
    actor_id UUID,
    actor_type VARCHAR(20), -- 'rider', 'driver', 'system', 'admin', 'support'

    -- Event data
    event_data JSONB NOT NULL DEFAULT '{}',

    -- Location at event time (optional)
    location GEOGRAPHY(POINT, 4326),

    -- Related entities
    related_entity_type VARCHAR(50),
    related_entity_id UUID,

    -- Processing status
    processed BOOLEAN DEFAULT FALSE,
    processed_at TIMESTAMPTZ,

    -- For event replay/debugging
    sequence_number BIGINT,

    created_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE trip_events_extended_2025_12 PARTITION OF trip_events_extended
    FOR VALUES FROM ('2025-12-01') TO ('2026-01-01');
CREATE TABLE trip_events_extended_2026_01 PARTITION OF trip_events_extended
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE trip_events_extended_2026_02 PARTITION OF trip_events_extended
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE trip_events_extended_2026_03 PARTITION OF trip_events_extended
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');

CREATE INDEX idx_trip_events_extended_trip ON trip_events_extended(trip_id, created_at DESC);
CREATE INDEX idx_trip_events_extended_type ON trip_events_extended(event_type, created_at DESC);
CREATE INDEX idx_trip_events_extended_actor ON trip_events_extended(actor_id) WHERE actor_id IS NOT NULL;

-- ===================
-- TRIP CHAT MESSAGES TABLE
-- In-app messaging between rider and driver
-- ===================

CREATE TABLE trip_chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Sender
    sender_id UUID NOT NULL REFERENCES users(id),
    sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('rider', 'driver')),

    -- Message content
    message_type VARCHAR(20) DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'location', 'audio', 'system')),
    content TEXT NOT NULL,

    -- For media messages
    media_url TEXT,
    media_thumbnail_url TEXT,

    -- Location share
    shared_location GEOGRAPHY(POINT, 4326),

    -- Status
    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,

    -- Moderation
    is_flagged BOOLEAN DEFAULT FALSE,
    flagged_reason TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_trip_chat_messages_trip ON trip_chat_messages(trip_id, created_at);
CREATE INDEX idx_trip_chat_messages_sender ON trip_chat_messages(sender_id);

-- ===================
-- SCHEDULED TRIPS TABLE
-- Future ride bookings
-- ===================

CREATE TABLE scheduled_trips (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rider_id UUID NOT NULL REFERENCES users(id),

    -- Linked trip (created when dispatched)
    trip_id UUID,

    -- Schedule details
    scheduled_pickup_at TIMESTAMPTZ NOT NULL,
    pickup_window_minutes INTEGER DEFAULT 15, -- Buffer time

    -- Location details
    pickup_location GEOGRAPHY(POINT, 4326) NOT NULL,
    pickup_address TEXT NOT NULL,
    pickup_place_id VARCHAR(255),

    dropoff_location GEOGRAPHY(POINT, 4326) NOT NULL,
    dropoff_address TEXT NOT NULL,
    dropoff_place_id VARCHAR(255),

    -- Multi-stop
    stops JSONB DEFAULT '[]',

    -- Vehicle preference
    vehicle_type vehicle_type NOT NULL,

    -- Fare estimate
    estimated_fare DECIMAL(10,2),
    fare_locked_until TIMESTAMPTZ, -- If fare is guaranteed

    -- Payment
    payment_method_id UUID REFERENCES payment_methods(id),

    -- Status
    status VARCHAR(30) DEFAULT 'scheduled' CHECK (status IN (
        'scheduled', 'confirmed', 'reminder_sent', 'dispatching',
        'dispatched', 'completed', 'cancelled', 'no_drivers'
    )),

    -- Reminders
    reminder_sent_at TIMESTAMPTZ,
    confirmation_sent_at TIMESTAMPTZ,

    -- Driver preference (for favorite driver feature)
    preferred_driver_id UUID REFERENCES drivers(id),

    -- Cancellation
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    cancellation_fee DECIMAL(10,2),

    -- Notes
    rider_notes TEXT,

    -- Promo
    promo_code_id UUID REFERENCES promo_codes(id),

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_scheduled_trips_rider ON scheduled_trips(rider_id);
CREATE INDEX idx_scheduled_trips_status ON scheduled_trips(status);
CREATE INDEX idx_scheduled_trips_pickup_time ON scheduled_trips(scheduled_pickup_at) WHERE status IN ('scheduled', 'confirmed');
CREATE INDEX idx_scheduled_trips_location ON scheduled_trips USING GIST(pickup_location);

-- ===================
-- RECURRING RIDES TABLE
-- For commuters with regular schedules
-- ===================

CREATE TABLE recurring_rides (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rider_id UUID NOT NULL REFERENCES users(id),

    -- Name for easy identification
    name VARCHAR(100), -- "Commute to Work", "Gym Tuesday"

    -- Schedule
    frequency recurring_frequency NOT NULL,
    days_of_week INTEGER[], -- 0=Sunday, 1=Monday, etc.
    pickup_time TIME NOT NULL,
    timezone VARCHAR(50) DEFAULT 'UTC',

    -- Custom schedule (for 'custom' frequency)
    custom_schedule JSONB, -- e.g., [{"day": "2025-01-15", "time": "09:00"}]

    -- Location details
    pickup_location GEOGRAPHY(POINT, 4326) NOT NULL,
    pickup_address TEXT NOT NULL,
    pickup_place_id VARCHAR(255),

    dropoff_location GEOGRAPHY(POINT, 4326) NOT NULL,
    dropoff_address TEXT NOT NULL,
    dropoff_place_id VARCHAR(255),

    -- Vehicle preference
    vehicle_type vehicle_type NOT NULL,

    -- Payment
    payment_method_id UUID REFERENCES payment_methods(id),

    -- Scheduling options
    auto_book BOOLEAN DEFAULT FALSE, -- Automatically create bookings
    book_ahead_hours INTEGER DEFAULT 24, -- How far in advance to auto-book

    -- Preferred driver
    preferred_driver_id UUID REFERENCES drivers(id),

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    paused_until TIMESTAMPTZ,

    -- Date range
    start_date DATE NOT NULL,
    end_date DATE,

    -- Statistics
    total_rides INTEGER DEFAULT 0,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_recurring_rides_rider ON recurring_rides(rider_id);
CREATE INDEX idx_recurring_rides_active ON recurring_rides(is_active, start_date, end_date);
CREATE INDEX idx_recurring_rides_schedule ON recurring_rides(days_of_week, pickup_time) WHERE is_active = TRUE;

-- ===================
-- RIDE PREFERENCES TABLE
-- User preferences for rides
-- ===================

CREATE TABLE ride_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    preference_type ride_preference_type NOT NULL,
    preference_value JSONB NOT NULL,

    -- Scope
    is_default BOOLEAN DEFAULT TRUE, -- Apply to all rides
    vehicle_types vehicle_type[], -- Apply to specific vehicle types

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(user_id, preference_type)
);

CREATE INDEX idx_ride_preferences_user ON ride_preferences(user_id);

-- ===================
-- FAVORITE ROUTES TABLE
-- Commonly taken routes for quick booking
-- ===================

CREATE TABLE favorite_routes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Route name
    name VARCHAR(100) NOT NULL,

    -- Origin
    origin_location GEOGRAPHY(POINT, 4326) NOT NULL,
    origin_address TEXT NOT NULL,
    origin_place_id VARCHAR(255),
    origin_name VARCHAR(255),

    -- Destination
    destination_location GEOGRAPHY(POINT, 4326) NOT NULL,
    destination_address TEXT NOT NULL,
    destination_place_id VARCHAR(255),
    destination_name VARCHAR(255),

    -- Intermediate stops (optional)
    stops JSONB DEFAULT '[]',

    -- Preferences
    preferred_vehicle_type vehicle_type,

    -- Usage stats
    times_used INTEGER DEFAULT 0,
    last_used_at TIMESTAMPTZ,

    -- Order for display
    sort_order INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_favorite_routes_user ON favorite_routes(user_id);
CREATE INDEX idx_favorite_routes_usage ON favorite_routes(user_id, times_used DESC);

-- ===================
-- RIDE ESTIMATES TABLE
-- Cached fare estimates
-- ===================

CREATE TABLE ride_estimates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Requestor (optional for anonymous estimates)
    user_id UUID REFERENCES users(id),

    -- Locations
    pickup_location GEOGRAPHY(POINT, 4326) NOT NULL,
    pickup_address TEXT,
    pickup_place_id VARCHAR(255),

    dropoff_location GEOGRAPHY(POINT, 4326) NOT NULL,
    dropoff_address TEXT,
    dropoff_place_id VARCHAR(255),

    -- Estimates by vehicle type
    estimates JSONB NOT NULL, -- { "economy": { "fare": 12.50, "eta": 5 }, ... }

    -- Current conditions
    surge_multiplier DECIMAL(3,2) DEFAULT 1.00,
    demand_level VARCHAR(20), -- 'low', 'normal', 'high', 'very_high'

    -- Route info
    distance_meters INTEGER,
    duration_seconds INTEGER,

    -- Validity
    valid_until TIMESTAMPTZ NOT NULL,

    -- Session tracking
    session_id VARCHAR(255),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ride_estimates_user ON ride_estimates(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_ride_estimates_valid ON ride_estimates(valid_until);
CREATE INDEX idx_ride_estimates_locations ON ride_estimates USING GIST(pickup_location, dropoff_location);

-- ===================
-- RIDE MATCHING QUEUE TABLE
-- Manages the ride matching process
-- ===================

CREATE TABLE ride_matching_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,
    rider_id UUID NOT NULL REFERENCES users(id),

    -- Matching parameters
    pickup_location GEOGRAPHY(POINT, 4326) NOT NULL,
    vehicle_type vehicle_type NOT NULL,
    max_wait_seconds INTEGER DEFAULT 300,

    -- Status
    status matching_status DEFAULT 'queued',

    -- Search radius management
    initial_radius_meters INTEGER DEFAULT 2000,
    current_radius_meters INTEGER DEFAULT 2000,
    max_radius_meters INTEGER DEFAULT 10000,

    -- Driver search
    drivers_searched INTEGER DEFAULT 0,
    drivers_offered INTEGER DEFAULT 0,
    drivers_declined INTEGER DEFAULT 0,

    -- Current offer
    current_offer_driver_id UUID REFERENCES drivers(id),
    current_offer_sent_at TIMESTAMPTZ,
    current_offer_expires_at TIMESTAMPTZ,

    -- Priority factors
    priority_score INTEGER DEFAULT 0, -- Higher = match first
    is_premium_rider BOOLEAN DEFAULT FALSE,
    is_scheduled BOOLEAN DEFAULT FALSE,

    -- Timing
    queued_at TIMESTAMPTZ DEFAULT NOW(),
    matched_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ride_matching_queue_status ON ride_matching_queue(status) WHERE status IN ('queued', 'searching', 'offered');
CREATE INDEX idx_ride_matching_queue_trip ON ride_matching_queue(trip_id);
CREATE INDEX idx_ride_matching_queue_location ON ride_matching_queue USING GIST(pickup_location) WHERE status IN ('queued', 'searching');
CREATE INDEX idx_ride_matching_queue_priority ON ride_matching_queue(priority_score DESC, queued_at) WHERE status = 'queued';

-- ===================
-- DRIVER RIDE OFFERS TABLE
-- Track offers sent to drivers
-- ===================

CREATE TABLE driver_ride_offers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,
    driver_id UUID NOT NULL REFERENCES drivers(id),
    queue_id UUID REFERENCES ride_matching_queue(id),

    -- Offer details
    pickup_distance_meters INTEGER,
    pickup_eta_seconds INTEGER,
    estimated_earnings DECIMAL(10,2),

    -- Response
    response VARCHAR(20) CHECK (response IN ('pending', 'accepted', 'declined', 'timeout', 'cancelled')),
    decline_reason VARCHAR(100),

    -- Timing
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,

    -- Driver location when offered
    driver_location GEOGRAPHY(POINT, 4326),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_driver_ride_offers_trip ON driver_ride_offers(trip_id);
CREATE INDEX idx_driver_ride_offers_driver ON driver_ride_offers(driver_id, created_at DESC);
CREATE INDEX idx_driver_ride_offers_pending ON driver_ride_offers(driver_id, expires_at) WHERE response = 'pending';

-- ===================
-- CORPORATE ACCOUNTS TABLE
-- Business accounts for corporate travel
-- ===================

CREATE TABLE corporate_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Company details
    company_name VARCHAR(255) NOT NULL,
    company_email VARCHAR(255) NOT NULL,
    company_phone VARCHAR(20),

    -- Billing
    billing_email VARCHAR(255),
    billing_address JSONB,
    tax_id VARCHAR(50),

    -- Payment
    payment_method_id UUID REFERENCES payment_methods(id),
    credit_limit DECIMAL(12,2) DEFAULT 0,
    current_balance DECIMAL(12,2) DEFAULT 0,

    -- Billing cycle
    billing_cycle VARCHAR(20) DEFAULT 'monthly' CHECK (billing_cycle IN ('weekly', 'biweekly', 'monthly')),
    billing_day INTEGER DEFAULT 1,

    -- Account management
    admin_user_id UUID REFERENCES users(id),

    -- Status
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),

    -- Limits
    monthly_budget DECIMAL(12,2),
    per_ride_limit DECIMAL(10,2),

    -- Contract
    contract_start_date DATE,
    contract_end_date DATE,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_corporate_accounts_admin ON corporate_accounts(admin_user_id);
CREATE INDEX idx_corporate_accounts_status ON corporate_accounts(status);

-- ===================
-- CORPORATE EMPLOYEES TABLE
-- Employees linked to corporate accounts
-- ===================

CREATE TABLE corporate_employees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    corporate_account_id UUID NOT NULL REFERENCES corporate_accounts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id),

    -- Employee details
    employee_id VARCHAR(50), -- Company's internal employee ID
    department VARCHAR(100),
    cost_center VARCHAR(50),

    -- Role in corporate account
    role VARCHAR(30) DEFAULT 'employee' CHECK (role IN ('admin', 'manager', 'employee')),

    -- Individual limits
    monthly_budget DECIMAL(10,2),
    per_ride_limit DECIMAL(10,2),

    -- Permissions
    can_book_for_others BOOLEAN DEFAULT FALSE,
    requires_approval BOOLEAN DEFAULT FALSE,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    -- Statistics
    total_rides INTEGER DEFAULT 0,
    total_spend DECIMAL(12,2) DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(corporate_account_id, user_id)
);

CREATE INDEX idx_corporate_employees_account ON corporate_employees(corporate_account_id);
CREATE INDEX idx_corporate_employees_user ON corporate_employees(user_id);

-- ===================
-- CORPORATE BOOKINGS TABLE
-- Rides booked through corporate accounts
-- ===================

CREATE TABLE corporate_bookings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    corporate_account_id UUID NOT NULL REFERENCES corporate_accounts(id),
    employee_id UUID NOT NULL REFERENCES corporate_employees(id),
    trip_id UUID NOT NULL,

    -- Booking details
    purpose VARCHAR(255),
    project_code VARCHAR(50),
    cost_center VARCHAR(50),

    -- Approval workflow
    requires_approval BOOLEAN DEFAULT FALSE,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,

    -- Expense categorization
    expense_category VARCHAR(50),
    is_reimbursable BOOLEAN DEFAULT TRUE,

    -- Billing
    billed_amount DECIMAL(10,2),
    billed_at TIMESTAMPTZ,
    invoice_id VARCHAR(100),

    -- Notes
    notes TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_corporate_bookings_account ON corporate_bookings(corporate_account_id);
CREATE INDEX idx_corporate_bookings_employee ON corporate_bookings(employee_id);
CREATE INDEX idx_corporate_bookings_trip ON corporate_bookings(trip_id);

-- ===================
-- CORPORATE POLICIES TABLE
-- Travel policies for corporate accounts
-- ===================

CREATE TABLE corporate_policies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    corporate_account_id UUID NOT NULL REFERENCES corporate_accounts(id) ON DELETE CASCADE,

    -- Policy name and description
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Time restrictions
    allowed_days INTEGER[], -- 0-6, null means all days
    allowed_start_time TIME,
    allowed_end_time TIME,

    -- Location restrictions
    allowed_pickup_zones JSONB, -- Array of geofence definitions
    allowed_dropoff_zones JSONB,

    -- Vehicle restrictions
    allowed_vehicle_types vehicle_type[],

    -- Cost restrictions
    max_fare DECIMAL(10,2),
    max_surge_multiplier DECIMAL(3,2),

    -- Approval rules
    require_approval_above DECIMAL(10,2),

    -- Priority
    priority INTEGER DEFAULT 0, -- Higher = applied first

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_corporate_policies_account ON corporate_policies(corporate_account_id);

-- ===================
-- SAFETY INCIDENTS TABLE
-- Track safety-related incidents during rides
-- ===================

CREATE TABLE safety_incidents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Reporter
    reported_by UUID NOT NULL REFERENCES users(id),
    reporter_type VARCHAR(20) NOT NULL CHECK (reporter_type IN ('rider', 'driver', 'system')),

    -- Incident details
    incident_type VARCHAR(50) NOT NULL, -- 'accident', 'assault', 'harassment', 'unsafe_driving', 'emergency', 'other'
    severity incident_severity NOT NULL,
    description TEXT NOT NULL,

    -- Location
    incident_location GEOGRAPHY(POINT, 4326),
    incident_address TEXT,

    -- Time
    incident_at TIMESTAMPTZ NOT NULL,

    -- Evidence
    evidence_urls TEXT[],

    -- Emergency response
    emergency_services_called BOOLEAN DEFAULT FALSE,
    emergency_services_ref VARCHAR(100),

    -- Investigation
    status VARCHAR(30) DEFAULT 'reported' CHECK (status IN (
        'reported', 'under_review', 'investigating', 'resolved', 'escalated', 'closed'
    )),
    assigned_to UUID REFERENCES users(id),
    assigned_at TIMESTAMPTZ,

    -- Resolution
    resolution TEXT,
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id),

    -- Actions taken
    actions_taken JSONB DEFAULT '[]',

    -- Follow-up
    follow_up_required BOOLEAN DEFAULT FALSE,
    follow_up_date DATE,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_safety_incidents_trip ON safety_incidents(trip_id);
CREATE INDEX idx_safety_incidents_reporter ON safety_incidents(reported_by);
CREATE INDEX idx_safety_incidents_status ON safety_incidents(status);
CREATE INDEX idx_safety_incidents_severity ON safety_incidents(severity, created_at DESC);

-- ===================
-- RIDE SHARES TABLE
-- For sharing ride location with friends/family
-- ===================

CREATE TABLE ride_shares (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Share token
    share_token VARCHAR(100) NOT NULL UNIQUE,

    -- Share recipient
    recipient_name VARCHAR(100),
    recipient_phone VARCHAR(20),
    recipient_email VARCHAR(255),

    -- Notifications
    notify_on_start BOOLEAN DEFAULT TRUE,
    notify_on_arrival BOOLEAN DEFAULT TRUE,
    notify_on_complete BOOLEAN DEFAULT TRUE,

    -- Access control
    status share_status DEFAULT 'active',

    -- Validity
    expires_at TIMESTAMPTZ,

    -- Tracking
    view_count INTEGER DEFAULT 0,
    last_viewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ride_shares_trip ON ride_shares(trip_id);
CREATE INDEX idx_ride_shares_token ON ride_shares(share_token);

-- ===================
-- TRIGGERS
-- ===================

CREATE TRIGGER update_trip_routes_updated_at
    BEFORE UPDATE ON trip_routes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ride_preferences_updated_at
    BEFORE UPDATE ON ride_preferences
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_favorite_routes_updated_at
    BEFORE UPDATE ON favorite_routes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_corporate_accounts_updated_at
    BEFORE UPDATE ON corporate_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_corporate_bookings_updated_at
    BEFORE UPDATE ON corporate_bookings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===================
-- FUNCTIONS
-- ===================

-- Function to find nearby available drivers
CREATE OR REPLACE FUNCTION find_nearby_drivers(
    p_pickup_location GEOGRAPHY,
    p_vehicle_type vehicle_type,
    p_radius_meters INTEGER DEFAULT 5000,
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    driver_id UUID,
    user_id UUID,
    distance_meters DOUBLE PRECISION,
    rating DECIMAL,
    total_trips INTEGER,
    vehicle_id UUID
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        d.id as driver_id,
        d.user_id,
        ST_Distance(d.current_location, p_pickup_location) as distance_meters,
        d.rating,
        d.total_trips,
        d.vehicle_id
    FROM drivers d
    JOIN vehicles v ON d.vehicle_id = v.id
    WHERE d.status = 'online'
        AND d.license_verified = TRUE
        AND d.background_check_status = 'approved'
        AND v.vehicle_type = p_vehicle_type
        AND v.is_active = TRUE
        AND ST_DWithin(d.current_location, p_pickup_location, p_radius_meters)
    ORDER BY ST_Distance(d.current_location, p_pickup_location)
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Function to calculate trip distance
CREATE OR REPLACE FUNCTION calculate_trip_distance(p_trip_id UUID)
RETURNS INTEGER AS $$
DECLARE
    total_distance INTEGER;
BEGIN
    SELECT COALESCE(SUM(
        ST_Distance(
            location,
            LAG(location) OVER (ORDER BY recorded_at)
        )
    )::INTEGER, 0)
    INTO total_distance
    FROM trip_location_history
    WHERE trip_id = p_trip_id;

    RETURN total_distance;
END;
$$ LANGUAGE plpgsql;

-- ===================
-- COMMENTS
-- ===================

COMMENT ON TABLE trip_location_history IS 'Real-time GPS location tracking during active trips';
COMMENT ON TABLE trip_routes IS 'Route polylines and navigation data for trips';
COMMENT ON TABLE trip_stops IS 'Multi-stop waypoints for rides with multiple destinations';
COMMENT ON TABLE trip_events_extended IS 'Detailed event log for complete trip lifecycle tracking';
COMMENT ON TABLE trip_chat_messages IS 'In-app messaging between riders and drivers during trips';
COMMENT ON TABLE scheduled_trips IS 'Advance bookings for future rides';
COMMENT ON TABLE recurring_rides IS 'Recurring ride schedules for regular commuters';
COMMENT ON TABLE ride_preferences IS 'User preferences for ride experience (temperature, music, etc.)';
COMMENT ON TABLE favorite_routes IS 'User-saved common routes for quick booking';
COMMENT ON TABLE ride_estimates IS 'Cached fare estimates for route queries';
COMMENT ON TABLE ride_matching_queue IS 'Queue management for rider-driver matching algorithm';
COMMENT ON TABLE driver_ride_offers IS 'Track ride offers sent to drivers and their responses';
COMMENT ON TABLE corporate_accounts IS 'Business accounts for corporate travel management';
COMMENT ON TABLE corporate_employees IS 'Employees linked to corporate accounts';
COMMENT ON TABLE corporate_bookings IS 'Rides booked through corporate accounts';
COMMENT ON TABLE corporate_policies IS 'Travel policies and restrictions for corporate accounts';
COMMENT ON TABLE safety_incidents IS 'Safety incident reports and investigations';
COMMENT ON TABLE ride_shares IS 'Ride location sharing with friends and family';
