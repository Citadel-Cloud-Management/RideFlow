import { Request, Response, Router } from 'express';
import { Logger } from './logger';

export interface HealthCheckResult {
  name: string;
  status: 'healthy' | 'unhealthy' | 'degraded';
  latencyMs?: number;
  message?: string;
  details?: Record<string, unknown>;
}

export type HealthChecker = () => Promise<HealthCheckResult>;

export interface HealthStatus {
  status: 'healthy' | 'unhealthy' | 'degraded';
  version: string;
  uptime: number;
  timestamp: string;
  checks: HealthCheckResult[];
}

/**
 * Create a health check for a database connection
 */
export function createDatabaseHealthCheck(
  name: string,
  checkFn: () => Promise<void>
): HealthChecker {
  return async (): Promise<HealthCheckResult> => {
    const start = Date.now();
    try {
      await checkFn();
      return {
        name,
        status: 'healthy',
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        name,
        status: 'unhealthy',
        latencyMs: Date.now() - start,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  };
}

/**
 * Create a health check for Redis connection
 */
export function createRedisHealthCheck(
  redisClient: { ping: () => Promise<string> }
): HealthChecker {
  return async (): Promise<HealthCheckResult> => {
    const start = Date.now();
    try {
      await redisClient.ping();
      return {
        name: 'redis',
        status: 'healthy',
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        name: 'redis',
        status: 'unhealthy',
        latencyMs: Date.now() - start,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  };
}

/**
 * Create a health check for Kafka connection
 */
export function createKafkaHealthCheck(
  kafkaAdmin: { listTopics: () => Promise<string[]> }
): HealthChecker {
  return async (): Promise<HealthCheckResult> => {
    const start = Date.now();
    try {
      await kafkaAdmin.listTopics();
      return {
        name: 'kafka',
        status: 'healthy',
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        name: 'kafka',
        status: 'unhealthy',
        latencyMs: Date.now() - start,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  };
}

/**
 * Create health check routes for a service
 */
export function createHealthRouter(config: {
  serviceName: string;
  version: string;
  logger: Logger;
  checks?: HealthChecker[];
}): Router {
  const router = Router();
  const startTime = Date.now();

  const { serviceName, version, logger, checks = [] } = config;

  // Simple liveness probe
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: serviceName,
      timestamp: new Date().toISOString(),
    });
  });

  // Detailed readiness probe
  router.get('/health/ready', async (_req: Request, res: Response) => {
    const checkResults = await Promise.all(checks.map((check) => check()));

    const overallStatus = checkResults.every((r) => r.status === 'healthy')
      ? 'healthy'
      : checkResults.some((r) => r.status === 'unhealthy')
        ? 'unhealthy'
        : 'degraded';

    const healthStatus: HealthStatus = {
      status: overallStatus,
      version,
      uptime: Math.floor((Date.now() - startTime) / 1000),
      timestamp: new Date().toISOString(),
      checks: checkResults,
    };

    const statusCode = overallStatus === 'healthy' ? 200 : 503;

    if (overallStatus !== 'healthy') {
      logger.warn({ healthStatus }, 'Service health check failed');
    }

    res.status(statusCode).json(healthStatus);
  });

  // Liveness probe (simple, fast)
  router.get('/health/live', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
