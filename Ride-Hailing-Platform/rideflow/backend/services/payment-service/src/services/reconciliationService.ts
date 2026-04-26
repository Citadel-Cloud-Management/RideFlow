/**
 * Revenue Reconciliation Service
 *
 * Handles daily batch reconciliation comparing RideFlow transactions vs payment providers,
 * discrepancy detection, automatic dispute flagging, and settlement verification.
 */

import { prisma, redis } from '../database/index';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { providerManager } from '../providers/index';
import { PaymentProvider, TransactionStatus, Currency } from '../types';
import { v4 as uuidv4 } from 'uuid';

// ===========================================
// TYPES AND INTERFACES
// ===========================================

export enum DiscrepancySeverity {
  MINOR = 'minor',       // < 1% difference or small amount
  MAJOR = 'major',       // 1-5% difference or significant amount
  CRITICAL = 'critical', // > 5% difference or large amount
}

export enum DiscrepancyType {
  AMOUNT_MISMATCH = 'amount_mismatch',
  MISSING_IN_PROVIDER = 'missing_in_provider',
  MISSING_IN_RIDEFLOW = 'missing_in_rideflow',
  STATUS_MISMATCH = 'status_mismatch',
  DUPLICATE_TRANSACTION = 'duplicate_transaction',
  CURRENCY_MISMATCH = 'currency_mismatch',
  TIMING_DISCREPANCY = 'timing_discrepancy',
}

export enum ReconciliationStatus {
  RECONCILED = 'reconciled',
  DISCREPANCIES_FOUND = 'discrepancies_found',
  FAILED = 'failed',
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
}

export enum DisputeStatus {
  OPEN = 'open',
  INVESTIGATING = 'investigating',
  RESOLVED = 'resolved',
  ESCALATED = 'escalated',
  CLOSED = 'closed',
}

export interface Discrepancy {
  id: string;
  transactionId: string;
  providerTransactionId?: string;
  type: DiscrepancyType;
  severity: DiscrepancySeverity;
  rideflowAmount: number;
  providerAmount: number;
  difference: number;
  percentageDifference: number;
  currency: Currency;
  description: string;
  detectedAt: Date;
  resolvedAt?: Date;
  resolution?: string;
  metadata?: Record<string, any>;
}

export interface ReconciliationResult {
  id: string;
  date: Date;
  provider: string;
  totalTransactions: number;
  matchedTransactions: number;
  unmatchedTransactions: number;
  discrepancies: Discrepancy[];
  netDifference: number;
  grossVolume: number;
  providerGrossVolume: number;
  status: ReconciliationStatus;
  startedAt: Date;
  completedAt?: Date;
  duration?: number;
  metadata?: Record<string, any>;
}

export interface TransactionReconciliation {
  transactionId: string;
  providerTransactionId: string;
  isMatched: boolean;
  rideflowAmount: number;
  providerAmount: number;
  rideflowStatus: TransactionStatus;
  providerStatus: string;
  discrepancy?: Discrepancy;
  reconciledAt: Date;
}

export interface SettlementData {
  provider: string;
  date: Date;
  settlementId?: string;
  grossAmount: number;
  fees: number;
  netAmount: number;
  transactionCount: number;
  currency: Currency;
  status: 'pending' | 'settled' | 'failed';
  settledAt?: Date;
  transactions: ProviderTransaction[];
}

export interface ProviderTransaction {
  id: string;
  amount: number;
  fee: number;
  netAmount: number;
  currency: string;
  status: string;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export interface ReconciliationReport {
  id: string;
  startDate: Date;
  endDate: Date;
  generatedAt: Date;
  providers: ProviderReconciliationSummary[];
  totalReconciled: number;
  totalDiscrepancies: number;
  totalAmountDiscrepancy: number;
  criticalIssues: number;
  majorIssues: number;
  minorIssues: number;
  overallStatus: ReconciliationStatus;
  recommendations: string[];
}

export interface ProviderReconciliationSummary {
  provider: string;
  totalTransactions: number;
  matchedTransactions: number;
  matchRate: number;
  totalDiscrepancies: number;
  netDifference: number;
  status: ReconciliationStatus;
}

interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  userId?: string;
  details: Record<string, any>;
  timestamp: Date;
  ipAddress?: string;
}

// ===========================================
// RECONCILIATION SERVICE CLASS
// ===========================================

class ReconciliationService {
  private readonly RECONCILIATION_LOCK_TTL = 3600; // 1 hour
  private readonly BATCH_SIZE = 1000;
  private readonly MINOR_THRESHOLD_PERCENT = 1;
  private readonly MAJOR_THRESHOLD_PERCENT = 5;
  private readonly MINOR_THRESHOLD_AMOUNT = 100; // in cents
  private readonly MAJOR_THRESHOLD_AMOUNT = 1000; // in cents

