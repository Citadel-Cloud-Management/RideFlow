/**
 * Circuit Breaker Pattern Implementation
 * Prevents cascading failures by monitoring service health
 */

import { logger } from '../utils/logger';

export enum CircuitState {
  CLOSED = 'CLOSED',
  OPEN = 'OPEN',
  HALF_OPEN = 'HALF_OPEN'
}

export interface CircuitBreakerOptions {
  failureThreshold: number;
  resetTimeout: number;
  halfOpenMaxAttempts: number;
  timeout?: number;
  name?: string;
}

export interface CircuitBreakerStats {
  state: CircuitState;
  failures: number;
  successes: number;
  totalRequests: number;
  lastFailureTime?: Date;
  lastSuccessTime?: Date;
}

type CircuitEventType = 'open' | 'close' | 'half-open' | 'fallback' | 'success' | 'failure' | 'timeout';
type CircuitEventHandler = (stats: CircuitBreakerStats) => void;

export class CircuitBreaker<T = any> {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount: number = 0;
  private successCount: number = 0;
  private totalRequests: number = 0;
  private nextAttemptTime: number = 0;
  private halfOpenAttempts: number = 0;
  private lastFailureTime?: Date;
  private lastSuccessTime?: Date;
  private eventHandlers: Map<CircuitEventType, CircuitEventHandler[]> = new Map();

  constructor(private options: CircuitBreakerOptions) {
    this.options = { timeout: 30000, name: 'CircuitBreaker', ...options };
  }

  async execute<R = T>(fn: () => Promise<R>, fallback?: () => Promise<R> | R): Promise<R> {
    this.totalRequests++;
    if (this.state === CircuitState.OPEN) {
      if (Date.now() < this.nextAttemptTime) {
        this.emit('fallback', this.getStats());
        if (fallback) return typeof fallback === 'function' ? await fallback() : fallback;
        throw new Error(`Circuit breaker is OPEN for ${this.options.name}. Service unavailable.`);
      }
      this.transitionToHalfOpen();
    }
    if (this.state === CircuitState.HALF_OPEN) {
      if (this.halfOpenAttempts >= this.options.halfOpenMaxAttempts) {
        this.transitionToOpen();
        this.emit('fallback', this.getStats());
        if (fallback) return typeof fallback === 'function' ? await fallback() : fallback;
        throw new Error(`Circuit breaker is OPEN for ${this.options.name}. Max half-open attempts exceeded.`);
      }
      this.halfOpenAttempts++;
    }
    try {
      const result = this.options.timeout ? await this.executeWithTimeout(fn, this.options.timeout) : await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      if (fallback) {
        this.emit('fallback', this.getStats());
        return typeof fallback === 'function' ? await fallback() : fallback;
      }
      throw error;
    }
  }

  private executeWithTimeout<R>(fn: () => Promise<R>, timeout: number): Promise<R> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.emit('timeout', this.getStats());
        reject(new Error(`Request timeout after ${timeout}ms for ${this.options.name}`));
      }, timeout);
      fn().then((result) => { clearTimeout(timer); resolve(result); })
        .catch((error) => { clearTimeout(timer); reject(error); });
    });
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.successCount++;
    this.lastSuccessTime = new Date();
    this.emit('success', this.getStats());
    if (this.state === CircuitState.HALF_OPEN) this.transitionToClosed();
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = new Date();
    this.emit('failure', this.getStats());
    if (this.state === CircuitState.HALF_OPEN) this.transitionToOpen();
    else if (this.failureCount >= this.options.failureThreshold) this.transitionToOpen();
  }

  private transitionToOpen(): void {
    this.state = CircuitState.OPEN;
    this.nextAttemptTime = Date.now() + this.options.resetTimeout;
    this.halfOpenAttempts = 0;
    this.emit('open', this.getStats());
  }

  private transitionToHalfOpen(): void {
    this.state = CircuitState.HALF_OPEN;
    this.halfOpenAttempts = 0;
    this.emit('half-open', this.getStats());
  }

  private transitionToClosed(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.halfOpenAttempts = 0;
    this.emit('close', this.getStats());
  }

  on(event: CircuitEventType, handler: CircuitEventHandler): void {
    if (!this.eventHandlers.has(event)) this.eventHandlers.set(event, []);
    this.eventHandlers.get(event)!.push(handler);
  }

  private emit(event: CircuitEventType, stats: CircuitBreakerStats): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) handlers.forEach(h => { try { h(stats); } catch (e) { logger.error('Circuit breaker handler error', { error: e instanceof Error ? e.message : String(e) }); } });
  }

  getStats(): CircuitBreakerStats {
    return { state: this.state, failures: this.failureCount, successes: this.successCount, totalRequests: this.totalRequests, lastFailureTime: this.lastFailureTime, lastSuccessTime: this.lastSuccessTime };
  }

  getState(): CircuitState { return this.state; }

  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.halfOpenAttempts = 0;
    this.nextAttemptTime = 0;
  }
}

export function createCircuitBreaker<T = any>(name: string, options?: Partial<CircuitBreakerOptions>): CircuitBreaker<T> {
  return new CircuitBreaker<T>({ failureThreshold: 5, resetTimeout: 30000, halfOpenMaxAttempts: 3, timeout: 30000, name, ...options });
}

export class CircuitBreakerRegistry {
  private breakers: Map<string, CircuitBreaker> = new Map();

  getOrCreate(name: string, options?: Partial<CircuitBreakerOptions>): CircuitBreaker {
    if (!this.breakers.has(name)) this.breakers.set(name, createCircuitBreaker(name, options));
    return this.breakers.get(name)!;
  }

  get(name: string): CircuitBreaker | undefined { return this.breakers.get(name); }
  getAll(): Map<string, CircuitBreaker> { return this.breakers; }
  getAllStats(): Record<string, CircuitBreakerStats> {
    const stats: Record<string, CircuitBreakerStats> = {};
    this.breakers.forEach((b, n) => { stats[n] = b.getStats(); });
    return stats;
  }
  resetAll(): void { this.breakers.forEach(b => b.reset()); }
  remove(name: string): boolean { return this.breakers.delete(name); }
}

export const circuitBreakerRegistry = new CircuitBreakerRegistry();
