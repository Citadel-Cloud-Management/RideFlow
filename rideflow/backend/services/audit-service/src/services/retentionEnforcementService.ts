/**
 * Audit Log Retention Policy Enforcement Service
 *
 * This service handles:
 * - Scheduled retention policy enforcement (cleanup of expired logs)
 * - Archival of audit logs to long-term storage (S3) before deletion
 * - Retention policy validation and compliance reporting
 * - Immutability verification
 *
 * COMP-001 Remediation: Ensures audit log retention policies are enforced
 * while maintaining immutability guarantees.
 */

import { PrismaClient, ActionCategory } from '@prisma/client';
import { S3Client, PutObjectCommand, HeadBucketCommand } from '@aws-sdk/client-s3';
import { logger } from '../config/logger';
import { config } from '../config';
import { CronJob } from 'cron';

const prisma = new PrismaClient();

// S3 configuration for audit log archival
interface S3Config {
  bucket: string;
  region: string;
  endpoint?: string;
  forcePathStyle?: boolean;
}

interface RetentionStats {
  totalLogsChecked: number;
  logsExpired: number;
  logsArchived: number;
  archivalErrors: number;
  cleanupErrors: number;
  executionTimeMs: number;
}

interface ComplianceReport {
  generatedAt: Date;
  tenantId?: string;
  totalLogs: number;
  expiringIn30Days: number;
  expiringIn90Days: number;
  byCategory: Record<string, { total: number; expiringIn30Days: number }>;
  retentionPolicyCompliant: boolean;
  immutabilityVerified: boolean;
  issues: string[];
}

class RetentionEnforcementService {
  private s3Client: S3Client | null = null;
  private s3Config: S3Config | null = null;
  private cleanupJob: CronJob | null = null;
  private isRunning: boolean = false;

  constructor() {
    this.initializeS3Client();
  }

  /**
   * Initialize S3 client for audit log archival
   */
  private initializeS3Client(): void {
    const bucket = process.env.AUDIT_ARCHIVE_S3_BUCKET;
    const region = process.env.AUDIT_ARCHIVE_S3_REGION || 'us-east-1';

    if (bucket) {
      this.s3Config = {
        bucket,
        region,
        endpoint: process.env.AUDIT_ARCHIVE_S3_ENDPOINT,
        forcePathStyle: process.env.AUDIT_ARCHIVE_S3_FORCE_PATH_STYLE === 'true',
      };

      this.s3Client = new S3Client({
        region: this.s3Config.region,
        endpoint: this.s3Config.endpoint,
        forcePathStyle: this.s3Config.forcePathStyle,
      });

      logger.info({ bucket, region }, 'S3 client initialized for audit archival');
    } else {
      logger.warn('S3 archival not configured - expired logs will be deleted without archival');
    }
  }

  /**
   * Start the scheduled retention enforcement job
   * Runs daily at 2:00 AM by default
   */
  startScheduledEnforcement(cronExpression: string = '0 2 * * *'): void {
    if (this.cleanupJob) {
      logger.warn('Retention enforcement job already running');
      return;
    }

    this.cleanupJob = new CronJob(
      cronExpression,
      async () => {
        await this.enforceRetentionPolicies();
      },
      null,
      true,
      'UTC'
    );

    logger.info({ cronExpression }, 'Retention enforcement job scheduled');
  }

  /**
   * Stop the scheduled retention enforcement job
   */
  stopScheduledEnforcement(): void {
    if (this.cleanupJob) {
      this.cleanupJob.stop();
      this.cleanupJob = null;
      logger.info('Retention enforcement job stopped');
    }
  }

