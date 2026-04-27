/**
 * Layer 5: Semantic Memory — OpenSearch vector RAG retrieval.
 *
 * Uses @opensearch-project/opensearch for embedding storage and search.
 * Supports vector similarity, keyword, and hybrid retrieval with optional reranking.
 * Ported from citadel-saas-factory/backbone/memory/semantic_memory.py
 */

import type { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import pino from 'pino';
import type { MemoryLayerInterface, SemanticChunk, SemanticSearchResult } from '../schemas.js';
import { generateId, nowIso } from '../schemas.js';

const logger = pino({ name: 'memory.semantic' });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface SemanticConfig {
  readonly embeddingDimensions: number;
  readonly chunkSize: number;
  readonly chunkOverlap: number;
  readonly maxResults: number;
  readonly similarityThreshold: number;
  readonly rerankerEnabled: boolean;
  readonly indexPrefix: string;
}

export const DEFAULT_SEMANTIC_CONFIG: SemanticConfig = {
  embeddingDimensions: 1536,
  chunkSize: 512,
  chunkOverlap: 64,
  maxResults: 10,
  similarityThreshold: 0.72,
  rerankerEnabled: false,
  indexPrefix: 'sem_',
};

// ---------------------------------------------------------------------------
// Provider interfaces
// ---------------------------------------------------------------------------

export interface EmbeddingProvider {
  embed(texts: ReadonlyArray<string>): Promise<ReadonlyArray<ReadonlyArray<number>>>;
  readonly dimensions: number;
}

export interface RerankerProvider {
  rerank(query: string, documents: ReadonlyArray<string>, topN: number): Promise<ReadonlyArray<{ index: number; score: number }>>;
}

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class SemanticMemoryManager
  implements MemoryLayerInterface<SemanticChunk, ReadonlyArray<SemanticSearchResult>>
{
  private readonly config: SemanticConfig;
  private readonly client: OpenSearchClient;
  private readonly embedder: EmbeddingProvider;
  private readonly reranker: RerankerProvider | null;

  constructor(
    client: OpenSearchClient,
    embedder: EmbeddingProvider,
    config: SemanticConfig = DEFAULT_SEMANTIC_CONFIG,
    reranker: RerankerProvider | null = null,
  ) {
    this.client = client;
    this.embedder = embedder;
    this.config = config;
    this.reranker = reranker;
  }

  private indexName(tenantId: string, collection: string): string {
    return `${this.config.indexPrefix}${tenantId}_${collection}`;
  }

  async ingest(
    tenantId: string,
    contentChunks: ReadonlyArray<string>,
    sourceUri: string,
    sourceType: string = 'markdown',
    collection: string = 'default',
    metadata: Readonly<Record<string, unknown>> = {},
  ): Promise<number> {
    const embeddings = await this.embedder.embed(contentChunks);
    const index = this.indexName(tenantId, collection);

    const operations = contentChunks.flatMap((text, i) => {
      const chunkId = generateId();
      return [
        { index: { _index: index, _id: chunkId } },
        {
          chunk_id: chunkId,
          tenant_id: tenantId,
          collection,
          content: text,
          source_uri: sourceUri,
          source_type: sourceType,
          metadata,
          embedding: embeddings[i],
          token_count: text.split(/\s+/).length,
          created_at: nowIso(),
          updated_at: nowIso(),
        },
      ];
    });

    if (operations.length > 0) {
      await this.client.bulk({ body: operations });
    }

    logger.info({ count: contentChunks.length, source: sourceUri }, 'Semantic chunks ingested');
    return contentChunks.length;
  }

  async search(
    tenantId: string,
    query: string,
    collection: string = 'default',
    limit?: number,
    mode: 'vector' | 'keyword' | 'hybrid' = 'hybrid',
  ): Promise<ReadonlyArray<SemanticSearchResult>> {
    const maxResults = limit ?? this.config.maxResults;
    const index = this.indexName(tenantId, collection);
    const queryEmbedding = (await this.embedder.embed([query]))[0];

    let results: SemanticSearchResult[];

    if (mode === 'keyword') {
      results = await this.keywordSearch(index, tenantId, query, maxResults * 2);
    } else if (mode === 'vector') {
      results = await this.vectorSearch(index, tenantId, queryEmbedding, maxResults * 2);
    } else {
      results = await this.hybridSearch(index, tenantId, queryEmbedding, query, maxResults * 2);
    }

    // Rerank if enabled
    if (this.reranker && this.config.rerankerEnabled && results.length > 0) {
      const docs = results.map((r) => r.chunk.content);
      const reranked = await this.reranker.rerank(query, docs, maxResults);
      return reranked.map(({ index: idx, score }) => ({
        chunk: results[idx].chunk,
        score: results[idx].score,
        rerankScore: score,
      }));
    }

    return results.slice(0, maxResults);
  }

  async deleteSource(tenantId: string, sourceUri: string): Promise<number> {
    // Delete across all indices for this tenant
    const response = await this.client.deleteByQuery({
      index: `${this.config.indexPrefix}${tenantId}_*`,
      body: {
        query: {
          bool: {
            must: [
              { term: { tenant_id: tenantId } },
              { term: { source_uri: sourceUri } },
            ],
          },
        },
      },
    });

    const deleted = (response.body?.deleted as number) ?? 0;
    logger.info({ count: deleted, source: sourceUri }, 'Semantic chunks deleted');
    return deleted;
  }

  // -- MemoryLayerInterface --------------------------------------------------

  async store(tenantId: string, data: SemanticChunk): Promise<void> {
    await this.ingest(tenantId, [data.content], data.sourceUri, data.sourceType, data.collection, data.metadata);
  }

  async retrieve(tenantId: string, query: string): Promise<ReadonlyArray<SemanticSearchResult>> {
    return this.search(tenantId, query);
  }

  async clear(tenantId: string, collection: string): Promise<void> {
    const index = this.indexName(tenantId, collection);
    try {
      await this.client.indices.delete({ index });
      logger.info({ tenantId, collection }, 'Semantic index cleared');
    } catch {
      logger.warn({ tenantId, collection }, 'Index not found during clear');
    }
  }

  // -- Private search methods ------------------------------------------------

  private async vectorSearch(
    index: string,
    tenantId: string,
    embedding: ReadonlyArray<number>,
    limit: number,
  ): Promise<SemanticSearchResult[]> {
    const response = await this.client.search({
      index,
      body: {
        size: limit,
        query: {
          bool: {
            must: { knn: { embedding: { vector: [...embedding], k: limit } } },
            filter: { term: { tenant_id: tenantId } },
          },
        },
        min_score: this.config.similarityThreshold,
      },
    });

    return this.parseSearchResponse(response);
  }

  private async keywordSearch(
    index: string,
    tenantId: string,
    query: string,
    limit: number,
  ): Promise<SemanticSearchResult[]> {
    const response = await this.client.search({
      index,
      body: {
        size: limit,
        query: {
          bool: {
            must: { match: { content: query } },
            filter: { term: { tenant_id: tenantId } },
          },
        },
      },
    });

    return this.parseSearchResponse(response);
  }

  private async hybridSearch(
    index: string,
    tenantId: string,
    embedding: ReadonlyArray<number>,
    query: string,
    limit: number,
  ): Promise<SemanticSearchResult[]> {
    const response = await this.client.search({
      index,
      body: {
        size: limit,
        query: {
          bool: {
            should: [
              { knn: { embedding: { vector: [...embedding], k: limit } } },
              { match: { content: { query, boost: 0.3 } } },
            ],
            filter: { term: { tenant_id: tenantId } },
          },
        },
      },
    });

    return this.parseSearchResponse(response);
  }

  private parseSearchResponse(response: { body: { hits?: { hits?: ReadonlyArray<Record<string, unknown>> } } }): SemanticSearchResult[] {
    const hits = response.body?.hits?.hits ?? [];
    return hits.map((hit) => {
      const src = hit._source as Record<string, unknown>;
      return {
        chunk: {
          chunkId: (src.chunk_id as string) ?? '',
          tenantId: (src.tenant_id as string) ?? '',
          collection: (src.collection as string) ?? 'default',
          content: (src.content as string) ?? '',
          sourceUri: (src.source_uri as string) ?? '',
          sourceType: (src.source_type as string) ?? '',
          metadata: (src.metadata as Record<string, unknown>) ?? {},
          embedding: [],
          tokenCount: (src.token_count as number) ?? 0,
          createdAt: String(src.created_at ?? ''),
          updatedAt: String(src.updated_at ?? ''),
        },
        score: (hit._score as number) ?? 0,
        rerankScore: 0,
      };
    });
  }
}
