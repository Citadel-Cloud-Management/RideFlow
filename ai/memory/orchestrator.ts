/**
 * Memory Orchestrator — coordinates all 8 memory layers.
 *
 * Single entry point for all memory operations during an LLM call.
 * Assembles context from all layers pre-inference, manages writes post-inference,
 * and handles the personalization pipeline.
 * Ported from citadel-saas-factory/backbone/memory/orchestrator.py
 */

import pino from 'pino';
import type {
  EntityProfile,
  EntityRelationship,
  EpisodicEntry,
  LongTermEntry,
  MemoryContext,
  ProcedureEntry,
  SemanticSearchResult,
  SharedMemoryEntry,
  ShortTermEntry,
} from './schemas.js';
import type { WorkingMemoryManager, WorkingMemoryState } from './layers/working-memory.js';
import type { ShortTermMemoryManager } from './layers/short-term-memory.js';
import type { LongTermMemoryManager } from './layers/long-term-memory.js';
import type { EpisodicMemoryManager } from './layers/episodic-memory.js';
import type { SemanticMemoryManager } from './layers/semantic-memory.js';
import type { ProceduralMemoryManager } from './layers/procedural-memory.js';
import type { EntityMemoryManager } from './layers/entity-memory.js';
import type { SharedMemoryManager } from './layers/shared-memory.js';

const logger = pino({ name: 'memory.orchestrator' });

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

export class MemoryOrchestrator {
  private readonly working: WorkingMemoryManager;
  private readonly shortTerm: ShortTermMemoryManager;
  private readonly longTerm: LongTermMemoryManager;
  private readonly episodic: EpisodicMemoryManager;
  private readonly semantic: SemanticMemoryManager;
  private readonly procedural: ProceduralMemoryManager;
  private readonly entity: EntityMemoryManager;
  private readonly shared: SharedMemoryManager;

  constructor(layers: {
    readonly working: WorkingMemoryManager;
    readonly shortTerm: ShortTermMemoryManager;
    readonly longTerm: LongTermMemoryManager;
    readonly episodic: EpisodicMemoryManager;
    readonly semantic: SemanticMemoryManager;
    readonly procedural: ProceduralMemoryManager;
    readonly entity: EntityMemoryManager;
    readonly shared: SharedMemoryManager;
  }) {
    this.working = layers.working;
    this.shortTerm = layers.shortTerm;
    this.longTerm = layers.longTerm;
    this.episodic = layers.episodic;
    this.semantic = layers.semantic;
    this.procedural = layers.procedural;
    this.entity = layers.entity;
    this.shared = layers.shared;
  }

