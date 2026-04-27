/**
 * Layer 8: Shared Memory — Redis pub/sub multi-agent coordination.
 *
 * Redis-backed shared state with distributed locking, versioning,
 * and pub/sub broadcast for agent-to-agent communication.
 * Ported from citadel-saas-factory/backbone/memory/shared_memory.py
 */

import type Redis from 'ioredis';
import pino from 'pino';
import type { MemoryLayerInterface, SharedMemoryEntry } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.shared' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface SharedMemoryConfig {
  readonly lockTimeoutSeconds: number;
  readonly maxLockRetries: number;
  readonly conflictResolution: 'last_writer_wins' | 'merge' | 'reject';
  readonly broadcastChannel: string;
  readonly redisPrefix: string;
}

export const DEFAULT_SHARED_CONFIG: SharedMemoryConfig = {
  lockTimeoutSeconds: 30,
  maxLockRetries: 3,
  conflictResolution: 'last_writer_wins',
  broadcastChannel: 'mem:shared:broadcast',
  redisPrefix: 'mem:shared:',
};

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class SharedMemoryManager
  implements MemoryLayerInterface<SharedMemoryEntry, SharedMemoryEntry | null>
{
  private readonly config: SharedMemoryConfig;
  private readonly redis: Redis;

  constructor(redis: Redis, config: SharedMemoryConfig = DEFAULT_SHARED_CONFIG) {
    this.redis = redis;
    this.config = config;
  }

  private entryKey(tenantId: string, namespace: string, key: string): string {
    return `${this.config.redisPrefix}${tenantId}:${namespace}:${key}`;
  }

  private lockKey(tenantId: string, namespace: string, key: string): string {
    return `${this.config.redisPrefix}lock:${tenantId}:${namespace}:${key}`;
  }

  async write(
    tenantId: string,
    namespace: string,
    key: string,
    value: unknown,
    agentId: string,
    ttlSeconds: number = 0,
  ): Promise<SharedMemoryEntry> {
    const existing = await this.read(tenantId, namespace, key);
    const version = existing ? existing.version + 1 : 1;

    const entry: SharedMemoryEntry = {
      entryId: generateId(),
      tenantId,
      namespace,
      key,
      value,
      ownerAgent: agentId,
      version,
      readers: [],
      lockHolder: '',
      lockExpiresAt: '',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      ttlSeconds,
    };

    const k = this.entryKey(tenantId, namespace, key);
    const serialized = JSON.stringify(entry);

    if (ttlSeconds > 0) {
      await this.redis.setex(k, ttlSeconds, serialized);
    } else {
      await this.redis.set(k, serialized);
    }

    logger.debug({ key, agentId, version }, 'Shared memory write');
    return entry;
  }

  async read(
    tenantId: string,
    namespace: string,
    key: string,
    agentId: string = '',
  ): Promise<SharedMemoryEntry | null> {
    const k = this.entryKey(tenantId, namespace, key);
    const raw = await this.redis.get(k);
    if (!raw) {
      return null;
    }

    const entry = JSON.parse(raw) as SharedMemoryEntry;

    // Track reader if agentId provided and not already a reader
    if (agentId && !entry.readers.includes(agentId)) {
      const updated: SharedMemoryEntry = {
        ...entry,
        readers: [...entry.readers, agentId],
      };
      const serialized = JSON.stringify(updated);
      if (entry.ttlSeconds > 0) {
        await this.redis.setex(k, entry.ttlSeconds, serialized);
      } else {
        await this.redis.set(k, serialized);
      }
    }

    return entry;
  }

  async writeExclusive(
    tenantId: string,
    namespace: string,
    key: string,
    value: unknown,
    agentId: string,
    ttlSeconds: number = 0,
  ): Promise<SharedMemoryEntry | null> {
    const lockAcquired = await this.acquireLock(tenantId, namespace, key, agentId);
    if (!lockAcquired) {
      logger.warn({ key, agentId }, 'Failed to acquire lock for exclusive write');
      return null;
    }

    try {
      return await this.write(tenantId, namespace, key, value, agentId, ttlSeconds);
    } finally {
      await this.releaseLock(tenantId, namespace, key, agentId);
    }
  }

  async compareAndSet(
    tenantId: string,
    namespace: string,
    key: string,
    value: unknown,
    agentId: string,
    expectedVersion: number,
    ttlSeconds: number = 0,
  ): Promise<SharedMemoryEntry | null> {
    const existing = await this.read(tenantId, namespace, key);
    if (existing && existing.version !== expectedVersion) {
      logger.warn({ key, expected: expectedVersion, actual: existing.version }, 'Version mismatch');
      return null;
    }

    return this.write(tenantId, namespace, key, value, agentId, ttlSeconds);
  }

  async deleteEntry(tenantId: string, namespace: string, key: string): Promise<boolean> {
    const k = this.entryKey(tenantId, namespace, key);
    const deleted = await this.redis.del(k);
    return deleted > 0;
  }

  async listNamespace(
    tenantId: string,
    namespace: string,
  ): Promise<ReadonlyArray<SharedMemoryEntry>> {
    const pattern = `${this.config.redisPrefix}${tenantId}:${namespace}:*`;
    const keys: string[] = [];
    let cursor = '0';

    do {
      const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = nextCursor;
      keys.push(...batch);
    } while (cursor !== '0');

    const entries: SharedMemoryEntry[] = [];
    for (const k of keys) {
      const raw = await this.redis.get(k);
      if (raw) {
        entries.push(JSON.parse(raw) as SharedMemoryEntry);
      }
    }

    return entries;
  }

  async broadcast(
    tenantId: string,
    event: string,
    data: Readonly<Record<string, unknown>>,
    agentId: string,
  ): Promise<void> {
    const message = JSON.stringify({
      tenantId,
      event,
      data,
      agentId,
      timestamp: nowIso(),
    });
    await this.redis.publish(this.config.broadcastChannel, message);
    logger.debug({ event, agentId }, 'Shared broadcast sent');
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: SharedMemoryEntry): Promise<void> {
    await this.write(tenantId, data.namespace, data.key, data.value, data.ownerAgent, data.ttlSeconds);
  }

  async retrieve(tenantId: string, query: string): Promise<SharedMemoryEntry | null> {
    // query is interpreted as "namespace:key"
    const [namespace, key] = query.includes(':') ? query.split(':', 2) : ['global', query];
    return this.read(tenantId, namespace, key);
  }

  async clear(tenantId: string, namespace: string): Promise<void> {
    const entries = await this.listNamespace(tenantId, namespace);
    for (const entry of entries) {
      await this.deleteEntry(tenantId, namespace, entry.key);
    }
    logger.info({ tenantId, namespace }, 'Shared memory namespace cleared');
  }

  // -- Private locking -------------------------------------------------------

  private async acquireLock(
    tenantId: string,
    namespace: string,
    key: string,
    agentId: string,
  ): Promise<boolean> {
    const lk = this.lockKey(tenantId, namespace, key);
    const result = await this.redis.set(lk, agentId, 'EX', this.config.lockTimeoutSeconds, 'NX');
    return result === 'OK';
  }

  private async releaseLock(
    tenantId: string,
    namespace: string,
    key: string,
    agentId: string,
  ): Promise<boolean> {
    const lk = this.lockKey(tenantId, namespace, key);
    const current = await this.redis.get(lk);
    if (current === agentId) {
      await this.redis.del(lk);
      return true;
    }
    return false;
  }
}
