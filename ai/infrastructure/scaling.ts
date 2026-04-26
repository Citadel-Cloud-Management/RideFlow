import pino from 'pino';
import { z } from 'zod';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-scaling' });

// --- Plan-tier concurrency limits ---

export const CONCURRENCY_LIMITS: Readonly<Record<string, number>> = {
  STARTER: 2,
  GROWTH: 10,
  ENTERPRISE: 50,
} as const;

// --- AI Workload Manager ---

export interface WorkloadSnapshot {
  readonly tenantId: string;
  readonly activeAgents: number;
  readonly maxAgents: number;
  readonly queueDepth: number;
}

export class AIWorkloadManager {
  private readonly activeByTenant = new Map<string, Set<string>>();

  register(tenantId: string, agentId: string): boolean {
    const active = this.activeByTenant.get(tenantId) ?? new Set<string>();
    active.add(agentId);
    this.activeByTenant.set(tenantId, active);
    return true;
  }

  deregister(tenantId: string, agentId: string): void {
    const active = this.activeByTenant.get(tenantId);
    if (active) {
      active.delete(agentId);
      if (active.size === 0) {
        this.activeByTenant.delete(tenantId);
      }
    }
  }

  getActiveCount(tenantId: string): number {
    return this.activeByTenant.get(tenantId)?.size ?? 0;
  }

  getSnapshot(tenantId: string, planTier: string): WorkloadSnapshot {
    return {
      tenantId,
      activeAgents: this.getActiveCount(tenantId),
      maxAgents: CONCURRENCY_LIMITS[planTier] ?? CONCURRENCY_LIMITS['STARTER'],
      queueDepth: 0,
    };
  }
}

// --- Priority Queue ---

export interface QueueItem<T = unknown> {
  readonly id: string;
  readonly tenantId: string;
  readonly priority: number; // lower = higher priority
  readonly payload: T;
  readonly enqueuedAt: number;
}

export class QueueManager<T = unknown> {
  private readonly queue: QueueItem<T>[] = [];
  private readonly maxSize: number;

  constructor(maxSize: number = 10_000) {
    this.maxSize = maxSize;
  }

  enqueue(item: QueueItem<T>): boolean {
    if (this.queue.length >= this.maxSize) {
      logger.warn({ queueSize: this.queue.length, maxSize: this.maxSize }, 'Queue at capacity, rejecting item');
      return false;
    }
    this.queue.push(item);
    this.queue.sort((a, b) => a.priority - b.priority || a.enqueuedAt - b.enqueuedAt);
    return true;
  }

  dequeue(): QueueItem<T> | undefined {
    return this.queue.shift();
  }

  peek(): QueueItem<T> | undefined {
    return this.queue[0];
  }

  size(): number {
    return this.queue.length;
  }

  drain(count: number): ReadonlyArray<QueueItem<T>> {
    return this.queue.splice(0, count);
  }
}

// --- Concurrency Limiter ---

export interface ConcurrencyCheckResult {
  readonly allowed: boolean;
  readonly current: number;
  readonly limit: number;
}

export class ConcurrencyLimiter {
  private readonly workloadManager: AIWorkloadManager;

  constructor(workloadManager: AIWorkloadManager) {
    this.workloadManager = workloadManager;
  }

  check(tenantId: string, planTier: string): ConcurrencyCheckResult {
    const limit = CONCURRENCY_LIMITS[planTier] ?? CONCURRENCY_LIMITS['STARTER'];
    const current = this.workloadManager.getActiveCount(tenantId);
    return { allowed: current < limit, current, limit };
  }

  acquire(tenantId: string, agentId: string, planTier: string): ConcurrencyCheckResult {
    const result = this.check(tenantId, planTier);
    if (result.allowed) {
      this.workloadManager.register(tenantId, agentId);
      return { allowed: true, current: result.current + 1, limit: result.limit };
    }
    return result;
  }

  release(tenantId: string, agentId: string, planTier: string): void {
    this.workloadManager.deregister(tenantId, agentId);
  }
}

// --- Backpressure Handler ---

export interface BackpressureStatus {
  readonly shedding: boolean;
  readonly load: number;
  readonly threshold: number;
}

export class BackpressureHandler {
  private readonly highWaterMark: number;
  private readonly lowWaterMark: number;
  private shedding = false;

  constructor(highWaterMark: number = 0.85, lowWaterMark: number = 0.65) {
    this.highWaterMark = highWaterMark;
    this.lowWaterMark = lowWaterMark;
  }

  evaluate(currentLoad: number): BackpressureStatus {
    if (currentLoad >= this.highWaterMark && !this.shedding) {
      this.shedding = true;
      logger.warn({ load: currentLoad, threshold: this.highWaterMark }, 'Backpressure: entering load shedding mode');
    } else if (currentLoad <= this.lowWaterMark && this.shedding) {
      this.shedding = false;
      logger.info({ load: currentLoad, threshold: this.lowWaterMark }, 'Backpressure: exiting load shedding mode');
    }
    return { shedding: this.shedding, load: currentLoad, threshold: this.highWaterMark };
  }

  shouldReject(): boolean {
    return this.shedding;
  }
}

// --- HPA Scaling Signals ---

export interface ScalingSignal {
  readonly metricName: string;
  readonly value: number;
  readonly timestamp: string;
}

export function emitScalingSignals(
  workloadManager: AIWorkloadManager,
  queueManager: QueueManager,
  backpressure: BackpressureHandler,
  currentLoad: number,
): ReadonlyArray<ScalingSignal> {
  const now = new Date().toISOString();
  return [
    { metricName: 'ai_queue_depth', value: queueManager.size(), timestamp: now },
    { metricName: 'ai_system_load', value: currentLoad, timestamp: now },
    { metricName: 'ai_backpressure_active', value: backpressure.shouldReject() ? 1 : 0, timestamp: now },
  ];
}

// --- Exports ---

export const aiWorkloadManager = new AIWorkloadManager();
export const aiQueueManager = new QueueManager();
export const concurrencyLimiter = new ConcurrencyLimiter(aiWorkloadManager);
export const backpressureHandler = new BackpressureHandler();
