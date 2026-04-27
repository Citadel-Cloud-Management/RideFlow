/**
 * Layer 3: Long-Term Memory — PostgreSQL persistent user/tenant data.
 *
 * Stored with RLS for tenant isolation. Supports confidence-based updates,
 * access tracking, namespaced storage, and GDPR erasure.
 * Ported from citadel-saas-factory/backbone/memory/long_term_memory.py
 */

import type { Pool, PoolClient } from 'pg';
import pino from 'pino';
import type { LongTermEntry, MemoryLayerInterface } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.long_term' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface LongTermConfig {
  readonly tableName: string;
  readonly maxEntriesPerUser: number;
  readonly decayEnabled: boolean;
  readonly decayHalfLifeDays: number;
  readonly mergeStrategy: 'last_write_wins' | 'confidence_max';
}

export const DEFAULT_LONG_TERM_CONFIG: LongTermConfig = {
  tableName: 'long_term_memory',
  maxEntriesPerUser: 10_000,
  decayEnabled: true,
  decayHalfLifeDays: 90,
  mergeStrategy: 'last_write_wins',
};

// ---------------------------------------------------------------------------
// Namespaces
// ---------------------------------------------------------------------------

const NAMESPACES = ['preferences', 'facts', 'corrections', 'feedback', 'general'] as const;

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class LongTermMemoryManager
  implements MemoryLayerInterface<LongTermEntry, ReadonlyArray<LongTermEntry>>
{
  private readonly config: LongTermConfig;
  private readonly pool: Pool;

  constructor(pool: Pool, config: LongTermConfig = DEFAULT_LONG_TERM_CONFIG) {
    this.pool = pool;
    this.config = config;
  }

  async remember(
    tenantId: string,
    userId: string,
    key: string,
    value: unknown,
    namespace: string = 'general',
    confidence: number = 1.0,
    source: string = '',
    tags: ReadonlyArray<string> = [],
  ): Promise<LongTermEntry> {
    if (this.config.mergeStrategy === 'confidence_max') {
      const existing = await this.recall(tenantId, userId, key);
      if (existing && existing.confidence > confidence) {
        logger.debug({ key }, 'Skipped lower-confidence update');
        return existing;
      }
    }

    const entry: LongTermEntry = {
      entryId: generateId(),
      tenantId,
      userId,
      namespace,
      key,
      value,
      confidence,
      source,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      accessCount: 0,
      tags: [...tags],
    };

    await this.pool.query(
      `INSERT INTO ${this.config.tableName}
        (entry_id, tenant_id, user_id, namespace, key, value,
         confidence, source, created_at, updated_at, access_count, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (tenant_id, user_id, key)
       DO UPDATE SET
         value = EXCLUDED.value,
         confidence = EXCLUDED.confidence,
         updated_at = now(),
         access_count = ${this.config.tableName}.access_count + 1,
         tags = EXCLUDED.tags`,
      [
        entry.entryId, tenantId, userId, namespace, key,
        JSON.stringify(value), confidence, source,
        entry.createdAt, entry.updatedAt, entry.accessCount,
        tags,
      ],
    );

    logger.info({ key, namespace, userId }, 'Stored in long-term memory');
    return entry;
  }

  async recall(tenantId: string, userId: string, key: string): Promise<LongTermEntry | null> {
    const result = await this.pool.query(
      `UPDATE ${this.config.tableName}
       SET access_count = access_count + 1
       WHERE tenant_id = $1 AND user_id = $2 AND key = $3
       RETURNING *`,
      [tenantId, userId, key],
    );
    return result.rows.length > 0 ? this.rowToEntry(result.rows[0]) : null;
  }

  async search(
    tenantId: string,
    userId: string,
    query: string,
    limit: number = 20,
  ): Promise<ReadonlyArray<LongTermEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND user_id = $2
         AND (key ILIKE $3 OR value::text ILIKE $3)
       ORDER BY updated_at DESC LIMIT $4`,
      [tenantId, userId, `%${query}%`, limit],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async forget(tenantId: string, userId: string, key: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM ${this.config.tableName} WHERE tenant_id = $1 AND user_id = $2 AND key = $3`,
      [tenantId, userId, key],
    );
    const deleted = (result.rowCount ?? 0) > 0;
    if (deleted) {
      logger.info({ key, userId }, 'Memory forgotten (GDPR erasure)');
    }
    return deleted;
  }

  async getUserProfile(
    tenantId: string,
    userId: string,
  ): Promise<Record<string, ReadonlyArray<LongTermEntry>>> {
    const profile: Record<string, ReadonlyArray<LongTermEntry>> = {};

    for (const ns of NAMESPACES) {
      const result = await this.pool.query(
        `SELECT * FROM ${this.config.tableName}
         WHERE tenant_id = $1 AND user_id = $2 AND namespace = $3
         ORDER BY updated_at DESC`,
        [tenantId, userId, ns],
      );
      if (result.rows.length > 0) {
        profile[ns] = result.rows.map((r) => this.rowToEntry(r));
      }
    }

    return profile;
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: LongTermEntry): Promise<void> {
    await this.remember(
      tenantId, data.userId, data.key, data.value,
      data.namespace, data.confidence, data.source, data.tags,
    );
  }

  async retrieve(tenantId: string, userId: string): Promise<ReadonlyArray<LongTermEntry>> {
    const profile = await this.getUserProfile(tenantId, userId);
    return Object.values(profile).flat();
  }

  async clear(tenantId: string, userId: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM ${this.config.tableName} WHERE tenant_id = $1 AND user_id = $2`,
      [tenantId, userId],
    );
    logger.info({ tenantId, userId }, 'All long-term memories cleared');
  }

  // -- Private ---------------------------------------------------------------

  private rowToEntry(row: Record<string, unknown>): LongTermEntry {
    return {
      entryId: row.entry_id as string,
      tenantId: row.tenant_id as string,
      userId: row.user_id as string,
      namespace: row.namespace as string,
      key: row.key as string,
      value: row.value,
      confidence: row.confidence as number,
      source: row.source as string,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      accessCount: row.access_count as number,
      tags: (row.tags as string[]) ?? [],
    };
  }
}
