/**
 * Reconciliation API Routes
 *
 * Provides endpoints for manual reconciliation triggers, viewing reports,
 * managing discrepancies, and monitoring reconciliation job status.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  reconciliationService,
  DiscrepancySeverity,
  ReconciliationStatus,
} from '../services/reconciliationService';
import {
  reconciliationJob,
  runManualReconciliation,
  getReconciliationJobStatus,
} from '../jobs/reconciliationJob';
import { logger } from '../config/logger';
import {
  authMiddleware,
  requireAdmin,
  internalApiMiddleware,
} from '../middleware/auth';

const router = Router();

// ===========================================
// VALIDATION SCHEMAS
// ===========================================

const dateParamSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
});

const dateRangeSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
});

const manualReconciliationSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
  providers: z.array(z.string()).optional(),
});

const resolveDiscrepancySchema = z.object({
  resolution: z.string().min(10, 'Resolution must be at least 10 characters'),
});

const jobConfigSchema = z.object({
  enabled: z.boolean().optional(),
  cronSchedule: z.string().optional(),
  retryAttempts: z.number().int().min(1).max(10).optional(),
  reconcileDelayDays: z.number().int().min(1).max(7).optional(),
  alertOnFailure: z.boolean().optional(),
});

// ===========================================
// MIDDLEWARE
// ===========================================

const validate =
  (schema: z.ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = { ...req.body, ...req.query, ...req.params };
      schema.parse(data);
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.errors,
        });
      }
      next(error);
    }
  };

// ===========================================
// RECONCILIATION EXECUTION ENDPOINTS
// ===========================================

/**
 * POST /reconciliation/daily/:provider
 * Trigger daily reconciliation for a specific provider
 */
router.post(
  '/daily/:provider',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider } = req.params;
      const { date } = req.query;

      const reconciliationDate = date
        ? new Date(date as string)
        : new Date(Date.now() - 86400000); // Yesterday

      logger.info({
        provider,
        date: reconciliationDate.toISOString(),
        triggeredBy: req.user?.id,
      }, 'Manual daily reconciliation triggered');

      const result = await reconciliationService.reconcileDaily(reconciliationDate, provider);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /reconciliation/transaction/:transactionId
 * Reconcile a single transaction
 */
