-- RideFlow Database Schema
-- Migration: 005_subscription_schema
-- Description: Subscription plans, memberships, and loyalty program schema
-- Created: 2025-12-28
--
-- ROLLBACK INSTRUCTIONS:
-- DROP TRIGGER IF EXISTS update_subscription_plans_updated_at ON subscription_plans;
-- DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON subscriptions;
-- DROP TRIGGER IF EXISTS update_subscription_addons_updated_at ON subscription_addons;
-- DROP TRIGGER IF EXISTS update_loyalty_programs_updated_at ON loyalty_programs;
-- DROP TRIGGER IF EXISTS update_user_loyalty_updated_at ON user_loyalty;
-- DROP TABLE IF EXISTS subscription_plans CASCADE;
-- DROP TABLE IF EXISTS subscription_plan_features CASCADE;
-- DROP TABLE IF EXISTS subscriptions CASCADE;
-- DROP TABLE IF EXISTS subscription_history CASCADE;
-- DROP TABLE IF EXISTS subscription_usage CASCADE;
-- DROP TABLE IF EXISTS subscription_addons CASCADE;
-- DROP TABLE IF EXISTS user_addons CASCADE;
-- DROP TABLE IF EXISTS subscription_trials CASCADE;
-- DROP TABLE IF EXISTS loyalty_programs CASCADE;
-- DROP TABLE IF EXISTS loyalty_tiers CASCADE;
-- DROP TABLE IF EXISTS user_loyalty CASCADE;
-- DROP TABLE IF EXISTS loyalty_transactions CASCADE;
-- DROP TABLE IF EXISTS loyalty_rewards CASCADE;
-- DROP TABLE IF EXISTS user_rewards CASCADE;
-- DROP TABLE IF EXISTS referral_program CASCADE;
-- DROP TABLE IF EXISTS referrals CASCADE;
-- DROP TABLE IF EXISTS gift_cards CASCADE;
-- DROP TABLE IF EXISTS gift_card_transactions CASCADE;
-- DROP TYPE IF EXISTS subscription_status CASCADE;
-- DROP TYPE IF EXISTS subscription_billing_interval CASCADE;
-- DROP TYPE IF EXISTS subscription_event_type CASCADE;
-- DROP TYPE IF EXISTS loyalty_transaction_type CASCADE;
-- DROP TYPE IF EXISTS reward_status CASCADE;
-- DROP TYPE IF EXISTS gift_card_status CASCADE;

-- ===================
-- ENUM TYPES
-- ===================

-- Subscription status
CREATE TYPE subscription_status AS ENUM (
    'trialing',
    'active',
    'past_due',
    'unpaid',
    'paused',
    'cancelled',
    'expired'
);

-- Billing intervals
CREATE TYPE subscription_billing_interval AS ENUM (
    'weekly',
    'monthly',
    'quarterly',
    'yearly'
);

-- Subscription event types
CREATE TYPE subscription_event_type AS ENUM (
    'created',
    'activated',
    'upgraded',
    'downgraded',
    'renewed',
    'payment_success',
    'payment_failed',
    'paused',
    'resumed',
    'cancelled',
    'expired',
    'trial_started',
    'trial_ended',
    'addon_added',
    'addon_removed'
);

-- Loyalty transaction types
CREATE TYPE loyalty_transaction_type AS ENUM (
    'earned_ride',
    'earned_referral',
    'earned_bonus',
    'earned_challenge',
    'earned_promo',
    'redeemed_ride',
    'redeemed_reward',
    'expired',
    'adjustment',
    'transferred_in',
    'transferred_out'
);

-- Reward status
CREATE TYPE reward_status AS ENUM (
    'available',
    'claimed',
    'redeemed',
    'expired',
    'cancelled'
);

-- Gift card status
CREATE TYPE gift_card_status AS ENUM (
    'active',
    'used',
    'partially_used',
    'expired',
    'cancelled',
    'refunded'
);

-- ===================
-- SUBSCRIPTION PLANS TABLE
-- ===================

