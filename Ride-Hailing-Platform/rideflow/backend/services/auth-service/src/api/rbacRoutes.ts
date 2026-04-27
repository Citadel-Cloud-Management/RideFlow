/**
 * RBAC Routes
 * Manage roles and permissions within tenants
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { rbacService, RbacRole } from '../services/rbacService';
import { authenticate } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { logger } from '../config/logger';

const router = Router();

// --- Validation Schemas ---

const assignRoleSchema = z.object({
  userId: z.string().uuid('Valid user ID required'),
  tenantId: z.string().uuid('Valid tenant ID required'),
  role: z.nativeEnum(RbacRole, { errorMap: () => ({ message: 'Invalid role' }) }),
});

const revokeRoleSchema = z.object({
  userId: z.string().uuid('Valid user ID required'),
  tenantId: z.string().uuid('Valid tenant ID required'),
  role: z.nativeEnum(RbacRole, { errorMap: () => ({ message: 'Invalid role' }) }),
});

const userPermissionsParamsSchema = z.object({
  userId: z.string().uuid('Valid user ID required'),
});

const userPermissionsQuerySchema = z.object({
  tenantId: z.string().uuid('Valid tenant ID required'),
});

// --- Routes ---

/**
 * GET /rbac/roles
 * List all available roles and their descriptions.
 */
router.get(
  '/roles',
  authenticate,
  (_req: Request, res: Response) => {
    const roles = rbacService.listRoles();

    res.json({
      success: true,
      data: roles,
    });
  }
);

/**
 * GET /rbac/permissions
 * List all defined permissions in the system.
 */
router.get(
  '/permissions',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const permissions = await rbacService.listPermissions();

      res.json({
        success: true,
        data: permissions,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /rbac/assign
 * Assign a role to a user within a tenant.
 * Requires ADMIN or SUPER_ADMIN role in the target tenant.
 */
router.post(
  '/assign',
  authenticate,
  validateRequest(assignRoleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, tenantId, role } = req.body;
      const assignedBy = req.user!.userId;

      // Verify the requester has admin privileges in the target tenant
      await rbacService.requireAdminRole(assignedBy, tenantId);

      // Prevent non-SUPER_ADMINs from assigning SUPER_ADMIN
      if (role === RbacRole.SUPER_ADMIN) {
        const requesterRole = await rbacService.getUserRole(assignedBy, tenantId);
        if (requesterRole !== RbacRole.SUPER_ADMIN) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'AUTHORIZATION_ERROR',
              message: 'Only SUPER_ADMIN can assign the SUPER_ADMIN role',
            },
          });
        }
      }

      const assignment = await rbacService.assignRole(userId, tenantId, role, assignedBy);

      logger.info('Role assigned via API', { userId, tenantId, role, assignedBy });

      res.status(201).json({
        success: true,
        data: assignment,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /rbac/revoke
 * Revoke a role from a user within a tenant.
 * Requires ADMIN or SUPER_ADMIN role in the target tenant.
 */
router.delete(
  '/revoke',
  authenticate,
  validateRequest(revokeRoleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, tenantId, role } = req.body;
      const revokedBy = req.user!.userId;

      // Verify the requester has admin privileges in the target tenant
      await rbacService.requireAdminRole(revokedBy, tenantId);

      // Prevent revoking own ADMIN role
      if (userId === revokedBy && (role === RbacRole.ADMIN || role === RbacRole.SUPER_ADMIN)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Cannot revoke your own admin role',
          },
        });
      }

      await rbacService.revokeRole(userId, tenantId, role);

      logger.info('Role revoked via API', { userId, tenantId, role, revokedBy });

      res.json({
        success: true,
        data: { message: `Role ${role} revoked from user ${userId}` },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /rbac/users/:userId/permissions
 * Get effective permissions for a user within a tenant.
 * Requires the requesting user to be the target user or an admin.
 */
router.get(
  '/users/:userId/permissions',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const paramsResult = userPermissionsParamsSchema.safeParse(req.params);
      if (!paramsResult.success) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Valid user ID required',
            details: paramsResult.error.flatten(),
          },
        });
      }

      const queryResult = userPermissionsQuerySchema.safeParse(req.query);
      if (!queryResult.success) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'tenantId query parameter is required and must be a valid UUID',
            details: queryResult.error.flatten(),
          },
        });
      }

      const { userId } = paramsResult.data;
      const { tenantId } = queryResult.data;

      const requesterId = req.user!.userId;

      // Allow self-lookup or admin lookup
      if (requesterId !== userId) {
        await rbacService.requireAdminRole(requesterId, tenantId);
      }

      const permissions = await rbacService.getUserPermissions(userId, tenantId);
      const role = await rbacService.getUserRole(userId, tenantId);

      res.json({
        success: true,
        data: {
          userId,
          tenantId,
          role,
          permissions,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export const rbacRoutes = router;
export default rbacRoutes;
