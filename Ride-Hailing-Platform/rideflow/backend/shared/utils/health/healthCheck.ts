/**
 * ===========================================
 * Enhanced Health Check Module for RideFlow
 * ===========================================
 * Provides comprehensive health check functionality
 * for microservices including database, cache, and message queue checks
 */

export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  service: string;
  timestamp: string;
  uptime: number;
  checks: {
    [key: string]: CheckResult;
  };
  version?: string;
  environment?: string;
}

export interface CheckResult {
  status: 'pass' | 'warn' | 'fail';
  responseTime?: number;
  message?: string;
  details?: any;
}

export interface HealthCheckOptions {
  serviceName: string;
  version?: string;
  checks?: {
    database?: HealthCheckFunction;
    redis?: HealthCheckFunction;
    kafka?: HealthCheckFunction;
    mongodb?: HealthCheckFunction;
    custom?: { [key: string]: HealthCheckFunction };
  };
}

export type HealthCheckFunction = () => Promise<CheckResult>;

/**
 * Creates a comprehensive health check handler
 */
export class HealthChecker {
  private serviceName: string;
  private version?: string;
  private checks: Map<string, HealthCheckFunction>;
  private startTime: number;

  constructor(options: HealthCheckOptions) {
    this.serviceName = options.serviceName;
    this.version = options.version;
    this.checks = new Map();
    this.startTime = Date.now();

    // Register built-in checks
    if (options.checks?.database) {
      this.checks.set('database', options.checks.database);
    }
    if (options.checks?.redis) {
      this.checks.set('redis', options.checks.redis);
    }
    if (options.checks?.kafka) {
      this.checks.set('kafka', options.checks.kafka);
    }
    if (options.checks?.mongodb) {
      this.checks.set('mongodb', options.checks.mongodb);
    }

    // Register custom checks
    if (options.checks?.custom) {
      Object.entries(options.checks.custom).forEach(([name, checkFn]) => {
        this.checks.set(name, checkFn);
      });
    }
  }

  /**
   * Performs all registered health checks
   */
  async performHealthCheck(): Promise<HealthCheckResult> {
    const checkResults: { [key: string]: CheckResult } = {};
    const checkPromises: Promise<void>[] = [];

    // Run all checks in parallel
    for (const [name, checkFn] of this.checks.entries()) {
      checkPromises.push(
        (async () => {
          try {
            const startTime = Date.now();
            const result = await Promise.race([
              checkFn(),
              this.timeout(5000, name),
            ]);
            const responseTime = Date.now() - startTime;

            checkResults[name] = {
              ...result,
              responseTime,
            };
          } catch (error) {
            checkResults[name] = {
              status: 'fail',
              message: error instanceof Error ? error.message : 'Unknown error',
              details: error,
            };
          }
        })()
      );
    }

    // Wait for all checks to complete
    await Promise.all(checkPromises);

    // Determine overall status
    const overallStatus = this.determineOverallStatus(checkResults);
    const uptime = Math.floor((Date.now() - this.startTime) / 1000);

    return {
      status: overallStatus,
      service: this.serviceName,
      timestamp: new Date().toISOString(),
      uptime,
      checks: checkResults,
      version: this.version,
      environment: process.env.NODE_ENV || 'development',
    };
  }

  /**
   * Simplified health endpoint (liveness probe)
   */
  async isAlive(): Promise<boolean> {
    return true; // Service is running
  }

