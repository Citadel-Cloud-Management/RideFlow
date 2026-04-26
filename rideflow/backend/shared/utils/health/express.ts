/**
 * ===========================================
 * Express Health Check Middleware
 * ===========================================
 * Provides Express route handlers for health checks
 */

import { Request, Response, NextFunction } from 'express';
import { HealthChecker, HealthCheckResult } from './healthCheck';

/**
 * Creates Express middleware for health check endpoints
 */
export const createHealthEndpoints = (healthChecker: HealthChecker) => {
  return {
    /**
     * Full health check endpoint
     * GET /health
     */
    health: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const healthStatus: HealthCheckResult = await healthChecker.performHealthCheck();

        const statusCode = healthStatus.status === 'healthy' ? 200 :
                          healthStatus.status === 'degraded' ? 200 : 503;

        res.status(statusCode).json(healthStatus);
      } catch (error) {
        next(error);
      }
    },

    /**
     * Liveness probe endpoint (Kubernetes)
     * GET /health/live
     */
    liveness: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isAlive = await healthChecker.isAlive();

        if (isAlive) {
          res.status(200).json({
            status: 'alive',
            timestamp: new Date().toISOString(),
          });
        } else {
          res.status(503).json({
            status: 'dead',
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error) {
        next(error);
      }
    },

    /**
     * Readiness probe endpoint (Kubernetes)
     * GET /health/ready
     */
    readiness: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isReady = await healthChecker.isReady();

        if (isReady) {
          res.status(200).json({
            status: 'ready',
            timestamp: new Date().toISOString(),
          });
        } else {
          res.status(503).json({
            status: 'not ready',
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error) {
        next(error);
      }
    },

    /**
     * Startup probe endpoint (Kubernetes)
     * GET /health/startup
     */
    startup: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isReady = await healthChecker.isReady();

        if (isReady) {
          res.status(200).json({
            status: 'started',
            timestamp: new Date().toISOString(),
          });
        } else {
          res.status(503).json({
            status: 'starting',
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error) {
        next(error);
      }
    },
  };
};

/**
 * Registers health check routes on an Express app
 */
export const registerHealthRoutes = (app: any, healthChecker: HealthChecker) => {
  const endpoints = createHealthEndpoints(healthChecker);

  app.get('/health', endpoints.health);
  app.get('/health/live', endpoints.liveness);
  app.get('/health/ready', endpoints.readiness);
  app.get('/health/startup', endpoints.startup);

  // Legacy endpoint
  app.get('/ready', endpoints.readiness);
};
