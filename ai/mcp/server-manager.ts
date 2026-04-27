import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pino from 'pino';
import { parse as parseYaml } from 'yaml';
import type { MCPServerEntry } from './gateway.js';

const logger = pino({ name: 'mcp-server-manager' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ServerProcessStatus = 'stopped' | 'starting' | 'running' | 'failed' | 'restarting';

export interface ManagedServer {
  readonly serverId: string;
  readonly config: MCPServerEntry;
  readonly status: ServerProcessStatus;
  readonly pid: number | null;
  readonly startedAt: Date | null;
  readonly restartCount: number;
  readonly lastError: string | null;
}

export interface ServerManagerConfig {
  readonly registryPath: string;
  readonly maxRestarts: number;
  readonly restartDelayMs: number;
  readonly healthPollIntervalMs: number;
  readonly shutdownGracePeriodMs: number;
}

interface RegistryFile {
  readonly servers: Readonly<Record<string, MCPServerEntry>>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: ServerManagerConfig = {
  registryPath: resolve(__dirname, 'registry.yaml'),
  maxRestarts: 5,
  restartDelayMs: 2_000,
  healthPollIntervalMs: 15_000,
  shutdownGracePeriodMs: 5_000,
};

// ---------------------------------------------------------------------------
// MCPServerManager
// ---------------------------------------------------------------------------

/**
 * Manages the lifecycle of MCP server processes: start, stop, health
 * monitoring, automatic restart on failure, and configuration hot-reload.
 */
export class MCPServerManager {
  private readonly config: ServerManagerConfig;
  private readonly servers: Map<string, ManagedServer> = new Map();
  private readonly processes: Map<string, ChildProcess> = new Map();
  private registry: Readonly<Record<string, MCPServerEntry>> = {};
  private healthTimer: ReturnType<typeof setInterval> | null = null;

  constructor(config: Partial<ServerManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Load the registry and prepare server entries (does not start them). */
  loadRegistry(): void {
    const raw = readFileSync(this.config.registryPath, 'utf-8');
    const parsed = parseYaml(raw) as RegistryFile;
    this.registry = Object.freeze(parsed.servers);

    for (const [serverId, entry] of Object.entries(this.registry)) {
      if (!this.servers.has(serverId)) {
        this.servers.set(serverId, {
          serverId,
          config: entry,
          status: 'stopped',
          pid: null,
          startedAt: null,
          restartCount: 0,
          lastError: null,
        });
      }
    }

    logger.info({ count: Object.keys(this.registry).length }, 'Registry loaded');
  }

  /** Start a specific MCP server process by ID. */
  async startServer(serverId: string): Promise<void> {
    const managed = this.servers.get(serverId);
    if (!managed) {
      throw new Error(`Unknown server: ${serverId}`);
    }

    if (managed.config.envVar && !process.env[managed.config.envVar]) {
      logger.warn({ serverId, envVar: managed.config.envVar }, 'Skipping — required env var not set');
      return;
    }

    this.servers.set(serverId, { ...managed, status: 'starting' });

    try {
      const child = spawn('npx', ['-y', managed.config.package], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env },
        shell: true,
      });

      this.processes.set(serverId, child);

      child.on('exit', (code) => {
        const current = this.servers.get(serverId);
        if (!current) return;

        if (code !== 0 && current.restartCount < this.config.maxRestarts) {
          logger.warn({ serverId, code, restartCount: current.restartCount }, 'Server exited, scheduling restart');
          this.servers.set(serverId, {
            ...current,
            status: 'restarting',
            pid: null,
            restartCount: current.restartCount + 1,
            lastError: `Exit code ${code}`,
          });
          setTimeout(() => void this.startServer(serverId), this.config.restartDelayMs);
        } else if (code !== 0) {
          logger.error({ serverId, restartCount: current.restartCount }, 'Server exhausted restart budget');
          this.servers.set(serverId, { ...current, status: 'failed', pid: null });
        } else {
          this.servers.set(serverId, { ...current, status: 'stopped', pid: null });
        }
      });

      child.on('error', (err) => {
        logger.error({ serverId, error: err.message }, 'Server process error');
        const current = this.servers.get(serverId);
        if (current) {
          this.servers.set(serverId, { ...current, status: 'failed', lastError: err.message });
        }
      });

      this.servers.set(serverId, {
        ...managed,
        status: 'running',
        pid: child.pid ?? null,
        startedAt: new Date(),
        restartCount: managed.status === 'restarting' ? managed.restartCount : 0,
        lastError: null,
      });

      logger.info({ serverId, pid: child.pid, package: managed.config.package }, 'MCP server started');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.servers.set(serverId, { ...managed, status: 'failed', lastError: message });
      logger.error({ serverId, error: message }, 'Failed to start MCP server');
    }
  }

  /** Start all servers whose env vars are available. */
  async startAll(): Promise<void> {
    const startable = Array.from(this.servers.entries()).filter(
      ([, s]) => s.status === 'stopped' && (!s.config.envVar || process.env[s.config.envVar]),
    );

    await Promise.allSettled(startable.map(([id]) => this.startServer(id)));
    this.startHealthMonitor();
    logger.info({ started: startable.length }, 'All eligible servers started');
  }

  /** Stop a specific server process gracefully. */
  async stopServer(serverId: string): Promise<void> {
    const child = this.processes.get(serverId);
    if (!child) return;

    child.kill('SIGTERM');

    // Grace period before force kill
    await new Promise<void>((res) => {
      const timer = setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
        res();
      }, this.config.shutdownGracePeriodMs);

      child.on('exit', () => {
        clearTimeout(timer);
        res();
      });
    });

    this.processes.delete(serverId);
    const managed = this.servers.get(serverId);
    if (managed) {
      this.servers.set(serverId, { ...managed, status: 'stopped', pid: null });
    }

    logger.info({ serverId }, 'MCP server stopped');
  }

  /** Stop all running servers. */
  async stopAll(): Promise<void> {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }

    const running = Array.from(this.processes.keys());
    await Promise.allSettled(running.map((id) => this.stopServer(id)));
    logger.info('All MCP servers stopped');
  }

  /** Hot-reload the registry — starts new servers, leaves running ones intact. */
  async hotReload(): Promise<void> {
    const previousIds = new Set(this.servers.keys());
    this.loadRegistry();
    const currentIds = new Set(this.servers.keys());

    // Start any newly added servers
    for (const id of currentIds) {
      if (!previousIds.has(id)) {
        await this.startServer(id);
      }
    }

    logger.info({ previous: previousIds.size, current: currentIds.size }, 'Registry hot-reloaded');
  }

  /** Get the current status of all managed servers. */
  getStatuses(): ReadonlyArray<ManagedServer> {
    return Array.from(this.servers.values());
  }

  /** Get status of a single server. */
  getStatus(serverId: string): ManagedServer | undefined {
    return this.servers.get(serverId);
  }

  // -----------------------------------------------------------------------
  // Private
  // -----------------------------------------------------------------------

  private startHealthMonitor(): void {
    this.healthTimer = setInterval(() => {
      for (const [serverId, managed] of this.servers) {
        if (managed.status !== 'running') continue;

        const child = this.processes.get(serverId);
        if (!child || child.exitCode !== null) {
          logger.warn({ serverId }, 'Process appears dead, marking for restart');
          this.servers.set(serverId, { ...managed, status: 'failed', pid: null });
          if (managed.restartCount < this.config.maxRestarts) {
            setTimeout(() => void this.startServer(serverId), this.config.restartDelayMs);
          }
        }
      }
    }, this.config.healthPollIntervalMs);
  }
}
