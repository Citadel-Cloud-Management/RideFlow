/**
 * Data models for the 8-layer AI memory architecture.
 *
 * Each memory layer has its own schema. All interfaces are readonly (immutable).
 * Ported from citadel-saas-factory/backbone/memory/schemas.py
 */

import { randomUUID } from 'crypto';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function generateId(): string {
  return randomUUID().replace(/-/g, '').slice(0, 16);
}

export function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const MemoryLayer = {
  WORKING: 'working',
  SHORT_TERM: 'short_term',
  LONG_TERM: 'long_term',
  EPISODIC: 'episodic',
  SEMANTIC: 'semantic',
  PROCEDURAL: 'procedural',
  ENTITY: 'entity',
  SHARED: 'shared',
} as const;
export type MemoryLayer = (typeof MemoryLayer)[keyof typeof MemoryLayer];

export const EntityType = {
  USER: 'user',
  ORGANIZATION: 'organization',
  PRODUCT: 'product',
  AGENT: 'agent',
  SERVICE: 'service',
} as const;
export type EntityType = (typeof EntityType)[keyof typeof EntityType];

export const EpisodeKind = {
  CONVERSATION: 'conversation',
  TOOL_CALL: 'tool_call',
  ERROR: 'error',
  DEPLOYMENT: 'deployment',
  DECISION: 'decision',
  FEEDBACK: 'feedback',
} as const;
export type EpisodeKind = (typeof EpisodeKind)[keyof typeof EpisodeKind];

export const ProcedureType = {
  WORKFLOW: 'workflow',
  SKILL: 'skill',
  TOOL_PATTERN: 'tool_pattern',
  ESCALATION: 'escalation',
} as const;
export type ProcedureType = (typeof ProcedureType)[keyof typeof ProcedureType];

// ---------------------------------------------------------------------------
// Layer 1: Working Memory
// ---------------------------------------------------------------------------

export interface WorkingMemoryEntry {
  readonly entryId: string;
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  readonly tokenCount: number;
  readonly priority: number;
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------
// Layer 2: Short-Term Memory
// ---------------------------------------------------------------------------

export interface ShortTermEntry {
  readonly entryId: string;
  readonly sessionId: string;
  readonly tenantId: string;
  readonly role: string;
  readonly content: string;
  readonly summary: string;
  readonly turnIndex: number;
  readonly tokenCount: number;
  readonly createdAt: string;
  readonly expiresAt: string;
}

// ---------------------------------------------------------------------------
// Layer 3: Long-Term Memory
// ---------------------------------------------------------------------------

export interface LongTermEntry {
  readonly entryId: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly namespace: string;
  readonly key: string;
  readonly value: unknown;
  readonly confidence: number;
  readonly source: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly accessCount: number;
  readonly tags: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Layer 4: Episodic Memory
// ---------------------------------------------------------------------------

export interface EpisodicEntry {
  readonly entryId: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly kind: EpisodeKind;
  readonly summary: string;
  readonly detail: Readonly<Record<string, unknown>>;
  readonly actors: ReadonlyArray<string>;
  readonly outcome: string;
  readonly durationMs: number;
  readonly createdAt: string;
  readonly embeddingId: string;
  readonly tags: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Layer 5: Semantic Memory (Vector / RAG)
// ---------------------------------------------------------------------------

export interface SemanticChunk {
  readonly chunkId: string;
  readonly tenantId: string;
  readonly collection: string;
  readonly content: string;
  readonly sourceUri: string;
  readonly sourceType: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly embedding: ReadonlyArray<number>;
  readonly tokenCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SemanticSearchResult {
  readonly chunk: SemanticChunk;
  readonly score: number;
  readonly rerankScore: number;
}

// ---------------------------------------------------------------------------
// Layer 6: Procedural Memory
// ---------------------------------------------------------------------------

export interface ProcedureStep {
  readonly action: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly description?: string;
}

export interface ProcedureEntry {
  readonly procedureId: string;
  readonly tenantId: string;
  readonly name: string;
  readonly procedureType: ProcedureType;
  readonly description: string;
  readonly steps: ReadonlyArray<ProcedureStep>;
  readonly triggerConditions: ReadonlyArray<string>;
  readonly toolsRequired: ReadonlyArray<string>;
  readonly successRate: number;
  readonly avgDurationMs: number;
  readonly executionCount: number;
  readonly lastExecutedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly tags: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Layer 7: Entity Memory
// ---------------------------------------------------------------------------

export interface EntityRelationship {
  readonly relation: string;
  readonly toId: string;
  readonly name: string;
  readonly type: string;
}

export interface EntityProfile {
  readonly entityId: string;
  readonly tenantId: string;
  readonly entityType: EntityType;
  readonly name: string;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly relationships: ReadonlyArray<EntityRelationship>;
  readonly preferences: Readonly<Record<string, unknown>>;
  readonly historySummary: string;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly interactionCount: number;
  readonly tags: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Layer 8: Shared Memory (Multi-Agent)
// ---------------------------------------------------------------------------

export interface SharedMemoryEntry {
  readonly entryId: string;
  readonly tenantId: string;
  readonly namespace: string;
  readonly key: string;
  readonly value: unknown;
  readonly ownerAgent: string;
  readonly version: number;
  readonly readers: ReadonlyArray<string>;
  readonly lockHolder: string;
  readonly lockExpiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly ttlSeconds: number;
}

// ---------------------------------------------------------------------------
// Common MemoryLayer interface
// ---------------------------------------------------------------------------

export interface MemoryLayerInterface<TStore, TRetrieve, TQuery = string> {
  store(tenantId: string, data: TStore): Promise<void>;
  retrieve(tenantId: string, query: TQuery): Promise<TRetrieve>;
  clear(tenantId: string, identifier: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Assembled context (output of orchestrator)
// ---------------------------------------------------------------------------

export interface MemoryContext {
  readonly workingMessages: ReadonlyArray<{ readonly role: string; readonly content: string }>;
  readonly shortTermTurns: ReadonlyArray<{ readonly role: string; readonly content: string }>;
  readonly longTermFacts: Readonly<Record<string, ReadonlyArray<{ readonly key: string; readonly value: unknown }>>>;
  readonly relevantEpisodes: ReadonlyArray<{ readonly summary: string; readonly kind: string }>;
  readonly semanticChunks: ReadonlyArray<{ readonly content: string; readonly score: number }>;
  readonly applicableProcedures: ReadonlyArray<{ readonly name: string; readonly steps: ReadonlyArray<ProcedureStep> }>;
  readonly entityProfile: Readonly<Record<string, unknown>>;
  readonly sharedState: Readonly<Record<string, unknown>>;
  readonly totalTokensUsed: number;
}
