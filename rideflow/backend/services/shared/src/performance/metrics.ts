/**
 * Performance Metrics Collection
 * Collects and aggregates performance metrics for monitoring
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../observability/logger';
import { Registry, Histogram, Counter, Gauge } from 'prom-client';

export class PerformanceMetrics {
  private registry: Registry;
  private httpRequestDuration: Histogram;
  private httpRequestsTotal: Counter;
  private httpRequestSize: Histogram;
  private httpResponseSize: Histogram;
  private databaseQueryDuration: Histogram;
  private databaseQueryCount: Counter;
  private cacheHitRate: Gauge;
  private activeConnections: Gauge;
  private errorRate: Counter;

  private metricsData: {
    requests: Map<string, { count: number; totalDuration: number; errors: number }>;
    queries: Map<string, { count: number; totalDuration: number }>;
    cache: { hits: number; misses: number };
  };

  constructor() {
    this.registry = new Registry();
    this.metricsData = {
      requests: new Map(),
      queries: new Map(),
      cache: { hits: 0, misses: 0 },
    };

    this.initializeMetrics();
  }

  /**
   * Initialize Prometheus metrics
   */
  private initializeMetrics(): void {
    // HTTP request duration histogram
    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10],
      registers: [this.registry],
    });

    // HTTP requests counter
    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    // HTTP request size histogram
    this.httpRequestSize = new Histogram({
      name: 'http_request_size_bytes',
      help: 'Size of HTTP requests in bytes',
      labelNames: ['method', 'route'],
      buckets: [100, 1000, 10000, 100000, 1000000],
      registers: [this.registry],
    });

    // HTTP response size histogram
    this.httpResponseSize = new Histogram({
      name: 'http_response_size_bytes',
      help: 'Size of HTTP responses in bytes',
      labelNames: ['method', 'route'],
      buckets: [100, 1000, 10000, 100000, 1000000],
      registers: [this.registry],
    });

    // Database query duration histogram
    this.databaseQueryDuration = new Histogram({
      name: 'database_query_duration_seconds',
      help: 'Duration of database queries in seconds',
      labelNames: ['operation', 'table'],
      buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
      registers: [this.registry],
    });

    // Database query counter
    this.databaseQueryCount = new Counter({
      name: 'database_queries_total',
      help: 'Total number of database queries',
      labelNames: ['operation', 'table'],
      registers: [this.registry],
    });

    // Cache hit rate gauge
    this.cacheHitRate = new Gauge({
      name: 'cache_hit_rate',
      help: 'Cache hit rate (0-1)',
      registers: [this.registry],
    });

    // Active connections gauge
    this.activeConnections = new Gauge({
      name: 'active_connections',
      help: 'Number of active database connections',
      registers: [this.registry],
    });

    // Error rate counter
    this.errorRate = new Counter({
      name: 'errors_total',
      help: 'Total number of errors',
      labelNames: ['type', 'route'],
      registers: [this.registry],
    });
  }

  /**
   * Record HTTP request metrics
   */
  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    duration: number,
    requestSize?: number,
    responseSize?: number
  ): void {
    const durationSeconds = duration / 1000;

    this.httpRequestDuration.observe(
      { method, route, status_code: statusCode },
      durationSeconds
    );

    this.httpRequestsTotal.inc({ method, route, status_code: statusCode });

    if (requestSize !== undefined) {
      this.httpRequestSize.observe({ method, route }, requestSize);
    }

    if (responseSize !== undefined) {
      this.httpResponseSize.observe({ method, route }, responseSize);
    }

    // Update internal metrics
    const key = `${method}:${route}`;
    const existing = this.metricsData.requests.get(key) || {
      count: 0,
      totalDuration: 0,
      errors: 0,
    };

    existing.count++;
    existing.totalDuration += duration;
    if (statusCode >= 400) {
      existing.errors++;
    }

    this.metricsData.requests.set(key, existing);
  }

  /**
   * Record database query metrics
   */
  recordDatabaseQuery(
    operation: string,
    table: string,
    duration: number
  ): void {
    const durationSeconds = duration / 1000;

    this.databaseQueryDuration.observe({ operation, table }, durationSeconds);
    this.databaseQueryCount.inc({ operation, table });

    // Update internal metrics
    const key = `${operation}:${table}`;
    const existing = this.metricsData.queries.get(key) || {
      count: 0,
      totalDuration: 0,
    };

    existing.count++;
    existing.totalDuration += duration;

    this.metricsData.queries.set(key, existing);
  }

  /**
   * Record cache hit/miss
   */
  recordCacheAccess(hit: boolean): void {
    if (hit) {
      this.metricsData.cache.hits++;
    } else {
      this.metricsData.cache.misses++;
    }

    const total = this.metricsData.cache.hits + this.metricsData.cache.misses;
    const hitRate = total > 0 ? this.metricsData.cache.hits / total : 0;

    this.cacheHitRate.set(hitRate);
  }

  /**
   * Update active connections
   */
  updateActiveConnections(count: number): void {
    this.activeConnections.set(count);
  }

  /**
   * Record error
   */
  recordError(type: string, route: string): void {
    this.errorRate.inc({ type, route });
  }

  /**
   * Get Prometheus metrics
   */
  async getPrometheusMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  /**
   * Get aggregated metrics
   */
  getMetricsSummary(): any {
    const requests = Array.from(this.metricsData.requests.entries()).map(
      ([key, data]) => {
        const [method, route] = key.split(':');
        return {
          method,
          route,
          count: data.count,
          avgDuration: data.totalDuration / data.count,
          errorRate: data.errors / data.count,
        };
      }
    );

    const queries = Array.from(this.metricsData.queries.entries()).map(
      ([key, data]) => {
        const [operation, table] = key.split(':');
        return {
          operation,
          table,
          count: data.count,
          avgDuration: data.totalDuration / data.count,
        };
      }
    );

    const cacheTotal =
      this.metricsData.cache.hits + this.metricsData.cache.misses;

    return {
      requests: {
        total: requests.reduce((sum, r) => sum + r.count, 0),
        byRoute: requests.sort((a, b) => b.count - a.count).slice(0, 10),
        slowest: requests.sort((a, b) => b.avgDuration - a.avgDuration).slice(0, 10),
      },
      queries: {
        total: queries.reduce((sum, q) => sum + q.count, 0),
        byTable: queries.sort((a, b) => b.count - a.count).slice(0, 10),
        slowest: queries.sort((a, b) => b.avgDuration - a.avgDuration).slice(0, 10),
      },
      cache: {
        hits: this.metricsData.cache.hits,
        misses: this.metricsData.cache.misses,
        hitRate: cacheTotal > 0 ? this.metricsData.cache.hits / cacheTotal : 0,
      },
    };
  }

  /**
   * Reset metrics
   */
  reset(): void {
    this.metricsData = {
      requests: new Map(),
      queries: new Map(),
      cache: { hits: 0, misses: 0 },
    };

    this.registry.resetMetrics();
  }

  /**
   * Get registry for custom metrics
   */
  getRegistry(): Registry {
    return this.registry;
  }
}

