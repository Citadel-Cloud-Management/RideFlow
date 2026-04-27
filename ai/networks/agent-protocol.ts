import { randomUUID } from 'node:crypto';
import pino from 'pino';

const logger = pino({ name: 'agent-protocol' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AgentMessageType =
  | 'TaskRequest'
  | 'TaskResult'
  | 'Capability'
  | 'Discovery'
  | 'Heartbeat'
  | 'Error';

export interface AgentMessage {
  readonly id: string;
  readonly from: string;
  readonly to: string | null;
  readonly type: AgentMessageType;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly correlationId: string;
  readonly tenantId: string;
  readonly timestamp: Date;
}

export interface AgentCapability {
  readonly agentId: string;
  readonly name: string;
  readonly description: string;
  readonly categories: ReadonlyArray<string>;
  readonly maxConcurrency: number;
}

interface RegisteredAgent {
  readonly agentId: string;
  readonly capabilities: ReadonlyArray<AgentCapability>;
  readonly registeredAt: Date;
  lastHeartbeat: Date;
  activeTaskCount: number;
}

export type LoadBalancingStrategy = 'round-robin' | 'least-loaded' | 'random';

export interface AgentProtocolConfig {
  readonly heartbeatIntervalMs: number;
  readonly heartbeatTimeoutMs: number;
  readonly loadBalancingStrategy: LoadBalancingStrategy;
  readonly maxMessageQueueSize: number;
}

export type MessageHandler = (message: AgentMessage) => Promise<void>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: AgentProtocolConfig = {
  heartbeatIntervalMs: 10_000,
  heartbeatTimeoutMs: 30_000,
  loadBalancingStrategy: 'least-loaded',
  maxMessageQueueSize: 5_000,
};

// ---------------------------------------------------------------------------
// AgentProtocol
// ---------------------------------------------------------------------------

/**
 * Inter-agent communication protocol with discovery, capability-based
 * routing, and load balancing across agent instances.
 */
export class AgentProtocol {
  private readonly config: AgentProtocolConfig;
  private readonly agents: Map<string, RegisteredAgent> = new Map();
  private readonly handlers: Map<string, MessageHandler[]> = new Map();
  private readonly messageQueue: AgentMessage[] = [];
  private roundRobinIndex = 0;
  private healthTimer: ReturnType<typeof setInterval> | null = null;

  constructor(config: Partial<AgentProtocolConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Create a well-formed agent message. */
  static createMessage(
    from: string,
    to: string | null,
    type: AgentMessageType,
    payload: Readonly<Record<string, unknown>>,
    tenantId: string,
    correlationId?: string,
  ): AgentMessage {
    return {
      id: randomUUID(),
      from,
      to,
      type,
      payload,
      correlationId: correlationId ?? randomUUID(),
      tenantId,
      timestamp: new Date(),
    };
  }

  /** Register an agent with its capabilities. */
  registerAgent(agentId: string, capabilities: ReadonlyArray<AgentCapability>): void {
    this.agents.set(agentId, {
      agentId,
      capabilities,
      registeredAt: new Date(),
      lastHeartbeat: new Date(),
      activeTaskCount: 0,
    });

    logger.info({ agentId, capabilityCount: capabilities.length }, 'Agent registered');
  }

  /** Remove an agent from the registry. */
  deregisterAgent(agentId: string): void {
    this.agents.delete(agentId);
    this.handlers.delete(agentId);
    logger.info({ agentId }, 'Agent deregistered');
  }

  /** Subscribe to messages targeted at a specific agent. */
  subscribe(agentId: string, handler: MessageHandler): void {
    const existing = this.handlers.get(agentId);
    if (existing) {
      existing.push(handler);
    } else {
      this.handlers.set(agentId, [handler]);
    }
  }

  /**
   * Send a message. If `to` is set, deliver directly.
   * If `to` is null, discover the best agent based on payload hints.
   */
  async send(message: AgentMessage): Promise<void> {
    if (this.messageQueue.length >= this.config.maxMessageQueueSize) {
      logger.warn({ queueSize: this.messageQueue.length }, 'Message queue full, dropping oldest');
      this.messageQueue.shift();
    }

    this.messageQueue.push(message);

    if (message.to) {
      await this.deliver(message, message.to);
    } else {
      const targetId = this.discoverAgent(message);
      if (targetId) {
        await this.deliver({ ...message, to: targetId }, targetId);
      } else {
        logger.warn({ messageId: message.id, type: message.type }, 'No agent found for message');
      }
    }
  }

  /** Record a heartbeat from an agent. */
  heartbeat(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.lastHeartbeat = new Date();
    }
  }

  /** Find the best agent for a task category. */
  discoverAgent(message: AgentMessage): string | null {
    const category = (message.payload['category'] as string) ?? '';
    const candidates = this.findAgentsByCategory(category);

    if (candidates.length === 0) return null;

    switch (this.config.loadBalancingStrategy) {
      case 'least-loaded':
        return this.pickLeastLoaded(candidates);
      case 'round-robin':
        return this.pickRoundRobin(candidates);
      case 'random':
        return this.pickRandom(candidates);
      default: {
        const _exhaustive: never = this.config.loadBalancingStrategy;
        throw new Error(`Unknown strategy: ${_exhaustive}`);
      }
    }
  }

  /** List all registered agents. */
  listAgents(): ReadonlyArray<RegisteredAgent> {
    return Array.from(this.agents.values());
  }

  /** Start periodic health checks that prune stale agents. */
  startHealthChecks(): void {
    this.healthTimer = setInterval(() => {
      const now = Date.now();
      for (const [agentId, agent] of this.agents) {
        const elapsed = now - agent.lastHeartbeat.getTime();
        if (elapsed > this.config.heartbeatTimeoutMs) {
          logger.warn({ agentId, elapsedMs: elapsed }, 'Agent heartbeat timeout — deregistering');
          this.deregisterAgent(agentId);
        }
      }
    }, this.config.heartbeatIntervalMs);
  }

  /** Stop health checks. */
  stopHealthChecks(): void {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private async deliver(message: AgentMessage, targetId: string): Promise<void> {
    const handlers = this.handlers.get(targetId);
    if (!handlers || handlers.length === 0) {
      logger.warn({ targetId, messageId: message.id }, 'No handlers for target agent');
      return;
    }

    const agent = this.agents.get(targetId);
    if (agent) {
      agent.activeTaskCount += 1;
    }

    try {
      for (const handler of handlers) {
        await handler(message);
      }

      logger.info({ messageId: message.id, from: message.from, to: targetId }, 'Message delivered');
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      logger.error({ messageId: message.id, targetId, error: errMsg }, 'Message delivery failed');
    } finally {
      if (agent) {
        agent.activeTaskCount = Math.max(0, agent.activeTaskCount - 1);
      }
    }
  }

  private findAgentsByCategory(category: string): ReadonlyArray<RegisteredAgent> {
    if (!category) return Array.from(this.agents.values());

    return Array.from(this.agents.values()).filter((agent) =>
      agent.capabilities.some((cap) => cap.categories.includes(category)),
    );
  }

  private pickLeastLoaded(candidates: ReadonlyArray<RegisteredAgent>): string {
    let best = candidates[0];
    for (const candidate of candidates) {
      if (candidate.activeTaskCount < best.activeTaskCount) {
        best = candidate;
      }
    }
    return best.agentId;
  }

  private pickRoundRobin(candidates: ReadonlyArray<RegisteredAgent>): string {
    const idx = this.roundRobinIndex % candidates.length;
    this.roundRobinIndex += 1;
    return candidates[idx].agentId;
  }

  private pickRandom(candidates: ReadonlyArray<RegisteredAgent>): string {
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx].agentId;
  }
}
