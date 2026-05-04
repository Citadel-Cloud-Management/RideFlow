/**
 * Runtime Governance Layer
 *
 * Enforces agent execution policies: concurrency limits, token budgets,
 * cost ceilings, circuit breakers, and confirmation requirements.
 * Logs all governance decisions to the run log.
 */

import { appendFileSync } from 'node:fs';

// ===========================================
// TYPES
// ===========================================

export interface RuntimePolicy {
  readonly maxConcurrentAgents: number;
  readonly maxTokensPerAgent: number;
  readonly maxToolCallsPerTask: number;
  readonly requireConfirmationFor: readonly string[];
  readonly circuitBreaker: {
    readonly failureThreshold: number;
    readonly resetTimeoutMs: number;
  };
  readonly costCeiling: {
    readonly perAgentUsd: number;
    readonly perSessionUsd: number;
    readonly monthlyUsd: number;
  };
}

export interface AgentExecution {
  readonly agentId: string;
  readonly taskId: string;
  readonly startedAt: Date;
  readonly model: string;
  tokensUsed: number;
  toolCalls: number;
  estimatedCostUsd: number;
  status: 'running' | 'completed' | 'failed' | 'circuit-broken';
}

export interface CircuitState {
  failures: number;
  lastFailure: Date | null;
  state: 'closed' | 'open' | 'half-open';
  openedAt: Date | null;
}

export interface GovernanceDecision {
  readonly timestamp: string;
  readonly decision: 'allow' | 'deny' | 'warn';
  readonly reason: string;
  readonly agentId: string;
  readonly policy: string;
}

// ===========================================
// DEFAULT POLICY
// ===========================================

export const DEFAULT_POLICY: RuntimePolicy = {
  maxConcurrentAgents: 5,
  maxTokensPerAgent: 100_000,
  maxToolCallsPerTask: 50,
  requireConfirmationFor: ['deploy', 'delete', 'push', 'rollback', 'drop', 'truncate'],
  circuitBreaker: {
    failureThreshold: 3,
    resetTimeoutMs: 60_000,
  },
  costCeiling: {
    perAgentUsd: 2.00,
    perSessionUsd: 10.00,
    monthlyUsd: 500.00,
  },
};

// Token-to-cost estimates by model
const COST_PER_1K_TOKENS: Record<string, { input: number; output: number }> = {
  'claude-opus-4-6': { input: 0.015, output: 0.075 },
  'claude-sonnet-4-6': { input: 0.003, output: 0.015 },
  'claude-haiku-4-5': { input: 0.0008, output: 0.004 },
};

// ===========================================
// GOVERNOR
// ===========================================

export class RuntimeGovernor {
  private readonly policy: RuntimePolicy;
  private readonly activeExecutions: Map<string, AgentExecution> = new Map();
  private readonly circuitStates: Map<string, CircuitState> = new Map();
  private readonly decisions: GovernanceDecision[] = [];
  private sessionCostUsd: number = 0;
  private readonly runLogPath: string;

  constructor(
    policy: RuntimePolicy = DEFAULT_POLICY,
    runLogPath: string = '.claude/memory/run.log'
  ) {
    this.policy = policy;
    this.runLogPath = runLogPath;
  }

  /**
   * Request permission to start an agent execution.
   * Returns true if allowed, false if denied.
   */
  canStartAgent(agentId: string, model: string): GovernanceDecision {
    // Check concurrent limit
    const activeCount = [...this.activeExecutions.values()]
      .filter((e) => e.status === 'running').length;

    if (activeCount >= this.policy.maxConcurrentAgents) {
      return this.decide('deny', agentId, 'max_concurrent',
        `Concurrent agent limit reached (${activeCount}/${this.policy.maxConcurrentAgents})`);
    }

    // Check circuit breaker
    const circuit = this.getCircuitState(agentId);
    if (circuit.state === 'open') {
      const elapsed = Date.now() - (circuit.openedAt?.getTime() ?? 0);
      if (elapsed < this.policy.circuitBreaker.resetTimeoutMs) {
        return this.decide('deny', agentId, 'circuit_open',
          `Circuit breaker open for ${agentId} (${circuit.failures} failures)`);
      }
      // Half-open: allow one attempt
      circuit.state = 'half-open';
    }

    // Check session cost ceiling
    if (this.sessionCostUsd >= this.policy.costCeiling.perSessionUsd) {
      return this.decide('deny', agentId, 'session_cost',
        `Session cost ceiling reached ($${this.sessionCostUsd.toFixed(2)}/$${this.policy.costCeiling.perSessionUsd})`);
    }

    // Check per-agent cost estimate
    const estimatedCost = this.estimateAgentCost(model, this.policy.maxTokensPerAgent);
    if (estimatedCost > this.policy.costCeiling.perAgentUsd) {
      return this.decide('warn', agentId, 'agent_cost_estimate',
        `Estimated cost $${estimatedCost.toFixed(2)} exceeds per-agent ceiling $${this.policy.costCeiling.perAgentUsd}`);
    }

    return this.decide('allow', agentId, 'approved', 'All governance checks passed');
  }

