import pino from 'pino';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-errors' });

// --- Error Categories ---

export const ERROR_CATEGORIES = {
  RETRYABLE: 'RETRYABLE',
  FATAL: 'FATAL',
  DEGRADED: 'DEGRADED',
} as const;

export type ErrorCategory = typeof ERROR_CATEGORIES[keyof typeof ERROR_CATEGORIES];

export interface CategorizedError {
  readonly category: ErrorCategory;
  readonly original: Error;
  readonly code: string;
  readonly retryable: boolean;
}

const RETRYABLE_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'RATE_LIMITED', '429', '502', '503', '504']);
const FATAL_CODES = new Set(['AUTH_FAILED', '400', '401', '403', '404']);

export class AIErrorHandler {
  categorize(error: Error, code: string = ''): CategorizedError {
    if (RETRYABLE_CODES.has(code)) {
      return { category: 'RETRYABLE', original: error, code, retryable: true };
    }
    if (FATAL_CODES.has(code)) {
      return { category: 'FATAL', original: error, code, retryable: false };
    }
    return { category: 'DEGRADED', original: error, code, retryable: false };
  }
}

// --- Retry Strategy ---

export interface RetryOptions {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  baseDelayMs: 500,
  maxDelayMs: 15_000,
};

export class RetryStrategy {
  private readonly options: RetryOptions;

  constructor(options: Partial<RetryOptions> = {}) {
    this.options = { ...DEFAULT_RETRY_OPTIONS, ...options };
  }

  async execute<T>(fn: () => Promise<T>, errorHandler: AIErrorHandler): Promise<T> {
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        const categorized = errorHandler.categorize(error, (error as { code?: string }).code ?? '');

        if (!categorized.retryable || attempt === this.options.maxRetries) {
          throw error;
        }

        const delay = Math.min(
          this.options.baseDelayMs * Math.pow(2, attempt),
          this.options.maxDelayMs,
        );
        const jitter = delay * (0.5 + Math.random() * 0.5);
        logger.warn({ attempt, maxRetries: this.options.maxRetries, delayMs: jitter }, 'Retrying AI operation');
        await new Promise((resolve) => setTimeout(resolve, jitter));
      }
    }
    throw new Error('Unreachable');
  }
}

// --- Fallback Chain ---

export interface FallbackProvider<T> {
  readonly name: string;
  readonly execute: () => Promise<T>;
}

export class FallbackChain<T> {
  private readonly providers: ReadonlyArray<FallbackProvider<T>>;
  private readonly degradedMessage: T;

  constructor(providers: ReadonlyArray<FallbackProvider<T>>, degradedMessage: T) {
    this.providers = providers;
    this.degradedMessage = degradedMessage;
  }

  async execute(): Promise<Readonly<{ result: T; provider: string }>> {
    for (const provider of this.providers) {
      try {
        const result = await provider.execute();
        return { result, provider: provider.name };
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.warn({ provider: provider.name, error: error.message }, 'Fallback provider failed, trying next');
      }
    }
    logger.error('All fallback providers exhausted, returning degraded response');
    return { result: this.degradedMessage, provider: 'degraded' };
  }
}

// --- Circuit Breaker ---

export interface CircuitBreakerConfig {
  readonly failureThreshold: number;
  readonly resetTimeMs: number;
}

type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly config: CircuitBreakerConfig;
  private readonly name: string;

  constructor(name: string, config: Partial<CircuitBreakerConfig> = {}) {
    this.name = name;
    this.config = {
      failureThreshold: config.failureThreshold ?? 5,
      resetTimeMs: config.resetTimeMs ?? 60_000,
    };
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime >= this.config.resetTimeMs) {
        this.state = 'HALF_OPEN';
        logger.info({ circuit: this.name }, 'Circuit breaker half-open, testing');
      } else {
        throw new Error(`Circuit breaker ${this.name} is OPEN`);
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  getState(): CircuitState {
    return this.state;
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.state = 'CLOSED';
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.config.failureThreshold) {
      this.state = 'OPEN';
      logger.error({ circuit: this.name, failures: this.failureCount }, 'Circuit breaker opened');
    }
  }
}

// --- Dead Letter Queue ---

export interface DeadLetterEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly request: unknown;
  readonly error: string;
  readonly failedAt: string;
  readonly retryCount: number;
}

export class DeadLetterQueue {
  private readonly entries: DeadLetterEntry[] = [];

  add(entry: Omit<DeadLetterEntry, 'id' | 'failedAt'>): void {
    const dlqEntry: DeadLetterEntry = {
      ...entry,
      id: crypto.randomUUID(),
      failedAt: new Date().toISOString(),
    };
    this.entries.push(dlqEntry);
    logger.warn({ dlqId: dlqEntry.id, tenantId: entry.tenantId }, 'Request sent to dead letter queue');
  }

  getEntries(limit: number = 100): ReadonlyArray<DeadLetterEntry> {
    return this.entries.slice(-limit);
  }

  getByTenant(tenantId: string): ReadonlyArray<DeadLetterEntry> {
    return this.entries.filter((e) => e.tenantId === tenantId);
  }

  remove(id: string): boolean {
    const idx = this.entries.findIndex((e) => e.id === id);
    if (idx >= 0) {
      this.entries.splice(idx, 1);
      return true;
    }
    return false;
  }
}

// --- Health Check ---

export interface AIHealthStatus {
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
  readonly checks: Readonly<Record<string, boolean>>;
  readonly timestamp: string;
}

export class HealthCheck {
  private readonly checks = new Map<string, () => Promise<boolean>>();

  register(name: string, check: () => Promise<boolean>): void {
    this.checks.set(name, check);
  }

  async evaluate(): Promise<AIHealthStatus> {
    const results: Record<string, boolean> = {};
    for (const [name, check] of this.checks) {
      try {
        results[name] = await check();
      } catch {
        results[name] = false;
      }
    }
    const values = Object.values(results);
    const allHealthy = values.every(Boolean);
    const allUnhealthy = values.every((v) => !v);
    const status = allHealthy ? 'healthy' : allUnhealthy ? 'unhealthy' : 'degraded';

    return { status, checks: results, timestamp: new Date().toISOString() };
  }
}

// --- Exports ---

export const aiErrorHandler = new AIErrorHandler();
export const retryStrategy = new RetryStrategy();
export const deadLetterQueue = new DeadLetterQueue();
export const aiHealthCheck = new HealthCheck();
