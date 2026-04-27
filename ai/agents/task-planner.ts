import pino from 'pino';
import type { CompletionResult, Message, ModelRouter } from '../core/llm-client.js';

const logger = pino({ name: 'task-planner' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface SubTask {
  readonly id: string;
  readonly description: string;
  readonly toolName?: string;
  readonly toolInput?: Readonly<Record<string, unknown>>;
  readonly dependsOn: ReadonlyArray<string>;
  readonly status: TaskStatus;
  readonly result?: string;
  readonly error?: string;
}

export interface TaskPlan {
  readonly goalId: string;
  readonly goal: string;
  readonly subTasks: ReadonlyArray<SubTask>;
  readonly reasoning: string;
  readonly createdAt: Date;
}

export interface ReActStep {
  readonly iteration: number;
  readonly thought: string;
  readonly action: string;
  readonly actionInput: Readonly<Record<string, unknown>>;
  readonly observation: string;
}

export interface CancellationToken {
  readonly isCancelled: boolean;
}

export interface PlannerOptions {
  readonly maxIterations?: number;
  readonly maxSubTasks?: number;
  readonly tenantId: string;
}

interface ParsedPlan {
  readonly reasoning: string;
  readonly tasks: ReadonlyArray<{
    readonly id: string;
    readonly description: string;
    readonly toolName?: string;
    readonly toolInput?: Readonly<Record<string, unknown>>;
    readonly dependsOn: ReadonlyArray<string>;
  }>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_MAX_ITERATIONS = 10;
const DEFAULT_MAX_SUB_TASKS = 20;
const CIRCUIT_BREAKER_THRESHOLD = 3;

// ---------------------------------------------------------------------------
// Task Planner
// ---------------------------------------------------------------------------

export class TaskPlanner {
  private readonly router: ModelRouter;
  private consecutiveFailures = 0;

  constructor(router: ModelRouter) {
    this.router = router;
  }

  /**
   * Decompose a high-level goal into an ordered list of sub-tasks with
   * dependency relationships.
   */
  async plan(goal: string, options: PlannerOptions): Promise<TaskPlan> {
    const goalId = `goal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    logger.info({ goalId, goal: goal.slice(0, 120), tenantId: options.tenantId }, 'Planning started');

    const systemPrompt = this.buildPlanningPrompt(options);
    const messages: ReadonlyArray<Message> = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Goal: ${goal}` },
    ];

    const completion = await this.router.complete(messages, {
      temperature: 0.2,
      maxTokens: 2048,
    });

    const parsed = this.parsePlanResponse(completion);

    const plan: TaskPlan = {
      goalId,
      goal,
      subTasks: parsed.tasks.slice(0, options.maxSubTasks ?? DEFAULT_MAX_SUB_TASKS).map((t) => ({
        ...t,
        status: 'pending' as const,
      })),
      reasoning: parsed.reasoning,
      createdAt: new Date(),
    };

    logger.info({ goalId, subTaskCount: plan.subTasks.length }, 'Plan created');
    return plan;
  }

  /**
   * Run a ReAct loop: Thought -> Action -> Observation until the goal
   * is resolved or limits are hit.
   */
  async runReActLoop(
    goal: string,
    invokeTool: (toolName: string, input: Readonly<Record<string, unknown>>) => Promise<string>,
    cancellationToken: CancellationToken,
    options: PlannerOptions,
  ): Promise<ReadonlyArray<ReActStep>> {
    const maxIterations = options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
    const steps: ReActStep[] = [];
    const messages: Message[] = [
      { role: 'system', content: this.buildReActPrompt(options) },
      { role: 'user', content: `Goal: ${goal}` },
    ];

    for (let i = 0; i < maxIterations; i++) {
      // Check cancellation between steps
      if (cancellationToken.isCancelled) {
        logger.info({ iteration: i }, 'ReAct loop cancelled');
        break;
      }

      // Circuit breaker
      if (this.consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
        logger.error({ failures: this.consecutiveFailures }, 'Circuit breaker tripped');
        this.consecutiveFailures = 0;
        break;
      }

      const completion = await this.router.complete(messages, {
        temperature: 0.1,
        maxTokens: 1024,
      });

      const parsed = this.parseReActResponse(completion.content);

      // If the model signals completion, stop
      if (parsed.action === 'FINISH') {
        steps.push({
          iteration: i,
          thought: parsed.thought,
          action: 'FINISH',
          actionInput: {},
          observation: parsed.thought,
        });
        this.consecutiveFailures = 0;
        logger.info({ iteration: i }, 'ReAct loop completed');
        break;
      }

      // Invoke the tool
      let observation: string;
      try {
        observation = await invokeTool(parsed.action, parsed.actionInput);
        this.consecutiveFailures = 0;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        observation = `Error: ${message}`;
        this.consecutiveFailures += 1;
        logger.warn({ action: parsed.action, error: message, failures: this.consecutiveFailures }, 'Tool invocation failed');
      }

      const step: ReActStep = {
        iteration: i,
        thought: parsed.thought,
        action: parsed.action,
        actionInput: parsed.actionInput,
        observation,
      };
      steps.push(step);

      // Feed observation back into conversation
      messages.push({ role: 'assistant', content: completion.content });
      messages.push({ role: 'user', content: `Observation: ${observation}` });
    }

    return steps;
  }

  /**
   * Get the next sub-tasks whose dependencies are all completed.
   */
  getReadyTasks(plan: TaskPlan): ReadonlyArray<SubTask> {
    const completedIds = new Set(
      plan.subTasks.filter((t) => t.status === 'completed').map((t) => t.id),
    );

    return plan.subTasks.filter(
      (t) => t.status === 'pending' && t.dependsOn.every((dep) => completedIds.has(dep)),
    );
  }

  /**
   * Return a new plan with one sub-task's status updated (immutable).
   */
  updateTaskStatus(plan: TaskPlan, taskId: string, status: TaskStatus, result?: string, error?: string): TaskPlan {
    return {
      ...plan,
      subTasks: plan.subTasks.map((t) =>
        t.id === taskId ? { ...t, status, result, error } : t,
      ),
    };
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private buildPlanningPrompt(options: PlannerOptions): string {
    return [
      'You are a task planner for the RideFlow ride-hailing platform.',
      `Tenant: ${options.tenantId}`,
      '',
      'Given a high-level goal, decompose it into concrete sub-tasks.',
      'Use Chain-of-Thought reasoning: explain your reasoning step by step.',
      '',
      'Respond in this JSON format:',
      '```json',
      '{',
      '  "reasoning": "step by step explanation...",',
      '  "tasks": [',
      '    { "id": "t1", "description": "...", "toolName": "...", "toolInput": {}, "dependsOn": [] },',
      '    { "id": "t2", "description": "...", "toolName": "...", "toolInput": {}, "dependsOn": ["t1"] }',
      '  ]',
      '}',
      '```',
      '',
      'Rules:',
      '- Each task must have a unique id (t1, t2, ...)',
      '- Specify dependsOn to encode prerequisites',
      `- Maximum ${options.maxSubTasks ?? DEFAULT_MAX_SUB_TASKS} sub-tasks`,
      '- Include toolName and toolInput when a platform tool should be called',
      '- Think step by step before listing tasks',
    ].join('\n');
  }

  private buildReActPrompt(options: PlannerOptions): string {
    return [
      'You are an AI agent using the ReAct pattern (Thought -> Action -> Observation).',
      `Tenant: ${options.tenantId}`,
      '',
      'On each turn, respond with exactly:',
      'Thought: <your reasoning>',
      'Action: <tool_name or FINISH>',
      'Action Input: <JSON object>',
      '',
      'When the goal is achieved, use Action: FINISH.',
      'Keep thoughts concise. Never fabricate observations.',
    ].join('\n');
  }

  private parsePlanResponse(completion: CompletionResult): ParsedPlan {
    const jsonMatch = /```json\s*([\s\S]*?)\s*```/.exec(completion.content);
    const jsonStr = jsonMatch?.[1] ?? completion.content;

    try {
      const parsed = JSON.parse(jsonStr) as ParsedPlan;
      return {
        reasoning: parsed.reasoning ?? '',
        tasks: (parsed.tasks ?? []).map((t) => ({
          id: t.id,
          description: t.description,
          toolName: t.toolName,
          toolInput: t.toolInput,
          dependsOn: t.dependsOn ?? [],
        })),
      };
    } catch {
      logger.warn('Failed to parse plan JSON, returning single-task fallback');
      return {
        reasoning: completion.content,
        tasks: [{ id: 't1', description: completion.content, dependsOn: [] }],
      };
    }
  }

  private parseReActResponse(content: string): {
    thought: string;
    action: string;
    actionInput: Readonly<Record<string, unknown>>;
  } {
    const thoughtMatch = /Thought:\s*(.*?)(?=\nAction:)/s.exec(content);
    const actionMatch = /Action:\s*(\S+)/i.exec(content);
    const inputMatch = /Action Input:\s*(\{[\s\S]*\})/i.exec(content);

    let actionInput: Readonly<Record<string, unknown>> = {};
    if (inputMatch?.[1]) {
      try {
        actionInput = JSON.parse(inputMatch[1]) as Record<string, unknown>;
      } catch {
        actionInput = {};
      }
    }

    return {
      thought: thoughtMatch?.[1]?.trim() ?? content,
      action: actionMatch?.[1]?.trim() ?? 'FINISH',
      actionInput,
    };
  }
}