// Singleton instance
export const performanceMetrics = new PerformanceMetrics();

/**
 * Express middleware for metrics collection
 */
export function metricsMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();

    // Calculate request size
    const requestSize = req.headers['content-length']
      ? parseInt(req.headers['content-length'], 10)
      : 0;

    // Intercept response
    const originalSend = res.send;
    let responseSize = 0;

    res.send = function (body: any): Response {
      responseSize = Buffer.byteLength(JSON.stringify(body));
      return originalSend.call(this, body);
    };

    // Record metrics on response finish
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const route = req.route?.path || req.path;

      performanceMetrics.recordHttpRequest(
        req.method,
        route,
        res.statusCode,
        duration,
        requestSize,
        responseSize
      );

      // Record errors
      if (res.statusCode >= 400) {
        const errorType =
          res.statusCode >= 500 ? 'server_error' : 'client_error';
        performanceMetrics.recordError(errorType, route);
      }
    });

    next();
  };
}

/**
 * Metrics endpoint handler
 */
export async function metricsHandler(req: Request, res: Response) {
  res.set('Content-Type', 'text/plain');
  res.send(await performanceMetrics.getPrometheusMetrics());
}

/**
 * Summary endpoint handler
 */
export function metricsSummaryHandler(req: Request, res: Response) {
  res.json(performanceMetrics.getMetricsSummary());
}

/**
 * Database query metrics middleware for Prisma
 */
export function createDatabaseMetricsMiddleware() {
  return async (params: any, next: any) => {
    const startTime = Date.now();
    const operation = params.action;
    const table = params.model || 'unknown';

    try {
      const result = await next(params);
      const duration = Date.now() - startTime;

      performanceMetrics.recordDatabaseQuery(operation, table, duration);

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      performanceMetrics.recordDatabaseQuery(operation, table, duration);
      performanceMetrics.recordError('database_error', table);
      throw error;
    }
  };
}

export default metricsMiddleware;
