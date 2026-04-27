import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import matter from 'gray-matter';
import pino from 'pino';

const logger = pino({ name: 'vault-linker' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BacklinkUpdate {
  readonly pageId: string;
  readonly addedBacklinks: ReadonlyArray<string>;
  readonly removedBacklinks: ReadonlyArray<string>;
}

export interface LinkGraphEntry {
  readonly pageId: string;
  readonly outgoing: ReadonlyArray<string>;
  readonly incoming: ReadonlyArray<string>;
}

interface PageFile {
  readonly id: string;
  readonly filePath: string;
  readonly content: string;
  readonly frontmatter: Record<string, unknown>;
  readonly body: string;
}

// ---------------------------------------------------------------------------
// Entity dictionary for auto-detection
// ---------------------------------------------------------------------------

const ENTITY_PATTERNS: ReadonlyArray<{ readonly id: string; readonly patterns: ReadonlyArray<RegExp> }> = [
  // Services
  ...['api-gateway', 'auth-service', 'user-service', 'driver-service', 'ride-service',
    'payment-service', 'notification-service', 'matching-service', 'pricing-service',
    'analytics-service', 'subscription-service', 'loyalty-service', 'pooling-service',
    'negotiation-service', 'driver-finance-service', 'fraud-service', 'admin-service',
    'ai-service', 'marketing-service',
  ].map((s) => ({
    id: s,
    patterns: [new RegExp(`(?<!\\[\\[)${s.replace(/-/g, '[\\s-]')}(?!\\]\\])`, 'gi')],
  })),
  // Technologies
  { id: 'kafka-events', patterns: [/(?<!\[\[)kafka\s+events?(?!\]\])/gi, /(?<!\[\[)kafka\s+messages?(?!\]\])/gi] },
  { id: 'redis-caching', patterns: [/(?<!\[\[)redis\s+cach(?:e|ing)(?!\]\])/gi] },
  { id: 'surge-pricing', patterns: [/(?<!\[\[)surge\s+pric(?:e|ing)(?!\]\])/gi] },
  { id: 'ride-pooling', patterns: [/(?<!\[\[)ride\s+pool(?:ing)?(?!\]\])/gi] },
  { id: 'driver-matching', patterns: [/(?<!\[\[)driver\s+match(?:ing)?(?!\]\])/gi] },
  { id: 'fare-calculation', patterns: [/(?<!\[\[)fare\s+calcul(?:ation|ate)(?!\]\])/gi] },
];

// ---------------------------------------------------------------------------
// VaultLinker
// ---------------------------------------------------------------------------

export class VaultLinker {

  /** Auto-detect entity mentions in text and create [[backlinks]]. */
  autolink(text: string, knownPageIds: ReadonlySet<string>): string {
    let result = text;

    for (const entity of ENTITY_PATTERNS) {
      // Only link if the target page exists
      if (!knownPageIds.has(entity.id)) continue;

      for (const pattern of entity.patterns) {
        // Replace first unlinked mention per pattern (avoid over-linking)
        let replaced = false;
        result = result.replace(pattern, (match) => {
          if (replaced) return match;
          replaced = true;
          return `[[${entity.id}]]`;
        });
      }
    }

    return result;
  }

  /** Build the full link graph from all wiki pages. */
  async buildLinkGraph(vaultRoot: string): Promise<ReadonlyArray<LinkGraphEntry>> {
    const pages = await this.loadAllPages(vaultRoot);
    const graph: Map<string, { outgoing: Set<string>; incoming: Set<string> }> = new Map();

    // Initialize entries for all pages
    for (const page of pages) {
      graph.set(page.id, { outgoing: new Set(), incoming: new Set() });
    }

    // Parse outgoing links and populate incoming
    for (const page of pages) {
      const links = this.extractWikiLinks(page.body);
      const entry = graph.get(page.id);
      if (!entry) continue;

      for (const targetId of links) {
        entry.outgoing.add(targetId);
        const target = graph.get(targetId);
        if (target) {
          target.incoming.add(page.id);
        }
      }
    }

    return Array.from(graph.entries()).map(([pageId, links]) => ({
      pageId,
      outgoing: Array.from(links.outgoing),
      incoming: Array.from(links.incoming),
    }));
  }

  /** Update backlinks frontmatter for affected pages after changes. */
  async updateBacklinks(vaultRoot: string, affectedPageIds: ReadonlyArray<string>): Promise<ReadonlyArray<BacklinkUpdate>> {
    const linkGraph = await this.buildLinkGraph(vaultRoot);
    const updates: BacklinkUpdate[] = [];
    const pages = await this.loadAllPages(vaultRoot);
    const pageMap = new Map(pages.map((p) => [p.id, p]));

    // Determine which pages need backlink updates
    const pagesToUpdate = new Set<string>();
    for (const id of affectedPageIds) {
      pagesToUpdate.add(id);
      const entry = linkGraph.find((e) => e.pageId === id);
      if (entry) {
        for (const target of entry.outgoing) {
          pagesToUpdate.add(target);
        }
      }
    }

    for (const pageId of pagesToUpdate) {
      const page = pageMap.get(pageId);
      if (!page) continue;

      const graphEntry = linkGraph.find((e) => e.pageId === pageId);
      if (!graphEntry) continue;

      const currentBacklinks: string[] = (page.frontmatter['backlinks'] as string[]) ?? [];
      const actualBacklinks = graphEntry.incoming;

      const added = actualBacklinks.filter((b) => !currentBacklinks.includes(b));
      const removed = currentBacklinks.filter((b) => !actualBacklinks.includes(b));

      if (added.length === 0 && removed.length === 0) continue;

      // Update the frontmatter
      const updatedFrontmatter = { ...page.frontmatter, backlinks: actualBacklinks };
      const updatedContent = matter.stringify(page.body, updatedFrontmatter);
      await writeFile(page.filePath, updatedContent, 'utf-8');

      updates.push({ pageId, addedBacklinks: added, removedBacklinks: removed });
    }

    if (updates.length > 0) {
      logger.info({ updateCount: updates.length }, 'Backlinks updated');
    }

    return updates;
  }

  /** Extract all [[wiki-link]] targets from markdown body text. */
  extractWikiLinks(text: string): ReadonlyArray<string> {
    const matches = text.match(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g) ?? [];
    return matches.map((m) => m.slice(2, m.includes('|') ? m.indexOf('|') : -2));
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async loadAllPages(vaultRoot: string): Promise<ReadonlyArray<PageFile>> {
    const pages: PageFile[] = [];
    const wikiRoot = join(vaultRoot, 'wiki');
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
            id: (parsed.data['id'] as string) ?? basename(file, '.md'),
            filePath,
            content: raw,
            frontmatter: parsed.data as Record<string, unknown>,
            body: parsed.content,
          });
        }
      } catch {
        // Directory might not exist
      }
    }

    // Load index
    try {
      const indexPath = join(wikiRoot, 'index.md');
      const raw = await readFile(indexPath, 'utf-8');
      const parsed = matter(raw);
      pages.push({
        id: 'index',
        filePath: indexPath,
        content: raw,
        frontmatter: parsed.data as Record<string, unknown>,
        body: parsed.content,
      });
    } catch {
      // Index might not exist
    }

    return pages;
  }
}
