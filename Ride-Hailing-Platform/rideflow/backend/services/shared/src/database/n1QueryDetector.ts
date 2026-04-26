/**
 * N+1 Query Detector
 * Prisma middleware for detecting and preventing N+1 query patterns
 */

import { Prisma } from '@prisma/client';
import { logger } from '../observability/logger';

interface QueryContext {
  model: string;
  operation: string;
  timestamp: number;
  stackTrace?: string;
}

export class N1QueryDetector {
  private queryHistory: QueryContext[] = [];
  private readonly DETECTION_WINDOW_MS = 1000; // 1 second
  private readonly SIMILARITY_THRESHOLD = 3; // Number of similar queries to trigger alert
  private alerts: Array<{
    timestamp: Date;
    model: string;
    operation: string;
    count: number;
    stackTrace?: string;
  }> = [];

  /**
   * Create Prisma middleware for N+1 detection
   */
  createMiddleware(): Prisma.Middleware {
    return async (params, next) => {
      const startTime = Date.now();

      // Record query
      const context: QueryContext = {
        model: params.model || 'unknown',
        operation: params.action,
        timestamp: startTime,
        stackTrace: this.captureStackTrace(),
      };

      this.queryHistory.push(context);

      // Detect N+1 pattern
      this.detectN1Pattern(context);

      // Execute query
      const result = await next(params);

      // Cleanup old queries
      this.cleanupHistory();

      return result;
    };
  }

  /**
   * Detect N+1 query patterns
   */
  private detectN1Pattern(currentQuery: QueryContext): void {
    const recentQueries = this.getRecentQueries(this.DETECTION_WINDOW_MS);

    // Find similar queries
    const similarQueries = recentQueries.filter(
      q =>
        q.model === currentQuery.model &&
        q.operation === currentQuery.operation &&
        q !== currentQuery
    );

    // Alert if threshold exceeded
    if (similarQueries.length >= this.SIMILARITY_THRESHOLD) {
      this.triggerAlert(currentQuery, similarQueries.length + 1);
    }
  }

  /**
   * Get recent queries within time window
   */
  private getRecentQueries(windowMs: number): QueryContext[] {
    const cutoff = Date.now() - windowMs;
    return this.queryHistory.filter(q => q.timestamp >= cutoff);
  }

  /**
   * Trigger N+1 alert
   */
  private triggerAlert(query: QueryContext, count: number): void {
    const alert = {
      timestamp: new Date(),
      model: query.model,
      operation: query.operation,
      count,
      stackTrace: query.stackTrace,
    };

    this.alerts.push(alert);

    // Keep only last 100 alerts
    if (this.alerts.length > 100) {
      this.alerts.shift();
    }

    logger.warn('N+1 query pattern detected', {
      model: query.model,
      operation: query.operation,
      occurrences: count,
      stackTrace: query.stackTrace?.split('\n').slice(0, 5).join('\n'),
    });
  }

  /**
   * Capture stack trace
   */
  private captureStackTrace(): string {
    const stack = new Error().stack || '';
    return stack.split('\n').slice(3, 10).join('\n');
  }

  /**
   * Cleanup old queries from history
   */
  private cleanupHistory(): void {
    const cutoff = Date.now() - this.DETECTION_WINDOW_MS * 2;
    this.queryHistory = this.queryHistory.filter(q => q.timestamp >= cutoff);
  }

  /**
   * Get N+1 alerts
   */
  getAlerts(limit = 10): typeof this.alerts {
    return this.alerts.slice(-limit);
  }

  /**
   * Clear alerts
   */
  clearAlerts(): void {
    this.alerts = [];
  }

  /**
   * Get statistics
   */
  getStats(): {
    totalAlerts: number;
    recentQueriesCount: number;
    topOffenders: Array<{ model: string; operation: string; count: number }>;
  } {
    const offenderMap = new Map<string, number>();

    for (const alert of this.alerts) {
      const key = `${alert.model}.${alert.operation}`;
      offenderMap.set(key, (offenderMap.get(key) || 0) + alert.count);
    }

    const topOffenders = Array.from(offenderMap.entries())
      .map(([key, count]) => {
        const [model, operation] = key.split('.');
        return { model, operation, count };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      totalAlerts: this.alerts.length,
      recentQueriesCount: this.getRecentQueries(this.DETECTION_WINDOW_MS).length,
      topOffenders,
    };
  }
}

// Singleton instance
export const n1QueryDetector = new N1QueryDetector();