router.post(
  '/transaction/:transactionId',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { transactionId } = req.params;

      logger.info({
        transactionId,
        triggeredBy: req.user?.id,
      }, 'Single transaction reconciliation triggered');

      const result = await reconciliationService.reconcileTransaction(transactionId);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /reconciliation/run
 * Run manual reconciliation job
 */
router.post(
  '/run',
  authMiddleware,
  requireAdmin,
  validate(manualReconciliationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, providers } = req.body;
      const reconciliationDate = date ? new Date(date) : undefined;

      logger.info({
        date: reconciliationDate?.toISOString(),
        providers,
        triggeredBy: req.user?.id,
      }, 'Manual reconciliation job triggered');

      const execution = await runManualReconciliation(reconciliationDate, providers);

      res.json({
        success: true,
        data: execution,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// SETTLEMENT ENDPOINTS
// ===========================================

/**
 * GET /reconciliation/settlement/:provider/:date
 * Get settlement data for a provider on a specific date
 */
router.get(
  '/settlement/:provider/:date',
  authMiddleware,
  requireAdmin,
  validate(dateParamSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider, date } = req.params;
      const settlementDate = new Date(date);

      const settlement = await reconciliationService.getProviderSettlement(provider, settlementDate);

      res.json({
        success: true,
        data: settlement,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /reconciliation/settlement/:provider/:date/verify
 * Verify settlement for a provider on a specific date
 */
router.get(
  '/settlement/:provider/:date/verify',
  authMiddleware,
  requireAdmin,
  validate(dateParamSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider, date } = req.params;
      const settlementDate = new Date(date);

      const verification = await reconciliationService.verifySettlement(provider, settlementDate);

      res.json({
        success: true,
        data: verification,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// REPORT ENDPOINTS
// ===========================================

/**
 * GET /reconciliation/report
 * Generate reconciliation report for a date range
 */
router.get(
  '/report',
  authMiddleware,
  requireAdmin,
  validate(dateRangeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { startDate, endDate } = req.query;

      const report = await reconciliationService.generateReconciliationReport(
        new Date(startDate as string),
        new Date(endDate as string)
      );

      res.json({
        success: true,
        data: report,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /reconciliation/revenue-report/:period
 * Populate revenue report for a specific period
 */
router.post(
  '/revenue-report/:period',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const period = req.params.period as 'daily' | 'weekly' | 'monthly';

      if (!['daily', 'weekly', 'monthly'].includes(period)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid period. Must be daily, weekly, or monthly.',
        });
      }

      await reconciliationService.populateRevenueReport(period);

      res.json({
        success: true,
        message: `Revenue report for ${period} period populated successfully`,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// DISCREPANCY ENDPOINTS
// ===========================================

/**
 * GET /reconciliation/discrepancies
 * Get open discrepancies with optional filters
 */
router.get(
  '/discrepancies',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider, severity } = req.query;

      const discrepancies = await reconciliationService.getOpenDiscrepancies(
        provider as string | undefined,
        severity as DiscrepancySeverity | undefined
      );

      res.json({
        success: true,
        data: discrepancies,
        count: discrepancies.length,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /reconciliation/discrepancies/:discrepancyId/resolve
 * Resolve a discrepancy
 */
router.post(
  '/discrepancies/:discrepancyId/resolve',
  authMiddleware,
  requireAdmin,
  validate(resolveDiscrepancySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { discrepancyId } = req.params;
      const { resolution } = req.body;
      const resolvedBy = req.user!.id;

      await reconciliationService.resolveDiscrepancy(discrepancyId, resolution, resolvedBy);

      res.json({
        success: true,
        message: 'Discrepancy resolved successfully',
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /reconciliation/discrepancies/:discrepancyId/flag
 * Flag a discrepancy for review
 */
router.post(
  '/discrepancies/:discrepancyId/flag',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { discrepancyId } = req.params;

      // Fetch the discrepancy and flag it
      const discrepancies = await reconciliationService.getOpenDiscrepancies();
      const discrepancy = discrepancies.find(d => d.id === discrepancyId);

      if (!discrepancy) {
        return res.status(404).json({
          success: false,
          error: 'Discrepancy not found',
        });
      }

      await reconciliationService.flagDiscrepancy(discrepancy);

      res.json({
        success: true,
        message: 'Discrepancy flagged for review',
      });
    } catch (error) {
      next(error);
    }
  }
);

// ===========================================
// JOB STATUS AND CONFIGURATION ENDPOINTS
// ===========================================

/**
 * GET /reconciliation/job/status
 * Get reconciliation job status
 */
router.get(
  '/job/status',
  authMiddleware,
  requireAdmin,
  (req: Request, res: Response) => {
    const status = getReconciliationJobStatus();

    res.json({
      success: true,
      data: status,
    });
  }
);

/**
 * POST /reconciliation/job/start
 * Start the reconciliation job
 */
router.post(
  '/job/start',
  authMiddleware,
  requireAdmin,
  (req: Request, res: Response) => {
    reconciliationJob.start();

    logger.info({
      triggeredBy: req.user?.id,
    }, 'Reconciliation job started manually');

    res.json({
      success: true,
      message: 'Reconciliation job started',
    });
  }
);

/**
 * POST /reconciliation/job/stop
 * Stop the reconciliation job
 */
router.post(
  '/job/stop',
  authMiddleware,
  requireAdmin,
  (req: Request, res: Response) => {
    reconciliationJob.stop();

    logger.info({
      triggeredBy: req.user?.id,
    }, 'Reconciliation job stopped manually');

    res.json({
      success: true,
      message: 'Reconciliation job stopped',
    });
  }
);

/**
 * PATCH /reconciliation/job/config
 * Update job configuration
 */
router.patch(
  '/job/config',
  authMiddleware,
  requireAdmin,
  validate(jobConfigSchema),
  (req: Request, res: Response) => {
    reconciliationJob.updateConfig(req.body);

    logger.info({
      triggeredBy: req.user?.id,
      config: req.body,
    }, 'Reconciliation job configuration updated');

    res.json({
      success: true,
      message: 'Job configuration updated',
      data: getReconciliationJobStatus().config,
    });
  }
);

// ===========================================
// INTERNAL SERVICE ENDPOINTS
// ===========================================

/**
 * POST /reconciliation/internal/daily
 * Internal endpoint for automated daily reconciliation
 */
router.post(
  '/internal/daily',
  internalApiMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, provider } = req.body;
      const reconciliationDate = date ? new Date(date) : new Date(Date.now() - 86400000);

      const result = await reconciliationService.reconcileDaily(reconciliationDate, provider);

      res.json({
        success: true,
        data: {
          id: result.id,
          status: result.status,
          matchedTransactions: result.matchedTransactions,
          discrepancyCount: result.discrepancies.length,
          netDifference: result.netDifference,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /reconciliation/internal/status
 * Internal endpoint for health checks
 */
router.get(
  '/internal/status',
  internalApiMiddleware,
  (req: Request, res: Response) => {
    const status = getReconciliationJobStatus();

    res.json({
      success: true,
      data: {
        isRunning: status.isRunning,
        jobEnabled: status.config.enabled,
        nextRun: status.nextRun,
      },
    });
  }
);

// ===========================================
// ERROR HANDLER
// ===========================================

router.use((error: any, req: Request, res: Response, next: NextFunction) => {
  logger.error({
    error: error.message,
    path: req.path,
    method: req.method,
    userId: req.user?.id,
  }, 'Reconciliation API error');

  res.status(error.status || 500).json({
    success: false,
    error: error.message || 'Internal server error',
  });
});

export { router as reconciliationRoutes };
