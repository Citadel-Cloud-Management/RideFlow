-- Migration: Optimized Indexes for Users Table
-- Description: Creates indexes for authentication, lookup, and user management queries
-- Created: 2024-12-02

-- Unique index for email lookups (authentication)
-- Optimizes: WHERE email = ?
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email_unique
ON users(LOWER(email))
WHERE deleted_at IS NULL;

-- Unique index for phone number lookups (authentication)
-- Optimizes: WHERE phone = ?
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_users_phone_unique
ON users(phone)
WHERE deleted_at IS NULL AND phone IS NOT NULL;

-- Index for active users by status
-- Optimizes: WHERE status = 'active'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_status_active
ON users(id, email, created_at)
WHERE status = 'active' AND deleted_at IS NULL;

-- Composite index for user role queries
-- Optimizes: WHERE role = ? AND status = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role_status
ON users(role, status, created_at DESC)
WHERE deleted_at IS NULL;

-- Index for soft-deleted users
-- Optimizes: WHERE deleted_at IS NOT NULL
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_deleted
ON users(deleted_at DESC, id)
WHERE deleted_at IS NOT NULL;

-- Partial index for verified users
-- Optimizes: WHERE email_verified = true
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_verified
ON users(id, email, created_at)
WHERE email_verified = true AND deleted_at IS NULL;

-- Index for user registration date queries
-- Optimizes: WHERE created_at BETWEEN ? AND ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_created_at
ON users(created_at DESC, id, role)
WHERE deleted_at IS NULL;

-- Index for last login tracking
-- Optimizes: WHERE last_login_at > ? ORDER BY last_login_at
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_last_login
ON users(last_login_at DESC)
WHERE last_login_at IS NOT NULL AND deleted_at IS NULL;

-- Composite index for user search by name
-- Optimizes: WHERE first_name ILIKE ? OR last_name ILIKE ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_name_search
ON users(first_name, last_name)
WHERE deleted_at IS NULL;

-- GIN index for full-text search on user details
-- Optimizes: Full-text search across user fields
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_fulltext_search
ON users USING GIN (
  to_tsvector('english',
    COALESCE(first_name, '') || ' ' ||
    COALESCE(last_name, '') || ' ' ||
    COALESCE(email, '')
  )
)
WHERE deleted_at IS NULL;

-- Index for account suspension queries
-- Optimizes: WHERE is_suspended = true
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_suspended
ON users(suspended_at DESC, suspension_reason)
WHERE is_suspended = true AND deleted_at IS NULL;

-- Covering index for user list queries
-- Optimizes: Common user listing queries with index-only scans
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_list_covering
ON users(created_at DESC, id, email, first_name, last_name, role, status)
WHERE deleted_at IS NULL;

-- Comments for documentation
COMMENT ON INDEX idx_users_email_unique IS 'Unique constraint on email for authentication (case-insensitive)';
COMMENT ON INDEX idx_users_phone_unique IS 'Unique constraint on phone for authentication';
COMMENT ON INDEX idx_users_status_active IS 'Partial index for active users - high query frequency';
COMMENT ON INDEX idx_users_role_status IS 'Composite index for role-based queries';
COMMENT ON INDEX idx_users_deleted IS 'Index for soft-deleted users queries';
COMMENT ON INDEX idx_users_verified IS 'Partial index for verified users';
COMMENT ON INDEX idx_users_created_at IS 'Index for registration date queries and analytics';
COMMENT ON INDEX idx_users_last_login IS 'Index for last login tracking and user activity analysis';
COMMENT ON INDEX idx_users_name_search IS 'Supports name-based user search';
COMMENT ON INDEX idx_users_fulltext_search IS 'GIN index for full-text search on user details';
COMMENT ON INDEX idx_users_suspended IS 'Index for suspended account queries';
COMMENT ON INDEX idx_users_list_covering IS 'Covering index for user list queries - enables index-only scans';
