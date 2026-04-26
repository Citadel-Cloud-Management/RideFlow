-- RideFlow Database Schema
-- Migration: 004_payment_schema
-- Description: Extended payment schema with transactions, refunds, invoices, and financial management
-- Created: 2025-12-28
--
-- ROLLBACK INSTRUCTIONS:
-- DROP TRIGGER IF EXISTS update_transactions_updated_at ON transactions;
-- DROP TRIGGER IF EXISTS update_refunds_updated_at ON refunds;
-- DROP TRIGGER IF EXISTS update_invoices_updated_at ON invoices;
-- DROP TRIGGER IF EXISTS update_payouts_updated_at ON payouts;
-- DROP TRIGGER IF EXISTS update_payment_disputes_updated_at ON payment_disputes;
-- DROP TRIGGER IF EXISTS update_tax_rates_updated_at ON tax_rates;
-- DROP TABLE IF EXISTS transactions CASCADE;
-- DROP TABLE IF EXISTS transaction_fees CASCADE;
-- DROP TABLE IF EXISTS refunds CASCADE;
-- DROP TABLE IF EXISTS invoices CASCADE;
-- DROP TABLE IF EXISTS invoice_line_items CASCADE;
-- DROP TABLE IF EXISTS payouts CASCADE;
-- DROP TABLE IF EXISTS payout_items CASCADE;
-- DROP TABLE IF EXISTS driver_balances CASCADE;
-- DROP TABLE IF EXISTS driver_balance_transactions CASCADE;
-- DROP TABLE IF EXISTS payment_disputes CASCADE;
-- DROP TABLE IF EXISTS dispute_evidence CASCADE;
-- DROP TABLE IF EXISTS tax_rates CASCADE;
-- DROP TABLE IF EXISTS tax_calculations CASCADE;
-- DROP TABLE IF EXISTS payment_webhooks CASCADE;
-- DROP TABLE IF EXISTS pricing_rules CASCADE;
-- DROP TABLE IF EXISTS surge_history CASCADE;
-- DROP TABLE IF EXISTS fare_adjustments CASCADE;
-- DROP TYPE IF EXISTS transaction_type CASCADE;
-- DROP TYPE IF EXISTS transaction_status CASCADE;
-- DROP TYPE IF EXISTS refund_status CASCADE;
-- DROP TYPE IF EXISTS refund_reason CASCADE;
-- DROP TYPE IF EXISTS invoice_status CASCADE;
-- DROP TYPE IF EXISTS payout_status CASCADE;
-- DROP TYPE IF EXISTS dispute_status CASCADE;
-- DROP TYPE IF EXISTS dispute_reason CASCADE;
-- DROP TYPE IF EXISTS fee_type CASCADE;

-- ===================
-- ENUM TYPES
-- ===================

-- Transaction types
CREATE TYPE transaction_type AS ENUM (
    'ride_payment',
    'tip',
    'cancellation_fee',
    'booking_fee',
    'toll_fee',
    'cleaning_fee',
    'damage_fee',
    'subscription_payment',
    'wallet_topup',
    'wallet_withdrawal',
    'refund',
    'payout',
    'adjustment',
    'promotional_credit',
    'referral_bonus'
);

-- Transaction status
CREATE TYPE transaction_status AS ENUM (
    'pending',
    'processing',
    'requires_action',
    'authorized',
    'captured',
    'completed',
    'failed',
    'cancelled',
    'refunded',
    'partially_refunded',
    'disputed'
);

-- Refund status
CREATE TYPE refund_status AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed',
    'cancelled'
);

-- Refund reasons
CREATE TYPE refund_reason AS ENUM (
    'rider_cancelled',
    'driver_cancelled',
    'driver_no_show',
    'service_issue',
    'billing_error',
    'duplicate_charge',
    'fraud',
    'promotional_adjustment',
    'customer_request',
    'other'
);

-- Invoice status
CREATE TYPE invoice_status AS ENUM (
    'draft',
    'pending',
    'sent',
    'paid',
    'partially_paid',
    'overdue',
    'void',
    'cancelled'
);

