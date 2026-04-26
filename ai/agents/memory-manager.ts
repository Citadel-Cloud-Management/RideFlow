import { createClient, type RedisClientType } from 'redis';
import pino from 'pino';
import type { DocumentStore, SearchFilter, SearchResult } from '../core/rag-pipeline';
import type { LLMClient } from '../core/llm-client';

const logger = pino({ name: 'memory-manager' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ConversationEntry {
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
  readonly timestamp: Date;
}

export interface WorkingMemoryState {
  readonly taskId?: string;
  readonly currentStep?: string;
  readonly intermediateResults: Readonly<Record<string, unknown>>;
}

export interface MemoryManagerConfig {
  readonly redisUrl: string;
  readonly conversationTtlHours: number;
  readonly longTermTtlDays: number;
  readonly maxConversationLength: number;
}

const DEFAULT_CONFIG: MemoryManagerConfig = {
  redisUrl: 'redis://localhost:6379',
  conversationTtlHours: 24,
  longTermTtlDays: 90,
  maxConversationLength: 50,
};

// ---------------------------------------------------------------------------
// Short-Term Memory (Redis)
// ---------------------------------------------------------------------------

export class ShortTermMemory {
  private readonly redis: RedisClientType;
  private readonly ttlSeconds: number;
  private readonly maxLength: number;

  constructor(redisUrl: string, ttlHours: number, maxLength: number) {
    this.redis = createClient({ url: redisUrl }) as RedisClientType;
    this.ttlSeconds = ttlHours * 3600;
    this.maxLength = maxLength;
  }

  async connect(): Promise<void> {
    await this.redis.connect();
    logger.info('ShortTermMemory Redis connected');
  }

  async disconnect(): Promise<void> {
    await this.redis.quit();
  }

  private key(sessionId: string, tenantId: string): string {
    return `memory:short:${tenantId}:${sessionId}`;
  }

  async getHistory(sessionId: string, tenantId: string): Promise<ReadonlyArray<ConversationEntry>> {
    const raw = await this.redis.lRange(this.key(sessionId, tenantId), 0, -1);
    return raw.map((item) => JSON.parse(item) as ConversationEntry);
  }

  async addEntry(sessionId: string, tenantId: string, entry: ConversationEntry): Promise<void> {
    const k = this.key(sessionId, tenantId);
    await this.redis.rPush(k, JSON.stringify(entry));
    await this.redis.lTrim(k, -this.maxLength, -1);
    await this.redis.expire(k, this.ttlSeconds);
  }

  async clearSession(sessionId: string, tenantId: string): Promise<void> {
    await this.redis.del(this.key(sessionId, tenantId));
    logger.info({ sessionId, tenantId }, 'Session cleared from short-term memory');
  }
}

// ---------------------------------------------------------------------------
// Long-Term Memory (OpenSearch vector store)
// ---------------------------------------------------------------------------

export class LongTermMemory {
  private readonly store: DocumentStore;
  private readonly embeddingClient: LLMClient;

  constructor(store: DocumentStore, embeddingClient: LLMClient) {
    this.store = store;
    this.embeddingClient = embeddingClient;
  }

  async store(
    tenantId: string,
    documentId: string,
    content: string,
    metadata: Readonly<Record<string, string>>,
  ): Promise<void> {
    const embedding = await this.embeddingClient.embed(content);
    await this.store.index([{
      id: `ltm_${documentId}_${Date.now()}`,
      documentId,
      tenantId,
      content,
      documentType: 'long_term_memory',
      metadata,
      vector: embedding.vector,
      chunkIndex: 0,
    }]);
    logger.info({ tenantId, documentId }, 'Stored in long-term memory');
  }

  async search(query: string, tenantId: string, topK = 5): Promise<ReadonlyArray<SearchResult>> {
    const embedding = await this.embeddingClient.embed(query);
    const filter: SearchFilter = { tenantId, documentType: 'long_term_memory' };
    return this.store.vectorSearch(embedding.vector, filter, topK);
  }

  async deleteByDocument(documentId: string, tenantId: string): Promise<void> {
    await this.store.delete(documentId, tenantId);
  }
}

// ---------------------------------------------------------------------------
// Working Memory (in-process)
// ---------------------------------------------------------------------------

export class WorkingMemory {
  private state: WorkingMemoryState = { intermediateResults: {} };

  get(): Readonly<WorkingMemoryState> {
    return this.state;
  }

  set(update: Partial<WorkingMemoryState>): void {
    this.state = {
      ...this.state,
      ...update,
      intermediateResults: {
        ...this.state.intermediateResults,
        ...(update.intermediateResults ?? {}),
      },
    };
  }

  addResult(key: string, value: unknown): void {
    this.state = {
      ...this.state,
      intermediateResults: {
        ...this.state.intermediateResults,
        [key]: value,
      },
    };
  }

  clear(): void {
    this.state = { intermediateResults: {} };
  }
}

// ---------------------------------------------------------------------------
// Memory Manager (coordinator)
// ---------------------------------------------------------------------------

export class MemoryManager {
  private readonly shortTerm: ShortTermMemory;
  private readonly longTerm: LongTermMemory;
  private readonly working: WorkingMemory;

  constructor(
    shortTerm: ShortTermMemory,
    longTerm: LongTermMemory,
    working?: WorkingMemory,
  ) {
    this.shortTerm = shortTerm;
    this.longTerm = longTerm;
    this.working = working ?? new WorkingMemory();
  }

  static async create(
    config: MemoryManagerConfig = DEFAULT_CONFIG,
    documentStore: DocumentStore,
    embeddingClient: LLMClient,
  ): Promise<MemoryManager> {
    const shortTerm = new ShortTermMemory(
      config.redisUrl,
      config.conversationTtlHours,
      config.maxConversationLength,
    );
    await shortTerm.connect();

    const longTerm = new LongTermMemory(documentStore, embeddingClient);
    const working = new WorkingMemory();

    return new MemoryManager(shortTerm, longTerm, working);
  }

  async getConversationHistory(sessionId: string, tenantId: string): Promise<ReadonlyArray<ConversationEntry>> {
    return this.shortTerm.getHistory(sessionId, tenantId);
  }

  async addToConversation(sessionId: string, tenantId: string, entry: ConversationEntry): Promise<void> {
    await this.shortTerm.addEntry(sessionId, tenantId, entry);
  }

  async searchLongTermMemory(query: string, tenantId: string, topK = 3): Promise<string> {
    const results = await this.longTerm.search(query, tenantId, topK);
    if (results.length === 0) return '';
    return results.map((r) => r.chunk.content).join('\n---\n');
  }

  async storeLongTermMemory(
    tenantId: string,
    documentId: string,
    content: string,
    metadata: Readonly<Record<string, string>>,
  ): Promise<void> {
    await this.longTerm.store(tenantId, documentId, content, metadata);
  }

  getWorkingMemory(): Readonly<WorkingMemoryState> {
    return this.working.get();
  }

  updateWorkingMemory(update: Partial<WorkingMemoryState>): void {
    this.working.set(update);
  }

  clearWorkingMemory(): void {
    this.working.clear();
  }

  async clearSession(sessionId: string, tenantId: string): Promise<void> {
    await this.shortTerm.clearSession(sessionId, tenantId);
    this.working.clear();
  }
}
