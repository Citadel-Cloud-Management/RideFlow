/**
 * 8-Layer AI Memory System — Barrel Exports
 *
 * Architecture:
 *   L1: Working Memory    — In-process context window management with token budgeting
 *   L2: Short-Term Memory — Redis conversation buffer with TTL
 *   L3: Long-Term Memory  — PostgreSQL persistent user/tenant data
 *   L4: Episodic Memory   — PostgreSQL event timeline with temporal queries
 *   L5: Semantic Memory   — OpenSearch vector RAG retrieval
 *   L6: Procedural Memory — PostgreSQL workflow patterns and learned procedures
 *   L7: Entity Memory     — Entity profiles with relationship tracking
 *   L8: Shared Memory     — Redis pub/sub multi-agent coordination
 *
 * Ported from citadel-saas-factory/backbone/memory/
 */

// Schemas and types
export type {
  MemoryLayerInterface,
  MemoryContext,
  WorkingMemoryEntry,
  ShortTermEntry,
  LongTermEntry,
  EpisodicEntry,
  SemanticChunk,
  SemanticSearchResult,
  ProcedureEntry,
  ProcedureStep,
  EntityProfile,
  EntityRelationship,
  SharedMemoryEntry,
} from './schemas.js';

export {
  MemoryLayer,
  EntityType,
  EpisodeKind,
  ProcedureType,
  generateId,
  nowIso,
} from './schemas.js';

// Layer managers
export { WorkingMemoryManager } from './layers/working-memory.js';
export type { WorkingMemoryConfig, WorkingMemoryState } from './layers/working-memory.js';
export { DEFAULT_WORKING_CONFIG } from './layers/working-memory.js';

export { ShortTermMemoryManager } from './layers/short-term-memory.js';
export type { ShortTermConfig } from './layers/short-term-memory.js';
export { DEFAULT_SHORT_TERM_CONFIG } from './layers/short-term-memory.js';

export { LongTermMemoryManager } from './layers/long-term-memory.js';
export type { LongTermConfig } from './layers/long-term-memory.js';
export { DEFAULT_LONG_TERM_CONFIG } from './layers/long-term-memory.js';

export { EpisodicMemoryManager } from './layers/episodic-memory.js';
export type { EpisodicConfig } from './layers/episodic-memory.js';
export { DEFAULT_EPISODIC_CONFIG } from './layers/episodic-memory.js';

export { SemanticMemoryManager } from './layers/semantic-memory.js';
export type { SemanticConfig, EmbeddingProvider, RerankerProvider } from './layers/semantic-memory.js';
export { DEFAULT_SEMANTIC_CONFIG } from './layers/semantic-memory.js';

export { ProceduralMemoryManager } from './layers/procedural-memory.js';
export type { ProceduralConfig } from './layers/procedural-memory.js';
export { DEFAULT_PROCEDURAL_CONFIG } from './layers/procedural-memory.js';

export { EntityMemoryManager } from './layers/entity-memory.js';
export type { EntityConfig } from './layers/entity-memory.js';
export { DEFAULT_ENTITY_CONFIG } from './layers/entity-memory.js';

export { SharedMemoryManager } from './layers/shared-memory.js';
export type { SharedMemoryConfig } from './layers/shared-memory.js';
export { DEFAULT_SHARED_CONFIG } from './layers/shared-memory.js';

// Orchestrator
export { MemoryOrchestrator } from './orchestrator.js';