CREATE TABLE subscription_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Plan identification
    plan_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    tagline VARCHAR(255),

    -- Target audience
    user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('rider', 'driver', 'both')),
    tier VARCHAR(30) NOT NULL, -- 'basic', 'premium', 'platinum', 'enterprise'

    -- Pricing
    price DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    billing_interval subscription_billing_interval NOT NULL,

    -- Setup fee (one-time)
    setup_fee DECIMAL(10,2) DEFAULT 0,

    -- Trial
    trial_days INTEGER DEFAULT 0,
    trial_price DECIMAL(10,2) DEFAULT 0,

    -- Discounts for longer commitments
    yearly_discount_percent DECIMAL(5,2) DEFAULT 0,

    -- Provider IDs (for payment processors)
    stripe_price_id VARCHAR(255),
    stripe_product_id VARCHAR(255),
    paypal_plan_id VARCHAR(255),
    apple_product_id VARCHAR(255),
    google_product_id VARCHAR(255),

    -- Display settings
    is_featured BOOLEAN DEFAULT FALSE,
    is_popular BOOLEAN DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0,
    badge_text VARCHAR(50), -- 'Most Popular', 'Best Value', etc.
    color_hex VARCHAR(7), -- Brand color for UI

    -- Availability
    is_active BOOLEAN DEFAULT TRUE,
    available_regions VARCHAR(2)[], -- Country codes where available
    available_from TIMESTAMPTZ,
    available_until TIMESTAMPTZ,

    -- Limits
    max_subscribers INTEGER, -- null = unlimited

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscription_plans_user_type ON subscription_plans(user_type);
CREATE INDEX idx_subscription_plans_tier ON subscription_plans(tier);
CREATE INDEX idx_subscription_plans_active ON subscription_plans(is_active, sort_order);
CREATE INDEX idx_subscription_plans_code ON subscription_plans(plan_code);

-- ===================
-- SUBSCRIPTION PLAN FEATURES TABLE
-- Features included in each plan
-- ===================

CREATE TABLE subscription_plan_features (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,

    -- Feature identification
    feature_code VARCHAR(50) NOT NULL,
    feature_name VARCHAR(100) NOT NULL,
    feature_description TEXT,

    -- Feature value
    value_type VARCHAR(20) NOT NULL CHECK (value_type IN ('boolean', 'number', 'text', 'percentage')),
    value_boolean BOOLEAN,
    value_number DECIMAL(12,2),
    value_text VARCHAR(255),

    -- Usage limits
    limit_type VARCHAR(20), -- 'per_day', 'per_week', 'per_month', 'total'
    limit_value INTEGER,

    -- For comparison display
    highlight BOOLEAN DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(plan_id, feature_code)
);

CREATE INDEX idx_subscription_plan_features_plan ON subscription_plan_features(plan_id);

-- Example features to insert:
-- 'discount_percent': Percentage discount on rides
-- 'surge_cap': Maximum surge multiplier charged
-- 'free_cancellations': Number of free cancellations per month
-- 'priority_matching': Priority in driver matching
-- 'premium_support': Access to premium support
-- 'airport_lounge': Airport lounge access
-- 'ride_insurance': Additional ride insurance

-- ===================
-- SUBSCRIPTIONS TABLE
-- User subscriptions
-- ===================

CREATE TABLE subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Subscriber
    user_id UUID NOT NULL REFERENCES users(id),
    plan_id UUID NOT NULL REFERENCES subscription_plans(id),

    -- Status
    status subscription_status DEFAULT 'active',

    -- Billing cycle
    billing_interval subscription_billing_interval NOT NULL,
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,

    -- Next billing
    next_billing_date TIMESTAMPTZ,
    next_billing_amount DECIMAL(10,2),

    -- Trial info
    trial_start TIMESTAMPTZ,
    trial_end TIMESTAMPTZ,
    trial_converted BOOLEAN DEFAULT FALSE,

    -- Payment
    payment_method_id UUID REFERENCES payment_methods(id),
    currency VARCHAR(3) DEFAULT 'USD',

    -- Provider info
    provider VARCHAR(50), -- 'stripe', 'apple', 'google', etc.
    provider_subscription_id VARCHAR(255),
    provider_customer_id VARCHAR(255),

    -- Cancellation
    cancel_at_period_end BOOLEAN DEFAULT FALSE,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    cancellation_feedback TEXT,

    -- Pause (if supported)
    paused_at TIMESTAMPTZ,
    resume_at TIMESTAMPTZ,
    pause_reason TEXT,

    -- Grace period for failed payments
    grace_period_end TIMESTAMPTZ,
    payment_retry_count INTEGER DEFAULT 0,
    last_payment_error TEXT,

    -- For IAP subscriptions
    iap_original_transaction_id VARCHAR(255),
    iap_latest_receipt TEXT,
    iap_auto_renew_status BOOLEAN,

    -- Discount/coupon
    discount_id UUID,
    discount_ends_at TIMESTAMPTZ,

    -- Referral tracking
    referral_code_used VARCHAR(50),
    referred_by_user_id UUID REFERENCES users(id),

    -- Statistics
    months_subscribed INTEGER DEFAULT 0,
    total_paid DECIMAL(12,2) DEFAULT 0,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    expired_at TIMESTAMPTZ
);

