/**
 * Circuit Breaker Tests
 * Tests for circuit breaker pattern implementation
 */

import { jest } from '@jest/globals';

// Mock the logger before importing other modules
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

import {
  CircuitBreaker,
  CircuitState,
  CircuitBreakerRegistry,
  createCircuitBreaker,
  circuitBreakerRegistry,
} from '../types/circuitBreaker';
import {
  initializeCircuitBreakers,
  circuitBreakerMiddleware,
  getCircuitBreakerStats,
  resetAllCircuitBreakers,
  resetCircuitBreaker,
} from '../middleware/circuitBreaker';
import { Request, Response, NextFunction } from 'express';

describe('CircuitBreaker', () => {
  let breaker: CircuitBreaker;

  beforeEach(() => {
    breaker = new CircuitBreaker({
      failureThreshold: 3,
      resetTimeout: 1000,
      halfOpenMaxAttempts: 2,
      timeout: 5000,
      name: 'test-breaker',
    });
  });

  afterEach(() => {
    breaker.reset();
  });

  describe('Initial State', () => {
    it('should start in CLOSED state', () => {
      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });

    it('should have zero stats initially', () => {
      const stats = breaker.getStats();
      expect(stats.failures).toBe(0);
      expect(stats.successes).toBe(0);
      expect(stats.totalRequests).toBe(0);
      expect(stats.state).toBe(CircuitState.CLOSED);
    });
  });

  describe('Successful Execution', () => {
    it('should execute successful function and increment success count', async () => {
      const successFn = jest.fn().mockResolvedValue('success');

      const result = await breaker.execute(successFn);

      expect(result).toBe('success');
      expect(successFn).toHaveBeenCalled();
      expect(breaker.getStats().successes).toBe(1);
      expect(breaker.getStats().totalRequests).toBe(1);
    });

    it('should remain in CLOSED state after multiple successes', async () => {
      const successFn = jest.fn().mockResolvedValue('success');

      await breaker.execute(successFn);
      await breaker.execute(successFn);
      await breaker.execute(successFn);

      expect(breaker.getState()).toBe(CircuitState.CLOSED);
      expect(breaker.getStats().successes).toBe(3);
    });

    it('should reset failure count after success', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));
      const successFn = jest.fn().mockResolvedValue('success');

      // Create 2 failures (below threshold)
      await breaker.execute(failFn).catch(() => {});
      await breaker.execute(failFn).catch(() => {});

      expect(breaker.getStats().failures).toBe(2);

      // Success should reset failures
      await breaker.execute(successFn);

      expect(breaker.getStats().failures).toBe(0);
    });
  });

  describe('Failure Handling', () => {
    it('should increment failure count on error', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      await breaker.execute(failFn).catch(() => {});

      expect(breaker.getStats().failures).toBe(1);
    });

    it('should transition to OPEN state after reaching failure threshold', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      expect(breaker.getState()).toBe(CircuitState.OPEN);
    });

    it('should throw error immediately when circuit is OPEN', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      // Next call should fail immediately without calling the function
      const newFn = jest.fn().mockResolvedValue('success');

      await expect(breaker.execute(newFn)).rejects.toThrow('Circuit breaker is OPEN');
      expect(newFn).not.toHaveBeenCalled();
    });
  });

  describe('Fallback Function', () => {
    it('should call fallback when circuit is OPEN', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));
      const fallback = jest.fn().mockResolvedValue('fallback-result');

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      const result = await breaker.execute(failFn, fallback);

      expect(result).toBe('fallback-result');
      expect(fallback).toHaveBeenCalled();
    });

    it('should call fallback on function failure', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));
      const fallback = jest.fn().mockResolvedValue('fallback-result');

      const result = await breaker.execute(failFn, fallback);

      expect(result).toBe('fallback-result');
    });
  });

  describe('Half-Open State', () => {
    it('should transition to HALF_OPEN after reset timeout', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      expect(breaker.getState()).toBe(CircuitState.OPEN);

      // Wait for reset timeout
      await new Promise(resolve => setTimeout(resolve, 1100));

      // Next execute should transition to HALF_OPEN
      const successFn = jest.fn().mockResolvedValue('success');
      await breaker.execute(successFn);

      // After success in HALF_OPEN, should be CLOSED
      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });

    it('should transition back to OPEN if failure occurs in HALF_OPEN', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      // Create a breaker with short reset timeout
      const shortBreaker = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeout: 100,
        halfOpenMaxAttempts: 2,
        name: 'short-breaker',
      });

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await shortBreaker.execute(failFn).catch(() => {});
      }

      expect(shortBreaker.getState()).toBe(CircuitState.OPEN);

      // Wait for reset timeout
      await new Promise(resolve => setTimeout(resolve, 150));

      // This should transition to HALF_OPEN and then back to OPEN on failure
      await shortBreaker.execute(failFn).catch(() => {});

      expect(shortBreaker.getState()).toBe(CircuitState.OPEN);
    });
  });

  describe('Event Handlers', () => {
    it('should emit success event on successful execution', async () => {
      const successHandler = jest.fn();
      breaker.on('success', successHandler);

      await breaker.execute(jest.fn().mockResolvedValue('success'));

      expect(successHandler).toHaveBeenCalled();
    });

    it('should emit failure event on failed execution', async () => {
      const failureHandler = jest.fn();
      breaker.on('failure', failureHandler);

      await breaker.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});

      expect(failureHandler).toHaveBeenCalled();
    });

    it('should emit open event when circuit opens', async () => {
      const openHandler = jest.fn();
      breaker.on('open', openHandler);

      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      expect(openHandler).toHaveBeenCalled();
    });

    it('should emit fallback event when fallback is used', async () => {
      const fallbackHandler = jest.fn();
      breaker.on('fallback', fallbackHandler);

      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      // Use fallback
      await breaker.execute(failFn, () => 'fallback');

      expect(fallbackHandler).toHaveBeenCalled();
    });
  });

  describe('Timeout Handling', () => {
    it('should timeout slow functions', async () => {
      const slowBreaker = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeout: 1000,
        halfOpenMaxAttempts: 2,
        timeout: 100,
        name: 'slow-breaker',
      });

      const slowFn = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve('slow'), 500))
      );

      await expect(slowBreaker.execute(slowFn)).rejects.toThrow('Request timeout');
    });
  });

  describe('Reset', () => {
    it('should reset all stats and state', async () => {
      const failFn = jest.fn().mockRejectedValue(new Error('fail'));

      // Trip the breaker
      for (let i = 0; i < 3; i++) {
        await breaker.execute(failFn).catch(() => {});
      }

      expect(breaker.getState()).toBe(CircuitState.OPEN);

      breaker.reset();

      expect(breaker.getState()).toBe(CircuitState.CLOSED);
      expect(breaker.getStats().failures).toBe(0);
      expect(breaker.getStats().successes).toBe(0);
    });
  });
});