  /**
   * Assemble full context from all 8 memory layers.
   *
   * Called before every LLM invocation. Returns a MemoryContext with all
   * relevant information, budgeted to fit within the context window.
   */
  async assembleContext(params: {
    readonly tenantId: string;
    readonly userId: string;
    readonly sessionId: string;
    readonly query: string;
    readonly systemPrompt?: string;
    readonly agentId?: string;
    readonly semanticCollection?: string;
  }): Promise<MemoryContext> {
    const {
      tenantId, userId, sessionId, query,
      systemPrompt = '', agentId = '', semanticCollection = 'default',
    } = params;

    let state = this.working.createState();

    // L1: Working memory — system prompt
    if (systemPrompt) {
      state = this.working.addEntry(state, this.working.createEntry(
        'system', systemPrompt, estimateTokens(systemPrompt), 100,
      ));
    }

    // L7: Entity profile — inject user context early
    const entityData = await this.entity.getWithRelationships(tenantId, userId);
    if (entityData) {
      const entityContext = formatEntityContext(entityData.profile, entityData.relationships);
      state = this.working.addEntry(state, this.working.createEntry(
        'system', entityContext, estimateTokens(entityContext), 80,
      ));
    }

    // L3: Long-term memory — user preferences and facts
    const userMemories = await this.longTerm.getUserProfile(tenantId, userId);
    const ltmContext = formatLongTermContext(userMemories);
    if (ltmContext) {
      state = this.working.addEntry(state, this.working.createEntry(
        'system', ltmContext, estimateTokens(ltmContext), 70,
      ));
    }

    // L5: Semantic memory — RAG retrieval
    const semanticResults = await this.semantic.search(tenantId, query, semanticCollection);
    if (semanticResults.length > 0) {
      const ragContext = formatSemanticContext(semanticResults);
      state = this.working.addEntry(state, this.working.createEntry(
        'system', ragContext, estimateTokens(ragContext), 60,
      ));
    }

    // L6: Procedural memory — applicable workflows
    const procedures = await this.procedural.findApplicable(tenantId, query);
    if (procedures.length > 0) {
      const procContext = formatProceduralContext(procedures);
      state = this.working.addEntry(state, this.working.createEntry(
        'system', procContext, estimateTokens(procContext), 50,
      ));
    }

    // L4: Episodic memory — relevant past interactions
    const recentEpisodes = await this.episodic.getUserTimeline(tenantId, userId, 10);
    if (recentEpisodes.length > 0) {
      const epContext = formatEpisodicContext(recentEpisodes);
      state = this.working.addEntry(state, this.working.createEntry(
        'system', epContext, estimateTokens(epContext), 40,
      ));
    }

    // L8: Shared memory — multi-agent state
    let sharedEntries: ReadonlyArray<SharedMemoryEntry> = [];
    if (agentId) {
      sharedEntries = await this.shared.listNamespace(tenantId, 'global');
      if (sharedEntries.length > 0) {
        const sharedContext = formatSharedContext(sharedEntries);
        state = this.working.addEntry(state, this.working.createEntry(
          'system', sharedContext, estimateTokens(sharedContext), 30,
        ));
      }
    }

    // L2: Short-term memory — recent conversation turns
    const recentTurns = await this.shortTerm.getContext(tenantId, sessionId);
    for (const turn of recentTurns) {
      state = this.working.addEntry(state, this.working.createEntry(
        turn.role as 'user' | 'assistant' | 'system' | 'tool',
        turn.content,
        turn.tokenCount,
        90,
      ));
    }

    // Add current query
    state = this.working.addEntry(state, this.working.createEntry(
      'user', query, estimateTokens(query), 100,
    ));

    // Truncate and build messages
    const messages = this.working.buildMessages(state);

    const layersActive = [
      true,
      recentTurns.length > 0,
      Object.keys(userMemories).length > 0,
      recentEpisodes.length > 0,
      semanticResults.length > 0,
      procedures.length > 0,
      entityData !== null,
      sharedEntries.length > 0,
    ].filter(Boolean).length;

    logger.info({
      layersActive,
      totalEntries: state.entries.length,
      totalTokens: state.totalTokens,
    }, 'Context assembled');

    return {
      workingMessages: messages,
      shortTermTurns: recentTurns.map((t) => ({ role: t.role, content: t.content })),
      longTermFacts: Object.fromEntries(
        Object.entries(userMemories).map(([ns, entries]) => [
          ns,
          entries.map((e) => ({ key: e.key, value: e.value })),
        ]),
      ),
      relevantEpisodes: recentEpisodes.map((e) => ({ summary: e.summary, kind: e.kind })),
      semanticChunks: semanticResults.map((r) => ({ content: r.chunk.content, score: r.score })),
      applicableProcedures: procedures.map((p) => ({ name: p.name, steps: [...p.steps] })),
      entityProfile: entityData ?? {},
      sharedState: Object.fromEntries(sharedEntries.map((e) => [e.key, e.value])),
      totalTokensUsed: state.totalTokens,
    };
  }