CREATE INDEX idx_subscriptions_user ON subscriptions(user_id);
CREATE INDEX idx_subscriptions_plan ON subscriptions(plan_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
CREATE INDEX idx_subscriptions_provider ON subscriptions(provider, provider_subscription_id);
CREATE INDEX idx_subscriptions_billing ON subscriptions(next_billing_date) WHERE status = 'active';
CREATE INDEX idx_subscriptions_grace ON subscriptions(grace_period_end) WHERE status = 'past_due';

-- ===================
-- SUBSCRIPTION HISTORY TABLE
-- Event history for subscriptions
-- ===================

CREATE TABLE subscription_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,

    -- Event details
    event_type subscription_event_type NOT NULL,
    event_description TEXT,

    -- State change
    previous_status subscription_status,
    new_status subscription_status,
    previous_plan_id UUID REFERENCES subscription_plans(id),
    new_plan_id UUID REFERENCES subscription_plans(id),

    -- Financial impact
    amount DECIMAL(10,2),
    proration_amount DECIMAL(10,2),

    -- Payment info
    transaction_id UUID,
    invoice_id UUID,

    -- Provider event
    provider_event_id VARCHAR(255),
    provider_event_type VARCHAR(100),

    -- Context
    triggered_by VARCHAR(50), -- 'user', 'system', 'admin', 'provider_webhook'
    admin_user_id UUID REFERENCES users(id),
    ip_address INET,

    -- Event data
    event_data JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscription_history_subscription ON subscription_history(subscription_id, created_at DESC);
CREATE INDEX idx_subscription_history_type ON subscription_history(event_type);
CREATE INDEX idx_subscription_history_user ON subscription_history(subscription_id, event_type);

-- ===================
-- SUBSCRIPTION USAGE TABLE
-- Track feature usage per subscription period
-- ===================

CREATE TABLE subscription_usage (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,

    -- Period
    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,

    -- Ride statistics
    total_rides INTEGER DEFAULT 0,
    rides_with_discount INTEGER DEFAULT 0,
    total_discount_saved DECIMAL(12,2) DEFAULT 0,

    -- Surge savings
    surge_cap_instances INTEGER DEFAULT 0,
    surge_savings DECIMAL(12,2) DEFAULT 0,

    -- Cancellations
    free_cancellations_used INTEGER DEFAULT 0,
    free_cancellations_limit INTEGER,

    -- Other feature usage
    priority_matches INTEGER DEFAULT 0,
    premium_support_tickets INTEGER DEFAULT 0,

    -- Value analysis
    subscription_cost DECIMAL(10,2),
    total_savings DECIMAL(12,2) DEFAULT 0,
    value_score DECIMAL(5,2), -- savings / cost ratio

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(subscription_id, period_start)
);

CREATE INDEX idx_subscription_usage_subscription ON subscription_usage(subscription_id);
CREATE INDEX idx_subscription_usage_period ON subscription_usage(period_start, period_end);

-- ===================
-- SUBSCRIPTION ADDONS TABLE
-- Additional purchasable features
-- ===================

CREATE TABLE subscription_addons (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Addon identification
    addon_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Pricing
    price DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    billing_interval subscription_billing_interval,
    is_one_time BOOLEAN DEFAULT FALSE,

    -- Provider IDs
    stripe_price_id VARCHAR(255),

    -- Compatibility
    compatible_plans UUID[], -- null = all plans
    required_tier VARCHAR(30), -- minimum tier required

    -- Limits
    max_quantity INTEGER DEFAULT 1,

    -- Feature details
    features JSONB DEFAULT '{}',

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    sort_order INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscription_addons_code ON subscription_addons(addon_code);
CREATE INDEX idx_subscription_addons_active ON subscription_addons(is_active);

-- ===================
-- USER ADDONS TABLE
-- Addons purchased by users
-- ===================

CREATE TABLE user_addons (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id),
    subscription_id UUID REFERENCES subscriptions(id),
    addon_id UUID NOT NULL REFERENCES subscription_addons(id),

    -- Quantity
    quantity INTEGER DEFAULT 1,

    -- Billing
    price_at_purchase DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Validity
    starts_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    cancelled_at TIMESTAMPTZ,

    -- Provider
    provider_subscription_item_id VARCHAR(255),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_user_addons_user ON user_addons(user_id);
CREATE INDEX idx_user_addons_subscription ON user_addons(subscription_id);
CREATE INDEX idx_user_addons_active ON user_addons(user_id, is_active) WHERE is_active = TRUE;

-- ===================
-- SUBSCRIPTION TRIALS TABLE
-- Track trial usage (prevent multiple trials)
-- ===================

CREATE TABLE subscription_trials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id),
    plan_id UUID NOT NULL REFERENCES subscription_plans(id),

    -- Trial details
    trial_start TIMESTAMPTZ NOT NULL,
    trial_end TIMESTAMPTZ NOT NULL,

    -- Outcome
    converted BOOLEAN DEFAULT FALSE,
    converted_at TIMESTAMPTZ,
    subscription_id UUID REFERENCES subscriptions(id),

    -- Cancellation
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    -- One trial per plan per user
    UNIQUE(user_id, plan_id)
);

