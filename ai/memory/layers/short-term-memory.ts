/**
 * Layer 2: Short-Term Memory — Redis conversation buffer with TTL.
 *
 * Persists across turns within a session. Backed by Redis for low-latency access.
 * Supports automatic summarization threshold detection.
 * Ported from citadel-saas-factory/backbone/memory/short_term_memory.py
 */

import type Redis from 'ioredis';
import pino from 'pino';
import type { MemoryLayerInterface, ShortTermEntry } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.short_term' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface ShortTermConfig {
  readonly maxTurns: number;
  readonly maxTokensPerSession: number;
  readonly summaryThreshold: number;
  readonly ttlSeconds: number;
  readonly redisPrefix: string;
}

export const DEFAULT_SHORT_TERM_CONFIG: ShortTermConfig = {
  maxTurns: 50,
  maxTokensPerSession: 32_000,
  summaryThreshold: 20,
  ttlSeconds: 3_600,
  redisPrefix: 'mem:stm:',
};

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class ShortTermMemoryManager
  implements MemoryLayerInterface<ShortTermEntry, ReadonlyArray<ShortTermEntry>>
{
  private readonly config: ShortTermConfig;
  private readonly redis: Redis;

  constructor(redis: Redis, config: ShortTermConfig = DEFAULT_SHORT_TERM_CONFIG) {
    this.redis = redis;
    this.config = config;
  }

  private key(tenantId: string, sessionId: string): string {
    return `${this.config.redisPrefix}${tenantId}:${sessionId}`;
  }

  async addTurn(
    tenantId: string,
    sessionId: string,
    role: string,
    content: string,
    tokenCount: number = 0,
  ): Promise<ShortTermEntry> {
    const existing = await this.getSession(tenantId, sessionId);
    const turnIndex = existing.length;

    const entry: ShortTermEntry = {
      entryId: generateId(),
      sessionId,
      tenantId,
      role,
      content,
      summary: '',
      turnIndex,
      tokenCount,
      createdAt: nowIso(),
      expiresAt: '',
    };

    const k = this.key(tenantId, sessionId);
    await this.redis.rpush(k, JSON.stringify(entry));
    await this.redis.ltrim(k, -this.config.maxTurns, -1);
    await this.redis.expire(k, this.config.ttlSeconds);

    if (turnIndex >= this.config.summaryThreshold) {
      logger.info({ sessionId, turns: turnIndex }, 'Summary threshold reached');
    }

    logger.debug({ sessionId, turnIndex }, 'Turn appended to short-term memory');
    return entry;
  }

  async getSession(tenantId: string, sessionId: string): Promise<ReadonlyArray<ShortTermEntry>> {
    const k = this.key(tenantId, sessionId);
    const raw = await this.redis.lrange(k, 0, -1);
    return raw.map((item) => JSON.parse(item) as ShortTermEntry);
  }

  async getContext(
    tenantId: string,
    sessionId: string,
    maxTurns?: number,
  ): Promise<ReadonlyArray<ShortTermEntry>> {
    const limit = maxTurns ?? this.config.maxTurns;
    const k = this.key(tenantId, sessionId);
    const raw = await this.redis.lrange(k, -limit, -1);
    return raw.map((item) => JSON.parse(item) as ShortTermEntry);
  }

  async clearSession(tenantId: string, sessionId: string): Promise<number> {
    const k = this.key(tenantId, sessionId);
    const length = await this.redis.llen(k);
    await this.redis.del(k);
    logger.info({ tenantId, sessionId }, 'Session cleared from short-term memory');
    return length;
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: ShortTermEntry): Promise<void> {
    await this.addTurn(tenantId, data.sessionId, data.role, data.content, data.tokenCount);
  }

  async retrieve(tenantId: string, sessionId: string): Promise<ReadonlyArray<ShortTermEntry>> {
    return this.getContext(tenantId, sessionId);
  }

  async clear(tenantId: string, sessionId: string): Promise<void> {
    await this.clearSession(tenantId, sessionId);
  }
}
