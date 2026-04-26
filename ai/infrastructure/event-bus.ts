import { z } from 'zod';
import pino from 'pino';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-events' });

// --- Event Types ---

export const AI_EVENT_TYPES = {
  REQUEST_RECEIVED: 'ai.request.received',
  LLM_CALLED: 'ai.llm.called',
  TOOL_EXECUTED: 'ai.tool.executed',
  RESPONSE_GENERATED: 'ai.response.generated',
  ERROR: 'ai.error',
  COMPLIANCE_VIOLATION: 'ai.compliance.violation',
} as const;

export type AIEventType = typeof AI_EVENT_TYPES[keyof typeof AI_EVENT_TYPES];

// --- Event Schema ---

export const AIEventSchema = z.object({
  eventId: z.string().uuid(),
  type: z.enum([
    'ai.request.received',
    'ai.llm.called',
    'ai.tool.executed',
    'ai.response.generated',
    'ai.error',
    'ai.compliance.violation',
  ]),
  timestamp: z.string().datetime(),
  version: z.literal('1.0'),
  tenantId: z.string(),
  agentId: z.string().optional(),
  taskId: z.string().optional(),
  traceId: z.string().optional(),
  payload: z.record(z.unknown()),
});

export type AIEvent = z.infer<typeof AIEventSchema>;

// --- Event Handler ---

type EventHandler = (event: AIEvent) => Promise<void>;

// --- Consumer Group Definitions ---

export const CONSUMER_GROUPS = {
  OBSERVABILITY: 'ai-observability',
  COMPLIANCE: 'ai-compliance',
  BILLING: 'ai-billing',
  AUDIT: 'ai-audit',
} as const;

export type ConsumerGroup = typeof CONSUMER_GROUPS[keyof typeof CONSUMER_GROUPS];

// --- AI Event Bus ---

export class AIEventBus {
  private readonly handlers = new Map<string, EventHandler[]>();
  private readonly eventLog: AIEvent[] = [];
  private readonly maxLogSize: number;

  constructor(maxLogSize: number = 10_000) {
    this.maxLogSize = maxLogSize;
  }

  subscribe(group: ConsumerGroup, eventType: AIEventType, handler: EventHandler): void {
    const key = `${group}:${eventType}`;
    const existing = this.handlers.get(key) ?? [];
    this.handlers.set(key, [...existing, handler]);
    logger.info({ group, eventType }, 'Event handler subscribed');
  }

  async publish(event: AIEvent): Promise<void> {
    const parsed = AIEventSchema.safeParse(event);
    if (!parsed.success) {
      logger.error({ errors: parsed.error.flatten() }, 'Invalid AI event schema');
      return;
    }
    const validated = parsed.data;

    if (this.eventLog.length >= this.maxLogSize) {
      this.eventLog.splice(0, Math.floor(this.maxLogSize * 0.1));
    }
    this.eventLog.push(validated);

    const handlerKeys = Array.from(this.handlers.keys()).filter((key) =>
      key.endsWith(`:${validated.type}`),
    );

    const promises: Promise<void>[] = [];
    for (const key of handlerKeys) {
      const keyHandlers = this.handlers.get(key) ?? [];
      for (const handler of keyHandlers) {
        promises.push(
          handler(validated).catch((err) => {
            const error = err instanceof Error ? err : new Error(String(err));
            logger.error({ error: error.message, eventType: validated.type, key }, 'Event handler failed');
          }),
        );
      }
    }
    await Promise.allSettled(promises);
  }

  getRecentEvents(limit: number = 50): ReadonlyArray<AIEvent> {
    return this.eventLog.slice(-limit);
  }

  getEventsByType(type: AIEventType, limit: number = 50): ReadonlyArray<AIEvent> {
    return this.eventLog.filter((e) => e.type === type).slice(-limit);
  }

  getEventsByTenant(tenantId: string, limit: number = 50): ReadonlyArray<AIEvent> {
    return this.eventLog.filter((e) => e.tenantId === tenantId).slice(-limit);
  }
}

// --- Event Factory ---

export function createAIEvent(
  type: AIEventType,
  tenantId: string,
  payload: Record<string, unknown>,
  options?: Readonly<{ agentId?: string; taskId?: string; traceId?: string }>,
): AIEvent {
  return {
    eventId: crypto.randomUUID(),
    type,
    timestamp: new Date().toISOString(),
    version: '1.0',
    tenantId,
    agentId: options?.agentId,
    taskId: options?.taskId,
    traceId: options?.traceId,
    payload,
  };
}

// --- Exports ---

export const aiEventBus = new AIEventBus();