CREATE INDEX idx_subscription_trials_user ON subscription_trials(user_id);

-- ===================
-- LOYALTY PROGRAMS TABLE
-- Program configuration
-- ===================

CREATE TABLE loyalty_programs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Program details
    name VARCHAR(100) NOT NULL,
    description TEXT,
    program_code VARCHAR(50) NOT NULL UNIQUE,

    -- Target audience
    user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('rider', 'driver', 'both')),

    -- Points configuration
    points_name VARCHAR(50) DEFAULT 'Points', -- 'Miles', 'Credits', etc.
    points_per_currency_unit DECIMAL(10,4) DEFAULT 1.00, -- Points earned per $1 spent
    currency VARCHAR(3) DEFAULT 'USD',

    -- Expiration
    points_expire_after_months INTEGER,
    points_expire_on_inactivity_months INTEGER,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    -- Metadata
    metadata JSONB DEFAULT '{}',

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_loyalty_programs_code ON loyalty_programs(program_code);
CREATE INDEX idx_loyalty_programs_active ON loyalty_programs(is_active);

-- ===================
-- LOYALTY TIERS TABLE
-- Tier levels within loyalty program
-- ===================

CREATE TABLE loyalty_tiers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    program_id UUID NOT NULL REFERENCES loyalty_programs(id) ON DELETE CASCADE,

    -- Tier details
    name VARCHAR(50) NOT NULL,
    tier_level INTEGER NOT NULL, -- 1 = lowest, ascending
    description TEXT,

    -- Qualification
    min_points INTEGER NOT NULL DEFAULT 0, -- Points needed to reach tier
    min_rides INTEGER, -- Alternative: rides needed
    min_spend DECIMAL(12,2), -- Alternative: spend needed

    -- Benefits
    points_multiplier DECIMAL(3,2) DEFAULT 1.00, -- Bonus points multiplier
    discount_percent DECIMAL(5,2) DEFAULT 0,
    priority_support BOOLEAN DEFAULT FALSE,
    exclusive_promotions BOOLEAN DEFAULT FALSE,

    -- Additional benefits (flexible)
    benefits JSONB DEFAULT '{}',

    -- Tier maintenance
    maintain_points INTEGER, -- Points needed to maintain tier annually
    maintain_rides INTEGER,

    -- Display
    badge_url TEXT,
    color_hex VARCHAR(7),

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    sort_order INTEGER,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(program_id, tier_level)
);

CREATE INDEX idx_loyalty_tiers_program ON loyalty_tiers(program_id);

-- ===================
-- USER LOYALTY TABLE
-- User enrollment and status in loyalty programs
-- ===================