  /**
   * Readiness check (includes critical dependencies)
   */
  async isReady(): Promise<boolean> {
    const criticalChecks = ['database']; // Add other critical dependencies

    for (const checkName of criticalChecks) {
      const checkFn = this.checks.get(checkName);
      if (checkFn) {
        try {
          const result = await Promise.race([
            checkFn(),
            this.timeout(3000, checkName),
          ]);
          if (result.status === 'fail') {
            return false;
          }
        } catch {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Determines overall health status based on individual checks
   */
  private determineOverallStatus(
    checks: { [key: string]: CheckResult }
  ): 'healthy' | 'degraded' | 'unhealthy' {
    const results = Object.values(checks);

    if (results.length === 0) {
      return 'healthy';
    }

    const hasFailed = results.some((r) => r.status === 'fail');
    const hasWarning = results.some((r) => r.status === 'warn');

    if (hasFailed) {
      return 'unhealthy';
    }
    if (hasWarning) {
      return 'degraded';
    }

    return 'healthy';
  }

  /**
   * Timeout utility for health checks
   */
  private timeout(ms: number, checkName: string): Promise<CheckResult> {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Health check '${checkName}' timed out after ${ms}ms`));
      }, ms);
    });
  }

  /**
   * Registers a new health check
   */
  registerCheck(name: string, checkFn: HealthCheckFunction): void {
    this.checks.set(name, checkFn);
  }

  /**
   * Unregisters a health check
   */
  unregisterCheck(name: string): void {
    this.checks.delete(name);
  }
}

/**
 * Factory function to create health check functions
 */
export const createHealthCheckFunctions = {
  /**
   * Database health check (Prisma)
   */
  database: (prisma: any): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return {
          status: 'pass',
          message: 'Database connection is healthy',
        };
      } catch (error) {
        return {
          status: 'fail',
          message: 'Database connection failed',
          details: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    };
  },

  /**
   * Redis health check
   */
  redis: (redisClient: any): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      try {
        const result = await redisClient.ping();
        if (result === 'PONG') {
          return {
            status: 'pass',
            message: 'Redis connection is healthy',
          };
        }
        return {
          status: 'fail',
          message: 'Redis ping did not return PONG',
        };
      } catch (error) {
        return {
          status: 'fail',
          message: 'Redis connection failed',
          details: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    };
  },

  /**
   * MongoDB health check
   */
  mongodb: (mongoClient: any): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      try {
        await mongoClient.db().admin().ping();
        return {
          status: 'pass',
          message: 'MongoDB connection is healthy',
        };
      } catch (error) {
        return {
          status: 'fail',
          message: 'MongoDB connection failed',
          details: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    };
  },

  /**
   * Kafka health check
   */
  kafka: (kafkaProducer: any): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      try {
        // Check if Kafka producer is connected
        const topics = await kafkaProducer.send({
          topic: '__health_check__',
          messages: [{ value: 'ping' }],
        }).catch(() => null);

        if (topics !== null) {
          return {
            status: 'pass',
            message: 'Kafka connection is healthy',
          };
        }

        return {
          status: 'warn',
          message: 'Kafka connection might be degraded',
        };
      } catch (error) {
        return {
          status: 'fail',
          message: 'Kafka connection failed',
          details: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    };
  },

  /**
   * Generic HTTP service health check
   */
  httpService: (url: string, name: string): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      try {
        const response = await fetch(url, {
          method: 'GET',
          signal: AbortSignal.timeout(3000),
        });

        if (response.ok) {
          return {
            status: 'pass',
            message: `${name} service is healthy`,
          };
        }

        return {
          status: 'fail',
          message: `${name} service returned status ${response.status}`,
        };
      } catch (error) {
        return {
          status: 'fail',
          message: `${name} service check failed`,
          details: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    };
  },

  /**
   * Memory usage check
   */
  memory: (thresholdPercent: number = 90): HealthCheckFunction => {
    return async (): Promise<CheckResult> => {
      const usage = process.memoryUsage();
      const heapUsedPercent = (usage.heapUsed / usage.heapTotal) * 100;

      if (heapUsedPercent < thresholdPercent) {
        return {
          status: 'pass',
          message: `Memory usage is ${heapUsedPercent.toFixed(2)}%`,
          details: {
            heapUsed: `${Math.round(usage.heapUsed / 1024 / 1024)}MB`,
            heapTotal: `${Math.round(usage.heapTotal / 1024 / 1024)}MB`,
            external: `${Math.round(usage.external / 1024 / 1024)}MB`,
          },
        };
      }

      return {
        status: 'warn',
        message: `Memory usage is high: ${heapUsedPercent.toFixed(2)}%`,
        details: {
          heapUsed: `${Math.round(usage.heapUsed / 1024 / 1024)}MB`,
          heapTotal: `${Math.round(usage.heapTotal / 1024 / 1024)}MB`,
        },
      };
    };
  },
};
