import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pino from 'pino';
import { parse as parseYaml } from 'yaml';

const logger = pino({ name: 'tool-catalog' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CatalogToolEntry {
  readonly id: string;
  readonly description: string;
}

export type ToolCategory = string;

interface CatalogFile {
  readonly categories: Readonly<Record<ToolCategory, ReadonlyArray<CatalogToolEntry>>>;
}

export type AgentRole =
  | 'ride_operations'
  | 'driver_support'
  | 'fleet_management'
  | 'customer_support'
  | 'admin_operations'
  | 'fraud_analysis'
  | 'demand_forecasting'
  | 'general';

/** Which categories each agent role is permitted to use. */
const ROLE_PERMISSIONS: Readonly<Record<AgentRole, ReadonlyArray<ToolCategory>>> = {
  ride_operations: ['filesystem', 'shell', 'git', 'http', 'database', 'container', 'observability'],
  driver_support: ['filesystem', 'http', 'database', 'observability'],
  fleet_management: ['filesystem', 'http', 'database', 'cloud', 'container', 'iac', 'observability'],
  customer_support: ['filesystem', 'http', 'database'],
  admin_operations: ['filesystem', 'shell', 'git', 'http', 'database', 'cloud', 'container', 'iac', 'security', 'observability', 'docs'],
  fraud_analysis: ['filesystem', 'http', 'database', 'security', 'observability'],
  demand_forecasting: ['filesystem', 'http', 'database', 'data', 'observability'],
  general: ['filesystem', 'http', 'docs'],
};

interface UsageRecord {
  toolId: string;
  tenantId: string;
  count: number;
  windowStart: number;
}

export interface ToolCatalogConfig {
  readonly catalogPath: string;
  readonly defaultRateLimitPerMinute: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: ToolCatalogConfig = {
  catalogPath: resolve(__dirname, 'catalog.yaml'),
  defaultRateLimitPerMinute: 60,
};

// ---------------------------------------------------------------------------
// ToolCatalog
// ---------------------------------------------------------------------------

/**
 * Loads the tool catalog YAML and provides lookup, search, permission
 * enforcement, and per-tenant rate limiting for agent tool usage.
 */
export class ToolCatalog {
  private readonly config: ToolCatalogConfig;
  private categories: Readonly<Record<ToolCategory, ReadonlyArray<CatalogToolEntry>>> = {};
  private readonly usageMap: Map<string, UsageRecord> = new Map();

  constructor(config: Partial<ToolCatalogConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Load the catalog from YAML. */
  load(): void {
    const raw = readFileSync(this.config.catalogPath, 'utf-8');
    const parsed = parseYaml(raw) as CatalogFile;
    this.categories = Object.freeze(parsed.categories);

    const totalTools = Object.values(this.categories).reduce((sum, tools) => sum + tools.length, 0);
    logger.info({ categoryCount: Object.keys(this.categories).length, totalTools }, 'Tool catalog loaded');
  }

  /** Get all tools in a given category. */
  getTools(category: ToolCategory): ReadonlyArray<CatalogToolEntry> {
    return this.categories[category] ?? [];
  }

  /** Get a single tool by its ID (searches all categories). */
  getTool(toolId: string): { readonly tool: CatalogToolEntry; readonly category: ToolCategory } | undefined {
    for (const [category, tools] of Object.entries(this.categories)) {
      const found = tools.find((t) => t.id === toolId);
      if (found) return { tool: found, category };
    }
    return undefined;
  }

  /** Search tools by query string (matches against id and description). */
  searchTools(query: string): ReadonlyArray<{ readonly tool: CatalogToolEntry; readonly category: ToolCategory }> {
    const lowerQuery = query.toLowerCase();
    const results: Array<{ readonly tool: CatalogToolEntry; readonly category: ToolCategory }> = [];

    for (const [category, tools] of Object.entries(this.categories)) {
      for (const tool of tools) {
        if (tool.id.toLowerCase().includes(lowerQuery) || tool.description.toLowerCase().includes(lowerQuery)) {
          results.push({ tool, category });
        }
      }
    }

    return results;
  }

  /** List all available categories. */
  listCategories(): ReadonlyArray<ToolCategory> {
    return Object.keys(this.categories);
  }

  /** Check whether a role is allowed to use a specific tool. */
  isAllowed(role: AgentRole, toolId: string): boolean {
    const entry = this.getTool(toolId);
    if (!entry) return false;

    const allowedCategories = ROLE_PERMISSIONS[role];
    return allowedCategories.includes(entry.category);
  }

  /** Get all tools accessible to a given role. */
  getToolsForRole(role: AgentRole): ReadonlyArray<{ readonly tool: CatalogToolEntry; readonly category: ToolCategory }> {
    const allowedCategories = ROLE_PERMISSIONS[role];
    const results: Array<{ readonly tool: CatalogToolEntry; readonly category: ToolCategory }> = [];

    for (const category of allowedCategories) {
      const tools = this.categories[category];
      if (tools) {
        for (const tool of tools) {
          results.push({ tool, category });
        }
      }
    }

    return results;
  }

  /**
   * Check and consume a rate limit token for a tool + tenant combination.
   * Returns true if the call is allowed, false if rate-limited.
   */
  checkRateLimit(toolId: string, tenantId: string): boolean {
    const key = `${tenantId}:${toolId}`;
    const now = Date.now();
    const windowMs = 60_000;

    const existing = this.usageMap.get(key);

    if (!existing || now - existing.windowStart > windowMs) {
      this.usageMap.set(key, { toolId, tenantId, count: 1, windowStart: now });
      return true;
    }

    if (existing.count >= this.config.defaultRateLimitPerMinute) {
      logger.warn({ toolId, tenantId, count: existing.count }, 'Rate limit exceeded');
      return false;
    }

    this.usageMap.set(key, { ...existing, count: existing.count + 1 });
    return true;
  }

  /** Get current usage stats for a tool + tenant. */
  getUsage(toolId: string, tenantId: string): { readonly count: number; readonly windowStart: number } | undefined {
    const record = this.usageMap.get(`${tenantId}:${toolId}`);
    if (!record) return undefined;
    return { count: record.count, windowStart: record.windowStart };
  }
}
