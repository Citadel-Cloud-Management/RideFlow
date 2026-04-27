import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import matter from 'gray-matter';
import pino from 'pino';
import type { RAGPipeline, SearchFilter } from '../core/rag-pipeline.js';
import type { KnowledgeGraph, ExtractionResult } from './graph.js';
import type { VaultLinker, BacklinkUpdate } from './vault-linker.js';

const logger = pino({ name: 'wiki-manager' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WikiPage {
  readonly id: string;
  readonly title: string;
  readonly type: 'entity' | 'concept' | 'source' | 'contradiction';
  readonly domain: string;
  readonly tags: ReadonlyArray<string>;
  readonly created: string;
  readonly updated: string;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly sources: ReadonlyArray<string>;
  readonly backlinks: ReadonlyArray<string>;
  readonly content: string;
  readonly filePath: string;
}

export interface IngestResult {
  readonly sourcePageId: string;
  readonly createdPages: ReadonlyArray<string>;
  readonly updatedPages: ReadonlyArray<string>;
  readonly extractedEntities: number;
  readonly graphNodesAdded: number;
  readonly graphEdgesAdded: number;
}

export interface QueryResult {
  readonly answer: string;
  readonly relevantPages: ReadonlyArray<{ readonly id: string; readonly title: string; readonly score: number }>;
  readonly graphContext: ReadonlyArray<string>;
}

export interface LintIssue {
  readonly severity: 'error' | 'warning';
  readonly page: string;
  readonly message: string;
}

export interface WikiManagerConfig {
  readonly vaultRoot: string;
  readonly tenantId: string;
}

// ---------------------------------------------------------------------------
// WikiManager
// ---------------------------------------------------------------------------

export class WikiManager {
  private readonly config: WikiManagerConfig;
  private readonly graph: KnowledgeGraph;
  private readonly rag: RAGPipeline;
  private readonly linker: VaultLinker;

  constructor(config: WikiManagerConfig, graph: KnowledgeGraph, rag: RAGPipeline, linker: VaultLinker) {
    this.config = config;
    this.graph = graph;
    this.rag = rag;
    this.linker = linker;
  }

  /** Ingest a source document, extract knowledge, and update wiki pages. */
  async ingest(sourcePath: string, domain: string = 'platform'): Promise<IngestResult> {
    const rawContent = await readFile(sourcePath, 'utf-8');
    const sourceId = this.pathToId(sourcePath);
    const today = new Date().toISOString().slice(0, 10);

    // Copy to raw/
    const rawDest = join(this.config.vaultRoot, 'raw', basename(sourcePath));
    await writeFile(rawDest, rawContent, 'utf-8');

    // Extract entities using the knowledge graph
    const extraction = this.graph.extractFromText(rawContent);
    const graphResult = await this.graph.ingest(this.config.tenantId, sourceId, rawContent);

    // Ingest into RAG pipeline for semantic search
    await this.rag.ingest(sourceId, this.config.tenantId, rawContent, 'wiki-source', { domain });

    // Create source summary page
    const sourcePage = this.buildSourcePage(sourceId, sourcePath, rawContent, extraction, today, domain);
    const sourcePagePath = join(this.config.vaultRoot, 'wiki', 'sources', `${sourceId}.md`);
    await writeFile(sourcePagePath, sourcePage, 'utf-8');

    // Create entity pages for newly extracted entities
    const createdPages: string[] = [];
    const updatedPages: string[] = [];

    for (const entity of extraction.entities) {
      const entityId = entity.label.toLowerCase().replace(/\s+/g, '-');
      const entityPath = join(this.config.vaultRoot, 'wiki', 'entities', `${entityId}.md`);
      const exists = await this.fileExists(entityPath);

      if (exists) {
        updatedPages.push(entityId);
      } else {
        const pageType = entity.type === 'concept' ? 'concepts' : 'entities';
        const pagePath = join(this.config.vaultRoot, 'wiki', pageType, `${entityId}.md`);
        const page = this.buildEntityPage(entityId, entity.label, entity.type, domain, sourceId, today);
        await writeFile(pagePath, page, 'utf-8');
        createdPages.push(entityId);
      }
    }

    // Update backlinks across all affected pages
    const affectedIds = [sourceId, ...createdPages, ...updatedPages];
    await this.linker.updateBacklinks(this.config.vaultRoot, affectedIds);

    // Update the index
    await this.updateIndex();

    logger.info({
      sourceId,
      created: createdPages.length,
      updated: updatedPages.length,
      entities: extraction.entities.length,
    }, 'Document ingested into wiki');

    return {
      sourcePageId: sourceId,
      createdPages,
      updatedPages,
      extractedEntities: extraction.entities.length,
      graphNodesAdded: graphResult.nodeCount,
      graphEdgesAdded: graphResult.edgeCount,
    };
  }

  /** Query the wiki using semantic search + graph traversal. */
  async query(question: string): Promise<QueryResult> {
    const filter: SearchFilter = { tenantId: this.config.tenantId, documentType: 'wiki-source' };
    const results = await this.rag.retrieve(question, filter, { topK: 5, minScore: 0.3 });

    const relevantPages = results.map((r) => ({
      id: r.chunk.documentId,
      title: r.chunk.metadata['title'] ?? r.chunk.documentId,
      score: r.score,
    }));

    // Gather graph context from top result
    const graphContext: string[] = [];
    if (results.length > 0) {
      const topDocId = results[0]?.chunk.documentId;
      if (topDocId) {
        const node = await this.graph.findNodeByLabel(this.config.tenantId, topDocId);
        if (node) {
          const traversal = await this.graph.query({
            tenantId: this.config.tenantId,
            startNodeId: node.id,
            maxDepth: 2,
          });
          for (const n of traversal.nodes) {
            graphContext.push(`${n.type}: ${n.label}`);
          }
        }
      }
    }

    const augmented = this.rag.augment(results);

    return {
      answer: augmented.contextText,
      relevantPages,
      graphContext,
    };
  }

  /** Lint the wiki for broken links, stale content, and schema violations. */
  async lint(): Promise<ReadonlyArray<LintIssue>> {
    const issues: LintIssue[] = [];
    const allPages = await this.loadAllPages();
    const pageIds = new Set(allPages.map((p) => p.id));

    for (const page of allPages) {
      // Check required frontmatter
      if (!page.title) {
        issues.push({ severity: 'error', page: page.id, message: 'Missing required field: title' });
      }
      if (!page.type) {
        issues.push({ severity: 'error', page: page.id, message: 'Missing required field: type' });
      }
      if (!page.domain) {
        issues.push({ severity: 'error', page: page.id, message: 'Missing required field: domain' });
      }
      if (!page.tags || page.tags.length === 0) {
        issues.push({ severity: 'warning', page: page.id, message: 'No tags specified' });
      }

      // Check for broken backlinks
      const wikiLinks = page.content.match(/\[\[([^\]]+)\]\]/g) ?? [];
      for (const link of wikiLinks) {
        const targetId = link.slice(2, -2);
        if (!pageIds.has(targetId)) {
          issues.push({ severity: 'error', page: page.id, message: `Broken link: [[${targetId}]]` });
        }
      }

      // Check for orphan pages (no links in or out)
      const hasOutgoing = wikiLinks.length > 0;
      const hasIncoming = allPages.some(
        (other) => other.id !== page.id && other.content.includes(`[[${page.id}]]`),
      );
      if (!hasOutgoing && !hasIncoming && page.id !== 'index') {
        issues.push({ severity: 'warning', page: page.id, message: 'Orphan page: no incoming or outgoing links' });
      }

      // Check stale content (not updated in 90 days)
      const lastUpdate = new Date(page.updated);
      const daysSinceUpdate = (Date.now() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceUpdate > 90) {
        issues.push({ severity: 'warning', page: page.id, message: `Stale content: last updated ${Math.floor(daysSinceUpdate)} days ago` });
      }
    }

    logger.info({ issueCount: issues.length, pageCount: allPages.length }, 'Wiki lint complete');
    return issues;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async loadAllPages(): Promise<ReadonlyArray<WikiPage>> {
    const pages: WikiPage[] = [];
    const wikiRoot = join(this.config.vaultRoot, 'wiki');
    const dirs = ['entities', 'concepts', 'sources', 'contradictions'];

    for (const dir of dirs) {
      const dirPath = join(wikiRoot, dir);
      try {
        const files = await readdir(dirPath);
        for (const file of files) {
          if (extname(file) !== '.md') continue;
          const filePath = join(dirPath, file);
          const raw = await readFile(filePath, 'utf-8');
          const parsed = matter(raw);
          pages.push({
            id: parsed.data['id'] ?? basename(file, '.md'),
            title: parsed.data['title'] ?? '',
            type: parsed.data['type'] ?? dir.slice(0, -1) as WikiPage['type'],
            domain: parsed.data['domain'] ?? '',
            tags: parsed.data['tags'] ?? [],
            created: parsed.data['created'] ?? '',
            updated: parsed.data['updated'] ?? '',
            confidence: parsed.data['confidence'] ?? 'low',
            sources: parsed.data['sources'] ?? [],
            backlinks: parsed.data['backlinks'] ?? [],
            content: parsed.content,
            filePath,
          });
        }
      } catch {
        // Directory might not exist yet
      }
    }

    // Also load index.md
    try {
      const indexPath = join(wikiRoot, 'index.md');
      const raw = await readFile(indexPath, 'utf-8');
      const parsed = matter(raw);
      pages.push({
        id: 'index',
        title: parsed.data['title'] ?? 'Index',
        type: 'concept',
        domain: 'platform',
        tags: parsed.data['tags'] ?? [],
        created: parsed.data['created'] ?? '',
        updated: parsed.data['updated'] ?? '',
        confidence: 'high',
        sources: [],
        backlinks: [],
        content: parsed.content,
        filePath: indexPath,
      });
    } catch {
      // Index might not exist
    }

    return pages;
  }

  private async updateIndex(): Promise<void> {
    const allPages = await this.loadAllPages();
    const entities = allPages.filter((p) => p.type === 'entity');
    const concepts = allPages.filter((p) => p.type === 'concept' && p.id !== 'index');
    const sources = allPages.filter((p) => p.type === 'source');
    const contradictions = allPages.filter((p) => p.type === 'contradiction');

    const formatList = (pages: ReadonlyArray<WikiPage>): string =>
      pages.length === 0
        ? '_None yet._'
        : pages.map((p) => `- [[${p.id}]] -- ${p.title}`).join('\n');

    const indexContent = [
      '---',
      'id: index',
      'title: RideFlow Knowledge Vault Index',
      'type: concept',
      'domain: platform',
      'tags: [index, catalog, navigation]',
      `created: 2026-04-26`,
      `updated: ${new Date().toISOString().slice(0, 10)}`,
      'confidence: high',
      '---',
      '',
      '# RideFlow Knowledge Vault',
      '',
      'Content catalog and first lookup point for the knowledge graph.',
      '',
      `## Entities (${entities.length})`,
      '',
      formatList(entities),
      '',
      `## Concepts (${concepts.length})`,
      '',
      formatList(concepts),
      '',
      `## Sources (${sources.length})`,
      '',
      formatList(sources),
      '',
      `## Contradictions (${contradictions.length})`,
      '',
      formatList(contradictions),
    ].join('\n');

    const indexPath = join(this.config.vaultRoot, 'wiki', 'index.md');
    await writeFile(indexPath, indexContent, 'utf-8');
    logger.info({ total: allPages.length }, 'Wiki index updated');
  }

  private buildSourcePage(
    id: string, path: string, content: string, extraction: ExtractionResult, date: string, domain: string,
  ): string {
    const summary = content.slice(0, 500).replace(/\n/g, ' ').trim();
    const entityLinks = extraction.entities
      .map((e) => `[[${e.label.toLowerCase().replace(/\s+/g, '-')}]]`)
      .join(', ');

    return [
      '---',
      `id: ${id}`,
      `title: "Source: ${basename(path)}"`,
      'type: source',
      `domain: ${domain}`,
      `tags: [source, ingested]`,
      `created: ${date}`,
      `updated: ${date}`,
      'confidence: medium',
      'sources: []',
      'backlinks: []',
      '---',
      '',
      `# Source: ${basename(path)}`,
      '',
      '## Summary',
      '',
      summary + (content.length > 500 ? '...' : ''),
      '',
      '## Key Points',
      '',
      '- _Extracted automatically. Review and refine._',
      '',
      '## Extracted Entities',
      '',
      entityLinks || '_No entities extracted._',
    ].join('\n');
  }

  private buildEntityPage(
    id: string, label: string, type: string, domain: string, sourceId: string, date: string,
  ): string {
    return [
      '---',
      `id: ${id}`,
      `title: ${label}`,
      `type: ${type === 'concept' ? 'concept' : 'entity'}`,
      `domain: ${domain}`,
      `tags: [${type}, auto-generated]`,
      `created: ${date}`,
      `updated: ${date}`,
      'confidence: low',
      `sources: [${sourceId}]`,
      'backlinks: []',
      '---',
      '',
      `# ${label}`,
      '',
      `_Auto-generated from [[${sourceId}]]. Please review and expand._`,
      '',
      '## Overview',
      '',
      `${label} is a ${type} in the RideFlow platform.`,
      '',
      '## Relationships',
      '',
      '_Add links to related entities and concepts._',
      '',
      '## Status',
      '',
      'Active',
    ].join('\n');
  }

  private pathToId(filePath: string): string {
    return basename(filePath, extname(filePath)).toLowerCase().replace(/\s+/g, '-');
  }

  private async fileExists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }
}
