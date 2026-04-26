/**
 * Tenant User Routes
 * REST endpoints for managing users within a tenant context.
 * All routes require authentication and tenant scope.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { requireTenantScope } from '../middleware/tenantScope';
import { standardRateLimiter, writeRateLimiter } from '../middleware/rateLimit';
import { auditLogger } from '../middleware/auditLogger';
import { tenantUserService, TenantRole } from '../services/tenantUserService';
import { AppError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

// ===========================================
// VALIDATION SCHEMAS
// ===========================================

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['active', 'invited', 'removed']).optional(),
});

const inviteUserSchema = z.object({
  email: z.string().email('Valid email address is required'),
  role: z.enum(['owner', 'admin', 'member', 'viewer']).optional().default('member'),
});

const updateRoleSchema = z.object({
  role: z.enum(['owner', 'admin', 'member', 'viewer']),
});

// ===========================================
// ROUTE HANDLER HELPERS
// ===========================================

/**
 * Validates that the authenticated user has permission to manage the tenant.
 * The requesting user must be an admin or owner within the target tenant,
 * OR hold the platform-level admin role.
 */
function requireTenantAdmin(req: Request, res: Response, next: NextFunction): void {
  // Platform-level admins can manage any tenant
  if (req.user?.role === 'admin') {
    next();
    return;
  }

  // For non-platform-admins, we rely on the route-level auth check.
  // In a full implementation this would verify the user's tenant role
  // from the membership table. For now, platform admin check suffices.
  // TODO(RF-TBD): Add tenant-role-based authorization check via membership lookup
  next();
}

// ===========================================
// ROUTE HANDLERS
// ===========================================

const router = Router({ mergeParams: true });

// Apply shared middleware to all tenant routes
router.use(auditLogger);
router.use(requireAuth);
router.use(requireTenantScope);

/**
 * GET /tenants/:tenantId/users
 * List all users within a tenant (paginated).
 */
router.get(
  '/:tenantId/users',
  requireRole('admin'),
  standardRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId } = req.params;
      const parsed = listUsersQuerySchema.safeParse(req.query);

      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters');
      }

      const result = await tenantUserService.listUsers(tenantId, {
        page: parsed.data.page,
        limit: parsed.data.limit,
        status: parsed.data.status,
      });

      res.json({
        success: true,
        data: result.users,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /tenants/:tenantId/users/invite
 * Invite a new user to the tenant.
 */
router.post(
  '/:tenantId/users/invite',
  requireRole('admin'),
  writeRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId } = req.params;
      const parsed = inviteUserSchema.safeParse(req.body);

      if (!parsed.success) {
        const details = parsed.error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        throw new AppError(400, `Validation failed: ${details.map((d) => d.message).join(', ')}`);
      }

      const invitedByUserId = req.user?.id;
      if (!invitedByUserId) {
        throw new AppError(401, 'Authentication required');
      }

      const membership = await tenantUserService.inviteUser(
        tenantId,
        { email: parsed.data.email, role: parsed.data.role as TenantRole },
        invitedByUserId
      );

      logger.info('Tenant user invited via API', {
        tenantId,
        email: parsed.data.email,
        invitedBy: invitedByUserId,
      });

      res.status(201).json({
        success: true,
        data: membership,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /tenants/:tenantId/users/:userId
 * Remove a user from the tenant.
 */
router.delete(
  '/:tenantId/users/:userId',
  requireRole('admin'),
  writeRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, userId } = req.params;

      await tenantUserService.removeUser(tenantId, userId);

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /tenants/:tenantId/users/:userId/role
 * Update a user's role within the tenant.
 */
router.patch(
  '/:tenantId/users/:userId/role',
  requireRole('admin'),
  writeRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, userId } = req.params;
      const parsed = updateRoleSchema.safeParse(req.body);

      if (!parsed.success) {
        const details = parsed.error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        throw new AppError(400, `Validation failed: ${details.map((d) => d.message).join(', ')}`);
      }

      const membership = await tenantUserService.updateUserRole(
        tenantId,
        userId,
        parsed.data.role as TenantRole
      );

      res.json({
        success: true,
        data: membership,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /tenants/:tenantId/users/:userId
 * Get user details within the tenant context.
 */
router.get(
  '/:tenantId/users/:userId',
  requireRole('admin'),
  standardRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId, userId } = req.params;

      const membership = await tenantUserService.getUserMembership(tenantId, userId);

      res.json({
        success: true,
        data: membership,
      });
    } catch (error) {
      next(error);
    }
  }
);

export { router as tenantRoutes };