  /**
   * Write back to memory layers after LLM inference.
   *
   * Called after every successful LLM response.
   */
  async postInference(params: {
    readonly tenantId: string;
    readonly userId: string;
    readonly sessionId: string;
    readonly userMessage: string;
    readonly assistantResponse: string;
    readonly agentId?: string;
    readonly durationMs?: number;
  }): Promise<void> {
    const {
      tenantId, userId, sessionId,
      userMessage, assistantResponse,
      agentId = '', durationMs = 0,
    } = params;

    // L2: Append to short-term memory
    await this.shortTerm.addTurn(
      tenantId, sessionId, 'user', userMessage, estimateTokens(userMessage),
    );
    await this.shortTerm.addTurn(
      tenantId, sessionId, 'assistant', assistantResponse, estimateTokens(assistantResponse),
    );

    // L4: Record episode
    await this.episodic.record({
      tenantId,
      userId,
      sessionId,
      kind: 'conversation',
      summary: userMessage.slice(0, 200),
      detail: { responseLength: assistantResponse.length },
      actors: agentId ? [agentId] : [],
      outcome: 'success',
      durationMs,
    });

    logger.debug({ sessionId }, 'Post-inference writes complete');
  }
}

// ---------------------------------------------------------------------------
// Context formatters (pure functions)
// ---------------------------------------------------------------------------

function estimateTokens(text: string): number {
  return Math.ceil(text.split(/\s+/).length * 1.3);
}

function formatEntityContext(
  profile: EntityProfile,
  relationships: ReadonlyArray<EntityRelationship>,
): string {
  const lines = [`[User Profile] Name: ${profile.name}`];

  if (Object.keys(profile.attributes).length > 0) {
    for (const [k, v] of Object.entries(profile.attributes)) {
      lines.push(`  ${k}: ${String(v)}`);
    }
  }

  if (Object.keys(profile.preferences).length > 0) {
    lines.push('Preferences:');
    for (const [k, v] of Object.entries(profile.preferences)) {
      lines.push(`  ${k}: ${String(v)}`);
    }
  }

  if (relationships.length > 0) {
    lines.push('Relationships:');
    for (const r of relationships.slice(0, 10)) {
      lines.push(`  ${r.relation}: ${r.name}`);
    }
  }

  return lines.join('\n');
}

function formatLongTermContext(
  memories: Record<string, ReadonlyArray<LongTermEntry>>,
): string {
  if (Object.keys(memories).length === 0) {
    return '';
  }

  const lines = ['[User Memory]'];
  for (const [namespace, entries] of Object.entries(memories)) {
    for (const entry of entries.slice(0, 10)) {
      lines.push(`  [${namespace}] ${entry.key}: ${String(entry.value)}`);
    }
  }
  return lines.join('\n');
}

function formatSemanticContext(results: ReadonlyArray<SemanticSearchResult>): string {
  const lines = ['[Relevant Knowledge]'];
  for (const r of results.slice(0, 5)) {
    lines.push(`  (score: ${r.score.toFixed(2)}) ${r.chunk.content.slice(0, 500)}`);
  }
  return lines.join('\n');
}

function formatProceduralContext(procedures: ReadonlyArray<ProcedureEntry>): string {
  const lines = ['[Available Procedures]'];
  for (const p of procedures.slice(0, 3)) {
    lines.push(`  ${p.name}: ${p.description}`);
  }
  return lines.join('\n');
}

function formatEpisodicContext(episodes: ReadonlyArray<EpisodicEntry>): string {
  const lines = ['[Recent History]'];
  for (const ep of episodes.slice(0, 5)) {
    lines.push(`  [${ep.kind}] ${ep.summary.slice(0, 100)}`);
  }
  return lines.join('\n');
}

function formatSharedContext(entries: ReadonlyArray<SharedMemoryEntry>): string {
  const lines = ['[Shared Agent State]'];
  for (const e of entries.slice(0, 10)) {
    lines.push(`  ${e.key}: ${String(e.value)}`);
  }
  return lines.join('\n');
}
