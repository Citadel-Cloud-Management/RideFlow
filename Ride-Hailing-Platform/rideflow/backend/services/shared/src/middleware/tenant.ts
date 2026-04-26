/**
 * Tenant Context Middleware
 *
 * Extracts tenant context from requests via:
 * 1. JWT claim (tenant_id)
 * 2. X-Tenant-ID header
 * 3. API key lookup
 * 4. Subdomain extraction (acme.rideflow.io)
 *
 * Sets req.tenantContext for downstream services.
 */

import { Request, Response, NextFunction } from 'express';

export interface TenantContext {
  readonly tenantId: string;
  readonly tenantSlug?: string;
  readonly tenantPlan?: string;
  readonly source: 'jwt' | 'header' | 'api_key' | 'subdomain';
}

declare global {
  namespace Express {
    interface Request {
      tenantContext?: TenantContext;
    }
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Middleware that extracts tenant context from the request.
 * Order of precedence: JWT claim > X-Tenant-ID header > subdomain
 */
export function tenantContextMiddleware(options?: {
  required?: boolean;
  allowedSources?: Array<'jwt' | 'header' | 'api_key' | 'subdomain'>;
}) {
  const required = options?.required ?? true;
  const allowedSources = options?.allowedSources ?? ['jwt', 'header', 'subdomain'];

  return (req: Request, res: Response, next: NextFunction): void => {
    let tenantContext: TenantContext | undefined;

    // 1. Try JWT claim
    if (allowedSources.includes('jwt') && (req as any).user?.tenantId) {
      const tenantId = (req as any).user.tenantId;
      if (UUID_REGEX.test(tenantId)) {
        tenantContext = {
          tenantId,
          tenantPlan: (req as any).user.tenantPlan,
          source: 'jwt',
        };
      }
    }

    // 2. Try X-Tenant-ID header
    if (!tenantContext && allowedSources.includes('header')) {
      const headerValue = req.headers['x-tenant-id'] as string;
      if (headerValue && UUID_REGEX.test(headerValue)) {
        tenantContext = { tenantId: headerValue, source: 'header' };
      }
    }

    // 3. Try subdomain extraction
    if (!tenantContext && allowedSources.includes('subdomain')) {
      const host = req.hostname;
      const parts = host.split('.');
      if (parts.length >= 3) {
        const subdomain = parts[0];
        if (SLUG_REGEX.test(subdomain) && subdomain !== 'www' && subdomain !== 'api') {
          tenantContext = { tenantId: subdomain, tenantSlug: subdomain, source: 'subdomain' };
        }
      }
    }

    if (!tenantContext && required) {
      res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'TENANT_REQUIRED',
          message: 'Tenant context is required. Provide X-Tenant-ID header or authenticate with a tenant-scoped token.',
        },
      });
      return;
    }

    req.tenantContext = tenantContext;
    next();
  };
}

/**
 * Middleware that skips tenant requirement for specified paths.
 */
export function tenantExemptPaths(exemptPaths: readonly string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (exemptPaths.some((path) => req.path.startsWith(path))) {
      next();
      return;
    }
    tenantContextMiddleware({ required: true })(req, _res, next);
  };
}
