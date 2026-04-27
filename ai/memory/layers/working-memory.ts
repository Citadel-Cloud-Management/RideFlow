/**
 * Layer 1: Working Memory — context window management.
 *
 * Manages what goes into the LLM's context window for each call.
 * Handles token budgeting, priority-based truncation, and injection ordering.
 * Ported from citadel-saas-factory/backbone/memory/working_memory.py
 */

import pino from 'pino';
import type { MemoryLayerInterface, WorkingMemoryEntry } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.working' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface WorkingMemoryConfig {
  readonly maxTokens: number;
  readonly reservedTokens: number;
  readonly truncationStrategy: 'priority' | 'fifo' | 'sliding_window';
}

export const DEFAULT_WORKING_CONFIG: WorkingMemoryConfig = {
  maxTokens: 128_000,
  reservedTokens: 4_096,
  truncationStrategy: 'priority',
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface WorkingMemoryState {
  readonly entries: ReadonlyArray<WorkingMemoryEntry>;
  readonly totalTokens: number;
  readonly maxTokens: number;
  readonly reservedTokens: number;
}

function availableTokens(state: WorkingMemoryState): number {
  return Math.max(0, state.maxTokens - state.reservedTokens - state.totalTokens);
}

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class WorkingMemoryManager
  implements MemoryLayerInterface<WorkingMemoryEntry, ReadonlyArray<WorkingMemoryEntry>>
{
  private readonly config: WorkingMemoryConfig;

  constructor(config: WorkingMemoryConfig = DEFAULT_WORKING_CONFIG) {
    this.config = config;
  }

  createState(): WorkingMemoryState {
    return {
      entries: [],
      totalTokens: 0,
      maxTokens: this.config.maxTokens,
      reservedTokens: this.config.reservedTokens,
    };
  }

  addEntry(state: WorkingMemoryState, entry: WorkingMemoryEntry): WorkingMemoryState {
    return {
      ...state,
      entries: [...state.entries, entry],
      totalTokens: state.totalTokens + entry.tokenCount,
    };
  }

  createEntry(
    role: WorkingMemoryEntry['role'],
    content: string,
    tokenCount: number,
    priority: number,
  ): WorkingMemoryEntry {
    return {
      entryId: generateId(),
      role,
      content,
      tokenCount,
      priority,
      createdAt: nowIso(),
    };
  }

  truncate(state: WorkingMemoryState): WorkingMemoryState {
    const budget = state.maxTokens - state.reservedTokens;
    if (state.totalTokens <= budget) {
      return state;
    }

    switch (this.config.truncationStrategy) {
      case 'priority':
        return this.truncateByPriority(state, budget);
      case 'sliding_window':
        return this.truncateSlidingWindow(state, budget);
      case 'fifo':
      default:
        return this.truncateFifo(state, budget);
    }
  }

  buildMessages(state: WorkingMemoryState): ReadonlyArray<{ readonly role: string; readonly content: string }> {
    const truncated = this.truncate(state);
    return truncated.entries.map((entry) => ({
      role: entry.role,
      content: entry.content,
    }));
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(_tenantId: string, data: WorkingMemoryEntry): Promise<void> {
    // Working memory is in-process only; store is a no-op placeholder
    logger.debug({ entryId: data.entryId }, 'Working memory entry stored in-process');
  }

  async retrieve(_tenantId: string, _query: string): Promise<ReadonlyArray<WorkingMemoryEntry>> {
    // Working memory is ephemeral per-call; nothing to retrieve externally
    return [];
  }

  async clear(_tenantId: string, _identifier: string): Promise<void> {
    logger.debug('Working memory cleared');
  }

  // -- Private truncation strategies -----------------------------------------

  private truncateByPriority(state: WorkingMemoryState, budget: number): WorkingMemoryState {
    const sorted = [...state.entries].sort((a, b) => b.priority - a.priority);
    const kept: WorkingMemoryEntry[] = [];
    let total = 0;

    for (const entry of sorted) {
      if (total + entry.tokenCount <= budget) {
        kept.push(entry);
        total += entry.tokenCount;
      }
    }

    // Restore original ordering
    const originalIndex = new Map(state.entries.map((e, i) => [e.entryId, i]));
    kept.sort((a, b) => (originalIndex.get(a.entryId) ?? 0) - (originalIndex.get(b.entryId) ?? 0));

    return { ...state, entries: kept, totalTokens: total };
  }

  private truncateFifo(state: WorkingMemoryState, budget: number): WorkingMemoryState {
    const kept: WorkingMemoryEntry[] = [];
    let total = 0;

    for (let i = state.entries.length - 1; i >= 0; i--) {
      const entry = state.entries[i];
      if (total + entry.tokenCount <= budget) {
        kept.unshift(entry);
        total += entry.tokenCount;
      }
    }

    return { ...state, entries: kept, totalTokens: total };
  }

  private truncateSlidingWindow(state: WorkingMemoryState, budget: number): WorkingMemoryState {
    return this.truncateFifo(state, budget);
  }
}
