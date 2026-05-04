/**
 * Memory Governance System
 *
 * Provides provenance tracking, HMAC integrity verification,
 * conflict detection, TTL/decay policies, and audit logging
 * for the agent memory system.
 */

import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ===========================================
// TYPES
// ===========================================

export type MemoryType = 'episodic' | 'semantic' | 'procedural' | 'working';
export type MemorySource = 'conversation' | 'code_analysis' | 'document_ingest' | 'agent_output';
export type MemoryStatus = 'active' | 'archived' | 'quarantined' | 'expired';

export interface MemoryEntry {
  readonly id: string;
  readonly type: MemoryType;
  readonly domain: string;
  readonly content: string;
  readonly source: MemorySource;
  readonly actor: string;
  readonly sessionId: string;
  readonly confidence: number; // 0.0 - 1.0
  readonly status: MemoryStatus;
  readonly createdAt: string; // ISO 8601
  readonly lastAccessedAt: string;
  readonly accessCount: number;
  readonly ttl: number | null; // seconds, null = permanent
  readonly tags: readonly string[];
  readonly backlinks: readonly string[];
  readonly checksum: string; // HMAC-SHA256
}

export interface MemoryConflict {
  readonly existingId: string;
  readonly newContent: string;
  readonly conflictType: 'contradicts' | 'supersedes' | 'overlaps';
  readonly detectedAt: string;
  readonly resolved: boolean;
  readonly resolution?: string;
}

export interface MemoryAuditEntry {
  readonly timestamp: string;
  readonly action: 'create' | 'read' | 'update' | 'delete' | 'archive' | 'quarantine';
  readonly memoryId: string;
  readonly actor: string;
  readonly details?: string;
}

// ===========================================
// TTL / DECAY POLICIES
// ===========================================

const TTL_DEFAULTS: Record<MemoryType, number | null> = {
  episodic: 30 * 24 * 3600,     // 30 days
  semantic: null,                 // Permanent (architecture decisions)
  procedural: null,               // Permanent (skill files)
  working: 24 * 3600,            // 24 hours (session-scoped)
};

const DECAY_THRESHOLDS: Record<MemoryType, number> = {
  episodic: 14 * 24 * 3600,     // Archive if not accessed in 14 days
  semantic: Infinity,             // Never auto-decay
  procedural: Infinity,           // Never auto-decay
  working: 8 * 3600,             // Decay after 8 hours of inactivity
};

// ===========================================
// INTEGRITY
// ===========================================

const HMAC_SECRET = process.env.MEMORY_HMAC_SECRET ?? 'rideflow-memory-integrity-default-key';

/**
 * Generate HMAC-SHA256 checksum for memory content integrity.
 */
export function generateChecksum(content: string, createdAt: string): string {
  return createHmac('sha256', HMAC_SECRET)
    .update(`${content}|${createdAt}`)
    .digest('hex');
}

/**
 * Verify that a memory entry's content hasn't been tampered with.
 */
export function verifyIntegrity(entry: MemoryEntry): boolean {
  const expected = generateChecksum(entry.content, entry.createdAt);
  return expected === entry.checksum;
}

// ===========================================
// MEMORY STORE
// ===========================================

export class MemoryStore {
  private readonly entries: Map<string, MemoryEntry> = new Map();
  private readonly conflicts: MemoryConflict[] = [];
  private readonly auditLog: MemoryAuditEntry[] = [];
  private readonly storagePath: string;

  constructor(storagePath: string = '.claude/memory') {
    this.storagePath = storagePath;
    this.loadFromDisk();
  }

  /**
   * Create a new memory entry with provenance and integrity.
   */
  create(params: {
    type: MemoryType;
    domain: string;
    content: string;
    source: MemorySource;
    actor: string;
    sessionId: string;
    confidence?: number;
    tags?: string[];
    backlinks?: string[];
    ttl?: number | null;
  }): MemoryEntry {
    const now = new Date().toISOString();
    const id = `mem_${randomUUID().slice(0, 8)}`;

    // Check for conflicts with existing entries
    this.detectConflicts(params.content, params.domain);

    const entry: MemoryEntry = {
      id,
      type: params.type,
      domain: params.domain,
      content: params.content,
      source: params.source,
      actor: params.actor,
      sessionId: params.sessionId,
      confidence: params.confidence ?? 0.8,
      status: params.source === 'document_ingest' ? 'quarantined' : 'active',
      createdAt: now,
      lastAccessedAt: now,
      accessCount: 0,
      ttl: params.ttl !== undefined ? params.ttl : TTL_DEFAULTS[params.type],
      tags: params.tags ?? [],
      backlinks: params.backlinks ?? [],
      checksum: generateChecksum(params.content, now),
    };

    this.entries.set(id, entry);
    this.audit('create', id, params.actor);
    this.saveToDisk();

    return entry;
  }

  /**
   * Retrieve a memory entry by ID, updating access metadata.
   */
  read(id: string, actor: string): MemoryEntry | null {
    const entry = this.entries.get(id);
    if (!entry || entry.status === 'expired') return null;

    // Verify integrity
    if (!verifyIntegrity(entry)) {
      this.audit('quarantine', id, 'system', 'Integrity check failed');
      const quarantined = { ...entry, status: 'quarantined' as const };
      this.entries.set(id, quarantined);
      return null;
    }

    // Update access metadata (create new object — immutability)
    const updated: MemoryEntry = {
      ...entry,
      lastAccessedAt: new Date().toISOString(),
      accessCount: entry.accessCount + 1,
    };
    this.entries.set(id, updated);
    this.audit('read', id, actor);

    return updated;
  }