describe('CircuitBreakerRegistry', () => {
  let registry: CircuitBreakerRegistry;

  beforeEach(() => {
    registry = new CircuitBreakerRegistry();
  });

  describe('getOrCreate', () => {
    it('should create a new circuit breaker if not exists', () => {
      const breaker = registry.getOrCreate('test-service');

      expect(breaker).toBeDefined();
      expect(breaker.getState()).toBe(CircuitState.CLOSED);
    });

    it('should return existing circuit breaker if already exists', () => {
      const breaker1 = registry.getOrCreate('test-service');
      const breaker2 = registry.getOrCreate('test-service');

      expect(breaker1).toBe(breaker2);
    });

    it('should use custom options when creating breaker', () => {
      const breaker = registry.getOrCreate('custom-service', {
        failureThreshold: 10,
      });

      expect(breaker).toBeDefined();
    });
  });

  describe('get', () => {
    it('should return undefined for non-existent breaker', () => {
      const breaker = registry.get('non-existent');

      expect(breaker).toBeUndefined();
    });

    it('should return existing breaker', () => {
      registry.getOrCreate('existing-service');
      const breaker = registry.get('existing-service');

      expect(breaker).toBeDefined();
    });
  });

  describe('getAllStats', () => {
    it('should return stats for all registered breakers', () => {
      registry.getOrCreate('service-1');
      registry.getOrCreate('service-2');

      const stats = registry.getAllStats();

      expect(stats['service-1']).toBeDefined();
      expect(stats['service-2']).toBeDefined();
    });
  });

  describe('resetAll', () => {
    it('should reset all circuit breakers', async () => {
      const breaker1 = registry.getOrCreate('service-1', { failureThreshold: 1 });
      const breaker2 = registry.getOrCreate('service-2', { failureThreshold: 1 });

      // Trip both breakers
      await breaker1.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});
      await breaker2.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});

      expect(breaker1.getState()).toBe(CircuitState.OPEN);
      expect(breaker2.getState()).toBe(CircuitState.OPEN);

      registry.resetAll();

      expect(breaker1.getState()).toBe(CircuitState.CLOSED);
      expect(breaker2.getState()).toBe(CircuitState.CLOSED);
    });
  });

  describe('remove', () => {
    it('should remove circuit breaker from registry', () => {
      registry.getOrCreate('to-remove');

      const removed = registry.remove('to-remove');

      expect(removed).toBe(true);
      expect(registry.get('to-remove')).toBeUndefined();
    });

    it('should return false when removing non-existent breaker', () => {
      const removed = registry.remove('non-existent');

      expect(removed).toBe(false);
    });
  });
});

