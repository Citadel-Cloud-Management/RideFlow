import { EventEmitter } from 'node:events';
import pino from 'pino';
import type { ModelRouter } from '../core/llm-client.js';
import type { ToolExecutor, ToolCallResult } from './tool-executor.js';
import type { MemoryManager, ConversationEntry } from './memory-manager.js';
import type { TaskPlanner, TaskPlan, SubTask, CancellationToken } from './task-planner.js';

const logger = pino({ name: 'agent-runtime' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AgentState = 'IDLE' | 'PLANNING' | 'EXECUTING' | 'WAITING_TOOL' | 'COMPLETED' | 'FAILED';

export interface AgentEvent {
  readonly type: 'agent.started' | 'agent.step' | 'agent.tool_call' | 'agent.completed' | 'agent.error';
  readonly agentId: string;
  readonly sessionId: string;
  readonly timestamp: Date;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface AgentConfig {
  readonly agentId: string;
  readonly tenantId: string;
  readonly maxToolCalls: number;
  readonly maxRetries: number;
  readonly sessionTtlHours: number;
}

export interface AgentRequest {
  readonly sessionId: string;
  readonly userMessage: string;
  readonly context?: Readonly<Record<string, unknown>>;
}

export interface AgentResponse {
  readonly sessionId: string;
  readonly agentId: string;
  readonly content: string;
  readonly toolCallResults: ReadonlyArray<ToolCallResult>;
  readonly plan?: TaskPlan;
  readonly state: AgentState;
}

interface FallbackStrategy {
  readonly type: 'retry' | 'skip' | 'abort';
  readonly reason: string;
}

// ---------------------------------------------------------------------------
// Agent Runtime
// ---------------------------------------------------------------------------

export class AgentRuntime extends EventEmitter {
  private readonly router: ModelRouter;
  private readonly toolExecutor: ToolExecutor;
  private readonly memoryManager: MemoryManager;
  private readonly planner: TaskPlanner;
  private readonly config: AgentConfig;
  private state: AgentState = 'IDLE';

  constructor(
    router: ModelRouter,
    toolExecutor: ToolExecutor,
    memoryManager: MemoryManager,
    planner: TaskPlanner,
    config: AgentConfig,
  ) {
    super();
    this.router = router;
    this.toolExecutor = toolExecutor;
    this.memoryManager = memoryManager;
    this.planner = planner;
    this.config = config;
  }

  getState(): AgentState {
    return this.state;
  }

  /**
   * Process a user request through the full agent lifecycle:
   * IDLE -> PLANNING -> EXECUTING -> WAITING_TOOL -> COMPLETED/FAILED
   */
  async processRequest(request: AgentRequest): Promise<AgentResponse> {
    const { sessionId, userMessage } = request;
    const cancellationToken: CancellationToken = { isCancelled: false };

    this.transitionTo('PLANNING', sessionId);
    this.emitEvent('agent.started', sessionId, { userMessage: userMessage.slice(0, 200) });

    try {
      // 1. Load conversation history from short-term memory
      const history = await this.memoryManager.getConversationHistory(
        sessionId,
        this.config.tenantId,
      );

      // 2. Search long-term memory for relevant context
      const longTermContext = await this.memoryManager.searchLongTermMemory(
        userMessage,
        this.config.tenantId,
      );

      // 3. Store user message in working memory
      await this.memoryManager.addToConversation(sessionId, this.config.tenantId, {
        role: 'user',
        content: userMessage,
        timestamp: new Date(),
      });

      // 4. Plan the task
      const plan = await this.planner.plan(userMessage, {
        tenantId: this.config.tenantId,
        maxSubTasks: this.config.maxToolCalls,
      });

      this.emitEvent('agent.step', sessionId, {
        phase: 'planning',
        subTaskCount: plan.subTasks.length,
      });

      // 5. Execute sub-tasks
      this.transitionTo('EXECUTING', sessionId);
      const { updatedPlan, toolResults } = await this.executePlan(plan, cancellationToken, sessionId);

      // 6. Generate final response
      const conversationMessages = this.buildConversationMessages(history, longTermContext, userMessage, toolResults);
      const completion = await this.router.complete(conversationMessages, { maxTokens: 4096 });

      // 7. Store assistant response in memory
      await this.memoryManager.addToConversation(sessionId, this.config.tenantId, {
        role: 'assistant',
        content: completion.content,
        timestamp: new Date(),
      });

      // 8. Persist important facts to long-term memory
      await this.persistToLongTermMemory(sessionId, userMessage, completion.content);

      this.transitionTo('COMPLETED', sessionId);
      this.emitEvent('agent.completed', sessionId, {
        tokensUsed: completion.inputTokens + completion.outputTokens,
        toolCallCount: toolResults.length,
      });

      return {
        sessionId,
        agentId: this.config.agentId,
        content: completion.content,
        toolCallResults: toolResults,
        plan: updatedPlan,
        state: this.state,
      };
    } catch (error: unknown) {
      this.transitionTo('FAILED', sessionId);
      const message = error instanceof Error ? error.message : String(error);
      this.emitEvent('agent.error', sessionId, { error: message });
      logger.error({ sessionId, agentId: this.config.agentId, error: message }, 'Agent request failed');

      return {
        sessionId,
        agentId: this.config.agentId,
        content: `I encountered an error processing your request: ${message}`,
        toolCallResults: [],
        state: this.state,
      };
    }
  }

  // -----------------------------------------------------------------------
  // Plan execution
  // -----------------------------------------------------------------------

  private async executePlan(
    plan: TaskPlan,
    cancellationToken: CancellationToken,
    sessionId: string,
  ): Promise<{ updatedPlan: TaskPlan; toolResults: ReadonlyArray<ToolCallResult> }> {
    let currentPlan = plan;
    const allToolResults: ToolCallResult[] = [];
    let totalToolCalls = 0;

    while (totalToolCalls < this.config.maxToolCalls) {
      if (cancellationToken.isCancelled) break;

      const readyTasks = this.planner.getReadyTasks(currentPlan);
      if (readyTasks.length === 0) break;

      for (const task of readyTasks) {
        if (totalToolCalls >= this.config.maxToolCalls) break;
        if (!task.toolName) {
          currentPlan = this.planner.updateTaskStatus(currentPlan, task.id, 'completed', task.description);
          continue;
        }

        this.transitionTo('WAITING_TOOL', sessionId);
        this.emitEvent('agent.tool_call', sessionId, {
          toolName: task.toolName,
          taskId: task.id,
        });

        const result = await this.executeTaskWithRetry(task, sessionId);
        allToolResults.push(result);
        totalToolCalls += 1;

        if (result.success) {
          currentPlan = this.planner.updateTaskStatus(currentPlan, task.id, 'completed', result.output);
        } else {
          const fallback = this.determineFallback(result, task);
          currentPlan = this.applyFallback(currentPlan, task, fallback, result);
        }

        this.transitionTo('EXECUTING', sessionId);
      }
    }

    return { updatedPlan: currentPlan, toolResults: allToolResults };
  }

  private async executeTaskWithRetry(task: SubTask, sessionId: string): Promise<ToolCallResult> {
    let lastResult: ToolCallResult | undefined;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      const result = await this.toolExecutor.run(
        task.toolName ?? '',
        task.toolInput ?? {},
        this.config.tenantId,
      );

      lastResult = result;

      if (result.success) return result;

      logger.warn({
        sessionId,
        toolName: task.toolName,
        attempt,
        error: result.error,
      }, 'Tool call failed, retrying');

      // Exponential backoff between retries
      if (attempt < this.config.maxRetries) {
        const delay = Math.min(1000 * 2 ** attempt, 10000);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    return lastResult ?? {
      toolName: task.toolName ?? '',
      success: false,
      output: '',
      error: 'All retries exhausted',
      durationMs: 0,
    };
  }

  // -----------------------------------------------------------------------
  // Fallback strategies
  // -----------------------------------------------------------------------

  private determineFallback(result: ToolCallResult, task: SubTask): FallbackStrategy {
    const error = result.error ?? '';

    if (error.includes('timeout') || error.includes('429')) {
      return { type: 'retry', reason: 'Transient error — will retry later' };
    }

    // If the task has no dependents, skip it
    if (task.dependsOn.length === 0) {
      return { type: 'skip', reason: 'Non-critical task — skipping' };
    }

    return { type: 'abort', reason: `Critical task failed: ${error}` };
  }

  private applyFallback(
    plan: TaskPlan,
    task: SubTask,
    fallback: FallbackStrategy,
    result: ToolCallResult,
  ): TaskPlan {
    switch (fallback.type) {
      case 'retry':
        return this.planner.updateTaskStatus(plan, task.id, 'pending');
      case 'skip':
        return this.planner.updateTaskStatus(plan, task.id, 'completed', `Skipped: ${fallback.reason}`);
      case 'abort':
        return this.planner.updateTaskStatus(plan, task.id, 'failed', undefined, result.error);
      default: {
        const _exhaustive: never = fallback.type;
        throw new Error(`Unhandled fallback type: ${_exhaustive}`);
      }
    }
  }

  // -----------------------------------------------------------------------
  // Conversation building
  // -----------------------------------------------------------------------

  private buildConversationMessages(
    history: ReadonlyArray<ConversationEntry>,
    longTermContext: string,
    userMessage: string,
    toolResults: ReadonlyArray<ToolCallResult>,
  ): ReadonlyArray<{ role: 'user' | 'assistant' | 'system'; content: string }> {
    const messages: { role: 'user' | 'assistant' | 'system'; content: string }[] = [];

    messages.push({
      role: 'system',
      content: 'You are an AI agent for the RideFlow ride-hailing platform. Use the provided context and tool results to help the user.',
    });

    if (longTermContext) {
      messages.push({ role: 'system', content: `## Relevant Context\n${longTermContext}` });
    }

    // Conversation history
    for (const entry of history) {
      messages.push({ role: entry.role, content: entry.content });
    }

    // Tool results
    if (toolResults.length > 0) {
      const toolSummary = toolResults
        .map((r) => `[${r.toolName}] ${r.success ? r.output : `Error: ${r.error}`}`)
        .join('\n');
      messages.push({ role: 'system', content: `## Tool Results\n${toolSummary}` });
    }

    messages.push({ role: 'user', content: userMessage });
    return messages;
  }

  // -----------------------------------------------------------------------
  // Memory persistence
  // -----------------------------------------------------------------------

  private async persistToLongTermMemory(
    sessionId: string,
    userMessage: string,
    assistantResponse: string,
  ): Promise<void> {
    // Only persist to long-term memory if the interaction seems substantive
    const combined = `${userMessage} ${assistantResponse}`;
    if (combined.length < 200) return;

    try {
      await this.memoryManager.storeLongTermMemory(
        this.config.tenantId,
        `session:${sessionId}`,
        `Q: ${userMessage.slice(0, 500)}\nA: ${assistantResponse.slice(0, 500)}`,
        { sessionId, agentId: this.config.agentId },
      );
    } catch (error: unknown) {
      logger.warn({ error }, 'Failed to persist to long-term memory — non-fatal');
    }
  }

  // -----------------------------------------------------------------------
  // State management
  // -----------------------------------------------------------------------

  private transitionTo(newState: AgentState, sessionId: string): void {
    const previous = this.state;
    this.state = newState;
    logger.info({ agentId: this.config.agentId, sessionId, from: previous, to: newState }, 'State transition');
  }

  private emitEvent(type: AgentEvent['type'], sessionId: string, data: Readonly<Record<string, unknown>>): void {
    const event: AgentEvent = {
      type,
      agentId: this.config.agentId,
      sessionId,
      timestamp: new Date(),
      data,
    };
    this.emit(type, event);
    logger.debug({ event }, 'Agent event emitted');
  }
}