-- Payout status
CREATE TYPE payout_status AS ENUM (
    'pending',
    'scheduled',
    'processing',
    'in_transit',
    'completed',
    'failed',
    'cancelled',
    'on_hold'
);

-- Dispute status
CREATE TYPE dispute_status AS ENUM (
    'opened',
    'under_review',
    'evidence_required',
    'evidence_submitted',
    'won',
    'lost',
    'closed'
);

-- Dispute reasons
CREATE TYPE dispute_reason AS ENUM (
    'fraudulent',
    'duplicate',
    'product_not_received',
    'product_unacceptable',
    'subscription_cancelled',
    'credit_not_processed',
    'general',
    'other'
);

-- Fee types
CREATE TYPE fee_type AS ENUM (
    'platform_fee',
    'processing_fee',
    'stripe_fee',
    'tax',
    'toll',
    'booking_fee',
    'cancellation_fee',
    'waiting_fee',
    'cleaning_fee',
    'damage_fee'
);

-- ===================
-- TRANSACTIONS TABLE
-- Central ledger for all financial transactions
-- ===================

CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Reference number for display
    transaction_number VARCHAR(50) NOT NULL UNIQUE,

    -- Associated entities
    user_id UUID NOT NULL REFERENCES users(id),
    driver_id UUID REFERENCES drivers(id),
    trip_id UUID,
    subscription_id UUID,

    -- Transaction details
    type transaction_type NOT NULL,
    status transaction_status DEFAULT 'pending',

    -- Amounts
    gross_amount DECIMAL(12,2) NOT NULL,
    net_amount DECIMAL(12,2),
    currency VARCHAR(3) DEFAULT 'USD',

    -- Exchange rate for multi-currency
    exchange_rate DECIMAL(12,6),
    original_currency VARCHAR(3),
    original_amount DECIMAL(12,2),

    -- Payment method
    payment_method_id UUID REFERENCES payment_methods(id),
    payment_method_type payment_method_type,

    -- Provider information
    provider VARCHAR(50), -- 'stripe', 'paypal', etc.
    provider_transaction_id VARCHAR(255),
    provider_charge_id VARCHAR(255),
    provider_response JSONB,

    -- For 3D Secure / SCA
    requires_action BOOLEAN DEFAULT FALSE,
    action_url TEXT,
    action_data JSONB,

    -- Idempotency
    idempotency_key VARCHAR(255) UNIQUE,

    -- Description
    description TEXT,
    internal_notes TEXT,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    -- Error handling
    failure_code VARCHAR(50),
    failure_message TEXT,
    retry_count INTEGER DEFAULT 0,
    last_retry_at TIMESTAMPTZ,

    -- Timestamps
    authorized_at TIMESTAMPTZ,
    captured_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE transactions_2025_12 PARTITION OF transactions
    FOR VALUES FROM ('2025-12-01') TO ('2026-01-01');
CREATE TABLE transactions_2026_01 PARTITION OF transactions
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE transactions_2026_02 PARTITION OF transactions
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE transactions_2026_03 PARTITION OF transactions
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
CREATE TABLE transactions_2026_04 PARTITION OF transactions
    FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');
CREATE TABLE transactions_2026_05 PARTITION OF transactions
    FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');
CREATE TABLE transactions_2026_06 PARTITION OF transactions
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');

CREATE INDEX idx_transactions_number ON transactions(transaction_number);
CREATE INDEX idx_transactions_user ON transactions(user_id, created_at DESC);
CREATE INDEX idx_transactions_driver ON transactions(driver_id, created_at DESC) WHERE driver_id IS NOT NULL;
CREATE INDEX idx_transactions_trip ON transactions(trip_id) WHERE trip_id IS NOT NULL;
CREATE INDEX idx_transactions_status ON transactions(status);
CREATE INDEX idx_transactions_type ON transactions(type, created_at DESC);
CREATE INDEX idx_transactions_provider ON transactions(provider, provider_transaction_id);

-- ===================
-- TRANSACTION FEES TABLE
-- Breakdown of fees for each transaction
-- ===================