describe('createCircuitBreaker', () => {
  it('should create a circuit breaker with default options', () => {
    const breaker = createCircuitBreaker('test');

    expect(breaker).toBeDefined();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
  });

  it('should create a circuit breaker with custom options', () => {
    const breaker = createCircuitBreaker('test', {
      failureThreshold: 10,
      resetTimeout: 60000,
    });

    expect(breaker).toBeDefined();
  });
});

describe('Circuit Breaker Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    // Reset the global registry
    circuitBreakerRegistry.resetAll();

    mockRequest = {
      path: '/api/v1/auth/login',
      method: 'POST',
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  describe('initializeCircuitBreakers', () => {
    it('should initialize circuit breakers for all services', () => {
      const services = {
        auth: 'http://localhost:3001',
        user: 'http://localhost:3002',
      };

      initializeCircuitBreakers(services);

      expect(circuitBreakerRegistry.get('auth')).toBeDefined();
      expect(circuitBreakerRegistry.get('user')).toBeDefined();
    });
  });

  describe('circuitBreakerMiddleware', () => {
    beforeEach(() => {
      initializeCircuitBreakers({
        auth: 'http://localhost:3001',
        user: 'http://localhost:3002',
      });
    });

    it('should call next() for requests with valid service', () => {
      mockRequest.path = '/api/v1/auth/login';

      circuitBreakerMiddleware(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockNext).toHaveBeenCalled();
    });

    it('should call next() for unknown paths', () => {
      mockRequest.path = '/api/v1/unknown/endpoint';

      circuitBreakerMiddleware(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockNext).toHaveBeenCalled();
    });

    it('should call next() for non-API paths', () => {
      mockRequest.path = '/health';

      circuitBreakerMiddleware(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockNext).toHaveBeenCalled();
    });

    it('should return 503 when circuit is open', async () => {
      const breaker = circuitBreakerRegistry.get('auth');

      // Manually trip the breaker by simulating failures
      for (let i = 0; i < 5; i++) {
        await breaker?.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});
      }

      mockRequest.path = '/api/v1/auth/login';

      circuitBreakerMiddleware(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(503);
      expect(mockResponse.json).toHaveBeenCalledWith(expect.objectContaining({
        error: 'Service temporarily unavailable',
        code: 'SERVICE_UNAVAILABLE',
      }));
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('getCircuitBreakerStats', () => {
    it('should return stats for all circuit breakers', () => {
      initializeCircuitBreakers({
        auth: 'http://localhost:3001',
      });

      const stats = getCircuitBreakerStats();

      expect(stats).toBeDefined();
      expect(stats.auth).toBeDefined();
    });
  });

  describe('resetAllCircuitBreakers', () => {
    it('should reset all circuit breakers', async () => {
      initializeCircuitBreakers({
        auth: 'http://localhost:3001',
      });

      const breaker = circuitBreakerRegistry.get('auth');

      // Trip the breaker
      for (let i = 0; i < 5; i++) {
        await breaker?.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});
      }

      expect(breaker?.getState()).toBe(CircuitState.OPEN);

      resetAllCircuitBreakers();

      expect(breaker?.getState()).toBe(CircuitState.CLOSED);
    });
  });

  describe('resetCircuitBreaker', () => {
    it('should reset specific circuit breaker', async () => {
      initializeCircuitBreakers({
        auth: 'http://localhost:3001',
        user: 'http://localhost:3002',
      });

      const authBreaker = circuitBreakerRegistry.get('auth');
      const userBreaker = circuitBreakerRegistry.get('user');

      // Trip both breakers
      for (let i = 0; i < 5; i++) {
        await authBreaker?.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});
        await userBreaker?.execute(jest.fn().mockRejectedValue(new Error('fail'))).catch(() => {});
      }

      expect(authBreaker?.getState()).toBe(CircuitState.OPEN);
      expect(userBreaker?.getState()).toBe(CircuitState.OPEN);

      const result = resetCircuitBreaker('auth');

      expect(result).toBe(true);
      expect(authBreaker?.getState()).toBe(CircuitState.CLOSED);
      expect(userBreaker?.getState()).toBe(CircuitState.OPEN);
    });

    it('should return false for non-existent service', () => {
      const result = resetCircuitBreaker('non-existent');

      expect(result).toBe(false);
    });
  });
});
