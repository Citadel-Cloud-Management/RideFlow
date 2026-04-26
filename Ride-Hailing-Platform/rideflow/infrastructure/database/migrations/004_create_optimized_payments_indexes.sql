-- Migration: Optimized Indexes for Payments Table
-- Description: Creates indexes for payment processing and financial reporting queries
-- Created: 2024-12-02

-- Composite index for ride payment lookup
-- Optimizes: WHERE ride_id = ? AND status = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_ride_status
ON payments(ride_id, status, created_at DESC);

-- Index for payment status queries
-- Optimizes: WHERE status = ? ORDER BY created_at DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_status_created
ON payments(status, created_at DESC);

-- Partial index for pending payments
-- Optimizes: WHERE status = 'pending'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_pending
ON payments(created_at DESC, ride_id, amount)
WHERE status = 'pending';

-- Partial index for failed payments
-- Optimizes: WHERE status = 'failed' - for retry logic
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_failed
ON payments(created_at DESC, ride_id, payment_method, failure_reason)
WHERE status = 'failed';

-- Composite index for payment method analysis
-- Optimizes: WHERE payment_method = ? AND status = 'completed'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_method_completed
ON payments(payment_method, created_at DESC, amount)
WHERE status = 'completed';

-- Index for user payment history
-- Optimizes: WHERE user_id = ? ORDER BY created_at DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_user_history
ON payments(user_id, created_at DESC, status, amount);

-- Index for driver payment calculations
-- Optimizes: WHERE driver_id = ? AND status = 'completed'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_driver_completed
ON payments(driver_id, created_at DESC, driver_amount)
WHERE status = 'completed' AND driver_id IS NOT NULL;

-- Composite index for payment reconciliation
-- Optimizes: WHERE created_at BETWEEN ? AND ? AND status = 'completed'
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_reconciliation
ON payments(created_at DESC, status, amount, platform_fee)
WHERE status = 'completed';

-- Index for refund queries
-- Optimizes: WHERE refund_status IS NOT NULL
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_refunds
ON payments(refund_status, refund_processed_at DESC, amount)
WHERE refund_status IS NOT NULL;

-- Partial index for disputed payments
-- Optimizes: WHERE is_disputed = true
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_disputed
ON payments(dispute_opened_at DESC, dispute_status, amount)
WHERE is_disputed = true;

-- Index for payment gateway transaction lookup
-- Optimizes: WHERE gateway_transaction_id = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_gateway_transaction
ON payments(gateway_transaction_id, status)
WHERE gateway_transaction_id IS NOT NULL;

-- Composite index for financial reporting
-- Optimizes: Revenue and fee calculation queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_financial_report
ON payments(created_at DESC, status, amount, platform_fee, driver_amount, payment_method)
WHERE status = 'completed';

-- Index for payment retry logic
-- Optimizes: WHERE status = 'failed' AND retry_count < max_retries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_retry
ON payments(created_at DESC, retry_count, payment_method)
WHERE status = 'failed' AND retry_count < 3;

-- Index for payment processor queries
-- Optimizes: WHERE payment_processor = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_processor
ON payments(payment_processor, status, created_at DESC)
WHERE payment_processor IS NOT NULL;

-- Composite index for large payment monitoring
-- Optimizes: WHERE amount > ? ORDER BY amount DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_large_amounts
ON payments(amount DESC, created_at DESC, status)
WHERE amount > 1000;

-- Index for payment completion time analysis
-- Optimizes: Duration between creation and completion
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_processing_time
ON payments(created_at, completed_at, status)
WHERE completed_at IS NOT NULL;

-- Covering index for payment list queries
-- Optimizes: Common payment listing queries with index-only scans
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_list_covering
ON payments(
  created_at DESC,
  id,
  ride_id,
  user_id,
  status,
  amount,
  payment_method
);

-- Index for payment currency queries
-- Optimizes: Multi-currency payment processing
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_currency
ON payments(currency, status, created_at DESC, amount)
WHERE currency IS NOT NULL;

-- Comments for documentation
COMMENT ON INDEX idx_payments_ride_status IS 'Composite index for ride payment lookup queries';
COMMENT ON INDEX idx_payments_status_created IS 'Index for payment status queries with time ordering';
COMMENT ON INDEX idx_payments_pending IS 'Partial index for pending payments - high query frequency';
COMMENT ON INDEX idx_payments_failed IS 'Partial index for failed payments - supports retry logic';
COMMENT ON INDEX idx_payments_method_completed IS 'Index for payment method analysis and reporting';
COMMENT ON INDEX idx_payments_user_history IS 'Index for user payment history queries';
COMMENT ON INDEX idx_payments_driver_completed IS 'Index for driver payment calculations and payouts';
COMMENT ON INDEX idx_payments_reconciliation IS 'Index for payment reconciliation and financial reporting';
COMMENT ON INDEX idx_payments_refunds IS 'Index for refund processing queries';
COMMENT ON INDEX idx_payments_disputed IS 'Partial index for disputed payment queries';
COMMENT ON INDEX idx_payments_gateway_transaction IS 'Index for payment gateway transaction lookup';
COMMENT ON INDEX idx_payments_financial_report IS 'Composite index for financial reporting queries';
COMMENT ON INDEX idx_payments_retry IS 'Partial index for payment retry logic';
COMMENT ON INDEX idx_payments_processor IS 'Index for payment processor queries';
COMMENT ON INDEX idx_payments_large_amounts IS 'Index for large payment monitoring';
COMMENT ON INDEX idx_payments_processing_time IS 'Index for payment processing time analysis';
COMMENT ON INDEX idx_payments_list_covering IS 'Covering index for payment list queries - enables index-only scans';
COMMENT ON INDEX idx_payments_currency IS 'Index for multi-currency payment queries';
