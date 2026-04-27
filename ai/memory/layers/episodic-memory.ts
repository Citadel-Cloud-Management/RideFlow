/**
 * Layer 4: Episodic Memory — PostgreSQL event timeline with temporal queries.
 *
 * Append-only event log. Each episode represents a significant interaction:
 * conversations, tool calls, errors, deployments, decisions, feedback.
 * Ported from citadel-saas-factory/backbone/memory/episodic_memory.py
 */

import type { Pool } from 'pg';
import pino from 'pino';
import type { EpisodicEntry, EpisodeKind, MemoryLayerInterface } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.episodic' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface EpisodicConfig {
  readonly tableName: string;
  readonly retentionDays: number;
  readonly enableEmbedding: boolean;
}

export const DEFAULT_EPISODIC_CONFIG: EpisodicConfig = {
  tableName: 'episodic_memory',
  retentionDays: 365,
  enableEmbedding: true,
};

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class EpisodicMemoryManager
  implements MemoryLayerInterface<EpisodicEntry, ReadonlyArray<EpisodicEntry>>
{
  private readonly config: EpisodicConfig;
  private readonly pool: Pool;

  constructor(pool: Pool, config: EpisodicConfig = DEFAULT_EPISODIC_CONFIG) {
    this.pool = pool;
    this.config = config;
  }

  async record(params: {
    readonly tenantId: string;
    readonly userId: string;
    readonly sessionId: string;
    readonly kind: EpisodeKind;
    readonly summary: string;
    readonly detail?: Readonly<Record<string, unknown>>;
    readonly actors?: ReadonlyArray<string>;
    readonly outcome?: string;
    readonly durationMs?: number;
    readonly tags?: ReadonlyArray<string>;
  }): Promise<EpisodicEntry> {
    const entry: EpisodicEntry = {
      entryId: generateId(),
      tenantId: params.tenantId,
      userId: params.userId,
      sessionId: params.sessionId,
      kind: params.kind,
      summary: params.summary,
      detail: params.detail ?? {},
      actors: params.actors ?? [],
      outcome: params.outcome ?? 'success',
      durationMs: params.durationMs ?? 0,
      createdAt: nowIso(),
      embeddingId: '',
      tags: params.tags ?? [],
    };

    await this.pool.query(
      `INSERT INTO ${this.config.tableName}
        (entry_id, tenant_id, user_id, session_id, kind, summary,
         detail, actors, outcome, duration_ms, created_at, embedding_id, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        entry.entryId, entry.tenantId, entry.userId, entry.sessionId,
        entry.kind, entry.summary, JSON.stringify(entry.detail),
        [...entry.actors], entry.outcome, entry.durationMs,
        entry.createdAt, entry.embeddingId, [...entry.tags],
      ],
    );

    logger.info({ kind: entry.kind, summary: entry.summary.slice(0, 80) }, 'Episode recorded');
    return entry;
  }

  async getUserTimeline(
    tenantId: string,
    userId: string,
    limit: number = 50,
  ): Promise<ReadonlyArray<EpisodicEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND user_id = $2
       ORDER BY created_at DESC LIMIT $3`,
      [tenantId, userId, limit],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async getSessionReplay(
    tenantId: string,
    sessionId: string,
  ): Promise<ReadonlyArray<EpisodicEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND session_id = $2
       ORDER BY created_at ASC`,
      [tenantId, sessionId],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async getByKind(
    tenantId: string,
    kind: EpisodeKind,
    limit: number = 20,
  ): Promise<ReadonlyArray<EpisodicEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND kind = $2
       ORDER BY created_at DESC LIMIT $3`,
      [tenantId, kind, limit],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async searchByTimeRange(
    tenantId: string,
    start: string,
    end: string,
    limit: number = 50,
  ): Promise<ReadonlyArray<EpisodicEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND created_at BETWEEN $2 AND $3
       ORDER BY created_at DESC LIMIT $4`,
      [tenantId, start, end, limit],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async getErrors(tenantId: string, limit: number = 20): Promise<ReadonlyArray<EpisodicEntry>> {
    return this.getByKind(tenantId, 'error', limit);
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: EpisodicEntry): Promise<void> {
    await this.record({
      tenantId,
      userId: data.userId,
      sessionId: data.sessionId,
      kind: data.kind,
      summary: data.summary,
      detail: data.detail,
      actors: data.actors,
      outcome: data.outcome,
      durationMs: data.durationMs,
      tags: data.tags,
    });
  }

  async retrieve(tenantId: string, userId: string): Promise<ReadonlyArray<EpisodicEntry>> {
    return this.getUserTimeline(tenantId, userId);
  }

  async clear(tenantId: string, sessionId: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM ${this.config.tableName} WHERE tenant_id = $1 AND session_id = $2`,
      [tenantId, sessionId],
    );
    logger.info({ tenantId, sessionId }, 'Episodic memory cleared for session');
  }

  // -- Private ---------------------------------------------------------------

  private rowToEntry(row: Record<string, unknown>): EpisodicEntry {
    return {
      entryId: row.entry_id as string,
      tenantId: row.tenant_id as string,
      userId: row.user_id as string,
      sessionId: row.session_id as string,
      kind: row.kind as EpisodeKind,
      summary: row.summary as string,
      detail: (row.detail as Record<string, unknown>) ?? {},
      actors: (row.actors as string[]) ?? [],
      outcome: (row.outcome as string) ?? '',
      durationMs: (row.duration_ms as number) ?? 0,
      createdAt: String(row.created_at),
      embeddingId: (row.embedding_id as string) ?? '',
      tags: (row.tags as string[]) ?? [],
    };
  }
}
