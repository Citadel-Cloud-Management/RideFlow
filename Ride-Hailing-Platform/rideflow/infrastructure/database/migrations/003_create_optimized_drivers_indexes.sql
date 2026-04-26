-- Migration: Optimized Indexes for Drivers Table
-- Description: Creates geospatial and performance indexes for driver queries
-- Created: 2024-12-02

-- GiST index for geospatial location queries
-- Optimizes: ST_DWithin(location, ?, ?) - finding nearby drivers
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_location_gist
ON drivers USING GIST (location)
WHERE status = 'available' AND deleted_at IS NULL;

-- Composite index for available drivers
-- Optimizes: WHERE status = 'available' AND is_online = true
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_available
ON drivers(status, is_online, location, rating DESC)
WHERE status = 'available' AND is_online = true AND deleted_at IS NULL;

-- Index for driver status queries
-- Optimizes: WHERE status = ? ORDER BY rating DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_status_rating
ON drivers(status, rating DESC, total_rides DESC)
WHERE deleted_at IS NULL;

-- Index for high-rated drivers
-- Optimizes: WHERE rating >= ? ORDER BY rating DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_high_rating
ON drivers(rating DESC, total_rides DESC, status)
WHERE rating >= 4.5 AND deleted_at IS NULL;

-- Composite index for driver user lookup
-- Optimizes: WHERE user_id = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_user_id
ON drivers(user_id, status, is_online)
WHERE deleted_at IS NULL;

-- Index for online drivers
-- Optimizes: WHERE is_online = true AND last_location_update > ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_online
ON drivers(last_location_update DESC, location, status)
WHERE is_online = true AND deleted_at IS NULL;

-- Composite index for driver performance analysis
-- Optimizes: Performance queries by rating and ride count
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_performance
ON drivers(total_rides DESC, rating DESC, acceptance_rate DESC)
WHERE status IN ('available', 'busy') AND deleted_at IS NULL;

-- Index for vehicle type filtering
-- Optimizes: WHERE vehicle_type = ? AND status = 'available'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_vehicle_type
ON drivers(vehicle_type, status, location)
WHERE status = 'available' AND deleted_at IS NULL;

-- Index for driver verification status
-- Optimizes: WHERE verification_status = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_verification
ON drivers(verification_status, created_at DESC)
WHERE deleted_at IS NULL;

-- Composite index for driver earnings queries
-- Optimizes: Earnings calculation and reporting
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_earnings
ON drivers(total_rides, rating, created_at)
WHERE status != 'deactivated' AND deleted_at IS NULL;

-- Index for inactive driver cleanup
-- Optimizes: WHERE last_active_at < ? AND status = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_inactive
ON drivers(last_active_at ASC, status)
WHERE last_active_at IS NOT NULL;

-- Partial index for deactivated drivers
-- Optimizes: WHERE status = 'deactivated'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_deactivated
ON drivers(deactivated_at DESC, deactivation_reason)
WHERE status = 'deactivated';

-- GiST index for drivers with specific location updates (hot data)
-- Optimizes: Recent location-based queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_location_recent_gist
ON drivers USING GIST (location)
WHERE last_location_update > (NOW() - INTERVAL '30 minutes')
  AND is_online = true
  AND deleted_at IS NULL;

-- Covering index for driver matching algorithm
-- Optimizes: Complex driver matching queries with index-only scans
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_matching_covering
ON drivers(
  status,
  location,
  rating,
  acceptance_rate,
  vehicle_type,
  is_online,
  total_rides
)
WHERE status = 'available' AND is_online = true AND deleted_at IS NULL;

-- Index for driver registration date
-- Optimizes: WHERE created_at BETWEEN ? AND ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_drivers_created_at
ON drivers(created_at DESC, user_id, status)
WHERE deleted_at IS NULL;

-- Comments for documentation
COMMENT ON INDEX idx_drivers_location_gist IS 'GiST index for geospatial queries - finding nearby available drivers';
COMMENT ON INDEX idx_drivers_available IS 'Composite index for available driver queries';
COMMENT ON INDEX idx_drivers_status_rating IS 'Index for driver status and rating queries';
COMMENT ON INDEX idx_drivers_high_rating IS 'Partial index for high-rated drivers';
COMMENT ON INDEX idx_drivers_user_id IS 'Index for driver user lookup';
COMMENT ON INDEX idx_drivers_online IS 'Partial index for online drivers with recent location updates';
COMMENT ON INDEX idx_drivers_performance IS 'Index for driver performance analysis';
COMMENT ON INDEX idx_drivers_vehicle_type IS 'Index for vehicle type filtering in matching';
COMMENT ON INDEX idx_drivers_verification IS 'Index for driver verification queries';
COMMENT ON INDEX idx_drivers_earnings IS 'Index for driver earnings calculations';
COMMENT ON INDEX idx_drivers_inactive IS 'Index for inactive driver cleanup queries';
COMMENT ON INDEX idx_drivers_deactivated IS 'Partial index for deactivated drivers';
COMMENT ON INDEX idx_drivers_location_recent_gist IS 'GiST index for drivers with recent location updates (hot data)';
COMMENT ON INDEX idx_drivers_matching_covering IS 'Covering index for driver matching algorithm - enables index-only scans';
COMMENT ON INDEX idx_drivers_created_at IS 'Index for driver registration date queries';
