/**
 * Reconciliation Job
 *
 * Scheduled job for daily revenue reconciliation across all payment providers.
 * Runs daily at a configurable time (default: 2 AM UTC) to reconcile previous day's transactions.
 */

// @ts-ignore - cron module may not have type declarations
import { CronJob } from 'cron';
import { reconciliationService, ReconciliationStatus } from '../services/reconciliationService';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { redis } from '../database/index';
import { v4 as uuidv4 } from 'uuid';

// ===========================================
// CONFIGURATION
// ===========================================

interface ReconciliationJobConfig {
  enabled: boolean;
  cronSchedule: string;
  retryAttempts: number;
  retryDelayMs: number;
  reconcileDelayDays: number; // Days to wait before reconciling (allows settlements to complete)
  alertOnFailure: boolean;
  providers: string[];
}

const DEFAULT_CONFIG: ReconciliationJobConfig = {
  enabled: process.env.RECONCILIATION_JOB_ENABLED !== 'false',
  cronSchedule: process.env.RECONCILIATION_CRON || '0 2 * * *', // 2 AM UTC daily
  retryAttempts: 3,
  retryDelayMs: 60000, // 1 minute
  reconcileDelayDays: 1, // Reconcile yesterday's transactions
  alertOnFailure: true,
  providers: [], // Will be populated from config
};

// ===========================================
// JOB STATE
// ===========================================

interface JobExecution {
  id: string;
  startedAt: Date;
  completedAt?: Date;
  status: 'running' | 'completed' | 'failed';
  providersProcessed: string[];
  providersSucceeded: string[];
  providersFailed: string[];
  errors: { provider: string; error: string }[];
  duration?: number;
}

// ===========================================
// RECONCILIATION JOB CLASS
// ===========================================

class ReconciliationJob {
  private cronJob: CronJob | null = null;
  private config: ReconciliationJobConfig;
  private isRunning: boolean = false;
  private currentExecution: JobExecution | null = null;

  constructor() {
    this.config = {
      ...DEFAULT_CONFIG,
      providers: config.getEnabledGateways().filter(
        p => !['apple_iap', 'google_play'].includes(p)
      ),
    };
  }

  /**
   * Initialize and start the reconciliation job
   */
  start(): void {
    if (!this.config.enabled) {
      logger.info('Reconciliation job is disabled');
      return;
    }

    if (this.cronJob) {
      logger.warn('Reconciliation job is already running');
      return;
    }

    this.cronJob = new CronJob(
      this.config.cronSchedule,
      () => this.execute(),
      null,
      true,
      'UTC'
    );

    logger.info({
      schedule: this.config.cronSchedule,
      providers: this.config.providers,
    }, 'Reconciliation job started');
  }

