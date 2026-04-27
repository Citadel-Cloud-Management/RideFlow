import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { parse as parseYaml } from 'yaml';

const logger = pino({ name: 'mcp-gateway' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MCPServerEntry {
  readonly package: string;
  readonly description?: string;
  readonly envVar?: string;
  readonly required?: boolean;
}

interface RegistryFile {
  readonly servers: Readonly<Record<string, MCPServerEntry>>;
}

export type ConnectionStatus = 'connected' | 'disconnected' | 'error' | 'connecting';

export interface MCPConnection {
  readonly serverId: string;
  readonly config: MCPServerEntry;
  readonly status: ConnectionStatus;
  readonly connectedAt: Date | null;
  readonly lastHealthCheck: Date | null;
  readonly errorCount: number;
}

export interface MCPToolCall {
  readonly id: string;
  readonly serverId: string;
  readonly toolName: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly tenantId: string;
  readonly timestamp: Date;
}

export interface MCPToolResult {
  readonly callId: string;
  readonly serverId: string;
  readonly success: boolean;
  readonly output: unknown;
  readonly error?: string;
  readonly durationMs: number;
}

interface TenantAccessPolicy {
  readonly tenantId: string;
  readonly allowedServers: ReadonlyArray<string>;
  readonly deniedServers: ReadonlyArray<string>;
}

export interface MCPGatewayConfig {
  readonly registryPath: string;
  readonly healthCheckIntervalMs: number;
  readonly maxConnectionRetries: number;
  readonly connectionTimeoutMs: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: MCPGatewayConfig = {
  registryPath: resolve(__dirname, 'registry.yaml'),
  healthCheckIntervalMs: 30_000,
  maxConnectionRetries: 3,
  connectionTimeoutMs: 10_000,
};

// ---------------------------------------------------------------------------
// MCPGateway
// ---------------------------------------------------------------------------

/**
 * Loads the MCP server registry, manages connections to configured servers,
 * routes tool calls to the appropriate MCP server, and enforces tenant-scoped
 * access control.
 */
export class MCPGateway {
  private readonly config: MCPGatewayConfig;
  private readonly connections: Map<string, MCPConnection> = new Map();
  private readonly tenantPolicies: Map<string, TenantAccessPolicy> = new Map();
  private registry: Readonly<Record<string, MCPServerEntry>> = {};
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;

  constructor(config: Partial<MCPGatewayConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Load the registry YAML and initialize connections for servers whose
   * required env vars are present.
   */
  async initialize(): Promise<void> {
    this.loadRegistry();
    await this.connectAvailableServers();
    this.startHealthChecks();
    logger.info({ serverCount: this.connections.size }, 'MCPGateway initialized');
  }

  /**
   * Route a tool call to the appropriate MCP server after checking tenant
   * access and connection health.
   */
  async routeToolCall(call: MCPToolCall): Promise<MCPToolResult> {
    const startTime = Date.now();

    // Tenant access check
    if (!this.isTenantAllowed(call.tenantId, call.serverId)) {
      return {
        callId: call.id,
        serverId: call.serverId,
        success: false,
        output: null,
        error: `Tenant ${call.tenantId} is not authorized for server ${call.serverId}`,
        durationMs: Date.now() - startTime,
      };
    }

    const connection = this.connections.get(call.serverId);
    if (!connection || connection.status !== 'connected') {
      return {
        callId: call.id,
        serverId: call.serverId,
        success: false,
        output: null,
        error: `Server ${call.serverId} is not connected (status: ${connection?.status ?? 'unknown'})`,
        durationMs: Date.now() - startTime,
      };
    }

    try {
      // In production this dispatches to the MCP stdio/SSE transport.
      // Placeholder: simulate invocation via the server's package interface.
      const output = await this.invokeMCPServer(call.serverId, call.toolName, call.params);

      logger.info({
        callId: call.id,
        serverId: call.serverId,
        toolName: call.toolName,
        tenantId: call.tenantId,
        durationMs: Date.now() - startTime,
      }, 'MCP tool call succeeded');

      return {
        callId: call.id,
        serverId: call.serverId,
        success: true,
        output,
        durationMs: Date.now() - startTime,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error({ callId: call.id, serverId: call.serverId, error: message }, 'MCP tool call failed');
      return {
        callId: call.id,
        serverId: call.serverId,
        success: false,
        output: null,
        error: message,
        durationMs: Date.now() - startTime,
      };
    }
  }

  /** Create a tool call message with a generated ID. */
  static createToolCall(
    serverId: string,
    toolName: string,
    params: Readonly<Record<string, unknown>>,
    tenantId: string,
  ): MCPToolCall {
    return { id: randomUUID(), serverId, toolName, params, tenantId, timestamp: new Date() };
  }

  /** Register a tenant access policy. */
  setTenantPolicy(policy: TenantAccessPolicy): void {
    this.tenantPolicies.set(policy.tenantId, policy);
    logger.info({ tenantId: policy.tenantId, allowed: policy.allowedServers.length }, 'Tenant policy set');
  }

  /** Get all current connection statuses. */
  getConnectionStatuses(): ReadonlyArray<MCPConnection> {
    return Array.from(this.connections.values());
  }

  /** List server IDs from the loaded registry. */
  listRegisteredServers(): ReadonlyArray<string> {
    return Object.keys(this.registry);
  }

  /** Gracefully shut down all connections and stop health checks. */
  async shutdown(): Promise<void> {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }

    for (const [serverId] of this.connections) {
      this.connections.set(serverId, {
        ...this.connections.get(serverId)!,
        status: 'disconnected',
      });
    }

    logger.info('MCPGateway shut down');
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private loadRegistry(): void {
    const raw = readFileSync(this.config.registryPath, 'utf-8');
    const parsed = parseYaml(raw) as RegistryFile;
    this.registry = Object.freeze(parsed.servers);
    logger.info({ count: Object.keys(this.registry).length }, 'Registry loaded');
  }

  private async connectAvailableServers(): Promise<void> {
    for (const [serverId, entry] of Object.entries(this.registry)) {
      if (entry.envVar && !process.env[entry.envVar]) {
        logger.debug({ serverId, envVar: entry.envVar }, 'Skipping server — env var not set');
        continue;
      }

      const connection: MCPConnection = {
        serverId,
        config: entry,
        status: 'connecting',
        connectedAt: null,
        lastHealthCheck: null,
        errorCount: 0,
      };
      this.connections.set(serverId, connection);

      try {
        // Placeholder: actual MCP transport connection would happen here
        this.connections.set(serverId, {
          ...connection,
          status: 'connected',
          connectedAt: new Date(),
        });
        logger.info({ serverId, package: entry.package }, 'MCP server connected');
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        this.connections.set(serverId, { ...connection, status: 'error', errorCount: 1 });
        logger.error({ serverId, error: message }, 'Failed to connect MCP server');
      }
    }
  }

  private startHealthChecks(): void {
    this.healthCheckTimer = setInterval(() => {
      void this.runHealthChecks();
    }, this.config.healthCheckIntervalMs);
  }

  private async runHealthChecks(): Promise<void> {
    for (const [serverId, conn] of this.connections) {
      if (conn.status === 'disconnected') continue;

      // Placeholder: ping the MCP server transport
      this.connections.set(serverId, { ...conn, lastHealthCheck: new Date() });
    }
  }

  private isTenantAllowed(tenantId: string, serverId: string): boolean {
    const policy = this.tenantPolicies.get(tenantId);
    if (!policy) return true; // No policy means unrestricted

    if (policy.deniedServers.includes(serverId)) return false;
    if (policy.allowedServers.length > 0 && !policy.allowedServers.includes(serverId)) return false;
    return true;
  }

  private async invokeMCPServer(
    _serverId: string,
    _toolName: string,
    _params: Readonly<Record<string, unknown>>,
  ): Promise<unknown> {
    // TODO(RF-MCP): Implement actual MCP stdio/SSE transport dispatch
    // This will use @modelcontextprotocol/sdk Client to send tool calls
    // to the spawned MCP server process managed by MCPServerManager
    throw new Error('MCP transport dispatch not yet implemented');
  }
}