  /**
   * Search memories by domain and tags.
   */
  search(params: {
    domain?: string;
    tags?: string[];
    type?: MemoryType;
    status?: MemoryStatus;
    limit?: number;
  }): readonly MemoryEntry[] {
    let results = [...this.entries.values()];

    if (params.domain) {
      results = results.filter((e) => e.domain === params.domain);
    }
    if (params.tags?.length) {
      results = results.filter((e) =>
        params.tags!.some((tag) => e.tags.includes(tag))
      );
    }
    if (params.type) {
      results = results.filter((e) => e.type === params.type);
    }
    if (params.status) {
      results = results.filter((e) => e.status === params.status);
    } else {
      results = results.filter((e) => e.status === 'active');
    }

    // Rank by relevance: recency (0.25) + frequency (0.20) + confidence (0.30) + domain (0.25)
    results.sort((a, b) => {
      const recencyA = new Date(a.lastAccessedAt).getTime();
      const recencyB = new Date(b.lastAccessedAt).getTime();
      const scoreA = recencyA * 0.25 + a.accessCount * 0.20 + a.confidence * 0.30;
      const scoreB = recencyB * 0.25 + b.accessCount * 0.20 + b.confidence * 0.30;
      return scoreB - scoreA;
    });

    return results.slice(0, params.limit ?? 10);
  }

  /**
   * Run decay policy — archive or expire stale entries.
   */
  enforceDecay(): { archived: number; expired: number } {
    let archived = 0;
    let expired = 0;
    const now = Date.now();

    for (const [id, entry] of this.entries) {
      if (entry.status !== 'active') continue;

      // Check TTL expiry
      if (entry.ttl !== null) {
        const createdMs = new Date(entry.createdAt).getTime();
        if (now - createdMs > entry.ttl * 1000) {
          this.entries.set(id, { ...entry, status: 'expired' });
          this.audit('delete', id, 'system', 'TTL expired');
          expired++;
          continue;
        }
      }

      // Check decay threshold (inactivity)
      const threshold = DECAY_THRESHOLDS[entry.type];
      if (threshold !== Infinity) {
        const lastAccess = new Date(entry.lastAccessedAt).getTime();
        if (now - lastAccess > threshold * 1000) {
          this.entries.set(id, { ...entry, status: 'archived' });
          this.audit('archive', id, 'system', 'Inactivity decay');
          archived++;
        }
      }
    }

    if (archived > 0 || expired > 0) {
      this.saveToDisk();
    }

    return { archived, expired };
  }

  /**
   * Detect potential conflicts between new content and existing memories.
   */
  private detectConflicts(newContent: string, domain: string): void {
    const existing = [...this.entries.values()]
      .filter((e) => e.domain === domain && e.status === 'active');

    for (const entry of existing) {
      // Simple overlap detection — check for significant content similarity
      const words1 = new Set(newContent.toLowerCase().split(/\s+/));
      const words2 = new Set(entry.content.toLowerCase().split(/\s+/));
      const intersection = [...words1].filter((w) => words2.has(w));
      const similarity = intersection.length / Math.max(words1.size, words2.size);

      if (similarity > 0.7) {
        this.conflicts.push({
          existingId: entry.id,
          newContent: newContent.slice(0, 200),
          conflictType: 'overlaps',
          detectedAt: new Date().toISOString(),
          resolved: false,
        });
      }
    }
  }

  /**
   * Get unresolved conflicts.
   */
  getConflicts(): readonly MemoryConflict[] {
    return this.conflicts.filter((c) => !c.resolved);
  }

  /**
   * Get audit log.
   */
  getAuditLog(limit: number = 50): readonly MemoryAuditEntry[] {
    return this.auditLog.slice(-limit);
  }

  /**
   * Run full integrity check on all active memories.
   */
  integrityCheck(): { total: number; valid: number; corrupted: string[] } {
    const corrupted: string[] = [];
    let valid = 0;

    for (const [id, entry] of this.entries) {
      if (entry.status === 'expired') continue;
      if (verifyIntegrity(entry)) {
        valid++;
      } else {
        corrupted.push(id);
      }
    }

    return { total: this.entries.size, valid, corrupted };
  }

  private audit(action: MemoryAuditEntry['action'], memoryId: string, actor: string, details?: string): void {
    this.auditLog.push({
      timestamp: new Date().toISOString(),
      action,
      memoryId,
      actor,
      details,
    });
  }

  private loadFromDisk(): void {
    const filePath = join(this.storagePath, 'memory-store.json');
    if (existsSync(filePath)) {
      try {
        const data = JSON.parse(readFileSync(filePath, 'utf-8'));
        for (const entry of data.entries ?? []) {
          this.entries.set(entry.id, entry);
        }
      } catch {
        // Fresh start on parse error
      }
    }
  }

  private saveToDisk(): void {
    const filePath = join(this.storagePath, 'memory-store.json');
    const data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: [...this.entries.values()],
    };
    try {
      writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch {
      // Silently fail if path doesn't exist (test environment)
    }
  }
}
