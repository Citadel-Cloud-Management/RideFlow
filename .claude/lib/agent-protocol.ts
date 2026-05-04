/**
 * Inter-Agent Communication Protocol
 *
 * Typed message passing between domain agents with correlation tracking,
 * TTL enforcement, and dead-letter handling.
 */

import { randomUUID } from 'node:crypto';

// ===========================================
// TYPES
// ===========================================

export type AgentId = string;
export type MessageType = 'request' | 'response' | 'event' | 'error';
export type MessagePriority = 'critical' | 'high' | 'normal' | 'low';

export interface AgentMessage<T = unknown> {
  readonly id: string;
  readonly from: AgentId;
  readonly to: AgentId;
  readonly type: MessageType;
  readonly priority: MessagePriority;
  readonly payload: T;
  readonly correlationId: string;
  readonly timestamp: Date;
  readonly ttl: number; // seconds
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface AgentRequest<T = unknown> extends AgentMessage<T> {
  readonly type: 'request';
  readonly replyTo: AgentId;
  readonly timeout: number; // ms
}

export interface AgentResponse<T = unknown> extends AgentMessage<T> {
  readonly type: 'response';
  readonly success: boolean;
  readonly duration: number; // ms
}

export interface AgentError extends AgentMessage<{ code: string; message: string; details?: unknown }> {
  readonly type: 'error';
  readonly retriable: boolean;
}

// Well-known request types for cross-domain coordination
export interface SecurityReviewRequest {
  readonly files: readonly string[];
  readonly scope: 'injection' | 'auth' | 'secrets' | 'full';
  readonly severity: 'critical' | 'all';
}

export interface CodeReviewRequest {
  readonly files: readonly string[];
  readonly focusAreas: readonly string[];
  readonly prNumber?: number;
}

export interface TestRequest {
  readonly files: readonly string[];
  readonly testType: 'unit' | 'integration' | 'e2e';
  readonly coverageTarget: number;
}

export interface DeploymentRequest {
  readonly services: readonly string[];
  readonly environment: 'staging' | 'production';
  readonly strategy: 'rolling' | 'blue-green' | 'canary';
}

// ===========================================
// MESSAGE BUS
// ===========================================

type MessageHandler = (message: AgentMessage) => Promise<AgentMessage | void>;

export class AgentMessageBus {
  private readonly handlers = new Map<AgentId, MessageHandler>();
  private readonly pendingRequests = new Map<string, {
    resolve: (msg: AgentMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private readonly deadLetterQueue: AgentMessage[] = [];
  private readonly messageLog: AgentMessage[] = [];

  /**
   * Register an agent's message handler.
   */
  register(agentId: AgentId, handler: MessageHandler): void {
    this.handlers.set(agentId, handler);
  }

  /**
   * Unregister an agent.
   */
  unregister(agentId: AgentId): void {
    this.handlers.delete(agentId);
  }

  /**
   * Send a message to an agent. Fire-and-forget for events,
   * returns a promise for requests.
   */
  async send<T>(message: AgentMessage<T>): Promise<void> {
    this.messageLog.push(message);

    // Check TTL
    const expiresAt = new Date(message.timestamp.getTime() + message.ttl * 1000);
    if (new Date() > expiresAt) {
      this.deadLetterQueue.push(message);
      return;
    }

    const handler = this.handlers.get(message.to);
    if (!handler) {
      this.deadLetterQueue.push(message);
      return;
    }

    try {
      const response = await handler(message);
      if (response && message.type === 'request') {
        // Route response back to sender
        const pending = this.pendingRequests.get(message.correlationId);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingRequests.delete(message.correlationId);
          pending.resolve(response);
        }
      }
    } catch (error) {
      this.deadLetterQueue.push(message);
    }
  }

  /**
   * Send a request and wait for a response with timeout.
   */
  async request<TReq, TRes>(
    from: AgentId,
    to: AgentId,
    payload: TReq,
    options: { timeout?: number; priority?: MessagePriority } = {}
  ): Promise<AgentResponse<TRes>> {
    const correlationId = randomUUID();
    const timeout = options.timeout ?? 30000;

    const message: AgentRequest<TReq> = {
      id: randomUUID(),
      from,
      to,
      type: 'request',
      priority: options.priority ?? 'normal',
      payload,
      correlationId,
      timestamp: new Date(),
      ttl: Math.ceil(timeout / 1000),
      replyTo: from,
      timeout,
    };

    return new Promise<AgentResponse<TRes>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(correlationId);
        reject(new Error(`Request to ${to} timed out after ${timeout}ms`));
      }, timeout);

      this.pendingRequests.set(correlationId, {
        resolve: resolve as (msg: AgentMessage) => void,
        reject,
        timer,
      });

      this.send(message).catch((err) => {
        clearTimeout(timer);
        this.pendingRequests.delete(correlationId);
        reject(err);
      });
    });
  }

  /**
   * Broadcast an event to all registered agents.
   */
  async broadcast<T>(from: AgentId, payload: T, options: { priority?: MessagePriority } = {}): Promise<void> {
    const eventId = randomUUID();

    const promises = [...this.handlers.keys()]
      .filter((id) => id !== from)
      .map((to) =>
        this.send({
          id: randomUUID(),
          from,
          to,
          type: 'event',
          priority: options.priority ?? 'low',
          payload,
          correlationId: eventId,
          timestamp: new Date(),
          ttl: 300,
        })
      );

    await Promise.allSettled(promises);
  }

  /**
   * Get dead-letter queue contents for inspection.
   */
  getDeadLetterQueue(): readonly AgentMessage[] {
    return [...this.deadLetterQueue];
  }

  /**
   * Get message history for auditing.
   */
  getMessageLog(): readonly AgentMessage[] {
    return [...this.messageLog];
  }

  /**
   * Clear dead-letter queue after review.
   */
  clearDeadLetterQueue(): void {
    this.deadLetterQueue.length = 0;
  }
}

// ===========================================
// MESSAGE FACTORIES
// ===========================================

export function createRequest<T>(
  from: AgentId,
  to: AgentId,
  payload: T,
  options: { priority?: MessagePriority; ttl?: number } = {}
): AgentRequest<T> {
  return {
    id: randomUUID(),
    from,
    to,
    type: 'request',
    priority: options.priority ?? 'normal',
    payload,
    correlationId: randomUUID(),
    timestamp: new Date(),
    ttl: options.ttl ?? 300,
    replyTo: from,
    timeout: (options.ttl ?? 300) * 1000,
  };
}

export function createResponse<T>(
  request: AgentMessage,
  payload: T,
  success: boolean,
  duration: number
): AgentResponse<T> {
  return {
    id: randomUUID(),
    from: request.to,
    to: request.from,
    type: 'response',
    priority: request.priority,
    payload,
    correlationId: request.correlationId,
    timestamp: new Date(),
    ttl: 60,
    success,
    duration,
  };
}

export function createError(
  request: AgentMessage,
  code: string,
  message: string,
  retriable: boolean = false
): AgentError {
  return {
    id: randomUUID(),
    from: request.to,
    to: request.from,
    type: 'error',
    priority: 'high',
    payload: { code, message },
    correlationId: request.correlationId,
    timestamp: new Date(),
    ttl: 60,
    retriable,
  };
}

// Singleton message bus
export const messageBus = new AgentMessageBus();
