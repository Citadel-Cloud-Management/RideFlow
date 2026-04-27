import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { MetricsService } from '../services/metricsService';
import { FeatureFlagService } from '../services/featureFlagService';
import { AuditService } from '../services/auditService';
import { config } from '../config';
import Redis from 'ioredis';
import pino from 'pino';

// --- Validation helper ---

function validate(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      res.status(400).json({
        success: false,
        data: null,
        error: { code: 'VALIDATION_FAILED', message: 'Invalid input', details },
      });
      return;
    }
    req.body = result.data;
    next();
  };
}

// --- Schemas ---

const setFlagSchema = z.object({
  enabled: z.boolean(),
});

const setTenantFlagSchema = z.object({
  enabled: z.boolean(),
});

const auditQuerySchema = z.object({
  actor: z.string().optional(),
  action: z.string().optional(),
  resource: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const impersonateSchema = z.object({
  reason: z.string().min(5, 'Impersonation reason must be at least 5 characters'),
});

// --- Route factory ---

export function createRoutes(
  redis: Redis,
  logger: pino.Logger
): Router {
  const router = Router();

  // Auth is handled by superAdminGuard middleware in index.ts (req.user is set there)

  const metricsService = new MetricsService(redis, logger);
  const featureFlagService = new FeatureFlagService(redis, logger);
  const auditService = new AuditService(redis, logger);

  // --- Metrics routes ---

  router.get('/metrics/overview', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await metricsService.getPlatformOverview();
      res.json({ success: true, data: overview, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.get('/metrics/mrr', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const mrr = await metricsService.getMrrMetrics();
      res.json({ success: true, data: mrr, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.get('/metrics/churn', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : '30d';
      const churn = await metricsService.getChurnMetrics(period);
      res.json({ success: true, data: churn, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.get('/metrics/revenue-by-plan', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const revenue = await metricsService.getRevenueByPlan();
      res.json({ success: true, data: revenue, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.get('/metrics/conversion-funnel', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const funnel = await metricsService.getTrialConversionFunnel();
      res.json({ success: true, data: funnel, error: null });
    } catch (error) {
      next(error);
    }
  });

  // --- Tenant health ---

  router.get('/tenants/health', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const health = await metricsService.getTenantHealthScores();
      res.json({ success: true, data: health, error: null });
    } catch (error) {
      next(error);
    }
  });

  // --- Feature flags ---

  router.get('/flags', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const flags = await featureFlagService.getFlags();
      res.json({ success: true, data: flags, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.put('/flags/:flag', validate(setFlagSchema), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { flag } = req.params;
      const { enabled } = req.body as z.infer<typeof setFlagSchema>;

      await featureFlagService.setFlag({ flag, enabled });
      await auditService.logAction({
        actor: req.user?.id ?? 'unknown',
        action: 'feature_flag.update',
        resource: `flag:${flag}`,
        details: { flag, enabled },
        ipAddress: req.ip ?? 'unknown',
      });

      res.json({ success: true, data: { flag, enabled }, error: null });
    } catch (error) {
      next(error);
    }
  });

  router.put('/flags/:flag/tenants/:tenantId', validate(setTenantFlagSchema), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { flag, tenantId } = req.params;
      const { enabled } = req.body as z.infer<typeof setTenantFlagSchema>;

      await featureFlagService.setFlagForTenant({ tenantId, flag, enabled });
      await auditService.logAction({
        actor: req.user?.id ?? 'unknown',
        action: 'feature_flag.tenant_update',
        resource: `flag:${flag}:tenant:${tenantId}`,
        details: { tenantId, flag, enabled },
        ipAddress: req.ip ?? 'unknown',
      });

      res.json({ success: true, data: { tenantId, flag, enabled }, error: null });
    } catch (error) {
      next(error);
    }
  });

  // --- Audit log ---

  router.get('/audit', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = auditQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          data: null,
          error: { code: 'VALIDATION_FAILED', message: 'Invalid query params', details: parsed.error.flatten() },
        });
        return;
      }

      const result = await auditService.getAuditLog(parsed.data);
      res.json({
        success: true,
        data: result.entries,
        error: null,
        meta: { total: result.total, page: result.page, limit: result.limit },
      });
    } catch (error) {
      next(error);
    }
  });

  // --- Impersonation ---

  router.post('/tenants/:tenantId/impersonate', validate(impersonateSchema), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId } = req.params;
      const { reason } = req.body as z.infer<typeof impersonateSchema>;
      const actorId = req.user?.id;
      if (!actorId) {
        res.status(401).json({
          success: false, data: null,
          error: { code: 'UNAUTHORIZED', message: 'Authenticated user required for impersonation' },
        });
        return;
      }

      // Generate short-lived impersonation token
      const impersonationToken = jwt.sign(
        {
          sub: actorId,
          tenantId,
          role: 'TENANT_ADMIN',
          impersonatedBy: actorId,
          type: 'impersonation',
        },
        config.jwt.impersonationSecret,
        { expiresIn: config.jwt.impersonationExpiresIn }
      );

      // Audit log this sensitive action
      await auditService.logAction({
        actor: actorId,
        action: 'tenant.impersonate',
        resource: `tenant:${tenantId}`,
        details: { tenantId, reason },
        ipAddress: req.ip ?? 'unknown',
      });

      logger.warn(
        { actor: actorId, tenantId, reason },
        'Tenant impersonation token generated'
      );

      res.json({
        success: true,
        data: {
          token: impersonationToken,
          tenantId,
          expiresIn: config.jwt.impersonationExpiresIn,
        },
        error: null,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