  /**
   * Register an agent execution start.
   */
  startExecution(agentId: string, taskId: string, model: string): AgentExecution {
    const execution: AgentExecution = {
      agentId,
      taskId,
      startedAt: new Date(),
      model,
      tokensUsed: 0,
      toolCalls: 0,
      estimatedCostUsd: 0,
      status: 'running',
    };

    this.activeExecutions.set(`${agentId}:${taskId}`, execution);
    this.logToRunLog('agent.start', { agentId, taskId, model });

    return execution;
  }

  /**
   * Record token usage for an active execution.
   */
  recordTokens(agentId: string, taskId: string, tokens: number): GovernanceDecision | null {
    const key = `${agentId}:${taskId}`;
    const execution = this.activeExecutions.get(key);
    if (!execution) return null;

    execution.tokensUsed += tokens;
    execution.estimatedCostUsd = this.estimateAgentCost(execution.model, execution.tokensUsed);
    this.sessionCostUsd += this.estimateAgentCost(execution.model, tokens);

    // Check token limit
    if (execution.tokensUsed > this.policy.maxTokensPerAgent) {
      return this.decide('deny', agentId, 'token_limit',
        `Token limit exceeded (${execution.tokensUsed}/${this.policy.maxTokensPerAgent})`);
    }

    return null;
  }

  /**
   * Record a tool call for an active execution.
   */
  recordToolCall(agentId: string, taskId: string, toolName: string): GovernanceDecision | null {
    const key = `${agentId}:${taskId}`;
    const execution = this.activeExecutions.get(key);
    if (!execution) return null;

    execution.toolCalls++;

    // Check tool call limit
    if (execution.toolCalls > this.policy.maxToolCallsPerTask) {
      return this.decide('deny', agentId, 'tool_call_limit',
        `Tool call limit exceeded (${execution.toolCalls}/${this.policy.maxToolCallsPerTask})`);
    }

    // Check confirmation requirement
    const needsConfirmation = this.policy.requireConfirmationFor.some(
      (keyword) => toolName.toLowerCase().includes(keyword)
    );
    if (needsConfirmation) {
      return this.decide('warn', agentId, 'confirmation_required',
        `Tool "${toolName}" requires user confirmation`);
    }

    return null;
  }

  /**
   * Complete an agent execution.
   */
  completeExecution(agentId: string, taskId: string, success: boolean): void {
    const key = `${agentId}:${taskId}`;
    const execution = this.activeExecutions.get(key);
    if (!execution) return;

    execution.status = success ? 'completed' : 'failed';

    // Update circuit breaker
    const circuit = this.getCircuitState(agentId);
    if (success) {
      circuit.failures = 0;
      circuit.state = 'closed';
    } else {
      circuit.failures++;
      circuit.lastFailure = new Date();
      if (circuit.failures >= this.policy.circuitBreaker.failureThreshold) {
        circuit.state = 'open';
        circuit.openedAt = new Date();
      }
    }

    const duration = Date.now() - execution.startedAt.getTime();
    this.logToRunLog('agent.complete', {
      agentId,
      taskId,
      success,
      duration,
      tokensUsed: execution.tokensUsed,
      toolCalls: execution.toolCalls,
      costUsd: execution.estimatedCostUsd.toFixed(4),
    });
  }

  /**
   * Get current session cost summary.
   */
  getCostSummary(): {
    sessionCostUsd: number;
    activeAgents: number;
    totalExecutions: number;
    decisions: readonly GovernanceDecision[];
  } {
    return {
      sessionCostUsd: this.sessionCostUsd,
      activeAgents: [...this.activeExecutions.values()].filter((e) => e.status === 'running').length,
      totalExecutions: this.activeExecutions.size,
      decisions: [...this.decisions],
    };
  }

  /**
   * Get circuit breaker status for all agents.
   */
  getCircuitBreakerStatus(): Record<string, CircuitState> {
    const result: Record<string, CircuitState> = {};
    for (const [id, state] of this.circuitStates) {
      result[id] = { ...state };
    }
    return result;
  }

  private getCircuitState(agentId: string): CircuitState {
    if (!this.circuitStates.has(agentId)) {
      this.circuitStates.set(agentId, {
        failures: 0,
        lastFailure: null,
        state: 'closed',
        openedAt: null,
      });
    }
    return this.circuitStates.get(agentId)!;
  }

  private estimateAgentCost(model: string, tokens: number): number {
    const rates = COST_PER_1K_TOKENS[model] ?? COST_PER_1K_TOKENS['claude-sonnet-4-6'];
    // Assume 60/40 split input/output
    const inputTokens = tokens * 0.6;
    const outputTokens = tokens * 0.4;
    return (inputTokens / 1000) * rates.input + (outputTokens / 1000) * rates.output;
  }

  private decide(
    decision: 'allow' | 'deny' | 'warn',
    agentId: string,
    policy: string,
    reason: string
  ): GovernanceDecision {
    const entry: GovernanceDecision = {
      timestamp: new Date().toISOString(),
      decision,
      reason,
      agentId,
      policy,
    };
    this.decisions.push(entry);
    return entry;
  }

  private logToRunLog(event: string, payload: Record<string, unknown>): void {
    const entry = JSON.stringify({
      ts: new Date().toISOString(),
      stream: 'governance',
      event,
      ...payload,
    });

    try {
      appendFileSync(this.runLogPath, entry + '\n');
    } catch {
      // Silently fail if path doesn't exist
    }
  }
}

// Singleton governor
export const governor = new RuntimeGovernor();