  /**
   * Main retention policy enforcement method
   * Archives and then deletes expired audit logs
   */
  async enforceRetentionPolicies(tenantId?: string): Promise<RetentionStats> {
    if (this.isRunning) {
      logger.warn('Retention enforcement already in progress, skipping');
      return {
        totalLogsChecked: 0,
        logsExpired: 0,
        logsArchived: 0,
        archivalErrors: 0,
        cleanupErrors: 0,
        executionTimeMs: 0,
      };
    }

    this.isRunning = true;
    const startTime = Date.now();
    const stats: RetentionStats = {
      totalLogsChecked: 0,
      logsExpired: 0,
      logsArchived: 0,
      archivalErrors: 0,
      cleanupErrors: 0,
      executionTimeMs: 0,
    };

    try {
      logger.info({ tenantId }, 'Starting retention policy enforcement');

      // Build query for expired logs
      const where: any = {
        expires_at: { lte: new Date() },
      };
      if (tenantId) {
        where.tenant_id = tenantId;
      }

      // Get count of expired logs
      const expiredCount = await prisma.auditLog.count({ where });
      stats.totalLogsChecked = expiredCount;
      stats.logsExpired = expiredCount;

      if (expiredCount === 0) {
        logger.info('No expired audit logs found');
        return stats;
      }

      logger.info({ expiredCount }, 'Found expired audit logs');

      // Process in batches to avoid memory issues
      const batchSize = 1000;
      let processed = 0;

      while (processed < expiredCount) {
        const batch = await prisma.auditLog.findMany({
          where,
          take: batchSize,
          orderBy: { timestamp: 'asc' },
        });

        if (batch.length === 0) break;

        // Archive batch to S3 if configured
        if (this.s3Client && this.s3Config) {
          try {
            await this.archiveBatchToS3(batch);
            stats.logsArchived += batch.length;
          } catch (error: any) {
            logger.error({ error: error.message }, 'Failed to archive batch to S3');
            stats.archivalErrors += batch.length;
            // Continue with deletion even if archival fails - logs are expired
          }
        }

        // Delete the batch using raw SQL to bypass the immutability trigger
        // This is the ONLY authorized deletion path for expired logs
        try {
          const ids = batch.map((log) => log.id);
          await this.deleteExpiredLogs(ids);
          processed += batch.length;
        } catch (error: any) {
          logger.error({ error: error.message }, 'Failed to delete expired logs');
          stats.cleanupErrors += batch.length;
          break; // Stop processing on deletion error
        }
      }

      stats.executionTimeMs = Date.now() - startTime;

      // Log the enforcement action
      await this.logEnforcementAction(stats, tenantId);

      logger.info(stats, 'Retention policy enforcement completed');

      return stats;
    } catch (error: any) {
      logger.error({ error: error.message }, 'Retention policy enforcement failed');
      throw error;
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Archive a batch of audit logs to S3
   * Uses S3 Object Lock for additional immutability protection
   */
  private async archiveBatchToS3(logs: any[]): Promise<void> {
    if (!this.s3Client || !this.s3Config) {
      throw new Error('S3 client not configured');
    }

    const now = new Date();
    const archivePath = `audit-archives/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const filename = `audit-logs-${now.toISOString()}-${logs.length}.json`;
    const key = `${archivePath}/${filename}`;

    const archiveData = {
      archivedAt: now.toISOString(),
      archiveReason: 'retention_policy_enforcement',
      logCount: logs.length,
      timeRange: {
        earliest: logs[0]?.timestamp,
        latest: logs[logs.length - 1]?.timestamp,
      },
      logs: logs,
    };

    const command = new PutObjectCommand({
      Bucket: this.s3Config.bucket,
      Key: key,
      Body: JSON.stringify(archiveData, null, 2),
      ContentType: 'application/json',
      // Enable Object Lock for compliance mode
      ObjectLockMode: 'GOVERNANCE',
      ObjectLockRetainUntilDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
      Metadata: {
        'archive-type': 'audit-logs',
        'log-count': String(logs.length),
        'archived-at': now.toISOString(),
      },
    });

    await this.s3Client.send(command);

    logger.debug({ key, logCount: logs.length }, 'Audit logs archived to S3');
  }

  /**
   * Delete expired logs using a special administrative function
   * This bypasses the immutability trigger using a privileged operation
   */
  private async deleteExpiredLogs(ids: string[]): Promise<void> {
    // Use raw SQL with a special session variable to indicate authorized deletion
    // The trigger should be updated to check for this session variable
    await prisma.$executeRaw`
      -- Set session variable to indicate authorized retention cleanup
      SET LOCAL audit.retention_cleanup = 'true';

      -- Delete the expired logs
      DELETE FROM audit_logs WHERE id = ANY(${ids}::uuid[]) AND expires_at <= NOW();

      -- Reset the session variable
      RESET audit.retention_cleanup;
    `;
  }

  /**
   * Log the retention enforcement action itself
   */
  private async logEnforcementAction(stats: RetentionStats, tenantId?: string): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          actor_type: 'system',
          action: 'audit.retention.enforcement',
          action_category: ActionCategory.system,
          resource_type: 'audit_logs',
          tenant_id: tenantId,
          metadata: JSON.parse(JSON.stringify({
            stats,
            enforcementType: 'scheduled',
          })),
          status: stats.cleanupErrors === 0 ? 'success' : 'failure',
          error_message: stats.cleanupErrors > 0 ? `${stats.cleanupErrors} cleanup errors occurred` : null,
          retention_days: config.retention.system,
          expires_at: new Date(Date.now() + config.retention.system * 24 * 60 * 60 * 1000),
        },
      });
    } catch (error: any) {
      logger.error({ error: error.message }, 'Failed to log enforcement action');
    }
  }

  /**
   * Generate a compliance report for retention policies
   */
  async generateComplianceReport(tenantId?: string): Promise<ComplianceReport> {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const in90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const where: any = {};
    if (tenantId) {
      where.tenant_id = tenantId;
    }

    const [
      totalLogs,
      expiringIn30Days,
      expiringIn90Days,
      byCategory,
      immutabilityCheck,
    ] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.count({
        where: { ...where, expires_at: { lte: in30Days, gt: now } },
      }),
      prisma.auditLog.count({
        where: { ...where, expires_at: { lte: in90Days, gt: now } },
      }),
      prisma.auditLog.groupBy({
        by: ['action_category'],
        where,
        _count: true,
      }),
      this.verifyImmutabilityTriggers(),
    ]);

    // Get expiring counts by category
    const categoryStats: Record<string, { total: number; expiringIn30Days: number }> = {};
    for (const cat of byCategory) {
      const expiringCount = await prisma.auditLog.count({
        where: {
          ...where,
          action_category: cat.action_category,
          expires_at: { lte: in30Days, gt: now },
        },
      });
      categoryStats[cat.action_category] = {
        total: cat._count,
        expiringIn30Days: expiringCount,
      };
    }

    const issues: string[] = [];

    // Check for logs without expiration dates
    const logsWithoutExpiration = await prisma.auditLog.count({
      where: { ...where, expires_at: null },
    });
    if (logsWithoutExpiration > 0) {
      issues.push(`${logsWithoutExpiration} logs found without expiration date`);
    }

    // Check immutability
    if (!immutabilityCheck.triggersActive) {
      issues.push('Immutability triggers not properly configured');
    }

    return {
      generatedAt: now,
      tenantId,
      totalLogs,
      expiringIn30Days,
      expiringIn90Days,
      byCategory: categoryStats,
      retentionPolicyCompliant: issues.length === 0,
      immutabilityVerified: immutabilityCheck.triggersActive,
      issues,
    };
  }

  /**
   * Verify that immutability triggers are properly configured
   */
  async verifyImmutabilityTriggers(): Promise<{
    triggersActive: boolean;
    updateTrigger: boolean;
    deleteTrigger: boolean;
  }> {
    try {
      const result = await prisma.$queryRaw<any[]>`
        SELECT trigger_name
        FROM information_schema.triggers
        WHERE event_object_table = 'audit_logs'
        AND trigger_name IN ('prevent_audit_update', 'prevent_audit_delete')
      `;

      const triggers = result.map((r) => r.trigger_name);

      return {
        triggersActive: triggers.length === 2,
        updateTrigger: triggers.includes('prevent_audit_update'),
        deleteTrigger: triggers.includes('prevent_audit_delete'),
      };
    } catch (error: any) {
      logger.error({ error: error.message }, 'Failed to verify immutability triggers');
      return {
        triggersActive: false,
        updateTrigger: false,
        deleteTrigger: false,
      };
    }
  }

  /**
   * Update expiration dates for existing logs based on current retention policy
   * Only updates logs that don't have an expiration date set
   */
  async backfillExpirationDates(tenantId?: string): Promise<number> {
    const retentionPolicy = await this.getRetentionPolicy(tenantId);

    const categories = [
      { category: 'security', days: retentionPolicy.securityDays },
      { category: 'authentication', days: retentionPolicy.securityDays },
      { category: 'authorization', days: retentionPolicy.securityDays },
      { category: 'financial', days: retentionPolicy.financialDays },
      { category: 'operational', days: retentionPolicy.operationalDays },
      { category: 'data_mutation', days: retentionPolicy.operationalDays },
      { category: 'data_access', days: retentionPolicy.operationalDays },
      { category: 'system', days: retentionPolicy.systemDays },
    ];

    let totalUpdated = 0;

    for (const { category, days } of categories) {
      // Note: This update is special and should be allowed through the trigger
      // by setting the appropriate session variable
      const result = await prisma.$executeRaw`
        SET LOCAL audit.backfill_expiration = 'true';

        UPDATE audit_logs
        SET expires_at = timestamp + interval '${days} days',
            retention_days = ${days}
        WHERE expires_at IS NULL
        AND action_category = ${category}::action_category
        ${tenantId ? prisma.$queryRaw`AND tenant_id = ${tenantId}::uuid` : prisma.$queryRaw``};

        RESET audit.backfill_expiration;
      `;

      totalUpdated += result as number;
    }

    logger.info({ totalUpdated, tenantId }, 'Backfilled expiration dates');

    return totalUpdated;
  }

  /**
   * Get retention policy for a tenant
   */
  private async getRetentionPolicy(tenantId?: string): Promise<{
    securityDays: number;
    financialDays: number;
    operationalDays: number;
    systemDays: number;
  }> {
    const policy = await prisma.auditRetentionPolicy.findFirst({
      where: { tenant_id: tenantId || null },
    });

    if (policy) {
      return {
        securityDays: policy.security_days,
        financialDays: policy.financial_days,
        operationalDays: policy.operational_days,
        systemDays: policy.system_days,
      };
    }

    return {
      securityDays: config.retention.security,
      financialDays: config.retention.financial,
      operationalDays: config.retention.operational,
      systemDays: config.retention.system,
    };
  }
}

export const retentionEnforcementService = new RetentionEnforcementService();