CREATE TABLE transaction_fees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    transaction_id UUID NOT NULL,

    fee_type fee_type NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Percentage-based fee details
    percentage DECIMAL(6,4),
    base_amount DECIMAL(12,2),

    -- Description
    description TEXT,

    -- Provider fee reference
    provider_fee_id VARCHAR(255),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_transaction_fees_transaction ON transaction_fees(transaction_id);
CREATE INDEX idx_transaction_fees_type ON transaction_fees(fee_type);

-- ===================
-- REFUNDS TABLE
-- ===================

CREATE TABLE refunds (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Reference number
    refund_number VARCHAR(50) NOT NULL UNIQUE,

    -- Related transaction
    transaction_id UUID NOT NULL,
    original_transaction_number VARCHAR(50) NOT NULL,

    -- User info
    user_id UUID NOT NULL REFERENCES users(id),
    trip_id UUID,

    -- Refund details
    status refund_status DEFAULT 'pending',
    reason refund_reason NOT NULL,
    reason_details TEXT,

    -- Amounts
    requested_amount DECIMAL(12,2) NOT NULL,
    approved_amount DECIMAL(12,2),
    currency VARCHAR(3) DEFAULT 'USD',

    -- Full or partial
    is_full_refund BOOLEAN DEFAULT TRUE,

    -- Provider info
    provider VARCHAR(50),
    provider_refund_id VARCHAR(255),
    provider_response JSONB,

    -- Approval workflow
    requires_approval BOOLEAN DEFAULT FALSE,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    rejection_reason TEXT,

    -- Processing
    processed_at TIMESTAMPTZ,
    failure_reason TEXT,

    -- Destination
    refund_destination VARCHAR(50), -- 'original_payment_method', 'wallet', 'manual'
    wallet_credited BOOLEAN DEFAULT FALSE,

    -- Internal notes
    internal_notes TEXT,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_refunds_transaction ON refunds(transaction_id);
CREATE INDEX idx_refunds_user ON refunds(user_id, created_at DESC);
CREATE INDEX idx_refunds_status ON refunds(status);
CREATE INDEX idx_refunds_trip ON refunds(trip_id) WHERE trip_id IS NOT NULL;

-- ===================
-- INVOICES TABLE
-- For corporate accounts and subscription billing
-- ===================

CREATE TABLE invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Invoice number
    invoice_number VARCHAR(50) NOT NULL UNIQUE,

    -- Billed entity
    user_id UUID REFERENCES users(id),
    corporate_account_id UUID,

    -- Billing period
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,

    -- Status
    status invoice_status DEFAULT 'draft',

    -- Amounts
    subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(12,2) DEFAULT 0,
    discount_amount DECIMAL(12,2) DEFAULT 0,
    total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    amount_paid DECIMAL(12,2) DEFAULT 0,
    amount_due DECIMAL(12,2) NOT NULL DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Payment terms
    due_date DATE NOT NULL,
    payment_terms VARCHAR(50) DEFAULT 'NET_30',

    -- Billing address
    billing_name VARCHAR(255),
    billing_email VARCHAR(255),
    billing_address JSONB,

    -- Tax info
    tax_id VARCHAR(50),

    -- Payment
    payment_method_id UUID REFERENCES payment_methods(id),
    paid_at TIMESTAMPTZ,
    payment_transaction_id UUID,

    -- Document URLs
    pdf_url TEXT,

    -- Notes
    notes TEXT,
    footer_text TEXT,

    -- Reminders
    reminder_sent_at TIMESTAMPTZ,
    reminder_count INTEGER DEFAULT 0,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    voided_at TIMESTAMPTZ
);

