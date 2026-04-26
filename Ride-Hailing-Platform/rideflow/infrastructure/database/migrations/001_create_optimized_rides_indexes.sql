-- Migration: Optimized Indexes for Rides Table
-- Description: Creates composite and partial indexes for common query patterns on rides table
-- Created: 2024-12-02

-- Composite index for status-based queries with time filtering
-- Optimizes: WHERE status = ? AND created_at > ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_status_created_at
ON rides(status, created_at DESC)
WHERE status IN ('pending', 'active', 'completed');

-- Composite index for driver assignment queries
-- Optimizes: WHERE driver_id = ? AND status = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_driver_status
ON rides(driver_id, status)
WHERE driver_id IS NOT NULL;

-- Composite index for rider queries
-- Optimizes: WHERE rider_id = ? AND created_at > ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_rider_created_at
ON rides(rider_id, created_at DESC);

-- Partial index for active rides (most frequent queries)
-- Optimizes: WHERE status IN ('pending', 'accepted', 'in_progress')
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_active
ON rides(id, driver_id, rider_id, created_at)
WHERE status IN ('pending', 'accepted', 'in_progress');

-- Partial index for pending rides with location
-- Optimizes: Finding available rides for matching
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_pending_pickup
ON rides(pickup_location, created_at)
WHERE status = 'pending' AND driver_id IS NULL;

-- Composite index for completed rides reporting
-- Optimizes: WHERE status = 'completed' AND completed_at BETWEEN ? AND ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_completed_at
ON rides(completed_at DESC, driver_id, rider_id)
WHERE status = 'completed';

-- Index for cancelled rides analysis
-- Optimizes: WHERE status = 'cancelled' AND cancelled_at > ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_cancelled_at
ON rides(cancelled_at DESC, cancellation_reason)
WHERE status = 'cancelled';

-- Composite index for fare calculations
-- Optimizes: WHERE status = 'completed' AND created_at BETWEEN ? AND ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_fare_calculation
ON rides(created_at, driver_id, base_fare, total_fare)
WHERE status = 'completed';

-- Index for ride duration analysis
-- Optimizes: Queries involving ride duration calculations
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_duration
ON rides(created_at, completed_at, driver_id)
WHERE completed_at IS NOT NULL;

-- Covering index for ride listings (most common SELECT fields)
-- Optimizes: Index-only scans for ride list queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rides_list_covering
ON rides(created_at DESC, id, rider_id, driver_id, status, pickup_location, dropoff_location);

-- Comments for documentation
COMMENT ON INDEX idx_rides_status_created_at IS 'Composite index for status-based queries with time filtering';
COMMENT ON INDEX idx_rides_driver_status IS 'Optimizes driver ride queries by status';
COMMENT ON INDEX idx_rides_rider_created_at IS 'Optimizes rider ride history queries';
COMMENT ON INDEX idx_rides_active IS 'Partial index for active rides - high query frequency';
COMMENT ON INDEX idx_rides_pending_pickup IS 'Optimizes ride matching by finding pending rides';
COMMENT ON INDEX idx_rides_completed_at IS 'Index for completed rides reporting and analytics';
COMMENT ON INDEX idx_rides_cancelled_at IS 'Index for cancelled rides analysis';
COMMENT ON INDEX idx_rides_fare_calculation IS 'Optimizes fare calculation queries';
COMMENT ON INDEX idx_rides_duration IS 'Supports ride duration analysis queries';
COMMENT ON INDEX idx_rides_list_covering IS 'Covering index for ride list queries - enables index-only scans';
