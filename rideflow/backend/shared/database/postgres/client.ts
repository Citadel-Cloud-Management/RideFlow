/**
 * PostgreSQL Client Configuration for RideFlow Platform
 * Using pg (node-postgres) with connection pooling
 *
 * Updated to support Row-Level Security (RLS) for multi-tenant isolation
 * Security Finding: DATA-001
 */

import { Pool, PoolClient, PoolConfig, QueryResult } from 'pg';
import { AsyncLocalStorage } from 'async_hooks';

// ===========================================
// TYPES AND INTERFACES
// ===========================================

export interface PostgresConfig extends PoolConfig {
  connectionString?: string;
}

export interface TenantContext {
  tenantId: string | null;
  userId?: string;
  isSystemUser?: boolean;
}

// AsyncLocalStorage for maintaining tenant context across async operations
const tenantContextStorage = new AsyncLocalStorage<TenantContext>();

// ===========================================
// TENANT CONTEXT FUNCTIONS
// ===========================================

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

/**
 * Run a function with a specific tenant context
 */
export async function runWithTenantContext<T>(
  context: TenantContext,
  fn: () => Promise<T>
): Promise<T> {
  return tenantContextStorage.run(context, fn);
}

/**
 * SQL to set tenant context for the current transaction
 */
function getSetTenantContextSQL(tenantId: string): string {
  return `SELECT set_config('app.current_tenant_id', '${tenantId}', true)`;
}

/**
 * SQL to clear tenant context
 */
function getClearTenantContextSQL(): string {
  return `SELECT set_config('app.current_tenant_id', '', true)`;
}

/**
 * SQL to enable system mode (bypasses RLS)
 */
function getEnableSystemModeSQL(): string {
  return `SELECT set_config('app.is_system_user', 'true', true)`;
}

/**
 * SQL to disable system mode
 */
function getDisableSystemModeSQL(): string {
  return `SELECT set_config('app.is_system_user', 'false', true)`;
}

// Default configuration
const defaultConfig: PoolConfig = {
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  user: process.env.POSTGRES_USER || 'rideflow',
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB || 'rideflow',
  max: 20, // Maximum number of clients in the pool
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 5000, // Return an error after 5 seconds if no connection
  allowExitOnIdle: true,
};

class PostgresClient {
  private static instance: PostgresClient;
  private pool: Pool | null = null;

  private constructor() {}

  public static getInstance(): PostgresClient {
    if (!PostgresClient.instance) {
      PostgresClient.instance = new PostgresClient();
    }
    return PostgresClient.instance;
  }

  public async connect(config?: PostgresConfig): Promise<Pool> {
    if (this.pool) {
      return this.pool;
    }

    try {
      const poolConfig: PoolConfig = config?.connectionString
        ? { connectionString: config.connectionString, ...defaultConfig }
        : { ...defaultConfig, ...config };

      this.pool = new Pool(poolConfig);

      // Error handling
      this.pool.on('error', (err) => {
        console.error('Unexpected error on idle PostgreSQL client', err);
      });

      this.pool.on('connect', () => {
        console.log('PostgreSQL client connected');
      });

      // Test connection
      const client = await this.pool.connect();
      console.log('PostgreSQL pool connected successfully');
      client.release();

      return this.pool;
    } catch (error) {
      console.error('Failed to connect to PostgreSQL:', error);
      throw error;
    }
  }

  public getPool(): Pool {
    if (!this.pool) {
      throw new Error('PostgreSQL pool not initialized. Call connect() first.');
    }
    return this.pool;
  }

