/**
 * WorkflowEngine — define multi-step workflows as DAGs, parallel/sequential
 * steps, checkpoint/resume, error recovery.
 *
 * Ported from citadel-saas-factory backbone/workflows/task_graph.py.
 */

import { randomUUID } from 'node:crypto';
import pino from 'pino';
import type { OrchestrationEvent } from './config.js';

const logger = pino({ name: 'workflows' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const FLOW_PATTERNS = ['sequential', 'parallel', 'hierarchical', 'event_driven', 'human_in_loop'] as const;
export type FlowPattern = (typeof FLOW_PATTERNS)[number];

export interface RetryPolicy {
  readonly maxRetries: number;
  readonly backoff: 'exponential' | 'linear' | 'fixed';
  readonly baseDelayMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { maxRetries: 3, backoff: 'exponential', baseDelayMs: 1000 };

export interface GraphNode {
  readonly nodeId: string;
  readonly name: string;
  readonly handler: string;
  readonly dependsOn: ReadonlyArray<string>;
  readonly pattern: FlowPattern;
  readonly approvalRequired: boolean;
  readonly timeoutSeconds: number;
  readonly retryPolicy: RetryPolicy;
}

export interface TaskGraph {
  readonly graphId: string;
  readonly name: string;
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type NodeHandler = (node: GraphNode, context: Record<string, unknown>) => Promise<unknown>;
export type ApprovalCallback = (node: GraphNode) => Promise<boolean>;
export type WorkflowEventListener = (event: OrchestrationEvent) => void;

export interface WorkflowCheckpoint {
  readonly graphId: string;
  readonly completedNodes: ReadonlyArray<string>;
  readonly results: Readonly<Record<string, unknown>>;
  readonly context: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export type WorkflowStatus = 'completed' | 'invalid' | 'deadlock' | 'approval_denied' | 'failed' | 'resumed';

export interface WorkflowResult {
  readonly status: WorkflowStatus;
  readonly results: Readonly<Record<string, unknown>>;
  readonly errors: ReadonlyArray<string>;
  readonly completedNodes: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Graph validation
// ---------------------------------------------------------------------------

function validateGraph(graph: TaskGraph): ReadonlyArray<string> {
  const errors: string[] = [];
  const nodeIds = new Set(graph.nodes.map((n) => n.nodeId));

  for (const node of graph.nodes) {
    for (const dep of node.dependsOn) {
      if (!nodeIds.has(dep)) {
        errors.push(`Node '${node.nodeId}' depends on missing node '${dep}'`);
      }
    }
  }

  // Cycle detection via DFS
  const visited = new Set<string>();
  const inPath = new Set<string>();
  const adjacency = new Map<string, string[]>();

  for (const node of graph.nodes) {
    adjacency.set(node.nodeId, [...node.dependsOn]);
  }

  function hasCycle(nodeId: string): boolean {
    if (inPath.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visited.add(nodeId);
    inPath.add(nodeId);
    for (const dep of adjacency.get(nodeId) ?? []) {
      if (hasCycle(dep)) return true;
    }
    inPath.delete(nodeId);
    return false;
  }

  for (const node of graph.nodes) {
    if (hasCycle(node.nodeId)) {
      errors.push(`Cycle detected involving node '${node.nodeId}'`);
      break;
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// WorkflowEngine
// ---------------------------------------------------------------------------

export class WorkflowEngine {
  private readonly handlers: Map<string, NodeHandler> = new Map();
  private approvalCallback: ApprovalCallback | undefined;
  private readonly checkpoints: Map<string, WorkflowCheckpoint> = new Map();
  private readonly listeners: WorkflowEventListener[] = [];

  /** Register a node handler by name. */
  registerHandler(name: string, handler: NodeHandler): void {
    this.handlers.set(name, handler);
  }

  /** Set the approval callback for human-in-the-loop nodes. */
  setApprovalCallback(callback: ApprovalCallback): void {
    this.approvalCallback = callback;
  }

  /** Subscribe to workflow events. */
  onEvent(listener: WorkflowEventListener): void {
    this.listeners.push(listener);
  }

  /**
   * Execute a task graph end-to-end, respecting dependencies,
   * approval gates, timeouts, and retry policies.
   */
  async execute(
    tenantId: string,
    graph: TaskGraph,
    context: Record<string, unknown> = {},
  ): Promise<WorkflowResult> {
    const errors = validateGraph(graph);
    if (errors.length > 0) {
      return { status: 'invalid', results: {}, errors, completedNodes: [] };
    }

    const runId = randomUUID();
    const ctx = { ...context };
    const results: Record<string, unknown> = {};
    const completed = new Set<string>();
    let remaining = [...graph.nodes];

    while (remaining.length > 0) {
      const batch = remaining.filter(
        (n) => n.dependsOn.every((d) => completed.has(d)),
      );

      if (batch.length === 0) {
        return { status: 'deadlock', results, errors: ['Deadlock: no executable nodes'], completedNodes: [...completed] };
      }

      // Execute batch (parallel within batch, sequential across batches)
      const batchPromises = batch.map(async (node) => {
        // Approval gate
        if (node.approvalRequired && this.approvalCallback) {
          const approved = await this.approvalCallback(node);
          if (!approved) {
            return { nodeId: node.nodeId, error: `Approval denied for node '${node.nodeId}'`, denied: true };
          }
        }

        const handler = this.handlers.get(node.handler);
        if (!handler) {
          logger.warn({ nodeId: node.nodeId, handler: node.handler }, 'Handler not found');
          return { nodeId: node.nodeId, result: undefined, error: undefined };
        }

        return this.executeWithRetry(tenantId, runId, node, handler, ctx);
      });

      const batchResults = await Promise.all(batchPromises);

      for (const br of batchResults) {
        if ('denied' in br && br.denied) {
          return { status: 'approval_denied', results, errors: [br.error ?? ''], completedNodes: [...completed] };
        }
        if (br.error) {
          results[br.nodeId] = { error: br.error };
        } else if ('result' in br) {
          results[br.nodeId] = br.result;
          ctx[br.nodeId] = br.result;
        }
        completed.add(br.nodeId);

        this.emit({
          type: 'workflow:step_completed',
          tenantId,
          runId,
          timestamp: new Date().toISOString(),
          payload: { nodeId: br.nodeId, hasError: !!br.error },
        });
      }

      // Save checkpoint after each batch
      this.saveCheckpoint(graph.graphId, completed, results, ctx);

      remaining = remaining.filter((n) => !completed.has(n.nodeId));
    }

    return { status: 'completed', results, errors: [], completedNodes: [...completed] };
  }

  /**
   * Resume a workflow from a previously saved checkpoint.
   */
  async resume(
    tenantId: string,
    graph: TaskGraph,
    checkpointId: string,
  ): Promise<WorkflowResult> {
    const checkpoint = this.checkpoints.get(checkpointId);
    if (!checkpoint) {
      return { status: 'failed', results: {}, errors: [`Checkpoint not found: ${checkpointId}`], completedNodes: [] };
    }

    const alreadyCompleted = new Set(checkpoint.completedNodes);
    const remainingNodes = graph.nodes.filter((n) => !alreadyCompleted.has(n.nodeId));

    const partialGraph: TaskGraph = {
      graphId: graph.graphId,
      name: `${graph.name} (resumed)`,
      nodes: remainingNodes,
      metadata: { ...graph.metadata, resumedFrom: checkpointId },
    };

    const result = await this.execute(tenantId, partialGraph, { ...checkpoint.context });
    return {
      ...result,
      status: result.status === 'completed' ? 'completed' : result.status,
      results: { ...checkpoint.results, ...result.results },
      completedNodes: [...checkpoint.completedNodes, ...result.completedNodes],
    };
  }

  /** Get a saved checkpoint. */
  getCheckpoint(graphId: string): WorkflowCheckpoint | undefined {
    return this.checkpoints.get(graphId);
  }

  // -----------------------------------------------------------------------
  // Private
  // -----------------------------------------------------------------------

  private async executeWithRetry(
    tenantId: string,
    runId: string,
    node: GraphNode,
    handler: NodeHandler,
    ctx: Record<string, unknown>,
  ): Promise<{ nodeId: string; result?: unknown; error?: string }> {
    const { maxRetries, backoff, baseDelayMs } = node.retryPolicy;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await Promise.race([
          handler(node, ctx),
          this.timeoutPromise(node.timeoutSeconds),
        ]);
        return { nodeId: node.nodeId, result };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (attempt === maxRetries) {
          logger.error({ nodeId: node.nodeId, attempts: attempt + 1, error: message }, 'Node exhausted retries');
          return { nodeId: node.nodeId, error: message };
        }
        const delay = backoff === 'exponential'
          ? baseDelayMs * 2 ** attempt
          : backoff === 'linear'
            ? baseDelayMs * (attempt + 1)
            : baseDelayMs;
        const jitter = delay * (0.5 + Math.random() * 0.5);
        await new Promise((resolve) => setTimeout(resolve, jitter));
      }
    }

    return { nodeId: node.nodeId, error: 'Unreachable' };
  }

  private saveCheckpoint(
    graphId: string,
    completed: Set<string>,
    results: Record<string, unknown>,
    context: Record<string, unknown>,
  ): void {
    const checkpoint: WorkflowCheckpoint = {
      graphId,
      completedNodes: [...completed],
      results: { ...results },
      context: { ...context },
      createdAt: new Date().toISOString(),
    };
    this.checkpoints.set(graphId, checkpoint);
    this.emit({
      type: 'workflow:checkpoint',
      tenantId: '',
      runId: graphId,
      timestamp: checkpoint.createdAt,
      payload: { completedCount: completed.size },
    });
  }

  private emit(event: OrchestrationEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Swallow listener errors
      }
    }
  }

  private timeoutPromise(seconds: number): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`Node timed out after ${seconds}s`)), seconds * 1000);
    });
  }
}
