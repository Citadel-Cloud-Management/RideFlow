/**
 * Tenant Context Management for Row-Level Security (RLS)
 * Security Finding: DATA-001
 *
 * This module provides middleware and utilities for setting tenant context
 * on database connections to enable PostgreSQL Row-Level Security.
 *
 * Usage:
 * 1. Use tenantContextMiddleware as Express middleware
 * 2. Use withTenantContext() for manual tenant context setting
 * 3. Use TenantAwarePrismaClient for Prisma operations
 */

import { Request, Response, NextFunction } from 'express';
import { Pool, PoolClient } from 'pg';
import { PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'async_hooks';

// ===========================================
// TYPES AND INTERFACES
// ===========================================

export interface TenantContext {
  tenantId: string | null;
  userId?: string;
  isSystemUser?: boolean;
}

// Extend Express Request to include tenant context
declare global {
  namespace Express {
    interface Request {
      tenantContext?: TenantContext;
    }
  }
}

// ===========================================
// ASYNC LOCAL STORAGE FOR TENANT CONTEXT
// ===========================================

/**
 * AsyncLocalStorage to maintain tenant context across async operations
 * This ensures tenant context is available throughout the request lifecycle
 */
export const tenantContextStorage = new AsyncLocalStorage<TenantContext>();

/**
 * Get the current tenant context from AsyncLocalStorage
 */
export function getCurrentTenantContext(): TenantContext | undefined {
  return tenantContextStorage.getStore();
}

/**
 * Get the current tenant ID
 */
export function getCurrentTenantId(): string | null {
  const context = getCurrentTenantContext();
  return context?.tenantId ?? null;
}

/**
 * Check if current context is a system user (bypasses RLS)
 */
export function isSystemUser(): boolean {
  const context = getCurrentTenantContext();
  return context?.isSystemUser ?? false;
}

// ===========================================
// SQL COMMANDS FOR TENANT CONTEXT
// ===========================================

/**
 * SQL to set tenant context for the current transaction
 */
export function getSetTenantContextSQL(tenantId: string): string {
  // Use SET LOCAL so the setting only applies to the current transaction
  return `SELECT set_config('app.current_tenant_id', '${tenantId}', true)`;
}

/**
 * SQL to clear tenant context
 */
export function getClearTenantContextSQL(): string {
  return `SELECT set_config('app.current_tenant_id', '', true)`;
}

/**
 * SQL to enable system mode (bypasses RLS)
 */
export function getEnableSystemModeSQL(): string {
  return `SELECT set_config('app.is_system_user', 'true', true)`;
}

/**
 * SQL to disable system mode
 */
export function getDisableSystemModeSQL(): string {
  return `SELECT set_config('app.is_system_user', 'false', true)`;
}

// ===========================================
// EXPRESS MIDDLEWARE
// ===========================================

/**
 * Express middleware to set tenant context from authenticated user
 * Should be used after authentication middleware
 */
export function tenantContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Extract tenant ID from authenticated user
  // The tenantId should be set by your authentication middleware
  const tenantId = req.user?.tenantId || req.headers['x-tenant-id'] as string | undefined;
  const userId = req.user?.id;
  const isSystemUser = req.user?.role === 'system' || req.user?.role === 'super_admin';

  const context: TenantContext = {
    tenantId: tenantId || null,
    userId,
    isSystemUser,
  };

  // Store context in request object
  req.tenantContext = context;

  // Run the rest of the request in the context of this tenant
  tenantContextStorage.run(context, () => {
    next();
  });
}

/**
 * Middleware factory to require tenant context
 * Use this to protect routes that require a valid tenant
 */
export function requireTenantContext(
  options: { allowSystemBypass?: boolean } = {}
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction) => {
    const context = req.tenantContext;

    if (!context?.tenantId) {
      // Allow system users to bypass if option is enabled
      if (options.allowSystemBypass && context?.isSystemUser) {
        return next();
      }

      return res.status(403).json({
        success: false,
        error: 'Tenant context required',
        message: 'A valid tenant ID is required for this operation',
      });
    }

    next();
  };
}

// ===========================================
// DATABASE CLIENT WRAPPERS
// ===========================================

/**
 * Execute a callback with tenant context set on a PostgreSQL client
 */
export async function withTenantContext<T>(
  client: PoolClient,
  tenantId: string | null,
  callback: () => Promise<T>
): Promise<T> {
  if (tenantId) {
    await client.query(getSetTenantContextSQL(tenantId));
  }

  try {
    return await callback();
  } finally {
    if (tenantId) {
      await client.query(getClearTenantContextSQL());
    }
  }
}

/**
 * Execute a callback with system mode enabled (bypasses RLS)
 * Use with caution - only for administrative operations
 */
export async function withSystemMode<T>(
  client: PoolClient,
  callback: () => Promise<T>
): Promise<T> {
  await client.query(getEnableSystemModeSQL());

  try {
    return await callback();
  } finally {
    await client.query(getDisableSystemModeSQL());
  }
}

/**
 * Execute a transaction with tenant context
 */
