/**
 * AgentExecutionRuntime — sandboxed execution environment, tool access control,
 * memory isolation per agent, cancellation support.
 *
 * Ported from citadel-saas-factory backbone/runtime/engine.py.
 */

import { randomUUID } from 'node:crypto';
import pino from 'pino';
import {
  type OrchestratorConfig,
  type OrchestrationEvent,
  DEFAULT_CONFIG,
} from './config.js';
import { GovernanceEngine } from './governance.js';
import { AgentOrchestrator, type ExecutionResult, type AgentExecutor, type ApprovalCallback, type TaskPlan } from './orchestrator.js';
import { InputOutputValidator } from './validation.js';
import { ToolRegistry } from './tools-registry.js';

const logger = pino({ name: 'runtime' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RuntimeOptions {
  readonly tenantId: string;
  readonly agentId?: string;
  readonly goal: string;
  readonly context?: Readonly<Record<string, unknown>>;
  readonly approvalCallback?: ApprovalCallback;
  readonly plan?: TaskPlan;
}

export interface AgentMemorySlot {
  readonly key: string;
  readonly value: unknown;
  readonly createdAt: string;
  readonly ttlSeconds: number;
}

export type RuntimeEventListener = (event: OrchestrationEvent) => void;

// ---------------------------------------------------------------------------
// AgentExecutionRuntime
// ---------------------------------------------------------------------------

export class AgentExecutionRuntime {
  private readonly config: OrchestratorConfig;
  private readonly orchestrator: AgentOrchestrator;
  private readonly governance: GovernanceEngine;
  private readonly validator: InputOutputValidator;
  private readonly toolRegistry: ToolRegistry;
  private readonly eventListeners: RuntimeEventListener[] = [];

  // Isolated memory per agent (tenantId:agentId -> slots)
  private readonly memoryStore: Map<string, Map<string, AgentMemorySlot>> = new Map();

  // Active run cancellation tokens
  private readonly cancellationTokens: Map<string, AbortController> = new Map();

  constructor(options?: {
    readonly config?: Partial<OrchestratorConfig>;
    readonly governance?: GovernanceEngine;
    readonly toolRegistry?: ToolRegistry;
    readonly validator?: InputOutputValidator;
  }) {
    this.config = { ...DEFAULT_CONFIG, ...options?.config, safety: { ...DEFAULT_CONFIG.safety, ...options?.config?.safety } };
    this.governance = options?.governance ?? new GovernanceEngine(this.config.safety);
    this.toolRegistry = options?.toolRegistry ?? new ToolRegistry();
    this.validator = options?.validator ?? new InputOutputValidator();
    this.orchestrator = new AgentOrchestrator(this.config);

    // Forward orchestrator events to runtime listeners
    this.orchestrator.onEvent((event) => this.emit(event));
  }

  // -----------------------------------------------------------------------
  // Factory
  // -----------------------------------------------------------------------

  /** Create a fully wired runtime with defaults. */
  static create(configOverrides?: Partial<OrchestratorConfig>): AgentExecutionRuntime {
    return new AgentExecutionRuntime({ config: configOverrides });
  }

  // -----------------------------------------------------------------------
  // Execution
  // -----------------------------------------------------------------------

  /**
   * Run a goal through the full backbone pipeline with governance,
   * validation, budget tracking, and cancellation support.
   */
  async run(options: RuntimeOptions): Promise<ExecutionResult> {
    const runId = randomUUID();
    const { tenantId, goal, context = {}, approvalCallback, plan } = options;

    // Kill switch check
    if (this.governance.isKilled) {
      logger.warn({ tenantId, goal }, 'Runtime killed');
      this.emit({ type: 'governance:kill_switch', tenantId, runId, timestamp: new Date().toISOString(), payload: { goal } });
      return { runId, goal, status: 'killed', outputs: [], errors: ['Kill switch is active'], startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), totalSteps: 0, completedSteps: 0 };
    }

    // Budget pre-check
    const budget = this.governance.checkBudget(runId);
    if (!budget.allowed) {
      this.emit({ type: 'governance:budget_exceeded', tenantId, runId, timestamp: new Date().toISOString(), payload: { reason: budget.reason } });
      return { runId, goal, status: 'budget_exceeded', outputs: [], errors: [budget.reason], startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), totalSteps: 0, completedSteps: 0 };
    }

    // Input validation
    const inputReport = await this.validator.validateInput(context);
    if (!inputReport.passed) {
      const errorMessages = inputReport.issues.map((i) => `[${i.severity}] ${i.rule}: ${i.message}`);
      this.emit({ type: 'validation:input_rejected', tenantId, runId, timestamp: new Date().toISOString(), payload: { issues: inputReport.issues } });
      return { runId, goal, status: 'failed', outputs: [], errors: errorMessages, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), totalSteps: 0, completedSteps: 0 };
    }

    // Set up cancellation
    const abortController = new AbortController();
    this.cancellationTokens.set(runId, abortController);

    try {
      const agentExecutor: AgentExecutor = async (task) => {
        if (abortController.signal.aborted) {
          throw new Error('Run cancelled');
        }

        // RBAC check for the agent
        const agentId = options.agentId ?? `${tenantId}:${task.agentType}`;
        const access = this.governance.checkAccess(tenantId, agentId, task.domain, 'execute');
        if (!access.allowed) {
          throw new Error(`Access denied: ${access.reason}`);
        }

        logger.info({ runId, taskId: task.taskId, agentType: task.agentType }, 'Agent executing task');

        // Record tool call usage
        this.governance.recordUsage(runId, { toolCalls: 1 });

        // Return a structured result — real implementations would call actual agent logic
        return { taskId: task.taskId, status: 'completed', agentType: task.agentType };
      };

      const result = await this.orchestrator.execute(tenantId, goal, context, {
        agentExecutor,
        approvalCallback,
        plan,
      });

      // Output validation
      for (const output of result.outputs) {
        const outputReport = await this.validator.validateOutput(output);
        if (!outputReport.passed) {
          this.emit({ type: 'validation:output_flagged', tenantId, runId, timestamp: new Date().toISOString(), payload: { issues: outputReport.issues } });
          logger.warn({ runId, issues: outputReport.issues }, 'Output validation flagged');
        }
      }

      return result;
    } finally {
      this.cancellationTokens.delete(runId);
      this.governance.clearRunBudget(runId);
    }
  }

  /** Cancel an in-progress run. */
  cancelRun(runId: string): boolean {
    const controller = this.cancellationTokens.get(runId);
    if (controller) {
      controller.abort();
      logger.info({ runId }, 'Run cancelled');
      return true;
    }
    return false;
  }

  // -----------------------------------------------------------------------
  // Isolated agent memory
  // -----------------------------------------------------------------------

  /** Store a value in an agent's isolated memory slot. */
  setMemory(tenantId: string, agentId: string, key: string, value: unknown, ttlSeconds = 3600): void {
    const storeKey = `${tenantId}:${agentId}`;
    if (!this.memoryStore.has(storeKey)) {
      this.memoryStore.set(storeKey, new Map());
    }
    const slots = this.memoryStore.get(storeKey)!;
    slots.set(key, { key, value, createdAt: new Date().toISOString(), ttlSeconds });
  }

  /** Retrieve a value from an agent's isolated memory. */
  getMemory(tenantId: string, agentId: string, key: string): unknown | undefined {
    const storeKey = `${tenantId}:${agentId}`;
    const slots = this.memoryStore.get(storeKey);
    if (!slots) return undefined;

    const slot = slots.get(key);
    if (!slot) return undefined;

    const age = (Date.now() - new Date(slot.createdAt).getTime()) / 1000;
    if (age > slot.ttlSeconds) {
      slots.delete(key);
      return undefined;
    }
    return slot.value;
  }

  /** Clear all memory for a specific agent. */
  clearMemory(tenantId: string, agentId: string): void {
    this.memoryStore.delete(`${tenantId}:${agentId}`);
  }

  // -----------------------------------------------------------------------
  // Health
  // -----------------------------------------------------------------------

  async health(): Promise<Readonly<Record<string, unknown>>> {
    return {
      status: this.governance.isKilled ? 'killed' : 'healthy',
      activeRuns: this.cancellationTokens.size,
      memorySlots: Array.from(this.memoryStore.values()).reduce((sum, m) => sum + m.size, 0),
      tools: this.toolRegistry.listTools().length,
    };
  }

  // -----------------------------------------------------------------------
  // Accessors
  // -----------------------------------------------------------------------

  getGovernance(): GovernanceEngine {
    return this.governance;
  }

  getToolRegistry(): ToolRegistry {
    return this.toolRegistry;
  }

  // -----------------------------------------------------------------------
  // Events
  // -----------------------------------------------------------------------

  onEvent(listener: RuntimeEventListener): void {
    this.eventListeners.push(listener);
  }

  private emit(event: OrchestrationEvent): void {
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch {
        // Never let listener errors propagate
      }
    }
  }
}
