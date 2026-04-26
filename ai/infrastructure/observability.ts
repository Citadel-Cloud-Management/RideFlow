import { trace, Span, SpanStatusCode, context as otelContext } from '@opentelemetry/api';
import pino from 'pino';
import { z } from 'zod';

// --- Cost Model ---

const MODEL_COST_PER_1K_TOKENS: Readonly<Record<string, Readonly<{ input: number; output: number }>>> = {
  'claude-opus-4-6': { input: 0.015, output: 0.075 },
  'claude-sonnet-4-6': { input: 0.003, output: 0.015 },
  'claude-haiku-4-5': { input: 0.0008, output: 0.004 },
} as const;

export function calculateLLMCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = MODEL_COST_PER_1K_TOKENS[model];
  if (!pricing) {
    return 0;
  }
  return (inputTokens / 1000) * pricing.input + (outputTokens / 1000) * pricing.output;
}

// --- AI Tracer ---

const tracer = trace.getTracer('rideflow-ai', '1.0.0');

export interface SpanContext {
  readonly agentId: string;
  readonly tenantId: string;
  readonly taskId: string;
  readonly traceId?: string;
}

export class AITracer {
  startLLMCallSpan(spanCtx: SpanContext, model: string): Span {
    return tracer.startSpan('ai.llm.call', {
      attributes: {
        'ai.agent_id': spanCtx.agentId,
        'ai.tenant_id': spanCtx.tenantId,
        'ai.task_id': spanCtx.taskId,
        'ai.model': model,
      },
    });
  }

  endLLMCallSpan(
    span: Span,
    inputTokens: number,
    outputTokens: number,
    model: string,
  ): void {
    const cost = calculateLLMCost(model, inputTokens, outputTokens);
    span.setAttributes({
      'ai.input_tokens': inputTokens,
      'ai.output_tokens': outputTokens,
      'ai.total_tokens': inputTokens + outputTokens,
      'ai.cost_usd': cost,
    });
    span.setStatus({ code: SpanStatusCode.OK });
    span.end();
  }

  startToolExecutionSpan(spanCtx: SpanContext, toolName: string): Span {
    return tracer.startSpan('ai.tool.execute', {
      attributes: {
        'ai.agent_id': spanCtx.agentId,
        'ai.tenant_id': spanCtx.tenantId,
        'ai.task_id': spanCtx.taskId,
        'ai.tool_name': toolName,
      },
    });
  }

  startRAGRetrievalSpan(spanCtx: SpanContext, collection: string, topK: number): Span {
    return tracer.startSpan('ai.rag.retrieve', {
      attributes: {
        'ai.agent_id': spanCtx.agentId,
        'ai.tenant_id': spanCtx.tenantId,
        'ai.rag_collection': collection,
        'ai.rag_top_k': topK,
      },
    });
  }

  recordError(span: Span, error: Error): void {
    span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
    span.recordException(error);
    span.end();
  }
}

// --- AI Metrics (Prometheus-compatible) ---

export interface MetricLabels {
  readonly model?: string;
  readonly tenantId?: string;
  readonly agentId?: string;
  readonly endpoint?: string;
}

export class AIMetrics {
  private readonly counters = new Map<string, Map<string, number>>();
  private readonly histogramBuckets = new Map<string, number[]>();

  increment(name: string, labels: MetricLabels, value: number = 1): void {
    const key = this.labelsToKey(name, labels);
    const counter = this.counters.get(name) ?? new Map<string, number>();
    counter.set(key, (counter.get(key) ?? 0) + value);
    this.counters.set(name, counter);
  }

  observe(name: string, labels: MetricLabels, value: number): void {
    const key = this.labelsToKey(name, labels);
    const bucket = this.histogramBuckets.get(key) ?? [];
    this.histogramBuckets.set(key, [...bucket, value]);
  }

  recordTokenUsage(model: string, tenantId: string, inputTokens: number, outputTokens: number): void {
    const labels: MetricLabels = { model, tenantId };
    this.increment('ai_input_tokens_total', labels, inputTokens);
    this.increment('ai_output_tokens_total', labels, outputTokens);
    const cost = calculateLLMCost(model, inputTokens, outputTokens);
    this.increment('ai_cost_usd_total', labels, cost);
  }

  recordLatency(endpoint: string, tenantId: string, durationMs: number): void {
    this.observe('ai_request_duration_ms', { endpoint, tenantId }, durationMs);
  }

  recordError(model: string, tenantId: string, errorType: string): void {
    this.increment('ai_errors_total', { model, tenantId, endpoint: errorType });
  }

  recordCacheHit(tenantId: string, hit: boolean): void {
    const label = hit ? 'hit' : 'miss';
    this.increment(`ai_cache_${label}_total`, { tenantId });
  }

  exportForGrafana(): ReadonlyArray<Readonly<{ name: string; values: ReadonlyMap<string, number> }>> {
    return Array.from(this.counters.entries()).map(([name, values]) => ({
      name,
      values: new Map(values),
    }));
  }

  private labelsToKey(name: string, labels: MetricLabels): string {
    const parts = Object.entries(labels)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`);
    return `${name}{${parts.join(',')}}`;
  }
}

// --- AI Logger ---

const baseLogger = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  formatters: {
    level: (label) => ({ level: label }),
  },
  redact: ['*.password', '*.token', '*.ssn', '*.creditCard', '*.authorization'],
});

export class AILogger {
  private readonly logger: pino.Logger;

  constructor(agentContext: SpanContext) {
    this.logger = baseLogger.child({
      service: 'rideflow-ai',
      agentId: agentContext.agentId,
      tenantId: agentContext.tenantId,
      taskId: agentContext.taskId,
      traceId: agentContext.traceId,
    });
  }

  info(message: string, data?: Record<string, unknown>): void {
    this.logger.info(data, message);
  }

  warn(message: string, data?: Record<string, unknown>): void {
    this.logger.warn(data, message);
  }

  error(message: string, error?: Error, data?: Record<string, unknown>): void {
    this.logger.error({ err: error, ...data }, message);
  }

  debug(message: string, data?: Record<string, unknown>): void {
    this.logger.debug(data, message);
  }
}

export const aiTracer = new AITracer();
export const aiMetrics = new AIMetrics();