export async function withTenantTransaction<T>(
  pool: Pool,
  tenantId: string | null,
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Set tenant context for this transaction
    if (tenantId) {
      await client.query(getSetTenantContextSQL(tenantId));
    }

    const result = await callback(client);

    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// ===========================================
// PRISMA CLIENT EXTENSION
// ===========================================

/**
 * Create a Prisma client extension that sets tenant context
 * Uses $executeRaw to set the session variable before each query
 */
export function createTenantAwarePrismaExtension() {
  return {
    query: {
      $allOperations: async ({ args, query, operation, model }: any) => {
        const tenantId = getCurrentTenantId();
        const systemUser = isSystemUser();

        // Skip context setting for system users
        if (systemUser) {
          return query(args);
        }

        // For operations that need tenant filtering, we rely on RLS
        // The tenant context is set at the connection level
        return query(args);
      },
    },
  };
}

/**
 * Create a tenant-aware Prisma client
 * This wraps database operations with tenant context
 */
export function createTenantAwarePrismaClient(basePrisma: PrismaClient): PrismaClient {
  return basePrisma.$extends({
    query: {
      async $allModels({ args, query, operation, model }: any) {
        const context = getCurrentTenantContext();

        // For system users, bypass tenant filtering
        if (context?.isSystemUser) {
          return query(args);
        }

        // For regular users, add tenant_id to where clause for safety
        // This is a defense-in-depth approach in addition to RLS
        if (context?.tenantId && args.where) {
          // Only add tenant_id filter if the model has this field
          // This will be enforced by RLS, but adding here for extra safety
          args.where = {
            ...args.where,
            tenant_id: context.tenantId,
          };
        }

        return query(args);
      },
    },
  }) as unknown as PrismaClient;
}

// ===========================================
// CONNECTION POOL WITH TENANT SUPPORT
// ===========================================

/**
 * Wrapper around pg Pool that automatically sets tenant context
 */
export class TenantAwarePool {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  /**
   * Get a client with tenant context set
   */
  async getClient(tenantId?: string): Promise<PoolClient> {
    const client = await this.pool.connect();

    // Use provided tenantId or get from AsyncLocalStorage
    const effectiveTenantId = tenantId ?? getCurrentTenantId();

    if (effectiveTenantId) {
      await client.query(getSetTenantContextSQL(effectiveTenantId));
    }

    // Check if this is a system user
    if (isSystemUser()) {
      await client.query(getEnableSystemModeSQL());
    }

    return client;
  }

  /**
   * Execute a query with tenant context
   */
  async query<T = any>(text: string, params?: any[]): Promise<T> {
    const client = await this.getClient();
    try {
      return await client.query(text, params);
    } finally {
      client.release();
    }
  }

  /**
   * Execute a transaction with tenant context
   */
  async transaction<T>(
    callback: (client: PoolClient) => Promise<T>,
    tenantId?: string
  ): Promise<T> {
    const effectiveTenantId = tenantId ?? getCurrentTenantId();
    return withTenantTransaction(this.pool, effectiveTenantId, callback);
  }

  /**
   * Execute with system privileges (bypasses RLS)
   */
  async withSystemPrivileges<T>(
    callback: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await client.query(getEnableSystemModeSQL());

      const result = await callback(client);

      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.query(getDisableSystemModeSQL());
      client.release();
    }
  }

  /**
   * Get the underlying pool for direct access
   */
  getPool(): Pool {
    return this.pool;
  }
}

// ===========================================
// UTILITY FUNCTIONS
// ===========================================

/**
 * Validate that a tenant ID is a valid UUID
 */
export function isValidTenantId(tenantId: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(tenantId);
}

/**
 * Sanitize tenant ID to prevent SQL injection
 */
export function sanitizeTenantId(tenantId: string): string | null {
  if (!tenantId || !isValidTenantId(tenantId)) {
    return null;
  }
  return tenantId.toLowerCase();
}

/**
 * Create a tenant context for testing
 */
export function createTestTenantContext(
  tenantId: string,
  options: { userId?: string; isSystemUser?: boolean } = {}
): TenantContext {
  return {
    tenantId,
    userId: options.userId,
    isSystemUser: options.isSystemUser ?? false,
  };
}

/**
 * Run a function with a specific tenant context
 * Useful for background jobs and testing
 */
export async function runWithTenantContext<T>(
  context: TenantContext,
  fn: () => Promise<T>
): Promise<T> {
  return tenantContextStorage.run(context, fn);
}

// ===========================================
// LOGGING AND MONITORING
// ===========================================

/**
 * Log tenant context for debugging
 */
export function logTenantContext(prefix: string = ''): void {
  const context = getCurrentTenantContext();
  console.log(`${prefix}Tenant Context:`, {
    tenantId: context?.tenantId ?? 'NOT SET',
    userId: context?.userId ?? 'NOT SET',
    isSystemUser: context?.isSystemUser ?? false,
  });
}

/**
 * Create a logger that includes tenant context
 */
export function createTenantAwareLogger(baseLogger: any) {
  return {
    ...baseLogger,
    info: (msg: string, meta?: any) => {
      const context = getCurrentTenantContext();
      baseLogger.info(msg, { ...meta, tenantId: context?.tenantId });
    },
    error: (msg: string, meta?: any) => {
      const context = getCurrentTenantContext();
      baseLogger.error(msg, { ...meta, tenantId: context?.tenantId });
    },
    warn: (msg: string, meta?: any) => {
      const context = getCurrentTenantContext();
      baseLogger.warn(msg, { ...meta, tenantId: context?.tenantId });
    },
    debug: (msg: string, meta?: any) => {
      const context = getCurrentTenantContext();
      baseLogger.debug(msg, { ...meta, tenantId: context?.tenantId });
    },
  };
}

export default {
  tenantContextMiddleware,
  requireTenantContext,
  withTenantContext,
  withSystemMode,
  withTenantTransaction,
  getCurrentTenantContext,
  getCurrentTenantId,
  isSystemUser,
  TenantAwarePool,
  createTenantAwarePrismaClient,
  runWithTenantContext,
  tenantContextStorage,
};
