/**
 * Role-Based Access Control (RBAC) Middleware
 *
 * Role hierarchy: SUPER_ADMIN > ADMIN > USER > GUEST
 *
 * Usage:
 *   router.get('/admin/tenants', requireRole('SUPER_ADMIN'), handler);
 *   router.patch('/tenants/:id', requireRole('ADMIN'), handler);
 *   router.get('/rides', requireRole('USER'), handler);
 *   router.get('/public/status', requireRole('GUEST'), handler);
 */

import { Request, Response, NextFunction } from 'express';

export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'USER' | 'GUEST';

const ROLE_HIERARCHY: Record<Role, number> = {
  SUPER_ADMIN: 100,
  ADMIN: 50,
  USER: 20,
  GUEST: 10,
};

export interface Permission {
  readonly resource: string;
  readonly actions: readonly string[];
}

export interface RbacUser {
  readonly userId: string;
  readonly role: Role;
  readonly tenantId?: string;
  readonly permissions?: readonly Permission[];
}

declare global {
  namespace Express {
    interface Request {
      rbacUser?: RbacUser;
    }
  }
}

/**
 * Middleware that checks the user has the minimum required role.
 * Role hierarchy: SUPER_ADMIN > ADMIN > USER > GUEST
 */
export function requireRole(minimumRole: Role) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as any).user || req.rbacUser;

    if (!user) {
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    const userRole = (user.role || 'GUEST') as Role;
    const userLevel = ROLE_HIERARCHY[userRole] ?? 0;
    const requiredLevel = ROLE_HIERARCHY[minimumRole] ?? 0;

    if (userLevel < requiredLevel) {
      res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'FORBIDDEN',
          message: `Role ${minimumRole} or higher required. Current role: ${userRole}`,
        },
      });
      return;
    }

    req.rbacUser = {
      userId: user.userId || user.id || user.sub,
      role: userRole,
      tenantId: user.tenantId,
      permissions: user.permissions,
    };

    next();
  };
}

/**
 * Middleware that checks the user has a specific permission.
 */
export function requirePermission(resource: string, action: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.rbacUser || (req as any).user;

    if (!user) {
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    // Super admins bypass permission checks
    if (user.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    const hasPermission = user.permissions?.some(
      (p: Permission) => p.resource === resource && p.actions.includes(action)
    );

    if (!hasPermission) {
      res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'INSUFFICIENT_PERMISSIONS',
          message: `Permission ${action} on ${resource} is required`,
        },
      });
      return;
    }

    next();
  };
}

/**
 * Middleware that ensures the user belongs to the tenant they're accessing.
 * SUPER_ADMIN bypasses this check (platform-level access).
 */
export function requireTenantAccess() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.rbacUser || (req as any).user;
    const requestedTenantId = req.params.tenantId || req.tenantContext?.tenantId;

    if (!user) {
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    // Super admins can access any tenant
    if (user.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    if (!requestedTenantId || user.tenantId !== requestedTenantId) {
      res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'TENANT_ACCESS_DENIED',
          message: 'You do not have access to this tenant',
        },
      });
      return;
    }

    next();
  };
}
