import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { auditService, CreateAuditLogInput } from '../services/auditService';
import { retentionEnforcementService } from '../services/retentionEnforcementService';
import { authMiddleware, internalAuthMiddleware, requireAdmin } from '../middleware/auth';
import { logger } from '../config/logger';
import { ActionCategory, AuditStatus } from '@prisma/client';

const router = Router();

// ===========================================
// VALIDATION SCHEMAS
// ===========================================

const createLogSchema = z.object({
  actorId: z.string().uuid().optional(),
  actorType: z.enum(['user', 'admin', 'system', 'service', 'anonymous']).optional(),
  actorEmail: z.string().email().optional(),
  actorIp: z.string().optional(),
  actorUserAgent: z.string().optional(),
  action: z.string().min(1).max(255),
  actionCategory: z.enum([
    'authentication',
    'authorization',
    'data_access',
    'data_mutation',
    'financial',
    'security',
    'system',
    'operational',
  ]),
  resourceType: z.string().min(1).max(100),
  resourceId: z.string().uuid().optional(),
  tenantId: z.string().uuid().optional(),
  requestId: z.string().optional(),
  sessionId: z.string().uuid().optional(),
  oldValues: z.record(z.any()).optional(),
  newValues: z.record(z.any()).optional(),
  metadata: z.record(z.any()).optional(),
  status: z.enum(['success', 'failure', 'denied']).optional(),
  errorMessage: z.string().optional(),
});

const queryLogsSchema = z.object({
  actorId: z.string().uuid().optional(),
  action: z.string().optional(),
  actionCategory: z.enum([
    'authentication',
    'authorization',
    'data_access',
    'data_mutation',
    'financial',
    'security',
    'system',
    'operational',
  ]).optional(),
  resourceType: z.string().optional(),
  resourceId: z.string().uuid().optional(),
  tenantId: z.string().uuid().optional(),
  requestId: z.string().optional(),
  status: z.enum(['success', 'failure', 'denied']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

const updateRetentionSchema = z.object({
  securityDays: z.number().int().min(30).max(3650).optional(),
  financialDays: z.number().int().min(365).max(3650).optional(),
  operationalDays: z.number().int().min(30).max(3650).optional(),
  systemDays: z.number().int().min(7).max(365).optional(),
});

// Validation middleware
const validate = (schema: z.ZodSchema, target: 'body' | 'query' = 'body') =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = target === 'body' ? req.body : req.query;
      const result = schema.parse(data);
      if (target === 'body') {
        req.body = result;
      } else {
        (req as any).validatedQuery = result;
      }
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.errors,
          requestId: req.requestId,
        });
      }
      next(error);
    }
  };

// ===========================================
// INTERNAL API (Service-to-Service)
// ===========================================

/**
 * POST /api/v1/audit/logs
 * Create a new audit log entry (internal service use)
 */
