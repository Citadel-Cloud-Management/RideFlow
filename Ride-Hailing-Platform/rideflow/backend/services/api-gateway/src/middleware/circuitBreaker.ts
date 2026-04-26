/**
 * ===========================================
 * Circuit Breaker Middleware for API Gateway
 * ===========================================
 */

import { Request, Response, NextFunction } from 'express';
import { circuitBreakerRegistry, CircuitBreaker, CircuitBreakerStats } from '../types/circuitBreaker';
import { logger } from '../utils/logger';

/**
 * Initialize circuit breakers for all services
 */
export function initializeCircuitBreakers(services: Record<string, string>): void {
  Object.keys(services).forEach(serviceName => {
    const breaker = circuitBreakerRegistry.getOrCreate(serviceName, {
      failureThreshold: 5,
      resetTimeout: 30000,
      halfOpenMaxAttempts: 3,
      timeout: 30000
    });

    // Register event handlers
    breaker.on('open', (stats: CircuitBreakerStats) => {
      logger.error(`Circuit breaker OPEN for ${serviceName}`, {
        service: serviceName,
        state: 'OPEN',
        failures: stats.failures,
        totalRequests: stats.totalRequests
      });
    });

    breaker.on('close', (stats: CircuitBreakerStats) => {
      logger.info(`Circuit breaker CLOSED for ${serviceName}`, {
        service: serviceName,
        state: 'CLOSED',
        successes: stats.successes,
        totalRequests: stats.totalRequests
      });
    });

    breaker.on('half-open', (stats: CircuitBreakerStats) => {
      logger.warn(`Circuit breaker HALF_OPEN for ${serviceName}`, {
        service: serviceName,
        state: 'HALF_OPEN',
        totalRequests: stats.totalRequests
      });
    });

    breaker.on('fallback', (stats: CircuitBreakerStats) => {
      logger.warn(`Circuit breaker fallback triggered for ${serviceName}`, {
        service: serviceName,
        failures: stats.failures,
        totalRequests: stats.totalRequests
      });
    });
  });

  logger.info('Circuit breakers initialized for all services');
}

/**
 * Get circuit breaker for a service based on request path
 */
function getServiceNameFromPath(path: string): string | null {
  const match = path.match(/^\/api\/v1\/([^\/]+)/);
  if (!match) return null;

  const pathSegment = match[1];

  // Map path segments to service names
  const serviceMap: Record<string, string> = {
    'auth': 'auth',
    'users': 'user',
    'drivers': 'driver',
    'rides': 'ride',
    'payments': 'payment',
    'notifications': 'notification',
    'matching': 'matching',
    'pricing': 'pricing',
    'loyalty': 'loyalty',
    'safety': 'safety',
    'subscriptions': 'subscription',
    'negotiations': 'negotiation',
    'admin': 'admin',
    'promos': 'payment',
    'geocode': 'ride'
  };

  return serviceMap[pathSegment] || null;
}

/**
 * Create fallback response for when circuit is open
 */
function createFallbackResponse(serviceName: string): any {
  return {
    error: 'Service temporarily unavailable',
    message: `The ${serviceName} service is currently experiencing issues. Please try again later.`,
    code: 'SERVICE_UNAVAILABLE',
    retryAfter: 30
  };
}

/**
 * Circuit breaker middleware that wraps proxy calls
 * This should be used before the proxy middleware
 */
export function circuitBreakerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const serviceName = getServiceNameFromPath(req.path);

  if (!serviceName) {
    // If we can't determine the service, pass through
    return next();
  }

  const breaker = circuitBreakerRegistry.get(serviceName);

  if (!breaker) {
    // If no circuit breaker is registered, pass through
    return next();
  }

  // Check if circuit is open
  const stats = breaker.getStats();
  if (stats.state === 'OPEN') {
    logger.warn('Request blocked by circuit breaker', {
      service: serviceName,
      path: req.path,
      method: req.method
    });

    res.status(503).json(createFallbackResponse(serviceName));
    return;
  }

  // Allow request to proceed through proxy
  next();
}

/**
 * Get all circuit breaker statistics
 */
export function getCircuitBreakerStats(): Record<string, any> {
  return circuitBreakerRegistry.getAllStats();
}

/**
 * Reset all circuit breakers (admin function)
 */
export function resetAllCircuitBreakers(): void {
  circuitBreakerRegistry.resetAll();
  logger.info('All circuit breakers have been reset');
}

/**
 * Reset a specific circuit breaker (admin function)
 */
export function resetCircuitBreaker(serviceName: string): boolean {
  const breaker = circuitBreakerRegistry.get(serviceName);
  if (breaker) {
    breaker.reset();
    logger.info('Circuit breaker reset', { service: serviceName });
    return true;
  }
  return false;
}