CREATE INDEX idx_invoices_user ON invoices(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_invoices_corporate ON invoices(corporate_account_id) WHERE corporate_account_id IS NOT NULL;
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_invoices_due_date ON invoices(due_date) WHERE status IN ('sent', 'overdue');
CREATE INDEX idx_invoices_number ON invoices(invoice_number);

-- ===================
-- INVOICE LINE ITEMS TABLE
-- ===================

CREATE TABLE invoice_line_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,

    -- Line item details
    description TEXT NOT NULL,
    quantity DECIMAL(10,2) DEFAULT 1,
    unit_price DECIMAL(12,2) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,

    -- Optional discount
    discount_percent DECIMAL(5,2),
    discount_amount DECIMAL(12,2),

    -- Tax
    tax_rate DECIMAL(5,4),
    tax_amount DECIMAL(12,2),

    -- Reference
    reference_type VARCHAR(50), -- 'trip', 'subscription', 'fee'
    reference_id UUID,

    -- Sorting
    sort_order INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_invoice_line_items_invoice ON invoice_line_items(invoice_id);

-- ===================
-- PAYOUTS TABLE
-- Driver earnings payouts
-- ===================

CREATE TABLE payouts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Payout number
    payout_number VARCHAR(50) NOT NULL UNIQUE,

    -- Recipient
    driver_id UUID NOT NULL REFERENCES drivers(id),
    user_id UUID NOT NULL REFERENCES users(id),

    -- Payout period
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,

    -- Status
    status payout_status DEFAULT 'pending',

    -- Amounts
    gross_amount DECIMAL(12,2) NOT NULL,
    deductions DECIMAL(12,2) DEFAULT 0,
    net_amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Breakdown
    ride_earnings DECIMAL(12,2) DEFAULT 0,
    tips DECIMAL(12,2) DEFAULT 0,
    bonuses DECIMAL(12,2) DEFAULT 0,
    adjustments DECIMAL(12,2) DEFAULT 0,
    fees DECIMAL(12,2) DEFAULT 0,

    -- Bank account details
    payout_method VARCHAR(50) NOT NULL, -- 'bank_transfer', 'instant', 'debit_card', 'paypal'
    bank_account_last4 VARCHAR(4),
    bank_name VARCHAR(100),

    -- Provider info
    provider VARCHAR(50),
    provider_payout_id VARCHAR(255),
    provider_response JSONB,

    -- Scheduling
    scheduled_at TIMESTAMPTZ,
    expected_arrival_date DATE,

    -- Processing
    initiated_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    failure_reason TEXT,

    -- Retry
    retry_count INTEGER DEFAULT 0,
    last_retry_at TIMESTAMPTZ,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payouts_driver ON payouts(driver_id, created_at DESC);
CREATE INDEX idx_payouts_status ON payouts(status);
CREATE INDEX idx_payouts_scheduled ON payouts(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX idx_payouts_number ON payouts(payout_number);

-- ===================
-- PAYOUT ITEMS TABLE
-- Individual trips/earnings included in a payout
-- ===================

CREATE TABLE payout_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    payout_id UUID NOT NULL REFERENCES payouts(id) ON DELETE CASCADE,

    -- Source
    transaction_id UUID,
    trip_id UUID,

    -- Item type
    item_type VARCHAR(50) NOT NULL, -- 'ride_earning', 'tip', 'bonus', 'adjustment', 'fee'
    description TEXT,

    -- Amount
    gross_amount DECIMAL(12,2) NOT NULL,
    fee_amount DECIMAL(12,2) DEFAULT 0,
    net_amount DECIMAL(12,2) NOT NULL,

    -- Reference date
    earned_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payout_items_payout ON payout_items(payout_id);
CREATE INDEX idx_payout_items_trip ON payout_items(trip_id) WHERE trip_id IS NOT NULL;

-- ===================
-- DRIVER BALANCES TABLE
-- Real-time driver earnings balance
-- ===================

CREATE TABLE driver_balances (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    driver_id UUID NOT NULL UNIQUE REFERENCES drivers(id),

    -- Current balance
    available_balance DECIMAL(12,2) DEFAULT 0,
    pending_balance DECIMAL(12,2) DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Lifetime stats
    lifetime_earnings DECIMAL(14,2) DEFAULT 0,
    lifetime_tips DECIMAL(14,2) DEFAULT 0,
    lifetime_bonuses DECIMAL(14,2) DEFAULT 0,
    lifetime_payouts DECIMAL(14,2) DEFAULT 0,

    -- Payout settings
    instant_payout_enabled BOOLEAN DEFAULT FALSE,
    auto_payout_enabled BOOLEAN DEFAULT TRUE,
    auto_payout_threshold DECIMAL(12,2) DEFAULT 50.00,
    payout_schedule VARCHAR(20) DEFAULT 'weekly', -- 'daily', 'weekly', 'biweekly'

    -- Last payout
    last_payout_at TIMESTAMPTZ,
    next_payout_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_driver_balances_driver ON driver_balances(driver_id);
CREATE INDEX idx_driver_balances_auto_payout ON driver_balances(auto_payout_enabled, available_balance)
    WHERE auto_payout_enabled = TRUE;

-- ===================
-- DRIVER BALANCE TRANSACTIONS TABLE
-- Ledger of driver balance changes
-- ===================

CREATE TABLE driver_balance_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    driver_id UUID NOT NULL REFERENCES drivers(id),

    -- Transaction type
    type VARCHAR(50) NOT NULL, -- 'earning', 'tip', 'bonus', 'adjustment', 'payout', 'hold', 'release'

    -- Amounts
    amount DECIMAL(12,2) NOT NULL,
    balance_before DECIMAL(12,2) NOT NULL,
    balance_after DECIMAL(12,2) NOT NULL,

    -- Pending vs available
    affects_available BOOLEAN DEFAULT TRUE,
    affects_pending BOOLEAN DEFAULT FALSE,

    -- Reference
    reference_type VARCHAR(50),
    reference_id UUID,

    -- Description
    description TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_driver_balance_transactions_driver ON driver_balance_transactions(driver_id, created_at DESC);
CREATE INDEX idx_driver_balance_transactions_type ON driver_balance_transactions(type);

-- ===================
-- PAYMENT DISPUTES TABLE
-- Chargebacks and disputes
-- ===================

CREATE TABLE payment_disputes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Dispute reference
    dispute_number VARCHAR(50) NOT NULL UNIQUE,

    -- Related transaction
    transaction_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),

    -- Dispute details
    status dispute_status DEFAULT 'opened',
    reason dispute_reason NOT NULL,

    -- Amounts
    amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Provider info
    provider VARCHAR(50),
    provider_dispute_id VARCHAR(255),
    provider_response JSONB,

    -- Timeline
    opened_at TIMESTAMPTZ DEFAULT NOW(),
    evidence_due_by TIMESTAMPTZ,
    evidence_submitted_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,

    -- Resolution
    resolution VARCHAR(50), -- 'won', 'lost', 'withdrawn'
    resolution_amount DECIMAL(12,2),

    -- Assignment
    assigned_to UUID REFERENCES users(id),

    -- Notes
    internal_notes TEXT,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payment_disputes_transaction ON payment_disputes(transaction_id);
CREATE INDEX idx_payment_disputes_user ON payment_disputes(user_id);
CREATE INDEX idx_payment_disputes_status ON payment_disputes(status);
CREATE INDEX idx_payment_disputes_evidence_due ON payment_disputes(evidence_due_by)
    WHERE status = 'evidence_required';

-- ===================
-- DISPUTE EVIDENCE TABLE
-- ===================

CREATE TABLE dispute_evidence (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dispute_id UUID NOT NULL REFERENCES payment_disputes(id) ON DELETE CASCADE,

    -- Evidence type
    evidence_type VARCHAR(50) NOT NULL, -- 'receipt', 'service_documentation', 'customer_signature', etc.

    -- Content
    file_url TEXT,
    file_type VARCHAR(50),
    description TEXT,

    -- Submitted
    submitted_by UUID REFERENCES users(id),
    submitted_at TIMESTAMPTZ DEFAULT NOW(),

    -- Provider acceptance
    accepted_by_provider BOOLEAN,
    provider_response TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_dispute_evidence_dispute ON dispute_evidence(dispute_id);

-- ===================
-- TAX RATES TABLE
-- ===================

CREATE TABLE tax_rates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Name and description
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Rate
    rate DECIMAL(6,4) NOT NULL, -- e.g., 0.0875 for 8.75%

    -- Tax type
    tax_type VARCHAR(50) NOT NULL, -- 'sales_tax', 'vat', 'gst', 'service_tax'

    -- Jurisdiction
    country VARCHAR(2) NOT NULL,
    state VARCHAR(50),
    city VARCHAR(100),
    postal_code_prefix VARCHAR(10),

    -- Applicability
    applies_to VARCHAR(50)[], -- ['rides', 'subscriptions', 'fees']

    -- Validity
    effective_from DATE NOT NULL,
    effective_until DATE,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_tax_rates_jurisdiction ON tax_rates(country, state, city);
CREATE INDEX idx_tax_rates_active ON tax_rates(is_active, effective_from, effective_until);

-- ===================
-- TAX CALCULATIONS TABLE
-- Record of tax calculations for audit
-- ===================

CREATE TABLE tax_calculations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    transaction_id UUID NOT NULL,

    -- Tax rate used
    tax_rate_id UUID REFERENCES tax_rates(id),

    -- Calculation details
    taxable_amount DECIMAL(12,2) NOT NULL,
    tax_rate DECIMAL(6,4) NOT NULL,
    tax_amount DECIMAL(12,2) NOT NULL,

    -- Jurisdiction
    jurisdiction VARCHAR(255) NOT NULL,

    -- For multi-tax scenarios
    tax_type VARCHAR(50) NOT NULL,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_tax_calculations_transaction ON tax_calculations(transaction_id);

-- ===================
-- PAYMENT WEBHOOKS TABLE
-- Log of payment provider webhooks
-- ===================

CREATE TABLE payment_webhooks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Provider info
    provider VARCHAR(50) NOT NULL,
    event_id VARCHAR(255) NOT NULL,
    event_type VARCHAR(100) NOT NULL,

    -- Payload
    payload JSONB NOT NULL,
    headers JSONB,

    -- Signature verification
    signature VARCHAR(500),
    signature_valid BOOLEAN,

    -- Processing
    status VARCHAR(20) DEFAULT 'received' CHECK (status IN ('received', 'processing', 'processed', 'failed', 'ignored')),
    processed_at TIMESTAMPTZ,

    -- Error handling
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,

    -- Idempotency
    UNIQUE(provider, event_id),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payment_webhooks_provider ON payment_webhooks(provider, event_type);
CREATE INDEX idx_payment_webhooks_status ON payment_webhooks(status) WHERE status IN ('received', 'processing', 'failed');
CREATE INDEX idx_payment_webhooks_created ON payment_webhooks(created_at DESC);

-- ===================
-- PRICING RULES TABLE
-- Dynamic pricing configuration
-- ===================

CREATE TABLE pricing_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Rule name
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Vehicle type (null = all types)
    vehicle_type vehicle_type,

    -- Geographic scope
    zone_id UUID, -- Reference to surge_zones
    city VARCHAR(100),
    country VARCHAR(2),

    -- Base pricing
    base_fare DECIMAL(10,2) NOT NULL,
    per_km_rate DECIMAL(10,4) NOT NULL,
    per_minute_rate DECIMAL(10,4) NOT NULL,
    minimum_fare DECIMAL(10,2) NOT NULL,

    -- Additional fees
    booking_fee DECIMAL(10,2) DEFAULT 0,
    cancellation_fee DECIMAL(10,2) DEFAULT 0,
    wait_time_per_minute DECIMAL(10,4) DEFAULT 0,

    -- Time-based adjustments
    peak_hours_multiplier DECIMAL(3,2) DEFAULT 1.00,
    peak_hours_start TIME,
    peak_hours_end TIME,
    peak_days INTEGER[], -- 0=Sunday

    -- Currency
    currency VARCHAR(3) DEFAULT 'USD',

    -- Priority
    priority INTEGER DEFAULT 0, -- Higher = evaluated first

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    -- Validity
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pricing_rules_vehicle ON pricing_rules(vehicle_type) WHERE vehicle_type IS NOT NULL;
CREATE INDEX idx_pricing_rules_zone ON pricing_rules(zone_id) WHERE zone_id IS NOT NULL;
CREATE INDEX idx_pricing_rules_active ON pricing_rules(is_active, priority DESC);

-- ===================
-- SURGE HISTORY TABLE
-- Historical surge pricing data
-- ===================

CREATE TABLE surge_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    zone_id UUID NOT NULL REFERENCES surge_zones(id),

    -- Surge details
    multiplier DECIMAL(3,2) NOT NULL,

    -- Demand data
    demand_level INTEGER, -- Number of requests
    supply_level INTEGER, -- Number of available drivers

    -- Duration
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,

    -- Trigger
    trigger_reason VARCHAR(50), -- 'high_demand', 'low_supply', 'event', 'weather', 'manual'

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE surge_history_2025_12 PARTITION OF surge_history
    FOR VALUES FROM ('2025-12-01') TO ('2026-01-01');
CREATE TABLE surge_history_2026_01 PARTITION OF surge_history
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE surge_history_2026_02 PARTITION OF surge_history
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE surge_history_2026_03 PARTITION OF surge_history
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');

CREATE INDEX idx_surge_history_zone ON surge_history(zone_id, created_at DESC);
CREATE INDEX idx_surge_history_multiplier ON surge_history(multiplier) WHERE multiplier > 1.00;

-- ===================
-- FARE ADJUSTMENTS TABLE
-- Manual fare adjustments by support
-- ===================

CREATE TABLE fare_adjustments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL,

    -- Adjustment type
    adjustment_type VARCHAR(50) NOT NULL, -- 'discount', 'credit', 'fee_waiver', 'price_correction'

    -- Amounts
    original_amount DECIMAL(10,2) NOT NULL,
    adjustment_amount DECIMAL(10,2) NOT NULL,
    final_amount DECIMAL(10,2) NOT NULL,

    -- Reason
    reason TEXT NOT NULL,
    reason_code VARCHAR(50),

    -- Approval
    requested_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,

    -- Status
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'applied')),
    rejection_reason TEXT,

    -- Application
    applied_at TIMESTAMPTZ,
    refund_id UUID,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_fare_adjustments_trip ON fare_adjustments(trip_id);
CREATE INDEX idx_fare_adjustments_status ON fare_adjustments(status);

-- ===================
-- TRIGGERS
-- ===================

CREATE TRIGGER update_transactions_updated_at
    BEFORE UPDATE ON transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_refunds_updated_at
    BEFORE UPDATE ON refunds
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_invoices_updated_at
    BEFORE UPDATE ON invoices
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_payouts_updated_at
    BEFORE UPDATE ON payouts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_payment_disputes_updated_at
    BEFORE UPDATE ON payment_disputes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tax_rates_updated_at
    BEFORE UPDATE ON tax_rates
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===================
-- FUNCTIONS
-- ===================

-- Function to generate transaction number
CREATE OR REPLACE FUNCTION generate_transaction_number()
RETURNS VARCHAR AS $$
DECLARE
    v_prefix VARCHAR := 'TXN';
    v_date VARCHAR := TO_CHAR(NOW(), 'YYYYMMDD');
    v_sequence INTEGER;
    v_number VARCHAR;
BEGIN
    -- Get next sequence value for today
    SELECT COALESCE(MAX(CAST(SUBSTRING(transaction_number FROM 12) AS INTEGER)), 0) + 1
    INTO v_sequence
    FROM transactions
    WHERE transaction_number LIKE v_prefix || v_date || '%';

    v_number := v_prefix || v_date || LPAD(v_sequence::TEXT, 6, '0');

    RETURN v_number;
END;
$$ LANGUAGE plpgsql;

-- Function to calculate driver payout
CREATE OR REPLACE FUNCTION calculate_driver_payout(
    p_driver_id UUID,
    p_start_date DATE,
    p_end_date DATE
)
RETURNS TABLE (
    gross_earnings DECIMAL,
    tips DECIMAL,
    fees DECIMAL,
    net_payout DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        COALESCE(SUM(CASE WHEN dbt.type = 'earning' THEN dbt.amount ELSE 0 END), 0) as gross_earnings,
        COALESCE(SUM(CASE WHEN dbt.type = 'tip' THEN dbt.amount ELSE 0 END), 0) as tips,
        COALESCE(SUM(CASE WHEN dbt.type IN ('fee', 'adjustment') AND dbt.amount < 0 THEN ABS(dbt.amount) ELSE 0 END), 0) as fees,
        COALESCE(SUM(dbt.amount), 0) as net_payout
    FROM driver_balance_transactions dbt
    WHERE dbt.driver_id = p_driver_id
        AND dbt.created_at >= p_start_date
        AND dbt.created_at < p_end_date + INTERVAL '1 day'
        AND dbt.type != 'payout';
END;
$$ LANGUAGE plpgsql;

-- Function to update driver balance
CREATE OR REPLACE FUNCTION update_driver_balance(
    p_driver_id UUID,
    p_amount DECIMAL,
    p_type VARCHAR,
    p_affects_available BOOLEAN DEFAULT TRUE,
    p_reference_type VARCHAR DEFAULT NULL,
    p_reference_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_current_balance RECORD;
    v_transaction_id UUID;
BEGIN
    -- Lock and get current balance
    SELECT available_balance, pending_balance
    INTO v_current_balance
    FROM driver_balances
    WHERE driver_id = p_driver_id
    FOR UPDATE;

    -- Create if doesn't exist
    IF v_current_balance IS NULL THEN
        INSERT INTO driver_balances (driver_id, available_balance, pending_balance)
        VALUES (p_driver_id, 0, 0)
        RETURNING available_balance, pending_balance INTO v_current_balance;
    END IF;

    -- Insert balance transaction
    INSERT INTO driver_balance_transactions (
        driver_id, type, amount,
        balance_before, balance_after,
        affects_available, affects_pending,
        reference_type, reference_id, description
    ) VALUES (
        p_driver_id, p_type, p_amount,
        v_current_balance.available_balance,
        v_current_balance.available_balance + CASE WHEN p_affects_available THEN p_amount ELSE 0 END,
        p_affects_available, NOT p_affects_available,
        p_reference_type, p_reference_id, p_description
    ) RETURNING id INTO v_transaction_id;

    -- Update balance
    UPDATE driver_balances
    SET
        available_balance = available_balance + CASE WHEN p_affects_available THEN p_amount ELSE 0 END,
        pending_balance = pending_balance + CASE WHEN NOT p_affects_available THEN p_amount ELSE 0 END,
        lifetime_earnings = lifetime_earnings + CASE WHEN p_type = 'earning' AND p_amount > 0 THEN p_amount ELSE 0 END,
        lifetime_tips = lifetime_tips + CASE WHEN p_type = 'tip' AND p_amount > 0 THEN p_amount ELSE 0 END,
        lifetime_payouts = lifetime_payouts + CASE WHEN p_type = 'payout' THEN ABS(p_amount) ELSE 0 END,
        updated_at = NOW()
    WHERE driver_id = p_driver_id;

    RETURN v_transaction_id;
END;
$$ LANGUAGE plpgsql;

-- ===================
-- COMMENTS
-- ===================

COMMENT ON TABLE transactions IS 'Central ledger for all financial transactions in the platform';
COMMENT ON TABLE transaction_fees IS 'Breakdown of fees associated with each transaction';
COMMENT ON TABLE refunds IS 'Refund requests and processing';
COMMENT ON TABLE invoices IS 'Invoices for corporate accounts and subscriptions';
COMMENT ON TABLE invoice_line_items IS 'Individual line items on invoices';
COMMENT ON TABLE payouts IS 'Driver earnings payouts';
COMMENT ON TABLE payout_items IS 'Individual earnings items included in payouts';
COMMENT ON TABLE driver_balances IS 'Real-time driver earnings balance';
COMMENT ON TABLE driver_balance_transactions IS 'Ledger of all driver balance changes';
COMMENT ON TABLE payment_disputes IS 'Chargebacks and payment disputes';
COMMENT ON TABLE dispute_evidence IS 'Evidence submitted for disputes';
COMMENT ON TABLE tax_rates IS 'Tax rate configuration by jurisdiction';
COMMENT ON TABLE tax_calculations IS 'Audit trail of tax calculations';
COMMENT ON TABLE payment_webhooks IS 'Log of payment provider webhook events';
COMMENT ON TABLE pricing_rules IS 'Dynamic pricing configuration';
COMMENT ON TABLE surge_history IS 'Historical surge pricing data';
COMMENT ON TABLE fare_adjustments IS 'Manual fare adjustments by support team';
