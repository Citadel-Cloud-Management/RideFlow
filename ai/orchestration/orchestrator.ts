/**
 * AgentOrchestrator — spawn agents, manage lifecycle, track concurrent
 * executions, enforce limits, route to correct model tier.
 *
 * Ported from citadel-saas-factory backbone/orchestrator/supervisor.py + planner.py + router.py.
 */

import { randomUUID } from 'node:crypto';
import pino from 'pino';
import {
  AutonomyLevel,
  AUTONOMY_LABELS,
  type OrchestratorConfig,
  type OrchestrationEvent,
  type TaskPriority,
  type RiskLevel,
  DEFAULT_CONFIG,
} from './config.js';

const logger = pino({ name: 'orchestrator' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PlanTask {
  readonly taskId: string;
  readonly name: string;
  readonly description: string;
  readonly domain: string;
  readonly agentType: string;
  readonly priority: TaskPriority;
  readonly riskLevel: RiskLevel;
  readonly dependsOn: ReadonlyArray<string>;
  readonly requiredTools: ReadonlyArray<string>;
  readonly estimatedSeconds: number;
  readonly requiresApproval: boolean;
}

export interface TaskPlan {
  readonly planId: string;
  readonly goal: string;
  readonly tasks: ReadonlyArray<PlanTask>;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type ExecutionStatus =
  | 'pending'
  | 'planning'
  | 'executing'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'suggested'
  | 'budget_exceeded'
  | 'killed';

export interface ExecutionResult {
  readonly runId: string;
  readonly goal: string;
  readonly status: ExecutionStatus;
  readonly outputs: ReadonlyArray<unknown>;
  readonly errors: ReadonlyArray<string>;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly totalSteps: number;
  readonly completedSteps: number;
}

export type ApprovalCallback = (plan: TaskPlan) => Promise<boolean>;
export type AgentExecutor = (task: PlanTask) => Promise<unknown>;
export type EventListener = (event: OrchestrationEvent) => void;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getExecutionBatches(tasks: ReadonlyArray<PlanTask>): ReadonlyArray<ReadonlyArray<PlanTask>> {
  const completed = new Set<string>();
  let remaining = [...tasks];
  const batches: PlanTask[][] = [];

  while (remaining.length > 0) {
    const batch = remaining.filter(
      (t) => t.dependsOn.every((dep) => completed.has(dep)),
    );

    if (batch.length === 0) {
      logger.error({ remaining: remaining.map((t) => t.taskId) }, 'Circular dependency detected');
      batches.push([remaining[0]]);
      completed.add(remaining[0].taskId);
      remaining = remaining.slice(1);
      continue;
    }

    batches.push(batch);
    for (const t of batch) {
      completed.add(t.taskId);
    }
    remaining = remaining.filter((t) => !completed.has(t.taskId));
  }

  return batches;
}

// ---------------------------------------------------------------------------
// AgentOrchestrator
// ---------------------------------------------------------------------------

export class AgentOrchestrator {
  private readonly config: OrchestratorConfig;
  private readonly listeners: EventListener[] = [];
  private activeConcurrent = 0;
  private killSwitch = false;

  constructor(config: Partial<OrchestratorConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config, safety: { ...DEFAULT_CONFIG.safety, ...config.safety } };
  }

  /** Subscribe to orchestration events for observability. */
  onEvent(listener: EventListener): void {
    this.listeners.push(listener);
  }

  /** Activate the kill switch — all future runs are rejected. */
  activateKillSwitch(): void {
    this.killSwitch = true;
    logger.warn('Kill switch activated');
  }

  /** Deactivate the kill switch. */
  deactivateKillSwitch(): void {
    this.killSwitch = false;
    logger.info('Kill switch deactivated');
  }

  /**
   * Execute a goal through the full orchestration pipeline:
   * 1. Plan — decompose goal into tasks
   * 2. Approve — if autonomy level requires it
   * 3. Execute — run tasks respecting DAG dependencies + concurrency limit
   * 4. Aggregate — collect results
   */
  async execute(
    tenantId: string,
    goal: string,
    context: Readonly<Record<string, unknown>> = {},
    options: {
      readonly agentExecutor: AgentExecutor;
      readonly approvalCallback?: ApprovalCallback;
      readonly plan?: TaskPlan;
    },
  ): Promise<ExecutionResult> {
    const runId = randomUUID();
    const startedAt = new Date().toISOString();

    if (this.killSwitch || this.config.safety.killSwitchEnabled && this.killSwitch) {
      this.emit({ type: 'governance:kill_switch', tenantId, runId, timestamp: startedAt, payload: { goal } });
      return this.buildResult(runId, goal, 'killed', [], ['Kill switch is active'], startedAt, 0, 0);
    }

    logger.info({ runId, tenantId, goal, autonomy: AUTONOMY_LABELS[this.config.autonomyLevel] }, 'Execution start');
    this.emit({ type: 'run:created', tenantId, runId, timestamp: startedAt, payload: { goal } });

    const plan = options.plan ?? this.createDefaultPlan(goal, context);
    this.emit({ type: 'run:planning', tenantId, runId, timestamp: new Date().toISOString(), payload: { taskCount: plan.tasks.length } });

    // Suggest-only mode: return the plan without executing
    if (this.config.autonomyLevel <= AutonomyLevel.SUGGEST) {
      return this.buildResult(runId, goal, 'suggested', [plan], [], startedAt, plan.tasks.length, 0);
    }

    // Approval gate
    if (this.config.autonomyLevel === AutonomyLevel.APPROVAL_GATE) {
      if (!options.approvalCallback) {
        this.emit({ type: 'run:cancelled', tenantId, runId, timestamp: new Date().toISOString(), payload: { reason: 'no_approval_callback' } });
        return this.buildResult(runId, goal, 'cancelled', [], ['Approval gate requires a callback but none was provided'], startedAt, plan.tasks.length, 0);
      }
      const approved = await options.approvalCallback(plan);
      if (!approved) {
        this.emit({ type: 'run:cancelled', tenantId, runId, timestamp: new Date().toISOString(), payload: { reason: 'user_denied' } });
        return this.buildResult(runId, goal, 'cancelled', [], [], startedAt, plan.tasks.length, 0);
      }
    }

    // Execute tasks in DAG batches
    this.emit({ type: 'run:executing', tenantId, runId, timestamp: new Date().toISOString(), payload: {} });
    const batches = getExecutionBatches(plan.tasks);

    const outputs: unknown[] = [];
    const errors: string[] = [];
    let completedCount = 0;

    for (const batch of batches) {
      const batchResults = await this.executeBatch(tenantId, runId, batch, options.agentExecutor);
      for (const result of batchResults) {
        if (result.error) {
          errors.push(result.error);
        } else {
          outputs.push(result.output);
          completedCount += 1;
        }
      }
    }

    const status: ExecutionStatus = errors.length === 0 ? 'completed' : completedCount > 0 ? 'partial' : 'failed';
    this.emit({ type: status === 'failed' ? 'run:failed' : 'run:completed', tenantId, runId, timestamp: new Date().toISOString(), payload: { completedCount, errorCount: errors.length } });

    return this.buildResult(runId, goal, status, outputs, errors, startedAt, plan.tasks.length, completedCount);
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  private async executeBatch(
    tenantId: string,
    runId: string,
    batch: ReadonlyArray<PlanTask>,
    executor: AgentExecutor,
  ): Promise<ReadonlyArray<{ readonly output?: unknown; readonly error?: string }>> {
    const concurrencyLimit = this.config.maxConcurrentTasks;

    const runTask = async (task: PlanTask): Promise<{ output?: unknown; error?: string }> => {
      // Wait for a concurrency slot
      while (this.activeConcurrent >= concurrencyLimit) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      this.activeConcurrent += 1;
      this.emit({ type: 'task:started', tenantId, runId, timestamp: new Date().toISOString(), payload: { taskId: task.taskId, name: task.name } });

      try {
        const output = await Promise.race([
          executor(task),
          this.timeoutPromise(this.config.defaultTimeoutSeconds),
        ]);
        this.emit({ type: 'task:completed', tenantId, runId, timestamp: new Date().toISOString(), payload: { taskId: task.taskId } });
        return { output };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ runId, taskId: task.taskId, error: message }, 'Task failed');
        this.emit({ type: 'task:failed', tenantId, runId, timestamp: new Date().toISOString(), payload: { taskId: task.taskId, error: message } });
        return { error: `${task.taskId}: ${message}` };
      } finally {
        this.activeConcurrent -= 1;
      }
    };

    return Promise.all(batch.map(runTask));
  }

  private createDefaultPlan(goal: string, context: Readonly<Record<string, unknown>>): TaskPlan {
    const planId = `plan-${randomUUID().slice(0, 8)}`;
    const domain = (context['domain'] as string) ?? 'engineering';
    const agentType = (context['agentType'] as string) ?? 'general';

    const analyzeTask: PlanTask = {
      taskId: `${planId}-analyze`,
      name: 'Analyze Goal',
      description: `Analyze and decompose: ${goal}`,
      domain: 'executive',
      agentType: 'strategist',
      priority: 'high',
      riskLevel: 'low',
      dependsOn: [],
      requiredTools: [],
      estimatedSeconds: 60,
      requiresApproval: false,
    };

    const executeTask: PlanTask = {
      taskId: `${planId}-execute`,
      name: 'Execute Primary Work',
      description: `Execute primary task for: ${goal}`,
      domain,
      agentType,
      priority: 'high',
      riskLevel: 'medium',
      dependsOn: [analyzeTask.taskId],
      requiredTools: [],
      estimatedSeconds: 120,
      requiresApproval: false,
    };

    const reviewTask: PlanTask = {
      taskId: `${planId}-review`,
      name: 'Review Output',
      description: 'Review and validate execution output',
      domain: 'qa',
      agentType: 'code-reviewer',
      priority: 'medium',
      riskLevel: 'none',
      dependsOn: [executeTask.taskId],
      requiredTools: [],
      estimatedSeconds: 60,
      requiresApproval: false,
    };

    return { planId, goal, tasks: [analyzeTask, executeTask, reviewTask], metadata: { context } };
  }

  private buildResult(
    runId: string,
    goal: string,
    status: ExecutionStatus,
    outputs: ReadonlyArray<unknown>,
    errors: ReadonlyArray<string>,
    startedAt: string,
    totalSteps: number,
    completedSteps: number,
  ): ExecutionResult {
    return { runId, goal, status, outputs, errors, startedAt, completedAt: new Date().toISOString(), totalSteps, completedSteps };
  }

  private emit(event: OrchestrationEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err: unknown) {
        logger.warn({ error: err }, 'Event listener threw');
      }
    }
  }

  private timeoutPromise(seconds: number): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`Task timed out after ${seconds}s`)), seconds * 1000);
    });
  }
}
