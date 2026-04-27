import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import pino from 'pino';
import type { EmbeddingResult, LLMClient } from './llm-client.js';

const logger = pino({ name: 'rag-pipeline' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DocumentChunk {
  readonly id: string;
  readonly documentId: string;
  readonly tenantId: string;
  readonly content: string;
  readonly documentType: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly vector?: ReadonlyArray<number>;
  readonly chunkIndex: number;
}

export interface SearchFilter {
  readonly tenantId: string;
  readonly documentType?: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface SearchResult {
  readonly chunk: DocumentChunk;
  readonly score: number;
  readonly source: 'vector' | 'keyword' | 'hybrid';
}

export interface IngestOptions {
  readonly chunkSize?: number;
  readonly chunkOverlap?: number;
}

export interface RetrieveOptions {
  readonly topK?: number;
  readonly minScore?: number;
  readonly hybridWeight?: number; // 0 = pure keyword, 1 = pure vector
}

export interface AugmentedContext {
  readonly contextText: string;
  readonly citations: ReadonlyArray<{
    readonly documentId: string;
    readonly chunkIndex: number;
    readonly snippet: string;
  }>;
}

// ---------------------------------------------------------------------------
// Document Store interface
// ---------------------------------------------------------------------------

export interface DocumentStore {
  index(chunks: ReadonlyArray<DocumentChunk>): Promise<void>;
  vectorSearch(vector: ReadonlyArray<number>, filter: SearchFilter, topK: number): Promise<ReadonlyArray<SearchResult>>;
  keywordSearch(query: string, filter: SearchFilter, topK: number): Promise<ReadonlyArray<SearchResult>>;
  delete(documentId: string, tenantId: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// OpenSearch implementation
// ---------------------------------------------------------------------------

const INDEX_NAME = 'rideflow-documents';

export class OpenSearchDocumentStore implements DocumentStore {
  private readonly client: OpenSearchClient;

  constructor(nodeUrl: string) {
    this.client = new OpenSearchClient({ node: nodeUrl });
  }

  async ensureIndex(vectorDimension: number): Promise<void> {
    const exists = await this.client.indices.exists({ index: INDEX_NAME });
    if (exists.body) return;

    await this.client.indices.create({
      index: INDEX_NAME,
      body: {
        settings: { 'index.knn': true },
        mappings: {
          properties: {
            id: { type: 'keyword' },
            documentId: { type: 'keyword' },
            tenantId: { type: 'keyword' },
            content: { type: 'text', analyzer: 'standard' },
            documentType: { type: 'keyword' },
            metadata: { type: 'object', enabled: true },
            vector: { type: 'knn_vector', dimension: vectorDimension, method: { name: 'hnsw', engine: 'nmslib', space_type: 'cosinesimil' } },
            chunkIndex: { type: 'integer' },
          },
        },
      },
    });
    logger.info({ index: INDEX_NAME, vectorDimension }, 'OpenSearch index created');
  }

  async index(chunks: ReadonlyArray<DocumentChunk>): Promise<void> {
    if (chunks.length === 0) return;

    const body: unknown[] = [];
    for (const chunk of chunks) {
      body.push({ index: { _index: INDEX_NAME, _id: chunk.id } });
      body.push({
        id: chunk.id,
        documentId: chunk.documentId,
        tenantId: chunk.tenantId,
        content: chunk.content,
        documentType: chunk.documentType,
        metadata: chunk.metadata,
        vector: chunk.vector,
        chunkIndex: chunk.chunkIndex,
      });
    }

    const response = await this.client.bulk({ body });
    if (response.body.errors) {
      logger.error({ errors: response.body.items?.filter((i: Record<string, { error?: unknown }>) => i.index?.error) }, 'Bulk index errors');
    }
    logger.info({ count: chunks.length }, 'Documents indexed');
  }

  async vectorSearch(vector: ReadonlyArray<number>, filter: SearchFilter, topK: number): Promise<ReadonlyArray<SearchResult>> {
    const must: unknown[] = [{ term: { tenantId: filter.tenantId } }];
    if (filter.documentType) {
      must.push({ term: { documentType: filter.documentType } });
    }

    const response = await this.client.search({
      index: INDEX_NAME,
      body: {
        size: topK,
        query: {
          knn: {
            vector: {
              vector: [...vector],
              k: topK,
              filter: { bool: { must } },
            },
          },
        },
      },
    });

    return this.parseHits(response.body.hits.hits, 'vector');
  }

  async keywordSearch(query: string, filter: SearchFilter, topK: number): Promise<ReadonlyArray<SearchResult>> {
    const must: unknown[] = [
      { term: { tenantId: filter.tenantId } },
      { match: { content: { query, operator: 'or' } } },
    ];
    if (filter.documentType) {
      must.push({ term: { documentType: filter.documentType } });
    }

    const response = await this.client.search({
      index: INDEX_NAME,
      body: { size: topK, query: { bool: { must } } },
    });

    return this.parseHits(response.body.hits.hits, 'keyword');
  }

  async delete(documentId: string, tenantId: string): Promise<void> {
    await this.client.deleteByQuery({
      index: INDEX_NAME,
      body: {
        query: { bool: { must: [{ term: { documentId } }, { term: { tenantId } }] } },
      },
    });
    logger.info({ documentId, tenantId }, 'Document chunks deleted');
  }

  private parseHits(
    hits: ReadonlyArray<{ _source: DocumentChunk; _score: number }>,
    source: 'vector' | 'keyword',
  ): ReadonlyArray<SearchResult> {
    return hits.map((hit) => ({
      chunk: hit._source,
      score: hit._score,
      source,
    }));
  }
}

// ---------------------------------------------------------------------------
// Chunking
// ---------------------------------------------------------------------------

const DEFAULT_CHUNK_SIZE = 500;
const DEFAULT_CHUNK_OVERLAP = 50;
const APPROX_CHARS_PER_TOKEN = 4;

function chunkText(text: string, chunkSizeTokens: number, overlapTokens: number): ReadonlyArray<string> {
  const chunkChars = chunkSizeTokens * APPROX_CHARS_PER_TOKEN;
  const overlapChars = overlapTokens * APPROX_CHARS_PER_TOKEN;
  const chunks: string[] = [];
  let start = 0;

  const step = chunkChars - overlapChars;
  if (step <= 0) {
    // Overlap must be smaller than chunk size to make forward progress
    return text.length > 0 ? [text] : [];
  }

  while (start < text.length) {
    const end = Math.min(start + chunkChars, text.length);
    chunks.push(text.slice(start, end));
    start += step;
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// RAG Pipeline
// ---------------------------------------------------------------------------

export class RAGPipeline {
  private readonly store: DocumentStore;
  private readonly embeddingClient: LLMClient;

  constructor(store: DocumentStore, embeddingClient: LLMClient) {
    this.store = store;
    this.embeddingClient = embeddingClient;
  }

  /** Ingest a document: chunk, embed, and index into the store. */
  async ingest(
    documentId: string,
    tenantId: string,
    content: string,
    documentType: string,
    metadata: Readonly<Record<string, string>> = {},
    options: IngestOptions = {},
  ): Promise<number> {
    const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
    const overlap = options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;

    const textChunks = chunkText(content, chunkSize, overlap);
    const chunks: DocumentChunk[] = [];

    for (let i = 0; i < textChunks.length; i++) {
      const chunkContent = textChunks[i];
      if (!chunkContent) continue;
      const embedding: EmbeddingResult = await this.embeddingClient.embed(chunkContent);
      chunks.push({
        id: `${documentId}_chunk_${i}`,
        documentId,
        tenantId,
        content: chunkContent,
        documentType,
        metadata,
        vector: embedding.vector,
        chunkIndex: i,
      });
    }

    await this.store.index(chunks);
    logger.info({ documentId, tenantId, chunkCount: chunks.length }, 'Document ingested');
    return chunks.length;
  }

  /** Retrieve relevant chunks using hybrid search. */
  async retrieve(
    query: string,
    filter: SearchFilter,
    options: RetrieveOptions = {},
  ): Promise<ReadonlyArray<SearchResult>> {
    const topK = options.topK ?? 5;
    const hybridWeight = options.hybridWeight ?? 0.7;
    const minScore = options.minScore ?? 0.0;

    // Run vector and keyword searches in parallel
    const queryEmbedding = await this.embeddingClient.embed(query);
    const [vectorResults, keywordResults] = await Promise.all([
      this.store.vectorSearch(queryEmbedding.vector, filter, topK),
      this.store.keywordSearch(query, filter, topK),
    ]);

    // Merge and re-rank using weighted scoring
    const merged = this.hybridMerge(vectorResults, keywordResults, hybridWeight);

    const filtered = merged.filter((r) => r.score >= minScore).slice(0, topK);
    logger.info({ query: query.slice(0, 80), resultCount: filtered.length, topK }, 'Retrieval complete');
    return filtered;
  }

  /** Augment a prompt with retrieved context and source citations. */
  augment(results: ReadonlyArray<SearchResult>): AugmentedContext {
    if (results.length === 0) {
      return { contextText: '', citations: [] };
    }

    const citations = results.map((r, idx) => ({
      documentId: r.chunk.documentId,
      chunkIndex: r.chunk.chunkIndex,
      snippet: r.chunk.content.slice(0, 200),
      refIndex: idx + 1,
    }));

    const contextText = results
      .map((r, idx) => `[Source ${idx + 1}] (doc:${r.chunk.documentId}, chunk:${r.chunk.chunkIndex})\n${r.chunk.content}`)
      .join('\n\n---\n\n');

    return {
      contextText,
      citations: citations.map(({ refIndex: _ref, ...rest }) => rest),
    };
  }

  /** Delete all chunks for a document. */
  async deleteDocument(documentId: string, tenantId: string): Promise<void> {
    await this.store.delete(documentId, tenantId);
  }

  private hybridMerge(
    vectorResults: ReadonlyArray<SearchResult>,
    keywordResults: ReadonlyArray<SearchResult>,
    vectorWeight: number,
  ): ReadonlyArray<SearchResult> {
    const scoreMap = new Map<string, { chunk: DocumentChunk; score: number }>();
    const keywordWeight = 1 - vectorWeight;

    const maxVectorScore = Math.max(...vectorResults.map((r) => r.score), 1);
    const maxKeywordScore = Math.max(...keywordResults.map((r) => r.score), 1);

    for (const result of vectorResults) {
      const normalized = (result.score / maxVectorScore) * vectorWeight;
      scoreMap.set(result.chunk.id, { chunk: result.chunk, score: normalized });
    }

    for (const result of keywordResults) {
      const normalized = (result.score / maxKeywordScore) * keywordWeight;
      const existing = scoreMap.get(result.chunk.id);
      if (existing) {
        scoreMap.set(result.chunk.id, { ...existing, score: existing.score + normalized });
      } else {
        scoreMap.set(result.chunk.id, { chunk: result.chunk, score: normalized });
      }
    }

    return Array.from(scoreMap.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => ({ chunk: entry.chunk, score: entry.score, source: 'hybrid' as const }));
  }
}