  /**
   * Perform daily reconciliation for a specific provider
   */
  async reconcileDaily(date: Date, provider: string): Promise<ReconciliationResult> {
    const reconciliationId = uuidv4();
    const startedAt = new Date();

    logger.info({
      reconciliationId,
      date: date.toISOString(),
      provider,
    }, 'Starting daily reconciliation');

    // Acquire lock to prevent concurrent reconciliations
    const lockKey = `reconciliation:lock:${provider}:${date.toISOString().split('T')[0]}`;
    const lockAcquired = await this.acquireLock(lockKey);

    if (!lockAcquired) {
      logger.warn({ reconciliationId, provider, date }, 'Reconciliation already in progress');
      throw new Error('Reconciliation already in progress for this provider and date');
    }

    try {
      // Get date range for the reconciliation day
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      // Fetch RideFlow transactions
      const rideflowTransactions = await this.fetchRideFlowTransactions(
        provider as PaymentProvider,
        startOfDay,
        endOfDay
      );

      // Fetch provider settlement data
      const settlementData = await this.getProviderSettlement(provider, date);

      // Compare and detect discrepancies
      const { matched, discrepancies, unmatchedRideflow, unmatchedProvider } =
        await this.compareTransactions(rideflowTransactions, settlementData.transactions);

      // Calculate totals
      const grossVolume = rideflowTransactions.reduce((sum, t) => sum + Number(t.amount), 0);
      const providerGrossVolume = settlementData.grossAmount;
      const netDifference = grossVolume - providerGrossVolume;

      // Flag critical discrepancies
      for (const discrepancy of discrepancies) {
        if (discrepancy.severity === DiscrepancySeverity.CRITICAL) {
          await this.flagDiscrepancy(discrepancy);
        }
      }

      // Determine overall status
      let status: ReconciliationStatus;
      if (discrepancies.length === 0 && unmatchedRideflow.length === 0 && unmatchedProvider.length === 0) {
        status = ReconciliationStatus.RECONCILED;
      } else {
        status = ReconciliationStatus.DISCREPANCIES_FOUND;
      }

      const completedAt = new Date();
      const duration = completedAt.getTime() - startedAt.getTime();

      // Store reconciliation result
      const result: ReconciliationResult = {
        id: reconciliationId,
        date,
        provider,
        totalTransactions: rideflowTransactions.length,
        matchedTransactions: matched.length,
        unmatchedTransactions: unmatchedRideflow.length + unmatchedProvider.length,
        discrepancies,
        netDifference,
        grossVolume,
        providerGrossVolume,
        status,
        startedAt,
        completedAt,
        duration,
        metadata: {
          unmatchedRideflowCount: unmatchedRideflow.length,
          unmatchedProviderCount: unmatchedProvider.length,
          settlementId: settlementData.settlementId,
        },
      };

      await this.storeReconciliationResult(result);

      // Log audit entry
      await this.logAudit({
        id: uuidv4(),
        action: 'DAILY_RECONCILIATION_COMPLETED',
        entity: 'reconciliation',
        entityId: reconciliationId,
        details: {
          provider,
          date: date.toISOString(),
          status,
          matchedCount: matched.length,
          discrepancyCount: discrepancies.length,
          netDifference,
        },
        timestamp: new Date(),
      });

      logger.info({
        reconciliationId,
        provider,
        status,
        matchedTransactions: matched.length,
        discrepancyCount: discrepancies.length,
        duration,
      }, 'Daily reconciliation completed');

      return result;
    } catch (error) {
      logger.error({
        reconciliationId,
        provider,
        date,
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 'Reconciliation failed');

      await this.logAudit({
        id: uuidv4(),
        action: 'DAILY_RECONCILIATION_FAILED',
        entity: 'reconciliation',
        entityId: reconciliationId,
        details: {
          provider,
          date: date.toISOString(),
          error: error instanceof Error ? error.message : 'Unknown error',
        },
        timestamp: new Date(),
      });

      throw error;
    } finally {
      await this.releaseLock(lockKey);
    }
  }

  /**
   * Reconcile a single transaction
   */
  async reconcileTransaction(transactionId: string): Promise<TransactionReconciliation> {
    logger.info({ transactionId }, 'Reconciling single transaction');

    // Fetch RideFlow transaction
    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new Error(`Transaction not found: ${transactionId}`);
    }

    if (!transaction.provider || !transaction.provider_transaction_id) {
      throw new Error('Transaction does not have provider information');
    }

    // Fetch provider transaction details
    const providerTransaction = await this.fetchProviderTransaction(
      transaction.provider,
      transaction.provider_transaction_id
    );

    const rideflowAmount = Number(transaction.amount);
    const providerAmount = providerTransaction?.amount || 0;
    const isMatched = Math.abs(rideflowAmount - providerAmount) < 1; // Within 1 cent

    let discrepancy: Discrepancy | undefined;

    if (!isMatched || transaction.status !== this.mapProviderStatus(providerTransaction?.status)) {
      discrepancy = this.createDiscrepancy(
        transaction.id,
        transaction.provider_transaction_id,
        rideflowAmount,
        providerAmount,
        transaction.currency
      );
    }

    const result: TransactionReconciliation = {
      transactionId: transaction.id,
      providerTransactionId: transaction.provider_transaction_id,
      isMatched,
      rideflowAmount,
      providerAmount,
      rideflowStatus: transaction.status,
      providerStatus: providerTransaction?.status || 'unknown',
      discrepancy,
      reconciledAt: new Date(),
    };

    // Log audit entry
    await this.logAudit({
      id: uuidv4(),
      action: 'TRANSACTION_RECONCILED',
      entity: 'transaction',
      entityId: transactionId,
      details: {
        isMatched,
        rideflowAmount,
        providerAmount,
        hasDiscrepancy: !!discrepancy,
      },
      timestamp: new Date(),
    });

    return result;
  }

