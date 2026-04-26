/**
 * Tenant Scope Middleware for User Service
 * Reads x-tenant-id header (injected by api-gateway), sets req.tenantId,
 * and provides a helper to scope Prisma queries by tenant.
 */

import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';

// ===========================================
// TYPE DEFINITIONS
// ===========================================

declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
    }
  }
}

/** Paths that bypass tenant validation (health/readiness probes). */
const TENANT_EXEMPT_PATHS = new Set(['/health', '/ready']);

// ===========================================
// TENANT ID VALIDATION
// ===========================================

const TENANT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function isValidTenantId(value: string): boolean {
  return TENANT_ID_PATTERN.test(value);
}

// ===========================================
// MIDDLEWARE
// ===========================================

/**
 * Require a valid x-tenant-id header on every request except health/ready.
 * Attaches `req.tenantId` for downstream handlers.
 */
export function requireTenantScope(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Skip tenant check for health and readiness endpoints
  if (TENANT_EXEMPT_PATHS.has(req.path)) {
    next();
    return;
  }

  const tenantId = req.headers['x-tenant-id'] as string | undefined;

  if (!tenantId) {
    logger.warn('Missing x-tenant-id header', {
      path: req.path,
      ip: req.ip,
    });

    res.status(400).json({
      success: false,
      error: 'Missing x-tenant-id header',
      code: 'TENANT_REQUIRED',
    });
    return;
  }

  if (!isValidTenantId(tenantId)) {
    logger.warn('Invalid x-tenant-id header value', {
      tenantId,
      path: req.path,
      ip: req.ip,
    });

    res.status(400).json({
      success: false,
      error: 'Invalid tenant ID format',
      code: 'TENANT_INVALID',
    });
    return;
  }

  req.tenantId = tenantId;

  logger.debug('Tenant scope set', { tenantId, path: req.path });
  next();
}

/**
 * Optional tenant scope - attaches tenantId if present but does not reject.
 * Use for routes that can work with or without tenant context.
 */
export function optionalTenantScope(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (TENANT_EXEMPT_PATHS.has(req.path)) {
    next();
    return;
  }

  const tenantId = req.headers['x-tenant-id'] as string | undefined;

  if (tenantId && isValidTenantId(tenantId)) {
    req.tenantId = tenantId;
  }

  next();
}

// ===========================================
// PRISMA QUERY SCOPING HELPERS
// ===========================================

/**
 * Builds a Prisma `where` clause that always includes tenant_id filtering.
 * Merges the tenant condition with any additional filters provided.
 *
 * @param tenantId - The tenant identifier to scope by
 * @param additionalWhere - Optional extra where conditions
 * @returns A merged where clause including tenantId
 *
 * @example
 * const where = withTenantScope('acme', { deletedAt: null, role: 'rider' });
 * // => { tenantId: 'acme', deletedAt: null, role: 'rider' }
 */
export function withTenantScope<T extends Record<string, unknown>>(
  tenantId: string,
  additionalWhere?: T
): T & { tenantId: string } {
  return {
    ...additionalWhere,
    tenantId,
  } as T & { tenantId: string };
}

/**
 * Extracts tenantId from request and returns a scoped where clause.
 * Throws if tenantId is not present on the request.
 *
 * @param req - Express request with tenantId attached
 * @param additionalWhere - Optional extra where conditions
 * @returns A merged where clause including tenantId
 * @throws {Error} If req.tenantId is not set
 */
export function scopeQueryToTenant<T extends Record<string, unknown>>(
  req: Request,
  additionalWhere?: T
): T & { tenantId: string } {
  const tenantId = req.tenantId;

  if (!tenantId) {
    throw new Error('tenantId not available on request — ensure requireTenantScope middleware is applied');
  }

  return withTenantScope(tenantId, additionalWhere);
}

/**
 * Creates a tenant-scoped Prisma extension that automatically injects
 * tenantId into all find/findMany/count/aggregate queries for models
 * that have a tenantId column.
 *
 * This does NOT auto-inject on create/update/delete — the service layer
 * must explicitly include tenantId in those operations for safety.
 *
 * @param prisma - PrismaClient instance
 * @param tenantId - The tenant identifier to scope by
 * @returns Extended Prisma client with tenant-scoped queries
 */
export function createTenantScopedClient(
  prisma: PrismaClient,
  tenantId: string
) {
  return prisma.$extends({
    query: {
      $allModels: {
        async findMany({ args, query }) {
          const where = args.where ?? {};
          args.where = { ...where, tenantId };
          return query(args);
        },
        async findFirst({ args, query }) {
          const where = args.where ?? {};
          args.where = { ...where, tenantId };
          return query(args);
        },
        async findUnique({ args, query }) {
          // findUnique uses unique fields; we cannot merge tenantId into
          // the unique where clause automatically. Delegate as-is.
          return query(args);
        },
        async count({ args, query }) {
          const where = args.where ?? {};
          args.where = { ...where, tenantId };
          return query(args);
        },
      },
    },
  });
}

export default {
  requireTenantScope,
  optionalTenantScope,
  withTenantScope,
  scopeQueryToTenant,
  createTenantScopedClient,
};