  public async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      console.log('PostgreSQL pool disconnected gracefully');
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      if (!this.pool) return false;
      const result = await this.pool.query('SELECT 1');
      return result.rows.length === 1;
    } catch {
      return false;
    }
  }

  // ===========================================
  // TENANT-AWARE QUERY METHODS
  // ===========================================

  /**
   * Get a client with tenant context automatically set
   * Uses the current tenant from AsyncLocalStorage
   */
  public async getTenantAwareClient(): Promise<PoolClient> {
    const pool = this.getPool();
    const client = await pool.connect();

    // Get tenant context from AsyncLocalStorage
    const tenantId = getCurrentTenantId();
    const systemUser = isSystemUser();

    // Set tenant context on the connection
    if (tenantId) {
      await client.query(getSetTenantContextSQL(tenantId));
    }

    // Enable system mode if this is a system user
    if (systemUser) {
      await client.query(getEnableSystemModeSQL());
    }

    return client;
  }

  /**
   * Execute a query with automatic tenant context
   * RLS will filter results based on the current tenant
   */
  public async query<T = any>(text: string, params?: any[]): Promise<QueryResult<T>> {
    const pool = this.getPool();
    const client = await pool.connect();
    const start = Date.now();

    try {
      // Set tenant context before executing the query
      const tenantId = getCurrentTenantId();
      const systemUser = isSystemUser();

      if (tenantId) {
        await client.query(getSetTenantContextSQL(tenantId));
      }

      if (systemUser) {
        await client.query(getEnableSystemModeSQL());
      }

      const result = await client.query<T>(text, params);
      const duration = Date.now() - start;

      if (process.env.NODE_ENV === 'development') {
        console.log('Executed query', {
          text: text.substring(0, 100),
          duration,
          rows: result.rowCount,
          tenantId: tenantId || 'NOT SET',
        });
      }

      return result;
    } finally {
      client.release();
    }
  }

  /**
   * Execute a query without tenant context (system-level operation)
   * Use with caution - bypasses RLS
   */
  public async queryAsSystem<T = any>(text: string, params?: any[]): Promise<QueryResult<T>> {
    const pool = this.getPool();
    const client = await pool.connect();
    const start = Date.now();

    try {
      // Enable system mode to bypass RLS
      await client.query(getEnableSystemModeSQL());

      const result = await client.query<T>(text, params);
      const duration = Date.now() - start;

      if (process.env.NODE_ENV === 'development') {
        console.log('Executed system query', {
          text: text.substring(0, 100),
          duration,
          rows: result.rowCount,
        });
      }

      return result;
    } finally {
      await client.query(getDisableSystemModeSQL());
      client.release();
    }
  }

  /**
   * Execute a query with explicit tenant context
   */
  public async queryWithTenant<T = any>(
    tenantId: string,
    text: string,
    params?: any[]
  ): Promise<QueryResult<T>> {
    const pool = this.getPool();
    const client = await pool.connect();

    try {
      await client.query(getSetTenantContextSQL(tenantId));
      const result = await client.query<T>(text, params);
      return result;
    } finally {
      await client.query(getClearTenantContextSQL());
      client.release();
    }
  }

  public async getClient(): Promise<PoolClient> {
    const pool = this.getPool();
    return pool.connect();
  }

  // ===========================================
  // TENANT-AWARE TRANSACTION METHODS
  // ===========================================

  /**
   * Execute a transaction with automatic tenant context
   */
  public async transaction<T>(
    callback: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.getClient();
    const tenantId = getCurrentTenantId();
    const systemUser = isSystemUser();

    try {
      await client.query('BEGIN');

      // Set tenant context for the entire transaction
      if (tenantId) {
        await client.query(getSetTenantContextSQL(tenantId));
      }

      if (systemUser) {
        await client.query(getEnableSystemModeSQL());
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

  /**
   * Execute a transaction with explicit tenant context
   */
  public async transactionWithTenant<T>(
    tenantId: string,
    callback: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.getClient();

    try {
      await client.query('BEGIN');
      await client.query(getSetTenantContextSQL(tenantId));

      const result = await callback(client);

      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.query(getClearTenantContextSQL());
      client.release();
    }
  }

  /**
   * Execute a transaction with system privileges (bypasses RLS)
   * Use with caution - for administrative operations only
   */
  public async transactionAsSystem<T>(
    callback: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.getClient();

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
}

export const postgresClient = PostgresClient.getInstance();

// ===================
// QUERY BUILDER HELPERS
// ===================

/**
 * Build INSERT query with returning clause
 */
export function buildInsertQuery(
  table: string,
  data: Record<string, any>,
  returning: string[] = ['*']
): { text: string; values: any[] } {
  const keys = Object.keys(data);
  const values = Object.values(data);
  const placeholders = keys.map((_, i) => `$${i + 1}`);

  const text = `
    INSERT INTO ${table} (${keys.join(', ')})
    VALUES (${placeholders.join(', ')})
    RETURNING ${returning.join(', ')}
  `;

  return { text, values };
}

/**
 * Build UPDATE query
 */
export function buildUpdateQuery(
  table: string,
  data: Record<string, any>,
  whereClause: string,
  whereParams: any[],
  returning: string[] = ['*']
): { text: string; values: any[] } {
  const keys = Object.keys(data);
  const values = Object.values(data);
  const setClause = keys.map((key, i) => `${key} = $${i + 1}`).join(', ');

  // Adjust parameter indices for WHERE clause
  const adjustedWhere = whereClause.replace(
    /\$(\d+)/g,
    (_, num) => `$${parseInt(num) + keys.length}`
  );

  const text = `
    UPDATE ${table}
    SET ${setClause}, updated_at = NOW()
    WHERE ${adjustedWhere}
    RETURNING ${returning.join(', ')}
  `;

  return { text, values: [...values, ...whereParams] };
}

/**
 * Build SELECT query with pagination
 */
export function buildSelectQuery(
  table: string,
  options: {
    columns?: string[];
    where?: string;
    whereParams?: any[];
    orderBy?: string;
    limit?: number;
    offset?: number;
  }
): { text: string; values: any[] } {
  const {
    columns = ['*'],
    where,
    whereParams = [],
    orderBy,
    limit,
    offset,
  } = options;

  let text = `SELECT ${columns.join(', ')} FROM ${table}`;
  const values: any[] = [...whereParams];

  if (where) {
    text += ` WHERE ${where}`;
  }

  if (orderBy) {
    text += ` ORDER BY ${orderBy}`;
  }

  if (limit !== undefined) {
    text += ` LIMIT $${values.length + 1}`;
    values.push(limit);
  }

  if (offset !== undefined) {
    text += ` OFFSET $${values.length + 1}`;
    values.push(offset);
  }

  return { text, values };
}

/**
 * Pagination helper
 */
export interface PaginationResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export async function paginatedQuery<T>(
  table: string,
  options: {
    columns?: string[];
    where?: string;
    whereParams?: any[];
    orderBy?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<PaginationResult<T>> {
  const { page = 1, pageSize = 20, where, whereParams = [], ...rest } = options;
  const offset = (page - 1) * pageSize;

  // Get total count
  let countQuery = `SELECT COUNT(*) FROM ${table}`;
  if (where) {
    countQuery += ` WHERE ${where}`;
  }
  const countResult = await postgresClient.query(countQuery, whereParams);
  const total = parseInt(countResult.rows[0].count, 10);

  // Get data
  const { text, values } = buildSelectQuery(table, {
    ...rest,
    where,
    whereParams,
    limit: pageSize,
    offset,
  });
  const dataResult = await postgresClient.query<T>(text, values);

  const totalPages = Math.ceil(total / pageSize);

  return {
    data: dataResult.rows,
    total,
    page,
    pageSize,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

// Helper function to connect from environment
export async function connectPostgres(): Promise<Pool> {
  const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (connectionString) {
    return postgresClient.connect({ connectionString });
  }
  return postgresClient.connect();
}

// ===================
// TENANT CONTEXT EXPORTS
// ===================

export {
  tenantContextStorage,
  getCurrentTenantContext,
  getCurrentTenantId,
  isSystemUser,
  runWithTenantContext,
  TenantContext,
};

export default postgresClient;
