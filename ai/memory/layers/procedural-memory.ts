/**
 * Layer 6: Procedural Memory — PostgreSQL workflow patterns and learned procedures.
 *
 * Stores learned sequences of actions that agents have successfully executed.
 * Enables agents to recall "how to do things" rather than "what things are."
 * Ported from citadel-saas-factory/backbone/memory/procedural_memory.py
 */

import type { Pool } from 'pg';
import pino from 'pino';
import type {
  MemoryLayerInterface,
  ProcedureEntry,
  ProcedureStep,
  ProcedureType,
} from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.procedural' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface ProceduralConfig {
  readonly tableName: string;
  readonly autoLearn: boolean;
  readonly minExecutionsToLearn: number;
  readonly successRateThreshold: number;
}

export const DEFAULT_PROCEDURAL_CONFIG: ProceduralConfig = {
  tableName: 'procedural_memory',
  autoLearn: true,
  minExecutionsToLearn: 3,
  successRateThreshold: 0.8,
};

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class ProceduralMemoryManager
  implements MemoryLayerInterface<ProcedureEntry, ReadonlyArray<ProcedureEntry>>
{
  private readonly config: ProceduralConfig;
  private readonly pool: Pool;

  constructor(pool: Pool, config: ProceduralConfig = DEFAULT_PROCEDURAL_CONFIG) {
    this.pool = pool;
    this.config = config;
  }

  async register(params: {
    readonly tenantId: string;
    readonly name: string;
    readonly procedureType: ProcedureType;
    readonly steps: ReadonlyArray<ProcedureStep>;
    readonly description?: string;
    readonly triggerConditions?: ReadonlyArray<string>;
    readonly toolsRequired?: ReadonlyArray<string>;
    readonly tags?: ReadonlyArray<string>;
  }): Promise<ProcedureEntry> {
    const now = nowIso();
    const entry: ProcedureEntry = {
      procedureId: generateId(),
      tenantId: params.tenantId,
      name: params.name,
      procedureType: params.procedureType,
      description: params.description ?? '',
      steps: [...params.steps],
      triggerConditions: params.triggerConditions ?? [],
      toolsRequired: params.toolsRequired ?? [],
      successRate: 0,
      avgDurationMs: 0,
      executionCount: 0,
      lastExecutedAt: '',
      createdAt: now,
      updatedAt: now,
      tags: params.tags ?? [],
    };

    await this.pool.query(
      `INSERT INTO ${this.config.tableName}
        (procedure_id, tenant_id, name, procedure_type, description,
         steps, trigger_conditions, tools_required, success_rate,
         avg_duration_ms, execution_count, last_executed_at,
         created_at, updated_at, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (procedure_id) DO UPDATE SET
         steps = EXCLUDED.steps,
         description = EXCLUDED.description,
         updated_at = now()`,
      [
        entry.procedureId, entry.tenantId, entry.name,
        entry.procedureType, entry.description,
        JSON.stringify(entry.steps), [...entry.triggerConditions],
        [...entry.toolsRequired], entry.successRate,
        entry.avgDurationMs, entry.executionCount,
        entry.lastExecutedAt || null,
        entry.createdAt, entry.updatedAt, [...entry.tags],
      ],
    );

    logger.info({ name: entry.name, type: entry.procedureType }, 'Procedure registered');
    return entry;
  }

  async findApplicable(
    tenantId: string,
    context: string,
  ): Promise<ReadonlyArray<ProcedureEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND trigger_conditions && ARRAY[$2]
       ORDER BY success_rate DESC, execution_count DESC`,
      [tenantId, context],
    );

    return result.rows
      .map((r) => this.rowToEntry(r))
      .filter((p) => p.successRate >= this.config.successRateThreshold);
  }

  async findByType(
    tenantId: string,
    procedureType: ProcedureType,
  ): Promise<ReadonlyArray<ProcedureEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND procedure_type = $2
       ORDER BY execution_count DESC`,
      [tenantId, procedureType],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async findByTools(
    tenantId: string,
    tools: ReadonlyArray<string>,
  ): Promise<ReadonlyArray<ProcedureEntry>> {
    const result = await this.pool.query(
      `SELECT * FROM ${this.config.tableName}
       WHERE tenant_id = $1 AND tools_required && $2
       ORDER BY success_rate DESC`,
      [tenantId, [...tools]],
    );
    return result.rows.map((r) => this.rowToEntry(r));
  }

  async recordExecution(
    procedureId: string,
    success: boolean,
    durationMs: number,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE ${this.config.tableName} SET
         execution_count = execution_count + 1,
         success_rate = (success_rate * execution_count + $2) / (execution_count + 1),
         avg_duration_ms = (avg_duration_ms * execution_count + $3) / (execution_count + 1),
         last_executed_at = now(),
         updated_at = now()
       WHERE procedure_id = $1`,
      [procedureId, success ? 1.0 : 0.0, durationMs],
    );
    logger.debug({ procedureId, success }, 'Procedure execution recorded');
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: ProcedureEntry): Promise<void> {
    await this.register({
      tenantId,
      name: data.name,
      procedureType: data.procedureType,
      steps: data.steps,
      description: data.description,
      triggerConditions: data.triggerConditions,
      toolsRequired: data.toolsRequired,
      tags: data.tags,
    });
  }

  async retrieve(tenantId: string, context: string): Promise<ReadonlyArray<ProcedureEntry>> {
    return this.findApplicable(tenantId, context);
  }

  async clear(tenantId: string, procedureId: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM ${this.config.tableName} WHERE tenant_id = $1 AND procedure_id = $2`,
      [tenantId, procedureId],
    );
    logger.info({ tenantId, procedureId }, 'Procedure cleared');
  }

  // -- Private ---------------------------------------------------------------

  private rowToEntry(row: Record<string, unknown>): ProcedureEntry {
    return {
      procedureId: row.procedure_id as string,
      tenantId: row.tenant_id as string,
      name: row.name as string,
      procedureType: row.procedure_type as ProcedureType,
      description: (row.description as string) ?? '',
      steps: (row.steps as ProcedureStep[]) ?? [],
      triggerConditions: (row.trigger_conditions as string[]) ?? [],
      toolsRequired: (row.tools_required as string[]) ?? [],
      successRate: (row.success_rate as number) ?? 0,
      avgDurationMs: (row.avg_duration_ms as number) ?? 0,
      executionCount: (row.execution_count as number) ?? 0,
      lastExecutedAt: String(row.last_executed_at ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      tags: (row.tags as string[]) ?? [],
    };
  }
}