  /**
   * Stop the reconciliation job
   */
  stop(): void {
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
      logger.info('Reconciliation job stopped');
    }
  }

  /**
   * Execute the reconciliation job manually
   */
  async executeManual(date?: Date, providers?: string[]): Promise<JobExecution> {
    const reconciliationDate = date || this.getReconciliationDate();
    const targetProviders = providers || this.config.providers;

    return this.runReconciliation(reconciliationDate, targetProviders, true);
  }

  /**
   * Get the current job status
   */
  getStatus(): {
    isRunning: boolean;
    currentExecution: JobExecution | null;
    config: ReconciliationJobConfig;
    nextRun: Date | null;
  } {
    return {
      isRunning: this.isRunning,
      currentExecution: this.currentExecution,
      config: this.config,
      nextRun: this.cronJob ? this.cronJob.nextDate().toJSDate() : null,
    };
  }

  /**
   * Update job configuration
   */
  updateConfig(newConfig: Partial<ReconciliationJobConfig>): void {
    this.config = { ...this.config, ...newConfig };

    // Restart job if schedule changed
    if (newConfig.cronSchedule && this.cronJob) {
      this.stop();
      this.start();
    }

    logger.info({ config: this.config }, 'Reconciliation job configuration updated');
  }

  // ===========================================
  // PRIVATE METHODS
  // ===========================================

  private async execute(): Promise<void> {
    const reconciliationDate = this.getReconciliationDate();
    await this.runReconciliation(reconciliationDate, this.config.providers, false);
  }

  private async runReconciliation(
    date: Date,
    providers: string[],
    isManual: boolean
  ): Promise<JobExecution> {
    if (this.isRunning) {
      logger.warn('Reconciliation job is already running, skipping');
      throw new Error('Reconciliation job is already running');
    }

    this.isRunning = true;
    const executionId = uuidv4();
    const startedAt = new Date();

    this.currentExecution = {
      id: executionId,
      startedAt,
      status: 'running',
      providersProcessed: [],
      providersSucceeded: [],
      providersFailed: [],
      errors: [],
    };

    logger.info({
      executionId,
      date: date.toISOString(),
      providers,
      isManual,
    }, 'Starting reconciliation job execution');

    try {
      for (const provider of providers) {
        await this.reconcileProvider(provider, date, executionId);
      }

      // Generate daily report
      await this.generateDailyReport(date);

      // Populate revenue reports
      await reconciliationService.populateRevenueReport('daily');

      const completedAt = new Date();
      const duration = completedAt.getTime() - startedAt.getTime();

      this.currentExecution = {
        ...this.currentExecution,
        completedAt,
        duration,
        status: this.currentExecution.providersFailed.length === 0 ? 'completed' : 'failed',
      };

      // Store execution result
      await this.storeExecutionResult(this.currentExecution);

      // Send alerts if there were failures
      if (this.currentExecution.providersFailed.length > 0 && this.config.alertOnFailure) {
        await this.sendFailureAlert(this.currentExecution);
      }

      logger.info({
        executionId,
        status: this.currentExecution.status,
        duration,
        succeeded: this.currentExecution.providersSucceeded.length,
        failed: this.currentExecution.providersFailed.length,
      }, 'Reconciliation job execution completed');

      return this.currentExecution;
    } catch (error) {
      const completedAt = new Date();

      this.currentExecution = {
        ...this.currentExecution,
        completedAt,
        duration: completedAt.getTime() - startedAt.getTime(),
        status: 'failed',
        errors: [
          ...this.currentExecution.errors,
          { provider: 'global', error: error instanceof Error ? error.message : 'Unknown error' },
        ],
      };

      await this.storeExecutionResult(this.currentExecution);

      if (this.config.alertOnFailure) {
        await this.sendFailureAlert(this.currentExecution);
      }

      logger.error({
        executionId,
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 'Reconciliation job execution failed');

      return this.currentExecution;
    } finally {
      this.isRunning = false;
    }
  }

  private async reconcileProvider(
    provider: string,
    date: Date,
    executionId: string
  ): Promise<void> {
    let attempt = 0;

    while (attempt < this.config.retryAttempts) {
      try {
        logger.info({
          executionId,
          provider,
          date: date.toISOString(),
          attempt: attempt + 1,
        }, 'Reconciling provider');

        const result = await reconciliationService.reconcileDaily(date, provider);

        this.currentExecution!.providersProcessed.push(provider);
        this.currentExecution!.providersSucceeded.push(provider);

        logger.info({
          executionId,
          provider,
          status: result.status,
          matchedTransactions: result.matchedTransactions,
          discrepancies: result.discrepancies.length,
        }, 'Provider reconciliation completed');

        // Check if verification is needed for settlements
        if (result.status === ReconciliationStatus.RECONCILED) {
          await this.verifySettlement(provider, date, executionId);
        }

        return;
      } catch (error) {
        attempt++;

        logger.warn({
          executionId,
          provider,
          attempt,
          error: error instanceof Error ? error.message : 'Unknown error',
        }, 'Provider reconciliation attempt failed');

        if (attempt < this.config.retryAttempts) {
          await this.delay(this.config.retryDelayMs * attempt);
        } else {
          this.currentExecution!.providersProcessed.push(provider);
          this.currentExecution!.providersFailed.push(provider);
          this.currentExecution!.errors.push({
            provider,
            error: error instanceof Error ? error.message : 'Unknown error',
          });

          logger.error({
            executionId,
            provider,
            attempts: attempt,
          }, 'Provider reconciliation failed after all attempts');
        }
      }
    }
  }

  private async verifySettlement(
    provider: string,
    date: Date,
    executionId: string
  ): Promise<void> {
    try {
      const verification = await reconciliationService.verifySettlement(provider, date);

      if (!verification.verified) {
        logger.warn({
          executionId,
          provider,
          expectedAmount: verification.expectedAmount,
          receivedAmount: verification.receivedAmount,
          difference: verification.difference,
        }, 'Settlement verification failed');
      } else {
        logger.info({
          executionId,
          provider,
          amount: verification.receivedAmount,
        }, 'Settlement verified');
      }
    } catch (error) {
      logger.error({
        executionId,
        provider,
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 'Settlement verification error');
    }
  }

  private async generateDailyReport(date: Date): Promise<void> {
    try {
      const report = await reconciliationService.generateReconciliationReport(date, date);

      logger.info({
        reportId: report.id,
        overallStatus: report.overallStatus,
        totalDiscrepancies: report.totalDiscrepancies,
        criticalIssues: report.criticalIssues,
      }, 'Daily reconciliation report generated');
    } catch (error) {
      logger.error({
        date: date.toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 'Failed to generate daily report');
    }
  }

  private getReconciliationDate(): Date {
    const date = new Date();
    date.setDate(date.getDate() - this.config.reconcileDelayDays);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  private async storeExecutionResult(execution: JobExecution): Promise<void> {
    const key = `reconciliation:job:execution:${execution.id}`;
    await redis.setex(key, 86400 * 30, JSON.stringify(execution));

    // Also store latest execution reference
    await redis.set('reconciliation:job:latest', execution.id);
  }

  private async sendFailureAlert(execution: JobExecution): Promise<void> {
    logger.error({
      alertType: 'RECONCILIATION_JOB_FAILURE',
      executionId: execution.id,
      failedProviders: execution.providersFailed,
      errors: execution.errors,
    }, 'Reconciliation job failure alert');

    // In production, this would send alerts via email, Slack, PagerDuty, etc.
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// ===========================================
// SINGLETON INSTANCE AND EXPORTS
// ===========================================

export const reconciliationJob = new ReconciliationJob();

/**
 * Initialize the reconciliation job (call from main application startup)
 */
export function initializeReconciliationJob(): void {
  reconciliationJob.start();
}

/**
 * Gracefully shutdown the reconciliation job
 */
export function shutdownReconciliationJob(): void {
  reconciliationJob.stop();
}

/**
 * Execute reconciliation manually (for API endpoint)
 */
export async function runManualReconciliation(
  date?: Date,
  providers?: string[]
): Promise<JobExecution> {
  return reconciliationJob.executeManual(date, providers);
}

/**
 * Get reconciliation job status (for API endpoint)
 */
export function getReconciliationJobStatus(): ReturnType<typeof reconciliationJob.getStatus> {
  return reconciliationJob.getStatus();
}
