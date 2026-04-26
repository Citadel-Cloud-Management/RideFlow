import { z } from 'zod';
import pino from 'pino';

const logger = pino({ name: 'tool-executor' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ToolDefinition {
  readonly name: string;
  readonly endpoint: string;
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly auth: string;
  readonly timeoutMs: number;
  readonly requiresRole?: string;
  readonly inputSchema?: z.ZodSchema;
  readonly outputSchema?: z.ZodSchema;
}

export interface ToolCallResult {
  readonly toolName: string;
  readonly success: boolean;
  readonly output: string;
  readonly error?: string;
  readonly durationMs: number;
}

export interface ToolExecutorConfig {
  readonly baseUrl: string;
  readonly authToken: string;
  readonly defaultTimeoutMs: number;
}

interface AuditLogEntry {
  readonly timestamp: Date;
  readonly tenantId: string;
  readonly toolName: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly output: string;
  readonly success: boolean;
  readonly durationMs: number;
  readonly error?: string;
}

// ---------------------------------------------------------------------------
// Tool Registry
// ---------------------------------------------------------------------------

export class ToolRegistry {
  private readonly tools: Map<string, ToolDefinition> = new Map();

  register(definition: ToolDefinition): void {
    this.tools.set(definition.name, definition);
    logger.info({ toolName: definition.name, endpoint: definition.endpoint }, 'Tool registered');
  }

  registerFromConfig(toolConfigs: ReadonlyArray<{
    readonly name: string;
    readonly endpoint: string;
    readonly method: string;
    readonly auth: string;
    readonly timeout_ms: number;
    readonly requires_role?: string;
  }>): void {
    for (const config of toolConfigs) {
      this.register({
        name: config.name,
        endpoint: config.endpoint,
        method: config.method as ToolDefinition['method'],
        auth: config.auth,
        timeoutMs: config.timeout_ms,
        requiresRole: config.requires_role,
      });
    }
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  listAll(): ReadonlyArray<ToolDefinition> {
    return Array.from(this.tools.values());
  }
}

// ---------------------------------------------------------------------------
// Tool Executor
// ---------------------------------------------------------------------------

export class ToolExecutor {
  private readonly registry: ToolRegistry;
  private readonly config: ToolExecutorConfig;
  private readonly auditLog: AuditLogEntry[] = [];

  constructor(registry: ToolRegistry, config: ToolExecutorConfig) {
    this.registry = registry;
    this.config = config;
  }

  /**
   * Validate input, call the RideFlow service endpoint, validate output,
   * and log everything for audit compliance.
   */
  async run(
    toolName: string,
    input: Readonly<Record<string, unknown>>,
    tenantId: string,
  ): Promise<ToolCallResult> {
    const startTime = Date.now();

    const definition = this.registry.get(toolName);
    if (!definition) {
      return this.buildFailure(toolName, `Unknown tool: ${toolName}`, startTime);
    }

    // Input validation
    if (definition.inputSchema) {
      const validation = definition.inputSchema.safeParse(input);
      if (!validation.success) {
        const details = validation.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
        const result = this.buildFailure(toolName, `Input validation failed: ${details}`, startTime);
        this.recordAudit(tenantId, toolName, input, result);
        return result;
      }
    }

    // Build URL -- replace :param placeholders with input values
    const url = this.resolveUrl(definition.endpoint, input);
    const timeoutMs = definition.timeoutMs ?? this.config.defaultTimeoutMs;

    try {
      const result = await this.callService(url, definition.method, input, timeoutMs);

      // Output validation
      if (definition.outputSchema) {
        const outValidation = definition.outputSchema.safeParse(JSON.parse(result));
        if (!outValidation.success) {
          logger.warn({ toolName, errors: outValidation.error.errors }, 'Output validation failed -- returning raw');
        }
      }

      const callResult: ToolCallResult = {
        toolName,
        success: true,
        output: result,
        durationMs: Date.now() - startTime,
      };

      this.recordAudit(tenantId, toolName, input, callResult);
      return callResult;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const callResult = this.buildFailure(toolName, message, startTime);
      this.recordAudit(tenantId, toolName, input, callResult);
      return callResult;
    }
  }

  getAuditLog(): ReadonlyArray<AuditLogEntry> {
    return [...this.auditLog];
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private async callService(
    url: string,
    method: string,
    input: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const fetchOptions: RequestInit = {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.authToken}`,
      },
      signal: controller.signal,
    };

    // Only attach body for methods that support it
    if (method !== 'GET' && method !== 'DELETE') {
      fetchOptions.body = JSON.stringify(input);
    }

    try {
      const response = await fetch(url, fetchOptions);

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`HTTP ${response.status}: ${body.slice(0, 500)}`);
      }

      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  private resolveUrl(endpointTemplate: string, input: Readonly<Record<string, unknown>>): string {
    let url = `${this.config.baseUrl}${endpointTemplate}`;
    const paramRegex = /:(\w+)/g;
    let match = paramRegex.exec(endpointTemplate);
    while (match !== null) {
      const paramName = match[1];
      if (paramName) {
        const value = input[paramName];
        if (value !== undefined) {
          url = url.replace(`:${paramName}`, encodeURIComponent(String(value)));
        }
      }
      match = paramRegex.exec(endpointTemplate);
    }
    return url;
  }

  private buildFailure(toolName: string, error: string, startTime: number): ToolCallResult {
    logger.error({ toolName, error }, 'Tool call failed');
    return {
      toolName,
      success: false,
      output: '',
      error,
      durationMs: Date.now() - startTime,
    };
  }

  private recordAudit(
    tenantId: string,
    toolName: string,
    input: Readonly<Record<string, unknown>>,
    result: ToolCallResult,
  ): void {
    const entry: AuditLogEntry = {
      timestamp: new Date(),
      tenantId,
      toolName,
      input,
      output: result.output.slice(0, 2000),
      success: result.success,
      durationMs: result.durationMs,
      error: result.error,
    };

    this.auditLog.push(entry);

    logger.info({
      tenantId,
      toolName,
      success: result.success,
      durationMs: result.durationMs,
    }, 'Tool call audit logged');
  }
}
