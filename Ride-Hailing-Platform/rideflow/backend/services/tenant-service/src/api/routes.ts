import { Router, Request, Response, NextFunction } from 'express';
import { TenantService } from '../services/tenant-service';
import { PrismaClient } from '@prisma/client';
import {
  createTenantSchema,
  updateTenantSchema,
  createApiKeySchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
} from '../validators/tenant-schemas';

const prisma = new PrismaClient();
const tenantService = new TenantService(prisma);

const router = Router();

function validate(schema: import('zod').ZodSchema) {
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

// --- Tenant CRUD ---

router.post(
  '/tenants',
  validate(createTenantSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const tenant = await tenantService.createTenant({ ...req.body, ownerId: userId });
      res.status(201).json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/tenants',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, status, plan } = req.query;
      const result = await tenantService.listTenants({
        page: page ? parseInt(page as string, 10) : undefined,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        status: status as any,
        plan: plan as any,
      });
      res.json({
        success: true,
        data: result.tenants,
        error: null,
        meta: {
          total: result.total,
          page: page ? parseInt(page as string, 10) : 1,
          limit: limit ? parseInt(limit as string, 10) : 20,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/tenants/:tenantId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenant = await tenantService.getTenantById(req.params.tenantId);
      res.json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  '/tenants/:tenantId',
  validate(updateTenantSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenant = await tenantService.updateTenant(req.params.tenantId, req.body);
      res.json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- Tenant Lifecycle ---

router.post(
  '/tenants/:tenantId/activate',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenant = await tenantService.activateTenant(req.params.tenantId);
      res.json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/tenants/:tenantId/suspend',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenant = await tenantService.suspendTenant(req.params.tenantId, req.body.reason);
      res.json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/tenants/:tenantId/cancel',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenant = await tenantService.cancelTenant(req.params.tenantId);
      res.json({ success: true, data: tenant, error: null });
    } catch (error) {
      next(error);
    }
  }
);

// --- API Keys ---

router.post(
  '/tenants/:tenantId/api-keys',
  validate(createApiKeySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const apiKey = await tenantService.createApiKey(req.params.tenantId, req.body);
      res.status(201).json({ success: true, data: apiKey, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/tenants/:tenantId/api-keys',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const keys = await tenantService.listApiKeys(req.params.tenantId);
      res.json({ success: true, data: keys, error: null });
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  '/tenants/:tenantId/api-keys/:keyId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await tenantService.revokeApiKey(req.params.tenantId, req.params.keyId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// --- Usage ---

router.get(
  '/tenants/:tenantId/usage',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const usage = await tenantService.getUsageMetrics(req.params.tenantId);
      res.json({ success: true, data: usage, error: null });
    } catch (error) {
      next(error);
    }
  }
);

export const tenantRoutes = router;
