/**
 * ===========================================
 * Circuit Breaker Pattern Implementation
 * ===========================================
 *
 * Prevents cascading failures by monitoring service health
 * and temporarily blocking requests to unhealthy services.
 */

import { logger } from '../config/logger';

export enum CircuitState {
  CLOSED = 'CLOSED',     // Normal operation
  OPEN = 'OPEN',         // Circuit is open, requests blocked
  HALF_OPEN = 'HALF_OPEN' // Testing if service recovered
}

export interface CircuitBreakerOptions {
  failureThreshold: number;      // Number of failures before opening circuit
  resetTimeout: number;          // Milliseconds to wait before attempting half-open
  halfOpenMaxAttempts: number;   // Max attempts in half-open state
  timeout?: number;              // Request timeout in milliseconds
  name?: string;                 // Circuit breaker name for logging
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

/**
 * Circuit Breaker implementation for resilient service calls
 */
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
    // Initialize default options
    this.options = {
      timeout: 30000, // 30 seconds default
      name: 'CircuitBreaker',
      ...options
    };
  }

  /**
   * Execute a function with circuit breaker protection
   */
  async execute<R = T>(fn: () => Promise<R>, fallback?: () => Promise<R> | R): Promise<R> {
    this.totalRequests++;

    // Check if circuit is open
    if (this.state === CircuitState.OPEN) {
      const now = Date.now();
      if (now < this.nextAttemptTime) {
        this.emit('fallback', this.getStats());

        if (fallback) {
          return typeof fallback === 'function' ? await fallback() : fallback;
        }

        throw new Error(`Circuit breaker is OPEN for ${this.options.name}. Service unavailable.`);
      }

      // Attempt to transition to half-open
      this.transitionToHalfOpen();
    }

    // Check if we're in half-open and exceeded attempts
    if (this.state === CircuitState.HALF_OPEN) {
      if (this.halfOpenAttempts >= this.options.halfOpenMaxAttempts) {
        this.transitionToOpen();
        this.emit('fallback', this.getStats());

        if (fallback) {
          return typeof fallback === 'function' ? await fallback() : fallback;
        }

        throw new Error(`Circuit breaker is OPEN for ${this.options.name}. Max half-open attempts exceeded.`);
      }
      this.halfOpenAttempts++;
    }

    try {
      // Execute with timeout if configured
      const result = this.options.timeout
        ? await this.executeWithTimeout(fn, this.options.timeout)
        : await fn();

      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();

      // If we have a fallback, use it
      if (fallback) {
        this.emit('fallback', this.getStats());
        return typeof fallback === 'function' ? await fallback() : fallback;
      }

      throw error;
    }
  }

  /**
   * Execute function with timeout
   */
  private executeWithTimeout<R>(fn: () => Promise<R>, timeout: number): Promise<R> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.emit('timeout', this.getStats());
        reject(new Error(`Request timeout after ${timeout}ms for ${this.options.name}`));
      }, timeout);

      fn()
        .then((result) => {
          clearTimeout(timer);
          resolve(result);
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(error);
        });
    });
  }

  /**
   * Handle successful request
   */
  private onSuccess(): void {
    this.failureCount = 0;
    this.successCount++;
    this.lastSuccessTime = new Date();
    this.emit('success', this.getStats());

    if (this.state === CircuitState.HALF_OPEN) {
      this.transitionToClosed();
    }
  }

  /**
   * Handle failed request
   */
  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = new Date();
    this.emit('failure', this.getStats());

    if (this.state === CircuitState.HALF_OPEN) {
      this.transitionToOpen();
    } else if (this.failureCount >= this.options.failureThreshold) {
      this.transitionToOpen();
    }
  }

  /**
   * Transition to OPEN state
   */
  private transitionToOpen(): void {
    this.state = CircuitState.OPEN;
    this.nextAttemptTime = Date.now() + this.options.resetTimeout;
    this.halfOpenAttempts = 0;
    this.emit('open', this.getStats());
  }

  /**
   * Transition to HALF_OPEN state
   */
  private transitionToHalfOpen(): void {
    this.state = CircuitState.HALF_OPEN;
    this.halfOpenAttempts = 0;
    this.emit('half-open', this.getStats());
  }

  /**
   * Transition to CLOSED state
   */
  private transitionToClosed(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.halfOpenAttempts = 0;
    this.emit('close', this.getStats());
  }

  /**
   * Register event handler
   */
  on(event: CircuitEventType, handler: CircuitEventHandler): void {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event)!.push(handler);
  }

  /**
   * Emit event to handlers
   */
  private emit(event: CircuitEventType, stats: CircuitBreakerStats): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(stats);
        } catch (error) {
          // Silently catch handler errors to prevent breaking circuit breaker
          logger.error({ error, event }, 'Error in circuit breaker event handler');
        }
      });
    }
  }

  /**
   * Get current circuit breaker statistics
   */
  getStats(): CircuitBreakerStats {
    return {
      state: this.state,
      failures: this.failureCount,
      successes: this.successCount,
      totalRequests: this.totalRequests,
      lastFailureTime: this.lastFailureTime,
      lastSuccessTime: this.lastSuccessTime
    };
  }

  /**
   * Get current circuit state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Manually reset circuit breaker to CLOSED state
   */
  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.halfOpenAttempts = 0;
    this.nextAttemptTime = 0;
  }
}

/**
 * Factory function to create a circuit breaker with default configuration
 */
export function createCircuitBreaker<T = any>(
  name: string,
  options?: Partial<CircuitBreakerOptions>
): CircuitBreaker<T> {
  const defaultOptions: CircuitBreakerOptions = {
    failureThreshold: 5,           // 5 failures
    resetTimeout: 30000,           // 30 seconds
    halfOpenMaxAttempts: 3,        // 3 attempts in half-open
    timeout: 30000,                // 30 second timeout
    name
  };

  return new CircuitBreaker<T>({
    ...defaultOptions,
    ...options
  });
}

/**
 * Circuit Breaker Registry for managing multiple circuit breakers
 */
export class CircuitBreakerRegistry {
  private breakers: Map<string, CircuitBreaker> = new Map();

  /**
   * Get or create a circuit breaker
   */
  getOrCreate(name: string, options?: Partial<CircuitBreakerOptions>): CircuitBreaker {
    if (!this.breakers.has(name)) {
      const breaker = createCircuitBreaker(name, options);
      this.breakers.set(name, breaker);
    }
    return this.breakers.get(name)!;
  }

  /**
   * Get circuit breaker by name
   */
  get(name: string): CircuitBreaker | undefined {
    return this.breakers.get(name);
  }

  /**
   * Get all circuit breakers
   */
  getAll(): Map<string, CircuitBreaker> {
    return this.breakers;
  }

  /**
   * Get statistics for all circuit breakers
   */
  getAllStats(): Record<string, CircuitBreakerStats> {
    const stats: Record<string, CircuitBreakerStats> = {};
    this.breakers.forEach((breaker, name) => {
      stats[name] = breaker.getStats();
    });
    return stats;
  }

  /**
   * Reset all circuit breakers
   */
  resetAll(): void {
    this.breakers.forEach(breaker => breaker.reset());
  }

  /**
   * Remove a circuit breaker
   */
  remove(name: string): boolean {
    return this.breakers.delete(name);
  }
}

// Global registry instance
export const circuitBreakerRegistry = new CircuitBreakerRegistry();
