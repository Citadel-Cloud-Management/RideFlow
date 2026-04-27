/**
 * Layer 7: Entity Memory — entity profiles with relationship tracking.
 *
 * Relational storage in PostgreSQL for structured profiles of users, orgs,
 * products, and agents. Supports relationship graphs and GDPR erasure.
 * Ported from citadel-saas-factory/backbone/memory/entity_memory.py
 */

import type { Pool } from 'pg';
import pino from 'pino';
import type {
  EntityProfile,
  EntityRelationship,
  EntityType,
  MemoryLayerInterface,
} from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.entity' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface EntityConfig {
  readonly tableName: string;
  readonly relationshipsTableName: string;
  readonly maxRelationshipsPerEntity: number;
  readonly autoExtract: boolean;
}

export const DEFAULT_ENTITY_CONFIG: EntityConfig = {
  tableName: 'entity_profiles',
  relationshipsTableName: 'entity_relationships',
  maxRelationshipsPerEntity: 500,
  autoExtract: true,
};

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class EntityMemoryManager
  implements MemoryLayerInterface<EntityProfile, EntityProfile | null>
{
  private readonly config: EntityConfig;
  private readonly pool: Pool;

  constructor(pool: Pool, config: EntityConfig = DEFAULT_ENTITY_CONFIG) {
    this.pool = pool;
    this.config = config;
  }

  async upsertEntity(params: {
    readonly tenantId: string;
    readonly entityType: EntityType;
    readonly name: string;
    readonly attributes?: Readonly<Record<string, unknown>>;
    readonly preferences?: Readonly<Record<string, unknown>>;
    readonly entityId?: string;
    readonly tags?: ReadonlyArray<string>;
  }): Promise<EntityProfile> {
    const now = nowIso();
    const profile: EntityProfile = {
      entityId: params.entityId ?? generateId(),
      tenantId: params.tenantId,
      entityType: params.entityType,
      name: params.name,
      attributes: params.attributes ?? {},
      relationships: [],
      preferences: params.preferences ?? {},
      historySummary: '',
      firstSeenAt: now,
      lastSeenAt: now,
      interactionCount: 0,
      tags: params.tags ?? [],
    };

    await this.pool.query(
      `INSERT INTO ${this.config.tableName}
        (entity_id, tenant_id, entity_type, name, attributes,
         preferences, history_summary, first_seen_at, last_seen_at,
         interaction_count, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (entity_id) DO UPDATE SET
         name = EXCLUDED.name,
         attributes = ${this.config.tableName}.attributes || EXCLUDED.attributes,
         preferences = ${this.config.tableName}.preferences || EXCLUDED.preferences,
         last_seen_at = now(),
         interaction_count = ${this.config.tableName}.interaction_count + 1,
         tags = EXCLUDED.tags`,
      [
        profile.entityId, profile.tenantId, profile.entityType,
        profile.name, JSON.stringify(profile.attributes),
        JSON.stringify(profile.preferences), profile.historySummary,
        profile.firstSeenAt, profile.lastSeenAt,
        profile.interactionCount, [...profile.tags],
      ],
    );

    logger.info({ name: profile.name, type: profile.entityType }, 'Entity upserted');
    return profile;
  }

  async getEntity(tenantId: string, entityId: string): Promise<EntityProfile | null> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND entity_id = $2`,
      [tenantId, entityId],
    );
    return result.rows.length > 0 ? this.rowToProfile(result.rows[0]) : null;
  }

  async getWithRelationships(
    tenantId: string,
    entityId: string,
  ): Promise<{ readonly profile: EntityProfile; readonly relationships: ReadonlyArray<EntityRelationship> } | null> {
    const profile = await this.getEntity(tenantId, entityId);
    if (!profile) {
      return null;
    }
    const relationships = await this.getRelationships(tenantId, entityId);
    return { profile, relationships };
  }

  async linkEntities(
    tenantId: string,
    fromId: string,
    toId: string,
    relation: string,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO ${this.config.relationshipsTableName}
        (tenant_id, from_id, to_id, relation)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, from_id, to_id, relation) DO NOTHING`,
      [tenantId, fromId, toId, relation],
    );
    logger.info({ fromId, toId, relation }, 'Entities linked');
  }

  async searchEntities(
    tenantId: string,
    query: string,
    limit: number = 20,
  ): Promise<ReadonlyArray<EntityProfile>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1
         AND (name ILIKE $2 OR attributes::text ILIKE $2)
       ORDER BY interaction_count DESC LIMIT $3`,
      [tenantId, `%${query}%`, limit],
    );
    return result.rows.map((r) => this.rowToProfile(r));
  }

  async findByType(
    tenantId: string,
    entityType: EntityType,
    limit: number = 50,
  ): Promise<ReadonlyArray<EntityProfile>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND entity_type = $2
       ORDER BY interaction_count DESC LIMIT $3`,
      [tenantId, entityType, limit],
    );
    return result.rows.map((r) => this.rowToProfile(r));
  }

  async deleteEntity(tenantId: string, entityId: string): Promise<boolean> {
    await this.pool.query(
      `DELETE FROM ${this.config.relationshipsTableName}
       WHERE tenant_id = $1 AND (from_id = $2 OR to_id = $2)`,
      [tenantId, entityId],
    );
    const result = await this.pool.query(
      `DELETE FROM ${this.config.tableName} WHERE tenant_id = $1 AND entity_id = $2`,
      [tenantId, entityId],
    );
    const deleted = (result.rowCount ?? 0) > 0;
    if (deleted) {
      logger.info({ entityId }, 'Entity deleted (GDPR erasure)');
    }
    return deleted;
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: EntityProfile): Promise<void> {
    await this.upsertEntity({
      tenantId,
      entityType: data.entityType,
      name: data.name,
      attributes: data.attributes,
      preferences: data.preferences,
      entityId: data.entityId,
      tags: data.tags,
    });
  }

  async retrieve(tenantId: string, entityId: string): Promise<EntityProfile | null> {
    return this.getEntity(tenantId, entityId);
  }

  async clear(tenantId: string, entityId: string): Promise<void> {
    await this.deleteEntity(tenantId, entityId);
  }

  // -- Private ---------------------------------------------------------------

  private async getRelationships(
    tenantId: string,
    entityId: string,
  ): Promise<ReadonlyArray<EntityRelationship>> {
    const result = await this.pool.query(
      `SELECT r.relation, r.to_id, e.name, e.entity_type
       FROM ${this.config.relationshipsTableName} r
       JOIN ${this.config.tableName} e ON r.to_id = e.entity_id
       WHERE r.tenant_id = $1 AND r.from_id = $2`,
      [tenantId, entityId],
    );
    return result.rows.map((r) => ({
      relation: r.relation as string,
      toId: r.to_id as string,
      name: r.name as string,
      type: r.entity_type as string,
    }));
  }

  private rowToProfile(row: Record<string, unknown>): EntityProfile {
    return {
      entityId: row.entity_id as string,
      tenantId: row.tenant_id as string,
      entityType: row.entity_type as EntityType,
      name: row.name as string,
      attributes: (row.attributes as Record<string, unknown>) ?? {},
      relationships: [],
      preferences: (row.preferences as Record<string, unknown>) ?? {},
      historySummary: (row.history_summary as string) ?? '',
      firstSeenAt: String(row.first_seen_at),
      lastSeenAt: String(row.last_seen_at),
      interactionCount: (row.interaction_count as number) ?? 0,
      tags: (row.tags as string[]) ?? [],
    };
  }
}
