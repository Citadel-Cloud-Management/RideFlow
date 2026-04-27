import pino from 'pino';
import type { ModelRouter, Message } from '../core/llm-client.js';

const logger = pino({ name: 'agent-router' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AgentType =
  | 'ride_operations'
  | 'driver_support'
  | 'fleet_management'
  | 'customer_support'
  | 'admin_operations'
  | 'fraud_analysis'
  | 'demand_forecasting'
  | 'general';

export type TaskPriority = 'critical' | 'high' | 'normal' | 'low';

export interface RoutingDecision {
  readonly agentType: AgentType;
  readonly skillName?: string;
  readonly priority: TaskPriority;
  readonly confidence: number;
}

export interface IncomingRequest {
  readonly tenantId: string;
  readonly userMessage: string;
  readonly userRole?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface QueuedRequest {
  readonly request: IncomingRequest;
  readonly decision: RoutingDecision;
  readonly enqueuedAt: Date;
}

interface CircuitBreakerState {
  failures: number;
  lastFailureAt: Date | null;
  isOpen: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CIRCUIT_BREAKER_THRESHOLD = 5;
const CIRCUIT_BREAKER_RESET_MS = 60_000;

const PRIORITY_KEYWORDS: ReadonlyArray<{ readonly pattern: RegExp; readonly priority: TaskPriority }> = [
  { pattern: /\b(emergency|accident|safety|crash)\b/i, priority: 'critical' },
  { pattern: /\b(payment.*(fail|error|fraud)|refund|chargeback)\b/i, priority: 'high' },
  { pattern: /\b(urgent|asap|immediately)\b/i, priority: 'high' },
];

const AGENT_KEYWORDS: ReadonlyArray<{ readonly pattern: RegExp; readonly agentType: AgentType }> = [
  { pattern: /\b(ride|trip|booking|pickup|dropoff|eta|fare|route)\b/i, agentType: 'ride_operations' },
  { pattern: /\b(driver.*(earn|pay|schedule|status|location|navigation))\b/i, agentType: 'driver_support' },
  { pattern: /\b(fleet|allocation|demand|supply|zone|surge)\b/i, agentType: 'fleet_management' },
  { pattern: /\b(complaint|issue|help|support|cancel|refund|dispute)\b/i, agentType: 'customer_support' },
  { pattern: /\b(admin|tenant|billing|config|system|health|metric)\b/i, agentType: 'admin_operations' },
  { pattern: /\b(fraud|suspicious|velocity|risk)\b/i, agentType: 'fraud_analysis' },
  { pattern: /\b(forecast|predict|demand|trend|analytics)\b/i, agentType: 'demand_forecasting' },
];

// ---------------------------------------------------------------------------
// Agent Router
// ---------------------------------------------------------------------------

export class AgentRouter {
  private readonly router: ModelRouter;
  private readonly priorityQueue: QueuedRequest[] = [];
  private readonly circuitBreakers: Map<AgentType, CircuitBreakerState> = new Map();

  constructor(router: ModelRouter) {
    this.router = router;
  }

  /**
   * Classify the intent and route to the appropriate agent type.
   * Uses keyword heuristics first, falls back to LLM classification.
   */
  async route(request: IncomingRequest): Promise<RoutingDecision> {
    // Fast path: keyword-based classification
    const keywordDecision = this.classifyByKeywords(request.userMessage);
    if (keywordDecision.confidence >= 0.8) {
      logger.info({
        tenantId: request.tenantId,
        agentType: keywordDecision.agentType,
        confidence: keywordDecision.confidence,
        method: 'keyword',
      }, 'Request routed');
      return keywordDecision;
    }

    // Slow path: LLM-based classification
    const llmDecision = await this.classifyByLLM(request);
    const decision = llmDecision.confidence > keywordDecision.confidence ? llmDecision : keywordDecision;

    logger.info({
      tenantId: request.tenantId,
      agentType: decision.agentType,
      confidence: decision.confidence,
      method: llmDecision.confidence > keywordDecision.confidence ? 'llm' : 'keyword',
    }, 'Request routed');

    return decision;
  }

  /**
   * Enqueue a request with priority ordering. Critical/high tasks go first.
   */
  enqueue(request: IncomingRequest, decision: RoutingDecision): void {
    // Check circuit breaker
    if (this.isCircuitOpen(decision.agentType)) {
      logger.warn({ agentType: decision.agentType }, 'Circuit breaker open, request rejected');
      throw new Error(`Agent type ${decision.agentType} is currently unavailable`);
    }

    const queued: QueuedRequest = { request, decision, enqueuedAt: new Date() };
    this.insertByPriority(queued);

    logger.info({
      tenantId: request.tenantId,
      agentType: decision.agentType,
      priority: decision.priority,
      queueSize: this.priorityQueue.length,
    }, 'Request enqueued');
  }

  /**
   * Dequeue the highest-priority request.
   */
  dequeue(): QueuedRequest | undefined {
    return this.priorityQueue.shift();
  }

  /**
   * Get current queue depth.
   */
  getQueueDepth(): number {
    return this.priorityQueue.length;
  }

  /**
   * Record a failure for circuit breaker tracking.
   */
  recordFailure(agentType: AgentType): void {
    const state = this.getOrCreateBreaker(agentType);
    state.failures += 1;
    state.lastFailureAt = new Date();

    if (state.failures >= CIRCUIT_BREAKER_THRESHOLD) {
      state.isOpen = true;
      logger.error({ agentType, failures: state.failures }, 'Circuit breaker opened');
    }
  }

  /**
   * Record a success, resetting the circuit breaker.
   */
  recordSuccess(agentType: AgentType): void {
    const state = this.circuitBreakers.get(agentType);
    if (state) {
      state.failures = 0;
      state.isOpen = false;
    }
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private classifyByKeywords(message: string): RoutingDecision {
    let bestAgent: AgentType = 'general';
    let bestScore = 0;

    for (const { pattern, agentType } of AGENT_KEYWORDS) {
      const matches = message.match(pattern);
      if (matches && matches.length > bestScore) {
        bestAgent = agentType;
        bestScore = matches.length;
      }
    }

    const priority = this.detectPriority(message);
    const confidence = bestScore > 0 ? Math.min(0.5 + bestScore * 0.15, 0.95) : 0.2;

    return { agentType: bestAgent, priority, confidence };
  }

  private async classifyByLLM(request: IncomingRequest): Promise<RoutingDecision> {
    const validTypes = [
      'ride_operations', 'driver_support', 'fleet_management',
      'customer_support', 'admin_operations', 'fraud_analysis',
      'demand_forecasting', 'general',
    ];

    const messages: ReadonlyArray<Message> = [
      {
        role: 'system',
        content: [
          'Classify the user request into one of these agent types:',
          validTypes.join(', '),
          '',
          'Respond with JSON: {"agentType": "...", "confidence": 0.0-1.0, "skillName": "optional"}',
          'Only use skillName if a specific skill matches exactly.',
        ].join('\n'),
      },
      { role: 'user', content: request.userMessage },
    ];

    try {
      const completion = await this.router.complete(messages, {
        model: 'claude-haiku-4-5',
        maxTokens: 128,
        temperature: 0.0,
      });

      const parsed = JSON.parse(completion.content) as {
        agentType?: string;
        confidence?: number;
        skillName?: string;
      };

      const agentType = validTypes.includes(parsed.agentType ?? '')
        ? (parsed.agentType as AgentType)
        : 'general';

      return {
        agentType,
        skillName: parsed.skillName,
        priority: this.detectPriority(request.userMessage),
        confidence: Math.min(parsed.confidence ?? 0.5, 1.0),
      };
    } catch (error: unknown) {
      logger.warn({ error }, 'LLM classification failed, falling back to general');
      return {
        agentType: 'general',
        priority: this.detectPriority(request.userMessage),
        confidence: 0.3,
      };
    }
  }

  private detectPriority(message: string): TaskPriority {
    for (const { pattern, priority } of PRIORITY_KEYWORDS) {
      if (pattern.test(message)) return priority;
    }
    return 'normal';
  }

  private insertByPriority(item: QueuedRequest): void {
    const priorityOrder: Record<TaskPriority, number> = {
      critical: 0,
      high: 1,
      normal: 2,
      low: 3,
    };
    const itemOrder = priorityOrder[item.decision.priority];

    const insertIdx = this.priorityQueue.findIndex(
      (q) => priorityOrder[q.decision.priority] > itemOrder,
    );

    if (insertIdx === -1) {
      this.priorityQueue.push(item);
    } else {
      this.priorityQueue.splice(insertIdx, 0, item);
    }
  }

  private isCircuitOpen(agentType: AgentType): boolean {
    const state = this.circuitBreakers.get(agentType);
    if (!state || !state.isOpen) return false;

    // Auto-reset after cooldown period
    if (state.lastFailureAt) {
      const elapsed = Date.now() - state.lastFailureAt.getTime();
      if (elapsed > CIRCUIT_BREAKER_RESET_MS) {
        state.isOpen = false;
        state.failures = 0;
        logger.info({ agentType }, 'Circuit breaker reset after cooldown');
        return false;
      }
    }
    return true;
  }

  private getOrCreateBreaker(agentType: AgentType): CircuitBreakerState {
    let state = this.circuitBreakers.get(agentType);
    if (!state) {
      state = { failures: 0, lastFailureAt: null, isOpen: false };
      this.circuitBreakers.set(agentType, state);
    }
    return state;
  }
}
