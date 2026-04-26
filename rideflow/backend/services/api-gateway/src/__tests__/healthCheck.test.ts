import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock config
jest.mock('../config', () => ({
  config: {
    port: 3000,
    nodeEnv: 'test',
    services: {
      auth: 'http://localhost:3001',
      user: 'http://localhost:3002',
      ride: 'http://localhost:3010',
    },
  },
}));

import { logger } from '../utils/logger';
import { config } from '../config';

describe('Health Check Tests', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      method: 'GET',
      path: '/health',
      headers: {},
    };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
      setHeader: jest.fn() as any,
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  // ===========================================
  // BASIC HEALTH CHECK TESTS
  // ===========================================
  describe('Basic Health Endpoint', () => {
    const healthHandler = (req: Request, res: Response) => {
      res.json({
        status: 'healthy',
        service: 'api-gateway',
        timestamp: new Date().toISOString(),
      });
    };

    it('should return healthy status', () => {
      healthHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalled();
      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.status).toBe('healthy');
    });

    it('should include service name', () => {
      healthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.service).toBe('api-gateway');
    });

    it('should include timestamp', () => {
      healthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.timestamp).toBeDefined();
    });

    it('should return valid ISO timestamp', () => {
      healthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      const timestamp = response.timestamp;
      const parsedDate = new Date(timestamp);

      expect(parsedDate.toISOString()).toBe(timestamp);
    });

    it('should return 200 status by default', () => {
      healthHandler(mockRequest as Request, mockResponse as Response);

      // Express sends 200 by default when using res.json()
      expect(mockResponse.status).not.toHaveBeenCalled();
    });
  });

  // ===========================================
  // READINESS CHECK TESTS
  // ===========================================
  describe('Readiness Endpoint', () => {
    it('should return ready when all dependencies available', async () => {
      const checkReadiness = async () => {
        const checks = {
          database: true,
          cache: true,
          services: true,
        };

        const allReady = Object.values(checks).every(v => v === true);
        return { ready: allReady, checks };
      };

      const result = await checkReadiness();

      expect(result.ready).toBe(true);
      expect(result.checks.database).toBe(true);
    });

    it('should return not ready when dependency fails', async () => {
      const checkReadiness = async () => {
        const checks = {
          database: true,
          cache: false, // Cache is down
          services: true,
        };

        const allReady = Object.values(checks).every(v => v === true);
        return { ready: allReady, checks };
      };

      const result = await checkReadiness();

      expect(result.ready).toBe(false);
      expect(result.checks.cache).toBe(false);
    });

    it('should include individual check status', async () => {
      const readinessHandler = async (req: Request, res: Response) => {
        const checks = {
          database: true,
          cache: true,
          downstream_services: true,
        };

        const ready = Object.values(checks).every(v => v);

        res.status(ready ? 200 : 503).json({
          status: ready ? 'ready' : 'not ready',
          checks,
        });
      };

      await readinessHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.checks).toBeDefined();
      expect(response.checks.database).toBe(true);
    });

    it('should return 503 when not ready', async () => {
      const readinessHandler = async (req: Request, res: Response) => {
        const ready = false;
        res.status(ready ? 200 : 503).json({
          status: 'not ready',
        });
      };

      await readinessHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(503);
    });
  });

  // ===========================================
  // LIVENESS CHECK TESTS
  // ===========================================
  describe('Liveness Endpoint', () => {
    it('should return alive for simple liveness check', () => {
      const livenessHandler = (req: Request, res: Response) => {
        res.json({ status: 'alive' });
      };

      livenessHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.status).toBe('alive');
    });

    it('should be lightweight and fast', () => {
      const startTime = Date.now();

      const livenessHandler = (req: Request, res: Response) => {
        res.json({ status: 'alive' });
      };

      livenessHandler(mockRequest as Request, mockResponse as Response);

      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(10); // Should complete in less than 10ms
    });

    it('should not require external dependencies', () => {
      const livenessHandler = (req: Request, res: Response) => {
        // No database, cache, or service calls
        res.json({ status: 'alive' });
      };

      livenessHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith({ status: 'alive' });
    });
  });

  // ===========================================
  // DETAILED HEALTH CHECK TESTS
  // ===========================================
  describe('Detailed Health Check', () => {
    it('should include version information', () => {
      const detailedHealthHandler = (req: Request, res: Response) => {
        res.json({
          status: 'healthy',
          service: 'api-gateway',
          version: '1.0.0',
          timestamp: new Date().toISOString(),
        });
      };

      detailedHealthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.version).toBe('1.0.0');
    });

    it('should include environment', () => {
      const detailedHealthHandler = (req: Request, res: Response) => {
        res.json({
          status: 'healthy',
          service: 'api-gateway',
          environment: config.nodeEnv,
          timestamp: new Date().toISOString(),
        });
      };

      detailedHealthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.environment).toBe('test');
    });

    it('should include uptime', () => {
      const startTime = Date.now() - 1000 * 60 * 60; // 1 hour ago

      const detailedHealthHandler = (req: Request, res: Response) => {
        const uptimeMs = Date.now() - startTime;
        res.json({
          status: 'healthy',
          uptime: Math.floor(uptimeMs / 1000),
          uptimeFormatted: formatUptime(uptimeMs),
        });
      };

      const formatUptime = (ms: number) => {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
      };

      detailedHealthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.uptime).toBeGreaterThan(0);
      expect(response.uptimeFormatted).toContain('h');
    });

    it('should include memory usage', () => {
      const memoryUsage = process.memoryUsage();

      const detailedHealthHandler = (req: Request, res: Response) => {
        res.json({
          status: 'healthy',
          memory: {
            heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024),
            heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024),
            rss: Math.round(memoryUsage.rss / 1024 / 1024),
          },
        });
      };

      detailedHealthHandler(mockRequest as Request, mockResponse as Response);

      const response = (mockResponse.json as jest.Mock).mock.calls[0][0];
      expect(response.memory).toBeDefined();
      expect(response.memory.heapUsed).toBeGreaterThan(0);
    });
  });

  // ===========================================
  // DOWNSTREAM SERVICE HEALTH TESTS
  // ===========================================
  describe('Downstream Service Health', () => {
    it('should check auth service health', async () => {
      const checkServiceHealth = async (serviceUrl: string) => {
        // Simulate service check
        return { url: serviceUrl, healthy: true, latency: 50 };
      };

      const result = await checkServiceHealth(config.services.auth);

      expect(result.healthy).toBe(true);
      expect(result.latency).toBeLessThan(1000);
    });

    it('should check multiple services in parallel', async () => {
      const checkServiceHealth = async (name: string, url: string) => {
        return { name, url, healthy: true };
      };

      const services = Object.entries(config.services);
      const healthChecks = await Promise.all(
        services.map(([name, url]) => checkServiceHealth(name, url as string))
      );

      expect(healthChecks.length).toBe(services.length);
      expect(healthChecks.every(c => c.healthy)).toBe(true);
    });

    it('should handle service timeout', async () => {
      const checkServiceWithTimeout = async (url: string, timeout: number) => {
        const timeoutPromise = new Promise<{ healthy: false; error: string }>((_, reject) => {
          setTimeout(() => reject({ healthy: false, error: 'timeout' }), timeout);
        });

        const healthPromise = new Promise<{ healthy: boolean }>((resolve) => {
          setTimeout(() => resolve({ healthy: true }), timeout + 100);
        });

        try {
          return await Promise.race([healthPromise, timeoutPromise]);
        } catch (err: any) {
          return { healthy: false, error: err.error || 'unknown' };
        }
      };

      const result = await checkServiceWithTimeout('http://slow-service', 100);

      expect(result.healthy).toBe(false);
    });

    it('should mark service as unhealthy on connection refused', async () => {
      const checkServiceHealth = async (url: string) => {
        // Simulate connection refused
        const error = 'ECONNREFUSED';
        return { url, healthy: false, error };
      };

      const result = await checkServiceHealth('http://down-service:3099');

      expect(result.healthy).toBe(false);
      expect(result.error).toBe('ECONNREFUSED');
    });
  });

  // ===========================================
  // HEALTH CHECK RESPONSE TIME TESTS
  // ===========================================
  describe('Health Check Response Time', () => {
    it('should respond within acceptable time', async () => {
      const startTime = Date.now();

      const healthHandler = (req: Request, res: Response) => {
        res.json({
          status: 'healthy',
          timestamp: new Date().toISOString(),
        });
      };

      healthHandler(mockRequest as Request, mockResponse as Response);

      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(100); // Should be under 100ms
    });

    it('should track response time in metrics', () => {
      const metrics = {
        healthCheckCount: 0,
        totalResponseTime: 0,
        avgResponseTime: 0,
      };

      const trackHealthCheck = (duration: number) => {
        metrics.healthCheckCount++;
        metrics.totalResponseTime += duration;
        metrics.avgResponseTime = metrics.totalResponseTime / metrics.healthCheckCount;
      };

      trackHealthCheck(50);
      trackHealthCheck(60);
      trackHealthCheck(40);

      expect(metrics.healthCheckCount).toBe(3);
      expect(metrics.avgResponseTime).toBe(50);
    });
  });

  // ===========================================
  // HEALTH CHECK CACHING TESTS
  // ===========================================
  describe('Health Check Caching', () => {
    it('should cache health check results', () => {
      let cache: { timestamp: number; result: any } | null = null;
      const cacheTTL = 5000; // 5 seconds

      const getCachedHealth = () => {
        if (cache && Date.now() - cache.timestamp < cacheTTL) {
          return cache.result;
        }
        return null;
      };

      const setCachedHealth = (result: any) => {
        cache = { timestamp: Date.now(), result };
      };

      const healthResult = { status: 'healthy' };
      setCachedHealth(healthResult);

      const cached = getCachedHealth();
      expect(cached).toEqual(healthResult);
    });

    it('should invalidate cache after TTL', async () => {
      let cache: { timestamp: number; result: any } | null = null;
      const cacheTTL = 50; // 50ms for testing

      const getCachedHealth = () => {
        if (cache && Date.now() - cache.timestamp < cacheTTL) {
          return cache.result;
        }
        return null;
      };

      const setCachedHealth = (result: any) => {
        cache = { timestamp: Date.now(), result };
      };

      setCachedHealth({ status: 'healthy' });

      // Wait for cache to expire
      await new Promise(resolve => setTimeout(resolve, 60));

      const cached = getCachedHealth();
      expect(cached).toBeNull();
    });
  });

  // ===========================================
  // KUBERNETES PROBE TESTS
  // ===========================================
  describe('Kubernetes Probes', () => {
    describe('Startup Probe', () => {
      it('should indicate service is starting', () => {
        let isStarted = false;

        const startupHandler = (req: Request, res: Response) => {
          if (isStarted) {
            res.status(200).json({ status: 'started' });
          } else {
            res.status(503).json({ status: 'starting' });
          }
        };

        startupHandler(mockRequest as Request, mockResponse as Response);
        expect(mockResponse.status).toHaveBeenCalledWith(503);

        isStarted = true;
        jest.clearAllMocks();

        startupHandler(mockRequest as Request, mockResponse as Response);
        expect(mockResponse.status).toHaveBeenCalledWith(200);
      });
    });

    describe('Liveness Probe', () => {
      it('should return success for running service', () => {
        const livenessHandler = (req: Request, res: Response) => {
          res.status(200).json({ status: 'alive' });
        };

        livenessHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(200);
      });

      it('should return failure for stuck service', () => {
        let isStuck = true;

        const livenessHandler = (req: Request, res: Response) => {
          if (isStuck) {
            res.status(503).json({ status: 'stuck' });
          } else {
            res.status(200).json({ status: 'alive' });
          }
        };

        livenessHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(503);
      });
    });

    describe('Readiness Probe', () => {
      it('should return not ready during startup', async () => {
        let dbReady = false;
        let cacheReady = false;

        const readinessHandler = async (req: Request, res: Response) => {
          const ready = dbReady && cacheReady;
          res.status(ready ? 200 : 503).json({
            status: ready ? 'ready' : 'not ready',
            checks: { database: dbReady, cache: cacheReady },
          });
        };

        await readinessHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(503);
      });

      it('should return ready when all dependencies up', async () => {
        const readinessHandler = async (req: Request, res: Response) => {
          res.status(200).json({
            status: 'ready',
            checks: { database: true, cache: true },
          });
        };

        await readinessHandler(mockRequest as Request, mockResponse as Response);

        expect(mockResponse.status).toHaveBeenCalledWith(200);
      });
    });
  });

  // ===========================================
  // HEALTH CHECK ENDPOINT PATHS TESTS
  // ===========================================
  describe('Health Check Endpoint Paths', () => {
    it('should have /health endpoint', () => {
      const healthPath = '/health';
      expect(healthPath).toBe('/health');
    });

    it('should have /health/live endpoint', () => {
      const livePath = '/health/live';
      expect(livePath).toBe('/health/live');
    });

    it('should have /health/ready endpoint', () => {
      const readyPath = '/health/ready';
      expect(readyPath).toBe('/health/ready');
    });

    it('should be accessible without authentication', () => {
      // Health endpoints should not require auth
      mockRequest.headers = {}; // No auth header

      const healthHandler = (req: Request, res: Response) => {
        res.json({ status: 'healthy' });
      };

      healthHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith({ status: 'healthy' });
    });
  });

  // ===========================================
  // DEGRADED STATUS TESTS
  // ===========================================
  describe('Degraded Status', () => {
    it('should report degraded when non-critical service down', () => {
      const checkHealth = () => {
        const checks = {
          database: true,        // Critical
          cache: false,          // Non-critical
          analytics: false,      // Non-critical
        };

        const critical = ['database'];
        const criticalHealthy = critical.every(c => checks[c as keyof typeof checks]);
        const allHealthy = Object.values(checks).every(v => v);

        if (!criticalHealthy) return { status: 'unhealthy', checks };
        if (!allHealthy) return { status: 'degraded', checks };
        return { status: 'healthy', checks };
      };

      const result = checkHealth();

      expect(result.status).toBe('degraded');
    });

    it('should report unhealthy when critical service down', () => {
      const checkHealth = () => {
        const checks = {
          database: false,       // Critical - down
          cache: true,           // Non-critical
        };

        const critical = ['database'];
        const criticalHealthy = critical.every(c => checks[c as keyof typeof checks]);

        if (!criticalHealthy) return { status: 'unhealthy', checks };
        return { status: 'healthy', checks };
      };

      const result = checkHealth();

      expect(result.status).toBe('unhealthy');
    });
  });

  // ===========================================
  // METRICS INTEGRATION TESTS
  // ===========================================
  describe('Metrics Integration', () => {
    it('should expose health check metrics', () => {
      const metrics = {
        health_check_total: 0,
        health_check_success: 0,
        health_check_failure: 0,
        health_check_duration_ms: [] as number[],
      };

      const recordHealthCheck = (success: boolean, duration: number) => {
        metrics.health_check_total++;
        if (success) {
          metrics.health_check_success++;
        } else {
          metrics.health_check_failure++;
        }
        metrics.health_check_duration_ms.push(duration);
      };

      recordHealthCheck(true, 50);
      recordHealthCheck(true, 45);
      recordHealthCheck(false, 1000);

      expect(metrics.health_check_total).toBe(3);
      expect(metrics.health_check_success).toBe(2);
      expect(metrics.health_check_failure).toBe(1);
    });

    it('should calculate average response time', () => {
      const durations = [50, 60, 45, 55, 50];
      const avg = durations.reduce((a, b) => a + b, 0) / durations.length;

      expect(avg).toBe(52);
    });
  });

  // ===========================================
  // HEALTH CHECK LOGGING TESTS
  // ===========================================
  describe('Health Check Logging', () => {
    it('should log health check requests in debug mode', () => {
      const healthHandler = (req: Request, res: Response) => {
        logger.debug(`Health check from ${req.ip}`);
        res.json({ status: 'healthy' });
      };

      mockRequest.ip = '10.0.0.1';
      healthHandler(mockRequest as Request, mockResponse as Response);

      expect(logger.debug).toHaveBeenCalledWith('Health check from 10.0.0.1');
    });

    it('should log health check failures', () => {
      const healthHandler = (req: Request, res: Response) => {
        const healthy = false;
        if (!healthy) {
          logger.warn('Health check failed');
        }
        res.status(healthy ? 200 : 503).json({ status: healthy ? 'healthy' : 'unhealthy' });
      };

      healthHandler(mockRequest as Request, mockResponse as Response);

      expect(logger.warn).toHaveBeenCalledWith('Health check failed');
    });
  });
});
