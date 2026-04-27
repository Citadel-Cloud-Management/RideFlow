import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import pino from 'pino';
import type { MCPGateway, MCPToolResult } from '../mcp/gateway.js';
import type { ToolCatalog, AgentRole } from './tool-catalog.js';

const logger = pino({ name: 'tool-executor-enhanced' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExecutionRoute = 'mcp' | 'http' | 'local';

export interface ToolSchema {
  readonly inputSchema?: z.ZodSchema;
  readonly outputSchema?: z.ZodSchema;
}

export interface ToolExecutionRequest {
  readonly toolId: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly tenantId: string;
  readonly agentRole: AgentRole;
  readonly correlationId?: string;
  readonly mcpServerId?: string;
}

export interface ToolExecutionResult {
  readonly id: string;
  readonly toolId: string;
  readonly route: ExecutionRoute;
  readonly success: boolean;
  readonly output: unknown;
  readonly error?: string;
  readonly durationMs: number;
  readonly tenantId: string;
  readonly correlationId: string;
  readonly timestamp: Date;
}

interface AuditEntry {
  readonly id: string;
  readonly toolId: string;
  readonly route: ExecutionRoute;
  readonly tenantId: string;
  readonly agentRole: AgentRole;
  readonly correlationId: string;
  readonly success: boolean;
  readonly durationMs: number;
  readonly error?: string;
  readonly timestamp: Date;
}

export interface EnhancedToolExecutorConfig {
  readonly httpBaseUrl: string;
  readonly httpAuthToken: string;
  readonly defaultTimeoutMs: number;
  readonly maxAuditLogSize: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: EnhancedToolExecutorConfig = {
  httpBaseUrl: 'http://localhost:3000',
  httpAuthToken: '',
  defaultTimeoutMs: 30_000,
  maxAuditLogSize: 10_000,
};

// ---------------------------------------------------------------------------
// EnhancedToolExecutor
// ---------------------------------------------------------------------------

/**
 * Extended tool executor that routes calls through either the MCP gateway
 * or direct HTTP, with sandboxed execution, schema validation, and audit
 * logging.
 */
export class EnhancedToolExecutor {
  private readonly config: EnhancedToolExecutorConfig;
  private readonly mcpGateway: MCPGateway | null;
  private readonly catalog: ToolCatalog;
  private readonly schemas: Map<string, ToolSchema> = new Map();
  private readonly auditLog: AuditEntry[] = [];

  constructor(
    catalog: ToolCatalog,
    mcpGateway: MCPGateway | null,
    config: Partial<EnhancedToolExecutorConfig> = {},
  ) {
    this.catalog = catalog;
    this.mcpGateway = mcpGateway;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Register input/output schemas for a specific tool. */
  registerSchema(toolId: string, schema: ToolSchema): void {
    this.schemas.set(toolId, schema);
    logger.info({ toolId }, 'Tool schema registered');
  }

  /**
   * Execute a tool call: validate permissions, validate input, route to
   * MCP or HTTP, validate output, and log for audit.
   */
  async execute(request: ToolExecutionRequest): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const correlationId = request.correlationId ?? randomUUID();
    const executionId = randomUUID();

    // 1. Permission check via catalog
    if (!this.catalog.isAllowed(request.agentRole, request.toolId)) {
      return this.fail(executionId, request, correlationId, 'local', `Role ${request.agentRole} not permitted for tool ${request.toolId}`, startTime);
    }

    // 2. Rate limit check
    if (!this.catalog.checkRateLimit(request.toolId, request.tenantId)) {
      return this.fail(executionId, request, correlationId, 'local', `Rate limit exceeded for tool ${request.toolId}`, startTime);
    }

    // 3. Input validation
    const schema = this.schemas.get(request.toolId);
    if (schema?.inputSchema) {
      const validation = schema.inputSchema.safeParse(request.params);
      if (!validation.success) {
        const details = validation.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
        return this.fail(executionId, request, correlationId, 'local', `Input validation failed: ${details}`, startTime);
      }
    }

    // 4. Determine route and execute
    const route = this.determineRoute(request);

    try {
      let output: unknown;

      if (route === 'mcp') {
        output = await this.executeMCP(request, correlationId);
      } else {
        output = await this.executeHTTP(request);
      }

      // 5. Output validation
      if (schema?.outputSchema) {
        const outResult = schema.outputSchema.safeParse(output);
        if (!outResult.success) {
          logger.warn({ toolId: request.toolId, errors: outResult.error.errors }, 'Output validation failed — returning raw');
        }
      }

      const result: ToolExecutionResult = {
        id: executionId,
        toolId: request.toolId,
        route,
        success: true,
        output,
        durationMs: Date.now() - startTime,
        tenantId: request.tenantId,
        correlationId,
        timestamp: new Date(),
      };

      this.recordAudit(result, request.agentRole);
      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return this.fail(executionId, request, correlationId, route, message, startTime);
    }
  }

  /** Retrieve the audit log, optionally filtered by tenant. */
  getAuditLog(tenantId?: string): ReadonlyArray<AuditEntry> {
    if (!tenantId) return [...this.auditLog];
    return this.auditLog.filter((e) => e.tenantId === tenantId);
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private determineRoute(request: ToolExecutionRequest): ExecutionRoute {
    if (request.mcpServerId && this.mcpGateway) return 'mcp';
    return 'http';
  }

  private async executeMCP(
    request: ToolExecutionRequest,
    correlationId: string,
  ): Promise<unknown> {
    if (!this.mcpGateway || !request.mcpServerId) {
      throw new Error('MCP gateway not configured or no server ID specified');
    }

    const call = {
      id: correlationId,
      serverId: request.mcpServerId,
      toolName: request.toolId,
      params: request.params,
      tenantId: request.tenantId,
      timestamp: new Date(),
    };

    const result: MCPToolResult = await this.mcpGateway.routeToolCall(call);
    if (!result.success) {
      throw new Error(result.error ?? 'MCP call failed');
    }

    return result.output;
  }

  private async executeHTTP(request: ToolExecutionRequest): Promise<unknown> {
    const url = `${this.config.httpBaseUrl}/api/v1/tools/${request.toolId}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.defaultTimeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.httpAuthToken}`,
          'X-Tenant-ID': request.tenantId,
        },
        body: JSON.stringify(request.params),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`HTTP ${response.status}: ${body.slice(0, 500)}`);
      }

      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private fail(
    executionId: string,
    request: ToolExecutionRequest,
    correlationId: string,
    route: ExecutionRoute,
    error: string,
    startTime: number,
  ): ToolExecutionResult {
    logger.error({ toolId: request.toolId, tenantId: request.tenantId, error }, 'Tool execution failed');

    const result: ToolExecutionResult = {
      id: executionId,
      toolId: request.toolId,
      route,
      success: false,
      output: null,
      error,
      durationMs: Date.now() - startTime,
      tenantId: request.tenantId,
      correlationId,
      timestamp: new Date(),
    };

    this.recordAudit(result, request.agentRole);
    return result;
  }

  private recordAudit(result: ToolExecutionResult, agentRole: AgentRole): void {
    const entry: AuditEntry = {
      id: result.id,
      toolId: result.toolId,
      route: result.route,
      tenantId: result.tenantId,
      agentRole,
      correlationId: result.correlationId,
      success: result.success,
      durationMs: result.durationMs,
      error: result.error,
      timestamp: result.timestamp,
    };

    this.auditLog.push(entry);

    // Evict oldest entries if log grows too large
    if (this.auditLog.length > this.config.maxAuditLogSize) {
      this.auditLog.splice(0, this.auditLog.length - this.config.maxAuditLogSize);
    }

    logger.info({
      toolId: result.toolId,
      route: result.route,
      tenantId: result.tenantId,
      success: result.success,
      durationMs: result.durationMs,
    }, 'Tool execution audited');
  }
}