CREATE TABLE user_loyalty (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id),
    program_id UUID NOT NULL REFERENCES loyalty_programs(id),

    -- Current status
    current_tier_id UUID REFERENCES loyalty_tiers(id),
    current_points INTEGER DEFAULT 0,
    lifetime_points INTEGER DEFAULT 0,

    -- Tier tracking
    tier_achieved_at TIMESTAMPTZ,
    tier_expires_at TIMESTAMPTZ,
    tier_progress_points INTEGER DEFAULT 0, -- Points toward next tier

    -- Activity tracking
    total_rides INTEGER DEFAULT 0,
    total_spend DECIMAL(14,2) DEFAULT 0,
    last_activity_at TIMESTAMPTZ,

    -- Points expiration
    points_expiring_soon INTEGER DEFAULT 0,
    points_expiration_date TIMESTAMPTZ,

    -- Enrollment
    enrolled_at TIMESTAMPTZ DEFAULT NOW(),
    enrollment_source VARCHAR(50), -- 'signup', 'promotion', 'upgrade'

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    opted_out_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(user_id, program_id)
);

CREATE INDEX idx_user_loyalty_user ON user_loyalty(user_id);
CREATE INDEX idx_user_loyalty_program ON user_loyalty(program_id);
CREATE INDEX idx_user_loyalty_tier ON user_loyalty(current_tier_id);
CREATE INDEX idx_user_loyalty_points ON user_loyalty(current_points DESC);

-- ===================
-- LOYALTY TRANSACTIONS TABLE
-- Points ledger
-- ===================

CREATE TABLE loyalty_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_loyalty_id UUID NOT NULL REFERENCES user_loyalty(id),
    user_id UUID NOT NULL REFERENCES users(id),

    -- Transaction type
    transaction_type loyalty_transaction_type NOT NULL,

    -- Points
    points INTEGER NOT NULL, -- Positive for earn, negative for redeem
    balance_before INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,

    -- Reference
    reference_type VARCHAR(50), -- 'trip', 'reward', 'referral', 'promo', etc.
    reference_id UUID,

    -- Description
    description TEXT,

    -- For expiring points
    expires_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,

    -- Multiplier applied
    base_points INTEGER,
    multiplier DECIMAL(3,2) DEFAULT 1.00,
    bonus_points INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_loyalty_transactions_user_loyalty ON loyalty_transactions(user_loyalty_id, created_at DESC);
CREATE INDEX idx_loyalty_transactions_user ON loyalty_transactions(user_id, created_at DESC);
CREATE INDEX idx_loyalty_transactions_type ON loyalty_transactions(transaction_type);
CREATE INDEX idx_loyalty_transactions_expiring ON loyalty_transactions(expires_at)
    WHERE expires_at IS NOT NULL AND expired_at IS NULL;

-- ===================
-- LOYALTY REWARDS TABLE
-- Redeemable rewards
-- ===================

CREATE TABLE loyalty_rewards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    program_id UUID NOT NULL REFERENCES loyalty_programs(id),

    -- Reward details
    name VARCHAR(100) NOT NULL,
    description TEXT,
    reward_code VARCHAR(50) NOT NULL,

    -- Cost
    points_required INTEGER NOT NULL,

    -- Value
    reward_type VARCHAR(50) NOT NULL, -- 'ride_credit', 'discount', 'upgrade', 'partner_reward'
    reward_value DECIMAL(10,2), -- Monetary value or discount amount
    discount_percent DECIMAL(5,2),

    -- Restrictions
    min_tier_level INTEGER, -- Minimum tier to redeem
    applicable_vehicle_types vehicle_type[],
    min_ride_value DECIMAL(10,2),

    -- Inventory
    total_available INTEGER, -- null = unlimited
    total_redeemed INTEGER DEFAULT 0,

    -- Validity
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,
    days_valid_after_claim INTEGER DEFAULT 30, -- Days to use after claiming

    -- Display
    image_url TEXT,
    sort_order INTEGER DEFAULT 0,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_featured BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(program_id, reward_code)
);

CREATE INDEX idx_loyalty_rewards_program ON loyalty_rewards(program_id);
CREATE INDEX idx_loyalty_rewards_active ON loyalty_rewards(is_active, points_required);

-- ===================
-- USER REWARDS TABLE
-- Rewards claimed by users
-- ===================

CREATE TABLE user_rewards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id),
    reward_id UUID NOT NULL REFERENCES loyalty_rewards(id),
    user_loyalty_id UUID REFERENCES user_loyalty(id),

    -- Redemption details
    points_spent INTEGER NOT NULL,
    redemption_transaction_id UUID REFERENCES loyalty_transactions(id),

    -- Status
    status reward_status DEFAULT 'claimed',

    -- Validity
    claimed_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    redeemed_at TIMESTAMPTZ,

    -- Usage
    trip_id UUID, -- If used on a trip
    promo_code_generated VARCHAR(50), -- If creates a promo code

    -- Value at redemption
    reward_value DECIMAL(10,2),

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_user_rewards_user ON user_rewards(user_id);
CREATE INDEX idx_user_rewards_status ON user_rewards(status);
CREATE INDEX idx_user_rewards_expiring ON user_rewards(expires_at) WHERE status = 'claimed';

