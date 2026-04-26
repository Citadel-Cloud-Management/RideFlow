import axios, { AxiosError } from 'axios';
import { config } from '../config';
import { logger } from './logger';

/**
 * Health status for a single service
 */
export interface ServiceHealth {
  name: string;
  status: 'healthy' | 'unhealthy' | 'unknown';
  url: string;
  responseTime?: number;
  error?: string;
  lastChecked: string;
}

/**
 * Aggregated health status
 */
export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  services: ServiceHealth[];
  summary: {
    total: number;
    healthy: number;
    unhealthy: number;
    unknown: number;
  };
}

/**
 * Cache for health check results
 */
interface HealthCheckCache {
  result: HealthCheckResult;
  timestamp: number;
}

let healthCheckCache: HealthCheckCache | null = null;
const CACHE_TTL = 5000; // 5 seconds

/**
 * Check health of a single service
 */
const checkServiceHealth = async (
  name: string,
  url: string,
  timeout: number = 3000
): Promise<ServiceHealth> => {
  const startTime = Date.now();

  try {
    // Try to hit the health endpoint
    const healthUrl = `${url}/health`;
    const response = await axios.get(healthUrl, {
      timeout,
      validateStatus: (status) => status >= 200 && status < 500,
    });

    const responseTime = Date.now() - startTime;

    // Consider 2xx status codes as healthy
    if (response.status >= 200 && response.status < 300) {
      return {
        name,
        status: 'healthy',
        url,
        responseTime,
        lastChecked: new Date().toISOString(),
      };
    }

    // 4xx or other status codes are unhealthy
    return {
      name,
      status: 'unhealthy',
      url,
      responseTime,
      error: `HTTP ${response.status}`,
      lastChecked: new Date().toISOString(),
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;
    const axiosError = error as AxiosError;

    return {
      name,
      status: 'unhealthy',
      url,
      responseTime,
      error: axiosError.code === 'ECONNREFUSED'
        ? 'Connection refused'
        : axiosError.code === 'ETIMEDOUT'
        ? 'Timeout'
        : axiosError.message || 'Unknown error',
      lastChecked: new Date().toISOString(),
    };
  }
};

/**
 * Check health of all downstream services
 */
const performHealthCheck = async (): Promise<HealthCheckResult> => {
  const startTime = Date.now();

  // List of all services to check
  const servicesToCheck = [
    { name: 'auth', url: config.services.auth },
    { name: 'user', url: config.services.user },
    { name: 'driver', url: config.services.driver },
    { name: 'notification', url: config.services.notification },
    { name: 'pricing', url: config.services.pricing },
    { name: 'payment', url: config.services.payment },
    { name: 'matching', url: config.services.matching },
    { name: 'ride', url: config.services.ride },
    { name: 'negotiation', url: config.services.negotiation },
    { name: 'loyalty', url: config.services.loyalty },
    { name: 'admin', url: config.services.admin },
    { name: 'safety', url: config.services.safety },
    { name: 'subscription', url: config.services.subscription },
  ];

  // Check all services in parallel
  const serviceHealthPromises = servicesToCheck.map(({ name, url }) =>
    checkServiceHealth(name, url)
  );

  const services = await Promise.all(serviceHealthPromises);

  // Calculate summary
  const summary = {
    total: services.length,
    healthy: services.filter((s) => s.status === 'healthy').length,
    unhealthy: services.filter((s) => s.status === 'unhealthy').length,
    unknown: services.filter((s) => s.status === 'unknown').length,
  };

  // Determine overall status
  let status: 'healthy' | 'degraded' | 'unhealthy';
  if (summary.unhealthy === 0) {
    status = 'healthy';
  } else if (summary.healthy > summary.unhealthy) {
    status = 'degraded';
  } else {
    status = 'unhealthy';
  }

  const totalTime = Date.now() - startTime;

  logger.debug('Health check completed', {
    status,
    duration: totalTime,
    summary,
  });

  return {
    status,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services,
    summary,
  };
};

/**
 * Get health check results (with caching)
 */
export const getHealthCheck = async (
  useCache: boolean = true
): Promise<HealthCheckResult> => {
  const now = Date.now();

  // Return cached result if valid
  if (
    useCache &&
    healthCheckCache &&
    now - healthCheckCache.timestamp < CACHE_TTL
  ) {
    logger.debug('Returning cached health check result');
    return healthCheckCache.result;
  }

  // Perform new health check
  const result = await performHealthCheck();

  // Update cache
  healthCheckCache = {
    result,
    timestamp: now,
  };

  return result;
};

/**
 * Check if a specific service is healthy
 */
export const isServiceHealthy = async (serviceName: string): Promise<boolean> => {
  const healthCheck = await getHealthCheck();
  const service = healthCheck.services.find((s) => s.name === serviceName);
  return service?.status === 'healthy';
};

/**
 * Clear health check cache
 * Useful for testing or forcing a fresh check
 */
export const clearHealthCheckCache = (): void => {
  healthCheckCache = null;
  logger.debug('Health check cache cleared');
};

/**
 * Start periodic health checks
 * Optionally run health checks in the background to keep cache warm
 */
export const startPeriodicHealthChecks = (interval: number = 10000): NodeJS.Timeout => {
  logger.info('Starting periodic health checks', { interval });

  const timer = setInterval(async () => {
    try {
      await getHealthCheck(false); // Force fresh check
    } catch (error) {
      logger.error('Periodic health check failed', { error });
    }
  }, interval);

  return timer;
};

/**
 * Stop periodic health checks
 */
export const stopPeriodicHealthChecks = (timer: NodeJS.Timeout): void => {
  clearInterval(timer);
  logger.info('Stopped periodic health checks');
};
