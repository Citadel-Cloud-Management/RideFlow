/**
 * RLS Express Middleware
 *
 * Reads the tenant context from the request (set by upstream auth/tenant
 * middleware) and attaches a tenant-scoped Prisma client to `req.prisma`.
 *
 * Downstream route handlers use `req.prisma` for all database operations,
 * ensuring every query is automatically scoped to the authenticated tenant
 * via PostgreSQL Row-Level Security.
 *
 * The middleware does NOT create a new PrismaClient per request. It uses
 * Prisma's $extends API to wrap queries in transactions that SET LOCAL the
 * tenant session variable — the base connection pool is shared.
 */

import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { createTenantPrismaClient, withSystemContext } from './tenantPrisma';
import { isValidTenantId } from './tenantContext';

// ============================================================
// TYPES
// ============================================================

declare global {
  namespace Express {
    interface Request {
      /** Tenant-scoped Prisma client. Available after rlsMiddleware runs. */
      prisma?: PrismaClient;
      /** System-scoped Prisma client for admin operations. Only set when systemMode is true. */
      systemPrisma?: PrismaClient;
    }
  }
}

interface RlsMiddlewareOptions {
  /**
   * The shared PrismaClient singleton used as the base for tenant-scoped
   * extensions. Must be created once at application startup.
   */
  readonly prisma: PrismaClient;

  /**
   * Maximum time (ms) for the implicit transaction per query.
   * Defaults to 15000.
   */
  readonly timeout?: number;

  /**
   * If true, system users (identified by req.tenantContext.isSystemUser)
   * receive a system-mode Prisma client that bypasses RLS.
   * Defaults to true.
   */
  readonly allowSystemBypass?: boolean;

  /**
   * Optional callback invoked when a request arrives without a valid
   * tenant context. Return true to allow the request to proceed without
   * a tenant-scoped client (e.g. for public health-check routes).
   * Defaults to rejecting with 403.
   */
  readonly onMissingTenant?: (req: Request) => boolean;
}

// ============================================================
// MIDDLEWARE
// ============================================================

/**
 * Creates Express middleware that attaches a tenant-scoped Prisma client
 * to each request.
 *
 * Prerequisites:
 *   - tenantContextMiddleware (from tenantContext.ts) must run before this
 *   - req.tenantContext.tenantId must be set for tenant-scoped requests
 *
 * @example
 * ```ts
 * const prisma = new PrismaClient();
 * app.use(tenantContextMiddleware);
 * app.use(createRlsMiddleware({ prisma }));
 *
 * app.get('/api/v1/rides', async (req, res) => {
 *   // Automatically scoped to the authenticated tenant
 *   const rides = await req.prisma!.ride.findMany();
 *   res.json({ success: true, data: rides, error: null });
 * });
 * ```
 */
export function createRlsMiddleware(
  options: RlsMiddlewareOptions
): (req: Request, res: Response, next: NextFunction) => void {
  const {
    prisma,
    timeout,
    allowSystemBypass = true,
    onMissingTenant,
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const tenantContext = req.tenantContext;

    // System users get a client that sets app.is_system_user = 'true'
    if (allowSystemBypass && tenantContext?.isSystemUser) {
      req.prisma = createTenantPrismaClient(
        prisma,
        tenantContext.tenantId ?? '00000000-0000-0000-0000-000000000000',
        { timeout, systemMode: true }
      );
      req.systemPrisma = req.prisma;
      return next();
    }

    const tenantId = tenantContext?.tenantId;

    // No tenant context — decide whether to allow or reject
    if (!tenantId || !isValidTenantId(tenantId)) {
      if (onMissingTenant && onMissingTenant(req)) {
        // Allow the request without a tenant-scoped client.
        // req.prisma remains undefined; handlers must check.
        return next();
      }

      res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'TENANT_CONTEXT_REQUIRED',
          message: 'A valid tenant context is required for this operation',
        },
      });
      return;
    }

    // Create a tenant-scoped Prisma client for this request.
    // This is lightweight — it's an extension wrapper, not a new connection.
    req.prisma = createTenantPrismaClient(prisma, tenantId, { timeout });

    // Clean up reference on response finish to aid garbage collection.
    // The underlying connection pool is NOT closed — only the extension
    // wrapper becomes eligible for GC.
    res.on('finish', () => {
      req.prisma = undefined;
      req.systemPrisma = undefined;
    });

    next();
  };
}

/**
 * Convenience middleware that skips RLS for specific route patterns.
 * Use for health checks, public endpoints, and webhook receivers.
 *
 * @example
 * ```ts
 * app.use(skipRlsForPaths(['/health', '/ready', '/api/v1/webhooks']));
 * app.use(createRlsMiddleware({ prisma }));
 * ```
 */
export function skipRlsForPaths(
  paths: ReadonlyArray<string>
): (req: Request, res: Response, next: NextFunction) => void {
  const pathSet = new Set(paths);

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (pathSet.has(req.path)) {
      // Mark that RLS should be skipped for downstream middleware
      req.tenantContext = {
        ...(req.tenantContext ?? { tenantId: null }),
        isSystemUser: true,
      };
    }
    next();
  };
}