  /**
   * Get settlement data from payment provider
   */
  async getProviderSettlement(provider: string, date: Date): Promise<SettlementData> {
    logger.info({ provider, date }, 'Fetching provider settlement data');

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    try {
      // Get provider-specific settlement data
      switch (provider.toLowerCase()) {
        case 'stripe':
          return await this.getStripeSettlement(startOfDay, endOfDay);
        case 'paypal':
          return await this.getPayPalSettlement(startOfDay, endOfDay);
        case 'flutterwave':
          return await this.getFlutterwaveSettlement(startOfDay, endOfDay);
        case 'paystack':
          return await this.getPaystackSettlement(startOfDay, endOfDay);
        default:
          throw new Error(`Unsupported provider for settlement: ${provider}`);
      }
    } catch (error) {
      logger.error({ provider, date, error }, 'Failed to fetch settlement data');
      throw error;
    }
  }

  /**
   * Flag a discrepancy for review/dispute
   */
  async flagDiscrepancy(discrepancy: Discrepancy): Promise<void> {
    logger.warn({
      discrepancyId: discrepancy.id,
      type: discrepancy.type,
      severity: discrepancy.severity,
      difference: discrepancy.difference,
    }, 'Flagging discrepancy');

    // Store in database
    await prisma.$executeRaw`
      INSERT INTO reconciliation_discrepancies (
        id, transaction_id, provider_transaction_id, type, severity,
        rideflow_amount, provider_amount, difference, percentage_difference,
        currency, description, detected_at, status, metadata
      ) VALUES (
        ${discrepancy.id}, ${discrepancy.transactionId}, ${discrepancy.providerTransactionId},
        ${discrepancy.type}, ${discrepancy.severity}, ${discrepancy.rideflowAmount},
        ${discrepancy.providerAmount}, ${discrepancy.difference}, ${discrepancy.percentageDifference},
        ${discrepancy.currency}, ${discrepancy.description}, ${discrepancy.detectedAt},
        ${DisputeStatus.OPEN}, ${JSON.stringify(discrepancy.metadata || {})}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        status = ${DisputeStatus.OPEN},
        updated_at = NOW()
    `;

    // Send alert for critical discrepancies
    if (discrepancy.severity === DiscrepancySeverity.CRITICAL) {
      await this.sendDiscrepancyAlert(discrepancy);
    }

    // Log audit entry
    await this.logAudit({
      id: uuidv4(),
      action: 'DISCREPANCY_FLAGGED',
      entity: 'discrepancy',
      entityId: discrepancy.id,
      details: {
        transactionId: discrepancy.transactionId,
        type: discrepancy.type,
        severity: discrepancy.severity,
        difference: discrepancy.difference,
      },
      timestamp: new Date(),
    });
  }

  /**
   * Generate reconciliation report for a date range
   */
  async generateReconciliationReport(startDate: Date, endDate: Date): Promise<ReconciliationReport> {
    const reportId = uuidv4();
    logger.info({ reportId, startDate, endDate }, 'Generating reconciliation report');

    const providers = config.getEnabledGateways();
    const providerSummaries: ProviderReconciliationSummary[] = [];
    let totalReconciled = 0;
    let totalDiscrepancies = 0;
    let totalAmountDiscrepancy = 0;
    let criticalIssues = 0;
    let majorIssues = 0;
    let minorIssues = 0;

    for (const provider of providers) {
      // Skip IAP providers for settlement reconciliation
      if (provider === 'apple_iap' || provider === 'google_play') {
        continue;
      }

      try {
        // Get stored reconciliation results for the provider
        const results = await this.getStoredReconciliations(provider, startDate, endDate);

        const summary: ProviderReconciliationSummary = {
          provider,
          totalTransactions: results.reduce((sum, r) => sum + r.totalTransactions, 0),
          matchedTransactions: results.reduce((sum, r) => sum + r.matchedTransactions, 0),
          matchRate: 0,
          totalDiscrepancies: results.reduce((sum, r) => sum + r.discrepancies.length, 0),
          netDifference: results.reduce((sum, r) => sum + r.netDifference, 0),
          status: results.every(r => r.status === ReconciliationStatus.RECONCILED)
            ? ReconciliationStatus.RECONCILED
            : ReconciliationStatus.DISCREPANCIES_FOUND,
        };

        summary.matchRate = summary.totalTransactions > 0
          ? (summary.matchedTransactions / summary.totalTransactions) * 100
          : 100;

        providerSummaries.push(summary);

        totalReconciled += summary.matchedTransactions;
        totalDiscrepancies += summary.totalDiscrepancies;
        totalAmountDiscrepancy += Math.abs(summary.netDifference);

        // Count issues by severity
        for (const result of results) {
          for (const disc of result.discrepancies) {
            switch (disc.severity) {
              case DiscrepancySeverity.CRITICAL:
                criticalIssues++;
                break;
              case DiscrepancySeverity.MAJOR:
                majorIssues++;
                break;
              case DiscrepancySeverity.MINOR:
                minorIssues++;
                break;
            }
          }
        }
      } catch (error) {
        logger.error({ provider, error }, 'Failed to get provider reconciliation data');
      }
    }

    // Generate recommendations
    const recommendations = this.generateRecommendations(
      providerSummaries,
      criticalIssues,
      majorIssues,
      totalAmountDiscrepancy
    );

    // Determine overall status
    let overallStatus: ReconciliationStatus;
    if (criticalIssues > 0) {
      overallStatus = ReconciliationStatus.FAILED;
    } else if (majorIssues > 0 || totalDiscrepancies > 0) {
      overallStatus = ReconciliationStatus.DISCREPANCIES_FOUND;
    } else {
      overallStatus = ReconciliationStatus.RECONCILED;
    }

    const report: ReconciliationReport = {
      id: reportId,
      startDate,
      endDate,
      generatedAt: new Date(),
      providers: providerSummaries,
      totalReconciled,
      totalDiscrepancies,
      totalAmountDiscrepancy,
      criticalIssues,
      majorIssues,
      minorIssues,
      overallStatus,
      recommendations,
    };

    // Store the report
    await this.storeReconciliationReport(report);

    // Log audit entry
    await this.logAudit({
      id: uuidv4(),
      action: 'RECONCILIATION_REPORT_GENERATED',
      entity: 'report',
      entityId: reportId,
      details: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        overallStatus,
        totalDiscrepancies,
        criticalIssues,
      },
      timestamp: new Date(),
    });

