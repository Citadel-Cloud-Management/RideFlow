/**
 * Tenant-Scoped Prisma Client
 *
 * Wraps Prisma operations in transactions that set the PostgreSQL session
 * variable `app.current_tenant_id` via SET LOCAL. This is required for
 * Row-Level Security (RLS) policies to filter rows by tenant.
 *
 * SET LOCAL only persists for the duration of the current transaction, which
 * makes it safe with PgBouncer in transaction pooling mode — the setting is
 * never leaked to other connections or requests.
 *
 * Usage:
 *   const tenantPrisma = createTenantPrismaClient(basePrisma, tenantId);
 *   const rides = await tenantPrisma.ride.findMany();
 *
 *   // Or for one-off transactional operations:
 *   const result = await withTenantContext(basePrisma, tenantId, async (tx) => {
 *     return tx.ride.findMany({ where: { status: 'ACTIVE' } });
 *   });
 */

import { PrismaClient, Prisma } from '@prisma/client';

// ============================================================
// TYPES
// ============================================================

/**
 * A Prisma transaction client — the subset of PrismaClient available
 * inside $transaction interactive callbacks.
 */
type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

interface TenantPrismaOptions {
  /** Maximum time (ms) for the implicit transaction wrapping each operation. */
  readonly timeout?: number;
  /** If true, sets app.is_system_user = 'true' to bypass RLS policies. */
  readonly systemMode?: boolean;
}

const DEFAULT_TIMEOUT_MS = 15_000;

// ============================================================
// CORE: withTenantContext
// ============================================================

/**
 * Execute a callback inside a Prisma interactive transaction with the
 * tenant context set via SET LOCAL. The session variable is automatically
 * scoped to the transaction and cannot leak to other connections.
 *
 * @param prisma   - Base PrismaClient instance (not tenant-scoped)
 * @param tenantId - UUID of the tenant to scope queries to
 * @param callback - Function receiving the transaction client
 * @param options  - Optional timeout and system mode settings
 * @returns The value returned by the callback
 */
export async function withTenantContext<T>(
  prisma: PrismaClient,
  tenantId: string,
  callback: (tx: PrismaTransactionClient) => Promise<T>,
  options: TenantPrismaOptions = {}
): Promise<T> {
  const { timeout = DEFAULT_TIMEOUT_MS, systemMode = false } = options;

  return prisma.$transaction(
    async (tx) => {
      // SET LOCAL scopes the variable to this transaction only.
      // Using a parameterised query via Prisma.sql to prevent SQL injection.
      await tx.$executeRaw(
        Prisma.sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
      );

      if (systemMode) {
        await tx.$executeRaw(
          Prisma.sql`SELECT set_config('app.is_system_user', 'true', true)`
        );
      }

      return callback(tx);
    },
    {
      maxWait: timeout,
      timeout,
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    }
  );
}

/**
 * Execute a callback in system mode — bypasses all RLS policies.
 * Use only for administrative operations (migrations, cross-tenant reports,
 * background jobs).
 */
export async function withSystemContext<T>(
  prisma: PrismaClient,
  callback: (tx: PrismaTransactionClient) => Promise<T>,
  options: Omit<TenantPrismaOptions, 'systemMode'> = {}
): Promise<T> {
  const { timeout = DEFAULT_TIMEOUT_MS } = options;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw(
        Prisma.sql`SELECT set_config('app.is_system_user', 'true', true)`
      );
      return callback(tx);
    },
    {
      maxWait: timeout,
      timeout,
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    }
  );
}

// ============================================================
// FACTORY: createTenantPrismaClient
// ============================================================

/**
 * Creates a Prisma client extension that automatically wraps every query
 * in a transaction with the tenant context set. This provides a transparent
 * "tenant-scoped" Prisma client that services can use without manually
 * calling withTenantContext for each operation.
 *
 * IMPORTANT: Each query is wrapped in its own transaction. If you need
 * multiple queries in a single transaction, use withTenantContext directly.
 *
 * @param basePrisma - The shared PrismaClient singleton
 * @param tenantId   - UUID of the tenant
 * @param options    - Optional timeout and system mode settings
 * @returns A Prisma client whose queries are scoped to the given tenant
 */
export function createTenantPrismaClient(
  basePrisma: PrismaClient,
  tenantId: string,
  options: TenantPrismaOptions = {}
): PrismaClient {
  const { timeout = DEFAULT_TIMEOUT_MS, systemMode = false } = options;

  return basePrisma.$extends({
    query: {
      async $allModels({ args, query, operation }: {
        args: Record<string, unknown>;
        query: (args: Record<string, unknown>) => Promise<unknown>;
        operation: string;
        model: string;
      }) {
        // For read operations that Prisma can batch, we wrap in a transaction
        // with tenant context. SET LOCAL ensures the setting is transaction-scoped.
        return basePrisma.$transaction(
          async (tx) => {
            await tx.$executeRaw(
              Prisma.sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`
            );

            if (systemMode) {
              await tx.$executeRaw(
                Prisma.sql`SELECT set_config('app.is_system_user', 'true', true)`
              );
            }

            // Re-execute the original query on the transaction client.
            // The Prisma extension API forwards the query through the tx client.
            return query(args);
          },
          {
            maxWait: timeout,
            timeout,
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          }
        );
      },
    },
  }) as unknown as PrismaClient;
}

// ============================================================
// UTILITY
// ============================================================

/**
 * Verify that the current database connection has the expected tenant
 * context set. Useful for debugging and integration tests.
 */
export async function verifyTenantContext(
  prisma: PrismaClient,
  expectedTenantId: string
): Promise<{ match: boolean; actualTenantId: string | null }> {
  const result = await prisma.$queryRaw<Array<{ tenant_id: string | null }>>(
    Prisma.sql`SELECT NULLIF(current_setting('app.current_tenant_id', true), '') AS tenant_id`
  );

  const actualTenantId = result[0]?.tenant_id ?? null;

  return {
    match: actualTenantId === expectedTenantId,
    actualTenantId,
  };
}