router.post(
  '/logs',
  internalAuthMiddleware,
  validate(createLogSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logId = await auditService.createLog(req.body as CreateAuditLogInput);
      res.status(201).json({
        success: true,
        data: { id: logId },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/audit/logs/batch
 * Create multiple audit log entries (internal service use)
 */
router.post(
  '/logs/batch',
  internalAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = z.array(createLogSchema).parse(req.body);
      const count = await auditService.createLogs(logs as CreateAuditLogInput[]);
      res.status(201).json({
        success: true,
        data: { count },
        requestId: req.requestId,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: 'Validation error',
          details: error.errors,
          requestId: req.requestId,
        });
      }
      next(error);
    }
  }
);

// ===========================================
// ADMIN API (Requires Authentication)
// ===========================================

/**
 * GET /api/v1/audit/logs
 * Query audit logs with filters
 */
router.get(
  '/logs',
  authMiddleware,
  requireAdmin,
  validate(queryLogsSchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = (req as any).validatedQuery;

      // Enforce tenant isolation if user has a tenant
      if (req.user?.tenantId) {
        query.tenantId = req.user.tenantId;
      }

      // Parse dates
      if (query.startDate) query.startDate = new Date(query.startDate);
      if (query.endDate) query.endDate = new Date(query.endDate);

      const result = await auditService.queryLogs(query);

      res.json({
        success: true,
        data: result.logs,
        pagination: result.pagination,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit/logs/:id
 * Get a single audit log by ID
 */
router.get(
  '/logs/:id',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const log = await auditService.getLog(req.params.id, req.user?.tenantId);

      if (!log) {
        return res.status(404).json({
          success: false,
          error: 'Audit log not found',
          requestId: req.requestId,
        });
      }

      res.json({
        success: true,
        data: log,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit/stats
 * Get audit log statistics
 */
router.get(
  '/stats',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { startDate, endDate } = req.query;

      const stats = await auditService.getStats(
        req.user?.tenantId,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );

      res.json({
        success: true,
        data: stats,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/audit/export
 * Export audit logs to JSON
 */
router.post(
  '/export',
  authMiddleware,
  requireAdmin,
  validate(queryLogsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = req.body;

      // Enforce tenant isolation
      if (req.user?.tenantId) {
        query.tenantId = req.user.tenantId;
      }

      // Parse dates
      if (query.startDate) query.startDate = new Date(query.startDate);
      if (query.endDate) query.endDate = new Date(query.endDate);

      const logs = await auditService.exportLogs(query);

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=audit-logs-${new Date().toISOString()}.json`
      );

      res.json({
        success: true,
        data: logs,
        exportedAt: new Date().toISOString(),
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit/retention
 * Get retention policy
 */
router.get(
  '/retention',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const policy = await auditService.getRetentionPolicy(req.user?.tenantId);

      res.json({
        success: true,
        data: policy,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/v1/audit/retention
 * Update retention policy
 */
router.put(
  '/retention',
  authMiddleware,
  requireAdmin,
  validate(updateRetentionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const policy = await auditService.updateRetentionPolicy(
        req.user?.tenantId || null,
        req.body
      );

      // Log the retention policy change
      await auditService.createLog({
        actorId: req.user?.id,
        actorType: 'admin',
        actorEmail: req.user?.email,
        action: 'audit.retention_policy.updated',
        actionCategory: ActionCategory.system,
        resourceType: 'audit_retention_policy',
        tenantId: req.user?.tenantId,
        requestId: req.requestId,
        newValues: policy,
        status: AuditStatus.success,
      });

      res.json({
        success: true,
        data: policy,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/audit/retention/enforce
 * Manually trigger retention policy enforcement
 */
router.post(
  '/retention/enforce',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Log the manual enforcement request
      await auditService.createLog({
        actorId: req.user?.id,
        actorType: 'admin',
        actorEmail: req.user?.email,
        action: 'audit.retention.manual_enforcement_triggered',
        actionCategory: ActionCategory.system,
        resourceType: 'audit_logs',
        tenantId: req.user?.tenantId,
        requestId: req.requestId,
        status: AuditStatus.success,
      });

      const stats = await retentionEnforcementService.enforceRetentionPolicies(
        req.user?.tenantId
      );

      res.json({
        success: true,
        data: stats,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit/compliance
 * Get compliance report for retention policies
 */
router.get(
  '/compliance',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const report = await retentionEnforcementService.generateComplianceReport(
        req.user?.tenantId
      );

      res.json({
        success: true,
        data: report,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit/immutability/verify
 * Verify that immutability triggers are properly configured
 */
router.get(
  '/immutability/verify',
  authMiddleware,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const verification = await retentionEnforcementService.verifyImmutabilityTriggers();

      res.json({
        success: true,
        data: {
          immutabilityEnforced: verification.triggersActive,
          triggers: {
            preventUpdate: verification.updateTrigger,
            preventDelete: verification.deleteTrigger,
          },
          status: verification.triggersActive ? 'COMPLIANT' : 'NON_COMPLIANT',
          message: verification.triggersActive
            ? 'Audit log immutability is properly enforced at database level'
            : 'WARNING: Immutability triggers are not properly configured',
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Error handler
router.use((err: any, req: Request, res: Response, next: NextFunction) => {
  logger.error({ error: err.message, path: req.path }, 'Audit API error');

  res.status(500).json({
    success: false,
    error: 'Internal server error',
    requestId: req.requestId,
  });
});

export { router as auditRoutes };