-- ===================
-- REFERRAL PROGRAM TABLE
-- Referral program configuration
-- ===================

CREATE TABLE referral_program (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Program details
    name VARCHAR(100) NOT NULL,
    program_code VARCHAR(50) NOT NULL UNIQUE,

    -- Target
    user_type VARCHAR(20) NOT NULL CHECK (user_type IN ('rider', 'driver', 'both')),

    -- Rewards
    referrer_reward_type VARCHAR(50) NOT NULL, -- 'credit', 'points', 'discount'
    referrer_reward_value DECIMAL(10,2) NOT NULL,
    referrer_reward_currency VARCHAR(3) DEFAULT 'USD',

    referee_reward_type VARCHAR(50) NOT NULL,
    referee_reward_value DECIMAL(10,2) NOT NULL,
    referee_reward_currency VARCHAR(3) DEFAULT 'USD',

    -- Requirements
    referee_min_rides INTEGER DEFAULT 1, -- Rides referee must complete
    referee_min_spend DECIMAL(10,2), -- Minimum spend by referee

    -- Limits
    max_referrals_per_user INTEGER, -- null = unlimited
    max_reward_per_user DECIMAL(12,2),

    -- Validity
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,

    -- Status
    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_referral_program_code ON referral_program(program_code);
CREATE INDEX idx_referral_program_active ON referral_program(is_active);

-- ===================
-- REFERRALS TABLE
-- Track referrals
-- ===================

CREATE TABLE referrals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    program_id UUID NOT NULL REFERENCES referral_program(id),

    -- Referrer
    referrer_id UUID NOT NULL REFERENCES users(id),
    referral_code VARCHAR(50) NOT NULL,

    -- Referee
    referee_id UUID REFERENCES users(id),
    referee_email VARCHAR(255),
    referee_phone VARCHAR(20),

    -- Status
    status VARCHAR(30) DEFAULT 'pending' CHECK (status IN (
        'pending', 'signed_up', 'qualified', 'rewarded', 'expired', 'invalid'
    )),

    -- Milestones
    signed_up_at TIMESTAMPTZ,
    qualified_at TIMESTAMPTZ,
    referee_first_ride_at TIMESTAMPTZ,
    referee_rides_completed INTEGER DEFAULT 0,
    referee_total_spend DECIMAL(12,2) DEFAULT 0,

    -- Rewards
    referrer_reward_status VARCHAR(20), -- 'pending', 'credited', 'failed'
    referrer_rewarded_at TIMESTAMPTZ,
    referrer_reward_amount DECIMAL(10,2),
    referrer_transaction_id UUID,

    referee_reward_status VARCHAR(20),
    referee_rewarded_at TIMESTAMPTZ,
    referee_reward_amount DECIMAL(10,2),
    referee_transaction_id UUID,

    -- Expiration
    expires_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(program_id, referee_id)
);

CREATE INDEX idx_referrals_referrer ON referrals(referrer_id);
CREATE INDEX idx_referrals_referee ON referrals(referee_id) WHERE referee_id IS NOT NULL;
CREATE INDEX idx_referrals_code ON referrals(referral_code);
CREATE INDEX idx_referrals_status ON referrals(status);

-- ===================
-- GIFT CARDS TABLE
-- ===================

CREATE TABLE gift_cards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Card details
    card_code VARCHAR(20) NOT NULL UNIQUE,
    card_number_hash VARCHAR(255), -- For physical cards

    -- Value
    initial_value DECIMAL(10,2) NOT NULL,
    current_balance DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',

    -- Purchase info
    purchaser_id UUID REFERENCES users(id),
    purchase_price DECIMAL(10,2),
    purchase_transaction_id UUID,
    purchased_at TIMESTAMPTZ,

    -- Recipient
    recipient_email VARCHAR(255),
    recipient_phone VARCHAR(20),
    recipient_name VARCHAR(100),
    personal_message TEXT,
    delivered_at TIMESTAMPTZ,

    -- Redemption
    redeemed_by_id UUID REFERENCES users(id),
    redeemed_at TIMESTAMPTZ,

    -- Status
    status gift_card_status DEFAULT 'active',

    -- Validity
    valid_from TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,

    -- Design
    design_template VARCHAR(50),
    custom_image_url TEXT,

    -- Type
    is_physical BOOLEAN DEFAULT FALSE,
    is_promotional BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_gift_cards_code ON gift_cards(card_code);
