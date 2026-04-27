/**
 * ToolRegistry — catalog of available tools per agent role, tool permission
 * matrix, usage tracking, rate limiting per tool.
 *
 * Ported from citadel-saas-factory backbone/tools/registry.py.
 */

import pino from 'pino';
import type { Permission } from './config.js';

const logger = pino({ name: 'tools-registry' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const TOOL_CATEGORIES = [
  'api', 'database', 'filesystem', 'search', 'messaging',
  'ci_cd', 'cloud', 'browser', 'terminal',
] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export interface ToolConfig {
  readonly name: string;
  readonly category: ToolCategory;
  readonly description: string;
  readonly requiresAuth: boolean;
  readonly rateLimitPerMinute: number;
  readonly timeoutSeconds: number;
  readonly allowedDomains: ReadonlyArray<string>;
  readonly riskLevel: string;
}

export interface ToolUsageRecord {
  readonly toolName: string;
  invocationCount: number;
  lastInvokedAt: number;
  errorCount: number;
  totalLatencyMs: number;
}

export type ToolHandler = (params: Readonly<Record<string, unknown>>) => Promise<unknown>;

export interface ToolInvocationOptions {
  readonly toolName: string;
  readonly agentDomain: string;
  readonly agentId: string;
  readonly tenantId: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

// ---------------------------------------------------------------------------
// Access checker interface (decoupled from GovernanceEngine to avoid circular)
// ---------------------------------------------------------------------------

export interface ToolAccessChecker {
  checkAccess(tenantId: string, agentId: string, resource: string, action: Permission): { readonly allowed: boolean; readonly reason: string };
}

// ---------------------------------------------------------------------------
// ToolRegistry
// ---------------------------------------------------------------------------

export class ToolRegistry {
  private readonly tools: Map<string, ToolConfig> = new Map();
  private readonly handlers: Map<string, ToolHandler> = new Map();
  private readonly usage: Map<string, ToolUsageRecord> = new Map();
  private readonly invocationTimestamps: Map<string, number[]> = new Map();
  private accessChecker: ToolAccessChecker | undefined;

  /** Register a tool with its handler. */
  register(config: ToolConfig, handler: ToolHandler): void {
    this.tools.set(config.name, config);
    this.handlers.set(config.name, handler);
    this.usage.set(config.name, {
      toolName: config.name,
      invocationCount: 0,
      lastInvokedAt: 0,
      errorCount: 0,
      totalLatencyMs: 0,
    });
    this.invocationTimestamps.set(config.name, []);
    logger.info({ name: config.name, category: config.category }, 'Tool registered');
  }

  /** Attach an access checker for RBAC enforcement. */
  setAccessChecker(checker: ToolAccessChecker): void {
    this.accessChecker = checker;
  }

  /**
   * Invoke a tool with domain check, RBAC, rate limiting, timeout, and audit.
   */
  async invoke(options: ToolInvocationOptions): Promise<unknown> {
    const { toolName, agentDomain, agentId, tenantId, params = {} } = options;

    const config = this.tools.get(toolName);
    if (!config) {
      throw new Error(`Tool not registered: ${toolName}`);
    }

    const handler = this.handlers.get(toolName);
    if (!handler) {
      throw new Error(`No handler for tool: ${toolName}`);
    }

    // Domain restriction
    if (config.allowedDomains.length > 0 && !config.allowedDomains.includes(agentDomain)) {
      logger.warn({ tool: toolName, agentDomain, allowed: config.allowedDomains }, 'Tool domain denied');
      throw new Error(`Domain '${agentDomain}' not allowed for tool '${toolName}'`);
    }

    // RBAC check
    if (config.requiresAuth && this.accessChecker) {
      const decision = this.accessChecker.checkAccess(tenantId, agentId, toolName, 'execute');
      if (!decision.allowed) {
        logger.warn({ tool: toolName, agent: agentId, reason: decision.reason }, 'Tool RBAC denied');
        throw new Error(`RBAC denied: ${decision.reason}`);
      }
    } else if (config.requiresAuth && !this.accessChecker) {
      throw new Error(`Tool '${toolName}' requires auth but no access checker configured`);
    }

    // Rate limiting (sliding window)
    if (!this.checkRateLimit(toolName, config.rateLimitPerMinute)) {
      logger.warn({ tool: toolName, limit: config.rateLimitPerMinute }, 'Rate limit exceeded');
      throw new Error(`Rate limit exceeded for '${toolName}'`);
    }

    // Execute with timeout
    const usageRecord = this.usage.get(toolName)!;
    const start = performance.now();

    try {
      const result = await Promise.race([
        handler(params),
        this.timeoutPromise(config.timeoutSeconds, toolName),
      ]);

      const elapsed = performance.now() - start;
      usageRecord.invocationCount += 1;
      usageRecord.lastInvokedAt = Date.now();
      usageRecord.totalLatencyMs += elapsed;

      logger.info({ tool: toolName, agentDomain, latencyMs: Math.round(elapsed) }, 'Tool invoked');
      return result;
    } catch (err: unknown) {
      usageRecord.errorCount += 1;
      throw err;
    }
  }

  /** Get usage statistics for a tool. */
  getUsage(toolName: string): Readonly<ToolUsageRecord> | undefined {
    return this.usage.get(toolName);
  }

  /** List all registered tools, optionally filtered by category. */
  listTools(category?: ToolCategory): ReadonlyArray<ToolConfig> {
    const all = Array.from(this.tools.values());
    if (category) {
      return all.filter((t) => t.category === category);
    }
    return all;
  }

  /** Check if a specific tool is registered. */
  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  /** Get a tool config by name. */
  getToolConfig(name: string): ToolConfig | undefined {
    return this.tools.get(name);
  }

  // -----------------------------------------------------------------------
  // Private
  // -----------------------------------------------------------------------

  private checkRateLimit(toolName: string, limit: number): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;
    const timestamps = this.invocationTimestamps.get(toolName) ?? [];

    const filtered = timestamps.filter((t) => t > windowStart);
    this.invocationTimestamps.set(toolName, filtered);

    if (filtered.length >= limit) {
      return false;
    }

    filtered.push(now);
    return true;
  }

  private timeoutPromise(seconds: number, toolName: string): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`Tool '${toolName}' timed out after ${seconds}s`)), seconds * 1000);
    });
  }
}
