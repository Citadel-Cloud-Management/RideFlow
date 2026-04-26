/**
 * Migration: Add Reconciliation Tables
 *
 * Creates tables for storing reconciliation results, discrepancies, and audit logs.
 * Run this migration to add the required database schema for the reconciliation service.
 */

import { prisma } from '../database/index';
import { logger } from '../config/logger';

export async function migrateReconciliationTables(): Promise<void> {
  logger.info('Starting reconciliation tables migration...');

  try {
    // Create reconciliation_results table
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS reconciliation_results (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reconciliation_date DATE NOT NULL,
        provider VARCHAR(50) NOT NULL,
        total_transactions INTEGER NOT NULL DEFAULT 0,
        matched_transactions INTEGER NOT NULL DEFAULT 0,
        unmatched_transactions INTEGER NOT NULL DEFAULT 0,
        discrepancy_count INTEGER NOT NULL DEFAULT 0,
        net_difference DECIMAL(14, 2) NOT NULL DEFAULT 0,
        gross_volume DECIMAL(14, 2) NOT NULL DEFAULT 0,
        provider_gross_volume DECIMAL(14, 2) NOT NULL DEFAULT 0,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        started_at TIMESTAMP WITH TIME ZONE,
        completed_at TIMESTAMP WITH TIME ZONE,
        duration_ms INTEGER,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        CONSTRAINT reconciliation_results_provider_date_unique UNIQUE (provider, reconciliation_date)
      )
    `;
    logger.info('Created reconciliation_results table');

    // Create index on reconciliation_results
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_reconciliation_results_date
      ON reconciliation_results(reconciliation_date)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_reconciliation_results_provider
      ON reconciliation_results(provider)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_reconciliation_results_status
      ON reconciliation_results(status)
    `;

    // Create reconciliation_discrepancies table
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS reconciliation_discrepancies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        transaction_id UUID,
        provider_transaction_id VARCHAR(255),
        type VARCHAR(50) NOT NULL,
        severity VARCHAR(20) NOT NULL,
        rideflow_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
        provider_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
        difference DECIMAL(14, 2) NOT NULL DEFAULT 0,
        percentage_difference DECIMAL(8, 4) NOT NULL DEFAULT 0,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        description TEXT,
        detected_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        resolved_at TIMESTAMP WITH TIME ZONE,
        resolved_by UUID,
        resolution TEXT,
        status VARCHAR(20) NOT NULL DEFAULT 'open',
        provider VARCHAR(50),
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `;
    logger.info('Created reconciliation_discrepancies table');

    // Create indexes on reconciliation_discrepancies
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_discrepancies_transaction_id
      ON reconciliation_discrepancies(transaction_id)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_discrepancies_status
      ON reconciliation_discrepancies(status)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_discrepancies_severity
      ON reconciliation_discrepancies(severity)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_discrepancies_detected_at
      ON reconciliation_discrepancies(detected_at)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_discrepancies_provider
      ON reconciliation_discrepancies(provider)
    `;

    // Create reconciliation_audit_log table
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS reconciliation_audit_log (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        action VARCHAR(100) NOT NULL,
        entity VARCHAR(50) NOT NULL,
        entity_id VARCHAR(255) NOT NULL,
        user_id UUID,
        details JSONB DEFAULT '{}',
        ip_address VARCHAR(45),
        user_agent TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `;
    logger.info('Created reconciliation_audit_log table');

    // Create indexes on reconciliation_audit_log
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_audit_log_entity
      ON reconciliation_audit_log(entity, entity_id)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_audit_log_user_id
      ON reconciliation_audit_log(user_id)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
      ON reconciliation_audit_log(created_at)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_audit_log_action
      ON reconciliation_audit_log(action)
    `;

    // Create settlement_records table
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS settlement_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider VARCHAR(50) NOT NULL,
        settlement_date DATE NOT NULL,
        settlement_id VARCHAR(255),
        gross_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
        fees DECIMAL(14, 2) NOT NULL DEFAULT 0,
        net_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
        transaction_count INTEGER NOT NULL DEFAULT 0,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        settled_at TIMESTAMP WITH TIME ZONE,
        verified_at TIMESTAMP WITH TIME ZONE,
        verified_by UUID,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        CONSTRAINT settlement_records_provider_date_unique UNIQUE (provider, settlement_date)
      )
    `;
    logger.info('Created settlement_records table');

    // Create indexes on settlement_records
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_settlement_records_date
      ON settlement_records(settlement_date)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_settlement_records_provider
      ON settlement_records(provider)
    `;
    await prisma.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_settlement_records_status
      ON settlement_records(status)
    `;

    logger.info('Reconciliation tables migration completed successfully');
  } catch (error) {
    logger.error({ error }, 'Failed to run reconciliation tables migration');
    throw error;
  }
}

/**
 * Rollback: Drop reconciliation tables
 */
export async function rollbackReconciliationTables(): Promise<void> {
  logger.info('Rolling back reconciliation tables...');

  try {
    await prisma.$executeRaw`DROP TABLE IF EXISTS settlement_records CASCADE`;
    await prisma.$executeRaw`DROP TABLE IF EXISTS reconciliation_audit_log CASCADE`;
    await prisma.$executeRaw`DROP TABLE IF EXISTS reconciliation_discrepancies CASCADE`;
    await prisma.$executeRaw`DROP TABLE IF EXISTS reconciliation_results CASCADE`;

    logger.info('Reconciliation tables rollback completed');
  } catch (error) {
    logger.error({ error }, 'Failed to rollback reconciliation tables');
    throw error;
  }
}

// Run migration if executed directly
if (require.main === module) {
  migrateReconciliationTables()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Migration failed:', error);
      process.exit(1);
    });
}