CREATE INDEX idx_gift_cards_purchaser ON gift_cards(purchaser_id) WHERE purchaser_id IS NOT NULL;
CREATE INDEX idx_gift_cards_redeemer ON gift_cards(redeemed_by_id) WHERE redeemed_by_id IS NOT NULL;
CREATE INDEX idx_gift_cards_status ON gift_cards(status);

-- ===================
-- GIFT CARD TRANSACTIONS TABLE
-- ===================

CREATE TABLE gift_card_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    gift_card_id UUID NOT NULL REFERENCES gift_cards(id),
    user_id UUID REFERENCES users(id),

    -- Transaction type
    transaction_type VARCHAR(30) NOT NULL CHECK (transaction_type IN (
        'purchase', 'redemption', 'usage', 'refund', 'expiration', 'adjustment'
    )),

    -- Amount
    amount DECIMAL(10,2) NOT NULL, -- Positive for credit, negative for usage
    balance_before DECIMAL(10,2) NOT NULL,
    balance_after DECIMAL(10,2) NOT NULL,

    -- Reference
    reference_type VARCHAR(50),
    reference_id UUID,

    -- Description
    description TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_gift_card_transactions_card ON gift_card_transactions(gift_card_id, created_at DESC);
CREATE INDEX idx_gift_card_transactions_user ON gift_card_transactions(user_id) WHERE user_id IS NOT NULL;

-- ===================
-- TRIGGERS
-- ===================

CREATE TRIGGER update_subscription_plans_updated_at
    BEFORE UPDATE ON subscription_plans
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_subscription_addons_updated_at
    BEFORE UPDATE ON subscription_addons
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_loyalty_programs_updated_at
    BEFORE UPDATE ON loyalty_programs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_loyalty_updated_at
    BEFORE UPDATE ON user_loyalty
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===================
-- FUNCTIONS
-- ===================

-- Function to generate referral code
CREATE OR REPLACE FUNCTION generate_referral_code(p_user_id UUID)
RETURNS VARCHAR AS $$
DECLARE
    v_code VARCHAR;
    v_exists BOOLEAN;
BEGIN
    LOOP
        -- Generate a 8-character alphanumeric code
        v_code := UPPER(SUBSTRING(MD5(p_user_id::TEXT || RANDOM()::TEXT) FROM 1 FOR 8));

        -- Check if exists
        SELECT EXISTS(SELECT 1 FROM referrals WHERE referral_code = v_code) INTO v_exists;

        EXIT WHEN NOT v_exists;
    END LOOP;

    RETURN v_code;
END;
$$ LANGUAGE plpgsql;

