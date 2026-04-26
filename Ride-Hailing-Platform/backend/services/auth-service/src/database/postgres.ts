import { Pool, QueryResult } from 'pg';
import { config } from '../config';
import { logger } from '../config/logger';

let pool: Pool | null = null;

export async function connectPostgres(): Promise<Pool> {
  if (pool) return pool;

  pool = new Pool({
    connectionString: config.database.url,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  });

  // Test connection
  const client = await pool.connect();
  try {
    await client.query('SELECT NOW()');
    logger.info('PostgreSQL connection established');
  } finally {
    client.release();
  }

  return pool;
}

export function getPool(): Pool {
  if (!pool) {
    throw new Error('PostgreSQL not connected. Call connectPostgres first.');
  }
  return pool;
}

export async function disconnectPostgres(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    logger.info('PostgreSQL connection closed');
  }
}

// Postgres client wrapper for queries
export const postgresClient = {
  async query(text: string, params?: any[]): Promise<QueryResult> {
    return getPool().query(text, params);
  },
};