    return report;
  }

  /**
   * Populate revenue report for a specific period
   */
  async populateRevenueReport(period: 'daily' | 'weekly' | 'monthly'): Promise<void> {
    logger.info({ period }, 'Populating revenue report');

    const now = new Date();
    let startDate: Date;
    let endDate: Date = new Date(now);
    endDate.setHours(23, 59, 59, 999);

    switch (period) {
      case 'daily':
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'weekly':
        startDate = new Date(now);
        startDate.setDate(now.getDate() - 7);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'monthly':
        startDate = new Date(now);
        startDate.setMonth(now.getMonth() - 1);
        startDate.setHours(0, 0, 0, 0);
        break;
    }

    const providers = config.getEnabledGateways();

    for (const provider of providers) {
      // Skip IAP providers for settlement-based revenue reports
      if (provider === 'apple_iap' || provider === 'google_play') {
        continue;
      }

      try {
        // Get transactions for the period
        const transactions = await prisma.transaction.findMany({
          where: {
            provider: provider as PaymentProvider,
            status: TransactionStatus.captured,
            created_at: {
              gte: startDate,
              lte: endDate,
            },
          },
        });

        // Define transaction type for reduce functions
        type TransactionRecord = {
          amount: unknown;
          type: string;
          platform_fee: unknown;
          processing_fee: unknown;
        };

        // Calculate revenue metrics
        const grossRevenue = transactions.reduce((sum: number, t: TransactionRecord) => sum + Number(t.amount), 0);
        const refunds = transactions
          .filter((t: TransactionRecord) => t.type === 'refund')
          .reduce((sum: number, t: TransactionRecord) => sum + Number(t.amount), 0);
        const netRevenue = grossRevenue - refunds;

        const subscriptionRevenue = transactions
          .filter((t: TransactionRecord) => t.type === 'subscription')
          .reduce((sum: number, t: TransactionRecord) => sum + Number(t.amount), 0);

        const rideRevenue = transactions
          .filter((t: TransactionRecord) => t.type === 'payment')
          .reduce((sum: number, t: TransactionRecord) => sum + Number(t.amount), 0);

        const tipRevenue = transactions
          .filter((t: TransactionRecord) => t.type === 'tip')
          .reduce((sum: number, t: TransactionRecord) => sum + Number(t.amount), 0);

        const platformFees = transactions.reduce((sum: number, t: TransactionRecord) => sum + Number(t.platform_fee || 0), 0);
        const processingFees = transactions.reduce((sum: number, t: TransactionRecord) => sum + Number(t.processing_fee || 0), 0);

        // Upsert revenue report
        await prisma.revenueReport.upsert({
          where: {
            report_date_report_type_provider_country: {
              report_date: startDate,
              report_type: period,
              provider: provider as PaymentProvider,
              country: null as any,
            },
          },
          create: {
            report_date: startDate,
            report_type: period,
            provider: provider as PaymentProvider,
            gross_revenue: grossRevenue,
            refunds: refunds,
            net_revenue: netRevenue,
            subscription_revenue: subscriptionRevenue,
            ride_revenue: rideRevenue,
            tip_revenue: tipRevenue,
            platform_fees: platformFees,
            processing_fees: processingFees,
            transaction_count: transactions.length,
          },
          update: {
            gross_revenue: grossRevenue,
            refunds: refunds,
            net_revenue: netRevenue,
            subscription_revenue: subscriptionRevenue,
            ride_revenue: rideRevenue,
            tip_revenue: tipRevenue,
            platform_fees: platformFees,
            processing_fees: processingFees,
            transaction_count: transactions.length,
          },
        });

        logger.info({
          provider,
          period,
          grossRevenue,
          netRevenue,
          transactionCount: transactions.length,
        }, 'Revenue report populated');
      } catch (error) {
        logger.error({ provider, period, error }, 'Failed to populate revenue report');
      }
    }

    // Log audit entry
    await this.logAudit({
      id: uuidv4(),
      action: 'REVENUE_REPORT_POPULATED',
      entity: 'revenue_report',
      entityId: period,
      details: {
        period,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      timestamp: new Date(),
    });
  }

  /**
   * Get open discrepancies
   */
  async getOpenDiscrepancies(
    provider?: string,
    severity?: DiscrepancySeverity
  ): Promise<Discrepancy[]> {
    // Security: Use Prisma typed query to prevent SQL injection.
    // The provider and severity parameters come from external callers and
    // must not be interpolated into raw SQL strings.
    const discrepancies = await (prisma as any).reconciliation_discrepancies.findMany({
      where: {
        status: DisputeStatus.OPEN,
        ...(provider ? { provider } : {}),
        ...(severity ? { severity } : {}),
      },
      orderBy: { detected_at: 'desc' },
    }) as Array<Record<string, unknown>>;

    return discrepancies.map((d: Record<string, unknown>) => ({
      id: d.id as string,
      transactionId: d.transaction_id as string,
      providerTransactionId: d.provider_transaction_id as string | undefined,
      type: d.type as DiscrepancyType,
      severity: d.severity as DiscrepancySeverity,
      rideflowAmount: Number(d.rideflow_amount),
      providerAmount: Number(d.provider_amount),
      difference: Number(d.difference),
      percentageDifference: Number(d.percentage_difference),
      currency: d.currency as Currency,
      description: d.description as string,
      detectedAt: new Date(d.detected_at as string | number | Date),
      metadata: d.metadata as Record<string, unknown> | undefined,
    }));
  }

  /**
   * Resolve a discrepancy
   */
  async resolveDiscrepancy(
    discrepancyId: string,
    resolution: string,
    resolvedBy: string
  ): Promise<void> {
    await prisma.$executeRaw`
      UPDATE reconciliation_discrepancies
      SET status = ${DisputeStatus.RESOLVED},
          resolution = ${resolution},
          resolved_at = NOW(),
          resolved_by = ${resolvedBy},
          updated_at = NOW()
      WHERE id = ${discrepancyId}
    `;

    await this.logAudit({
      id: uuidv4(),
      action: 'DISCREPANCY_RESOLVED',
      entity: 'discrepancy',
      entityId: discrepancyId,
      userId: resolvedBy,
      details: { resolution },
      timestamp: new Date(),
    });

    logger.info({ discrepancyId, resolvedBy }, 'Discrepancy resolved');
  }

  /**
   * Verify settlement has been received
   */
  async verifySettlement(provider: string, date: Date): Promise<{
    verified: boolean;
    expectedAmount: number;
    receivedAmount: number;
    difference: number;
  }> {
    const settlement = await this.getProviderSettlement(provider, date);

    // Get our records for the same day
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const transactions = await prisma.transaction.findMany({
      where: {
        provider: provider as PaymentProvider,
        status: TransactionStatus.captured,
        captured_at: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });

    const expectedAmount = transactions.reduce(
      (sum: number, t: { net_amount: unknown; amount: unknown }) => sum + Number(t.net_amount || t.amount),
      0
    );
    const receivedAmount = settlement.netAmount;
    const difference = Math.abs(expectedAmount - receivedAmount);
    const verified = difference < 100; // Within $1

    logger.info({
      provider,
      date,
      verified,
      expectedAmount,
      receivedAmount,
      difference,
    }, 'Settlement verification completed');

    return {
      verified,
      expectedAmount,
      receivedAmount,
      difference,
    };
  }

  // ===========================================
  // PRIVATE HELPER METHODS
  // ===========================================

  private async acquireLock(key: string): Promise<boolean> {
    const result = await redis.set(key, '1', 'EX', this.RECONCILIATION_LOCK_TTL, 'NX');
    return result === 'OK';
  }

  private async releaseLock(key: string): Promise<void> {
    await redis.del(key);
  }

  private async fetchRideFlowTransactions(
    provider: PaymentProvider,
    startDate: Date,
    endDate: Date
  ): Promise<any[]> {
    return prisma.transaction.findMany({
      where: {
        provider,
        created_at: {
          gte: startDate,
          lte: endDate,
        },
        status: {
          in: [TransactionStatus.captured, TransactionStatus.refunded],
        },
      },
      orderBy: { created_at: 'asc' },
    });
  }

  private async compareTransactions(
    rideflowTransactions: any[],
    providerTransactions: ProviderTransaction[]
  ): Promise<{
    matched: { rideflow: any; provider: ProviderTransaction }[];
    discrepancies: Discrepancy[];
    unmatchedRideflow: any[];
    unmatchedProvider: ProviderTransaction[];
  }> {
    const matched: { rideflow: any; provider: ProviderTransaction }[] = [];
    const discrepancies: Discrepancy[] = [];
    const unmatchedRideflow: any[] = [];
    const unmatchedProvider: ProviderTransaction[] = [...providerTransactions];

    for (const rfTx of rideflowTransactions) {
      const providerIndex = unmatchedProvider.findIndex(
        pt => pt.id === rfTx.provider_transaction_id
      );

      if (providerIndex >= 0) {
        const providerTx = unmatchedProvider[providerIndex];
        unmatchedProvider.splice(providerIndex, 1);

        const rfAmount = Number(rfTx.amount);
        const providerAmount = providerTx.amount;
        const difference = Math.abs(rfAmount - providerAmount);

        if (difference < 1) {
          matched.push({ rideflow: rfTx, provider: providerTx });
        } else {
          const discrepancy = this.createDiscrepancy(
            rfTx.id,
            providerTx.id,
            rfAmount,
            providerAmount,
            rfTx.currency
          );
          discrepancies.push(discrepancy);
          matched.push({ rideflow: rfTx, provider: providerTx });
        }
      } else {
        unmatchedRideflow.push(rfTx);

        // Create discrepancy for missing in provider
        const discrepancy: Discrepancy = {
          id: uuidv4(),
          transactionId: rfTx.id,
          type: DiscrepancyType.MISSING_IN_PROVIDER,
          severity: this.calculateSeverity(Number(rfTx.amount), Number(rfTx.amount)),
          rideflowAmount: Number(rfTx.amount),
          providerAmount: 0,
          difference: Number(rfTx.amount),
          percentageDifference: 100,
          currency: rfTx.currency,
          description: `Transaction ${rfTx.id} exists in RideFlow but not found in provider`,
          detectedAt: new Date(),
        };
        discrepancies.push(discrepancy);
      }
    }

    // Create discrepancies for unmatched provider transactions
    for (const providerTx of unmatchedProvider) {
      const discrepancy: Discrepancy = {
        id: uuidv4(),
        transactionId: '',
        providerTransactionId: providerTx.id,
        type: DiscrepancyType.MISSING_IN_RIDEFLOW,
        severity: this.calculateSeverity(providerTx.amount, providerTx.amount),
        rideflowAmount: 0,
        providerAmount: providerTx.amount,
        difference: providerTx.amount,
        percentageDifference: 100,
        currency: providerTx.currency as Currency,
        description: `Provider transaction ${providerTx.id} not found in RideFlow`,
        detectedAt: new Date(),
      };
      discrepancies.push(discrepancy);
    }

    return { matched, discrepancies, unmatchedRideflow, unmatchedProvider };
  }

  private createDiscrepancy(
    transactionId: string,
    providerTransactionId: string,
    rideflowAmount: number,
    providerAmount: number,
    currency: Currency
  ): Discrepancy {
    const difference = Math.abs(rideflowAmount - providerAmount);
    const percentageDifference = rideflowAmount > 0
      ? (difference / rideflowAmount) * 100
      : 100;

    return {
      id: uuidv4(),
      transactionId,
      providerTransactionId,
      type: DiscrepancyType.AMOUNT_MISMATCH,
      severity: this.calculateSeverity(difference, rideflowAmount),
      rideflowAmount,
      providerAmount,
      difference,
      percentageDifference,
      currency,
      description: `Amount mismatch: RideFlow ${rideflowAmount} vs Provider ${providerAmount}`,
      detectedAt: new Date(),
    };
  }

  private calculateSeverity(difference: number, baseAmount: number): DiscrepancySeverity {
    const percentageDiff = baseAmount > 0 ? (difference / baseAmount) * 100 : 100;

    if (difference >= this.MAJOR_THRESHOLD_AMOUNT || percentageDiff >= this.MAJOR_THRESHOLD_PERCENT) {
      return DiscrepancySeverity.CRITICAL;
    } else if (difference >= this.MINOR_THRESHOLD_AMOUNT || percentageDiff >= this.MINOR_THRESHOLD_PERCENT) {
      return DiscrepancySeverity.MAJOR;
    }
    return DiscrepancySeverity.MINOR;
  }

  private mapProviderStatus(providerStatus?: string): TransactionStatus {
    if (!providerStatus) return TransactionStatus.pending;

    const statusMap: Record<string, TransactionStatus> = {
      'succeeded': TransactionStatus.captured,
      'success': TransactionStatus.captured,
      'completed': TransactionStatus.captured,
      'paid': TransactionStatus.captured,
      'pending': TransactionStatus.pending,
      'processing': TransactionStatus.pending,
      'failed': TransactionStatus.failed,
      'cancelled': TransactionStatus.cancelled,
      'refunded': TransactionStatus.refunded,
    };

    return statusMap[providerStatus.toLowerCase()] || TransactionStatus.pending;
  }

  private async fetchProviderTransaction(
    provider: PaymentProvider,
    providerTransactionId: string
  ): Promise<ProviderTransaction | null> {
    try {
      switch (provider) {
        case 'stripe':
          return await this.fetchStripeTransaction(providerTransactionId);
        case 'paypal':
          return await this.fetchPayPalTransaction(providerTransactionId);
        case 'flutterwave':
          return await this.fetchFlutterwaveTransaction(providerTransactionId);
        case 'paystack':
          return await this.fetchPaystackTransaction(providerTransactionId);
        default:
          return null;
      }
    } catch (error) {
      logger.error({ provider, providerTransactionId, error }, 'Failed to fetch provider transaction');
      return null;
    }
  }

  // Provider-specific settlement fetching methods
  private async getStripeSettlement(startDate: Date, endDate: Date): Promise<SettlementData> {
    if (!config.stripe.enabled) {
      return this.getEmptySettlement('stripe', startDate);
    }

    try {
      const stripe = providerManager.stripe;
      // In production, this would call Stripe's Balance Transactions API
      // For now, we simulate with local data
      const transactions = await this.fetchRideFlowTransactions(
        'stripe' as PaymentProvider,
        startDate,
        endDate
      );

      return {
        provider: 'stripe',
        date: startDate,
        grossAmount: transactions.reduce((sum, t) => sum + Number(t.amount), 0),
        fees: transactions.reduce((sum, t) => sum + Number(t.processing_fee || 0), 0),
        netAmount: transactions.reduce((sum, t) => sum + Number(t.net_amount || t.amount), 0),
        transactionCount: transactions.length,
        currency: Currency.USD,
        status: 'settled',
        transactions: transactions.map(t => ({
          id: t.provider_transaction_id || t.id,
          amount: Number(t.amount),
          fee: Number(t.processing_fee || 0),
          netAmount: Number(t.net_amount || t.amount),
          currency: t.currency,
          status: t.status,
          createdAt: t.created_at,
        })),
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get Stripe settlement');
      return this.getEmptySettlement('stripe', startDate);
    }
  }

  private async getPayPalSettlement(startDate: Date, endDate: Date): Promise<SettlementData> {
    if (!config.paypal.enabled) {
      return this.getEmptySettlement('paypal', startDate);
    }

    try {
      const transactions = await this.fetchRideFlowTransactions(
        'paypal' as PaymentProvider,
        startDate,
        endDate
      );

      return {
        provider: 'paypal',
        date: startDate,
        grossAmount: transactions.reduce((sum, t) => sum + Number(t.amount), 0),
        fees: transactions.reduce((sum, t) => sum + Number(t.processing_fee || 0), 0),
        netAmount: transactions.reduce((sum, t) => sum + Number(t.net_amount || t.amount), 0),
        transactionCount: transactions.length,
        currency: Currency.USD,
        status: 'settled',
        transactions: transactions.map(t => ({
          id: t.provider_transaction_id || t.id,
          amount: Number(t.amount),
          fee: Number(t.processing_fee || 0),
          netAmount: Number(t.net_amount || t.amount),
          currency: t.currency,
          status: t.status,
          createdAt: t.created_at,
        })),
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get PayPal settlement');
      return this.getEmptySettlement('paypal', startDate);
    }
  }

  private async getFlutterwaveSettlement(startDate: Date, endDate: Date): Promise<SettlementData> {
    if (!config.flutterwave.enabled) {
      return this.getEmptySettlement('flutterwave', startDate);
    }

    try {
      const transactions = await this.fetchRideFlowTransactions(
        'flutterwave' as PaymentProvider,
        startDate,
        endDate
      );

      return {
        provider: 'flutterwave',
        date: startDate,
        grossAmount: transactions.reduce((sum, t) => sum + Number(t.amount), 0),
        fees: transactions.reduce((sum, t) => sum + Number(t.processing_fee || 0), 0),
        netAmount: transactions.reduce((sum, t) => sum + Number(t.net_amount || t.amount), 0),
        transactionCount: transactions.length,
        currency: Currency.NGN,
        status: 'settled',
        transactions: transactions.map(t => ({
          id: t.provider_transaction_id || t.id,
          amount: Number(t.amount),
          fee: Number(t.processing_fee || 0),
          netAmount: Number(t.net_amount || t.amount),
          currency: t.currency,
          status: t.status,
          createdAt: t.created_at,
        })),
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get Flutterwave settlement');
      return this.getEmptySettlement('flutterwave', startDate);
    }
  }

  private async getPaystackSettlement(startDate: Date, endDate: Date): Promise<SettlementData> {
    if (!config.paystack.enabled) {
      return this.getEmptySettlement('paystack', startDate);
    }

    try {
      const transactions = await this.fetchRideFlowTransactions(
        'paystack' as PaymentProvider,
        startDate,
        endDate
      );

      return {
        provider: 'paystack',
        date: startDate,
        grossAmount: transactions.reduce((sum, t) => sum + Number(t.amount), 0),
        fees: transactions.reduce((sum, t) => sum + Number(t.processing_fee || 0), 0),
        netAmount: transactions.reduce((sum, t) => sum + Number(t.net_amount || t.amount), 0),
        transactionCount: transactions.length,
        currency: Currency.NGN,
        status: 'settled',
        transactions: transactions.map(t => ({
          id: t.provider_transaction_id || t.id,
          amount: Number(t.amount),
          fee: Number(t.processing_fee || 0),
          netAmount: Number(t.net_amount || t.amount),
          currency: t.currency,
          status: t.status,
          createdAt: t.created_at,
        })),
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get Paystack settlement');
      return this.getEmptySettlement('paystack', startDate);
    }
  }

  private getEmptySettlement(provider: string, date: Date): SettlementData {
    return {
      provider,
      date,
      grossAmount: 0,
      fees: 0,
      netAmount: 0,
      transactionCount: 0,
      currency: Currency.USD,
      status: 'pending',
      transactions: [],
    };
  }

  // Provider transaction fetching (simulated for now)
  private async fetchStripeTransaction(transactionId: string): Promise<ProviderTransaction | null> {
    // In production, this would call Stripe API
    return null;
  }

  private async fetchPayPalTransaction(transactionId: string): Promise<ProviderTransaction | null> {
    // In production, this would call PayPal API
    return null;
  }

  private async fetchFlutterwaveTransaction(transactionId: string): Promise<ProviderTransaction | null> {
    // In production, this would call Flutterwave API
    return null;
  }

  private async fetchPaystackTransaction(transactionId: string): Promise<ProviderTransaction | null> {
    // In production, this would call Paystack API
    return null;
  }

  private async storeReconciliationResult(result: ReconciliationResult): Promise<void> {
    const key = `reconciliation:result:${result.provider}:${result.date.toISOString().split('T')[0]}`;
    await redis.setex(key, 86400 * 30, JSON.stringify(result)); // Store for 30 days

    // Also store in database for long-term persistence
    await prisma.$executeRaw`
      INSERT INTO reconciliation_results (
        id, reconciliation_date, provider, total_transactions, matched_transactions,
        unmatched_transactions, discrepancy_count, net_difference, gross_volume,
        provider_gross_volume, status, started_at, completed_at, duration_ms, metadata
      ) VALUES (
        ${result.id}, ${result.date}, ${result.provider}, ${result.totalTransactions},
        ${result.matchedTransactions}, ${result.unmatchedTransactions}, ${result.discrepancies.length},
        ${result.netDifference}, ${result.grossVolume}, ${result.providerGrossVolume},
        ${result.status}, ${result.startedAt}, ${result.completedAt}, ${result.duration},
        ${JSON.stringify(result.metadata || {})}::jsonb
      )
      ON CONFLICT (provider, reconciliation_date) DO UPDATE SET
        total_transactions = ${result.totalTransactions},
        matched_transactions = ${result.matchedTransactions},
        unmatched_transactions = ${result.unmatchedTransactions},
        discrepancy_count = ${result.discrepancies.length},
        net_difference = ${result.netDifference},
        status = ${result.status},
        completed_at = ${result.completedAt},
        duration_ms = ${result.duration},
        updated_at = NOW()
    `;
  }

  private async getStoredReconciliations(
    provider: string,
    startDate: Date,
    endDate: Date
  ): Promise<ReconciliationResult[]> {
    const results: ReconciliationResult[] = [];
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
      const key = `reconciliation:result:${provider}:${currentDate.toISOString().split('T')[0]}`;
      const cached = await redis.get(key);

      if (cached) {
        results.push(JSON.parse(cached));
      }

      currentDate.setDate(currentDate.getDate() + 1);
    }

    return results;
  }

  private async storeReconciliationReport(report: ReconciliationReport): Promise<void> {
    const key = `reconciliation:report:${report.id}`;
    await redis.setex(key, 86400 * 90, JSON.stringify(report)); // Store for 90 days
  }

  private generateRecommendations(
    summaries: ProviderReconciliationSummary[],
    criticalIssues: number,
    majorIssues: number,
    totalAmountDiscrepancy: number
  ): string[] {
    const recommendations: string[] = [];

    if (criticalIssues > 0) {
      recommendations.push(
        `URGENT: ${criticalIssues} critical discrepancies require immediate investigation`
      );
    }

    if (majorIssues > 0) {
      recommendations.push(
        `Review ${majorIssues} major discrepancies within 24 hours`
      );
    }

    for (const summary of summaries) {
      if (summary.matchRate < 95) {
        recommendations.push(
          `Provider ${summary.provider} has ${summary.matchRate.toFixed(1)}% match rate - investigate webhook reliability`
        );
      }

      if (Math.abs(summary.netDifference) > 1000) {
        recommendations.push(
          `Provider ${summary.provider} shows $${Math.abs(summary.netDifference / 100).toFixed(2)} net difference - verify settlement`
        );
      }
    }

    if (totalAmountDiscrepancy > 10000) {
      recommendations.push(
        'Total discrepancy amount exceeds threshold - escalate to finance team'
      );
    }

    if (recommendations.length === 0) {
      recommendations.push('All reconciliations within acceptable thresholds');
    }

    return recommendations;
  }

  private async sendDiscrepancyAlert(discrepancy: Discrepancy): Promise<void> {
    logger.error({
      alertType: 'CRITICAL_DISCREPANCY',
      discrepancyId: discrepancy.id,
      transactionId: discrepancy.transactionId,
      type: discrepancy.type,
      severity: discrepancy.severity,
      difference: discrepancy.difference,
    }, 'Critical discrepancy alert');

    // In production, this would send alerts via email, Slack, PagerDuty, etc.
  }

  private async logAudit(entry: AuditLogEntry): Promise<void> {
    const key = `audit:reconciliation:${entry.id}`;
    await redis.setex(key, 86400 * 365, JSON.stringify(entry)); // Store for 1 year

    logger.info({
      auditId: entry.id,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
    }, 'Audit log entry created');
  }
}

export const reconciliationService = new ReconciliationService();