-- Function to add loyalty points
CREATE OR REPLACE FUNCTION add_loyalty_points(
    p_user_id UUID,
    p_program_id UUID,
    p_points INTEGER,
    p_transaction_type loyalty_transaction_type,
    p_reference_type VARCHAR DEFAULT NULL,
    p_reference_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT NULL,
    p_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
    v_user_loyalty RECORD;
    v_transaction_id UUID;
    v_multiplier DECIMAL;
    v_final_points INTEGER;
BEGIN
    -- Get or create user loyalty record
    SELECT ul.*, lt.points_multiplier
    INTO v_user_loyalty
    FROM user_loyalty ul
    LEFT JOIN loyalty_tiers lt ON ul.current_tier_id = lt.id
    WHERE ul.user_id = p_user_id AND ul.program_id = p_program_id;

    IF v_user_loyalty IS NULL THEN
        INSERT INTO user_loyalty (user_id, program_id)
        VALUES (p_user_id, p_program_id)
        RETURNING *, 1.00 as points_multiplier INTO v_user_loyalty;
    END IF;

    -- Apply tier multiplier for earning transactions
    v_multiplier := COALESCE(v_user_loyalty.points_multiplier, 1.00);
    IF p_transaction_type::TEXT LIKE 'earned_%' THEN
        v_final_points := ROUND(p_points * v_multiplier);
    ELSE
        v_final_points := p_points;
    END IF;

    -- Insert transaction
    INSERT INTO loyalty_transactions (
        user_loyalty_id, user_id, transaction_type,
        points, balance_before, balance_after,
        base_points, multiplier, bonus_points,
        reference_type, reference_id, description, expires_at
    ) VALUES (
        v_user_loyalty.id, p_user_id, p_transaction_type,
        v_final_points, v_user_loyalty.current_points, v_user_loyalty.current_points + v_final_points,
        p_points, v_multiplier, v_final_points - p_points,
        p_reference_type, p_reference_id, p_description, p_expires_at
    ) RETURNING id INTO v_transaction_id;

    -- Update user loyalty
    UPDATE user_loyalty
    SET
        current_points = current_points + v_final_points,
        lifetime_points = CASE WHEN v_final_points > 0 THEN lifetime_points + v_final_points ELSE lifetime_points END,
        last_activity_at = NOW(),
        updated_at = NOW()
    WHERE id = v_user_loyalty.id;

    RETURN v_transaction_id;
END;
$$ LANGUAGE plpgsql;

-- Function to check subscription feature
CREATE OR REPLACE FUNCTION has_subscription_feature(
    p_user_id UUID,
    p_feature_code VARCHAR
)
RETURNS BOOLEAN AS $$
DECLARE
    v_has_feature BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM subscriptions s
        JOIN subscription_plan_features spf ON s.plan_id = spf.plan_id
        WHERE s.user_id = p_user_id
            AND s.status = 'active'
            AND spf.feature_code = p_feature_code
            AND (spf.value_boolean = TRUE OR spf.value_number IS NOT NULL OR spf.value_text IS NOT NULL)
    ) INTO v_has_feature;

    RETURN v_has_feature;
END;
$$ LANGUAGE plpgsql;

-- Function to get subscription feature value
CREATE OR REPLACE FUNCTION get_subscription_feature_value(
    p_user_id UUID,
    p_feature_code VARCHAR
)
RETURNS JSONB AS $$
DECLARE
    v_feature RECORD;
BEGIN
    SELECT spf.*
    INTO v_feature
    FROM subscriptions s
    JOIN subscription_plan_features spf ON s.plan_id = spf.plan_id
    WHERE s.user_id = p_user_id
        AND s.status = 'active'
        AND spf.feature_code = p_feature_code
    ORDER BY
        CASE WHEN spf.value_number IS NOT NULL THEN spf.value_number ELSE 0 END DESC,
        CASE WHEN spf.value_boolean = TRUE THEN 1 ELSE 0 END DESC
    LIMIT 1;

    IF v_feature IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN jsonb_build_object(
        'value_type', v_feature.value_type,
        'value_boolean', v_feature.value_boolean,
        'value_number', v_feature.value_number,
        'value_text', v_feature.value_text,
        'limit_type', v_feature.limit_type,
        'limit_value', v_feature.limit_value
    );
END;
$$ LANGUAGE plpgsql;

-- ===================
-- COMMENTS
-- ===================

COMMENT ON TABLE subscription_plans IS 'Subscription plan definitions with pricing and metadata';
COMMENT ON TABLE subscription_plan_features IS 'Features included in each subscription plan';
COMMENT ON TABLE subscriptions IS 'User subscriptions to plans';
COMMENT ON TABLE subscription_history IS 'Event history and audit trail for subscriptions';
COMMENT ON TABLE subscription_usage IS 'Usage statistics per subscription period';
COMMENT ON TABLE subscription_addons IS 'Additional purchasable features for subscribers';
COMMENT ON TABLE user_addons IS 'Addons purchased by users';
COMMENT ON TABLE subscription_trials IS 'Trial usage tracking to prevent abuse';
COMMENT ON TABLE loyalty_programs IS 'Loyalty program configuration';
COMMENT ON TABLE loyalty_tiers IS 'Tier levels within loyalty programs';
COMMENT ON TABLE user_loyalty IS 'User enrollment and status in loyalty programs';
COMMENT ON TABLE loyalty_transactions IS 'Points earning and redemption ledger';
COMMENT ON TABLE loyalty_rewards IS 'Redeemable rewards catalog';
COMMENT ON TABLE user_rewards IS 'Rewards claimed by users';
COMMENT ON TABLE referral_program IS 'Referral program configuration';
COMMENT ON TABLE referrals IS 'Referral tracking between users';
COMMENT ON TABLE gift_cards IS 'Gift card inventory and redemption';
COMMENT ON TABLE gift_card_transactions IS 'Gift card transaction history';
