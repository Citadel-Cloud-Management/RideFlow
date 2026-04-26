/**
 * Slow Query Logger
 * Detects and logs slow database queries for performance monitoring
 */

import { logger } from '../observability/logger';
import { indexRecommendationEngine } from './indexRecommendations';

interface SlowQueryLog {
  id: string;
  query: string;
  duration: number;
  timestamp: Date;
  stackTrace?: string;
  params?: any[];
  operation: string;
  tables: string[];
  rowsAffected?: number;
  context?: Record<string, any>;
}

interface SlowQueryAlert {
  query: string;
  count: number;
  avgDuration: number;
  maxDuration: number;
  lastOccurrence: Date;
}

export class SlowQueryLogger {
  private logs: SlowQueryLog[] = [];
  private readonly MAX_LOGS = 1000;
  private readonly SLOW_QUERY_THRESHOLD = 1000; // ms
  private readonly VERY_SLOW_THRESHOLD = 5000; // ms
  private alertThresholds: Map<string, SlowQueryAlert> = new Map();

  /**
   * Log a query execution
   */
  logQuery(
    query: string,
    duration: number,
    options: {
      params?: any[];
      operation?: string;
      tables?: string[];
      rowsAffected?: number;
      context?: Record<string, any>;
    } = {}
  ): void {
    // Only log slow queries
    if (duration < this.SLOW_QUERY_THRESHOLD) return;

    const log: SlowQueryLog = {
      id: this.generateLogId(),
      query: this.sanitizeQuery(query),
      duration,
      timestamp: new Date(),
      stackTrace: this.captureStackTrace(),
      params: options.params,
      operation: options.operation || this.detectOperation(query),
      tables: options.tables || this.extractTables(query),
      rowsAffected: options.rowsAffected,
      context: options.context,
    };

    this.logs.push(log);

    // Maintain log size
    if (this.logs.length > this.MAX_LOGS) {
      this.logs.shift();
    }

    // Record pattern for index recommendations
    if (log.tables.length > 0) {
      indexRecommendationEngine.recordQuery(query, duration, log.tables);
    }

    // Log to observability system
    this.logToSystem(log);

    // Check for alerts
    this.checkAlerts(log);
  }

  /**
   * Log to observability system
   */
  private logToSystem(log: SlowQueryLog): void {
    const level = log.duration > this.VERY_SLOW_THRESHOLD ? 'error' : 'warn';

    logger[level]('Slow query detected', {
      queryId: log.id,
      operation: log.operation,
      duration: log.duration,
      tables: log.tables,
      rowsAffected: log.rowsAffected,
      query: log.query.substring(0, 200), // Truncate for logging
      context: log.context,
    });
  }

  /**
   * Check and trigger alerts for repeated slow queries
   */
  private checkAlerts(log: SlowQueryLog): void {
    const queryKey = this.normalizeQuery(log.query);

    if (!this.alertThresholds.has(queryKey)) {
      this.alertThresholds.set(queryKey, {
        query: log.query,
        count: 0,
        avgDuration: 0,
        maxDuration: 0,
        lastOccurrence: log.timestamp,
      });
    }

    const alert = this.alertThresholds.get(queryKey)!;
    alert.count++;
    alert.avgDuration = (alert.avgDuration * (alert.count - 1) + log.duration) / alert.count;
    alert.maxDuration = Math.max(alert.maxDuration, log.duration);
    alert.lastOccurrence = log.timestamp;

    // Trigger alert if query is consistently slow
    if (alert.count >= 5 && alert.avgDuration > this.SLOW_QUERY_THRESHOLD) {
      logger.error('Repeated slow query alert', {
        query: log.query.substring(0, 200),
        occurrences: alert.count,
        avgDuration: alert.avgDuration,
        maxDuration: alert.maxDuration,
      });
    }
  }

  /**
   * Generate unique log ID
   */
  private generateLogId(): string {
    return `${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Sanitize query for logging (remove sensitive data)
   */
  private sanitizeQuery(query: string): string {
    // Replace potential sensitive values with placeholders
    return query
      .replace(/(['"])(?:(?=(\\?))\2.)*?\1/g, '?') // Replace string literals
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '?') // Replace dates
      .replace(/\b\d+\b/g, '?'); // Replace numbers
  }

  /**
   * Normalize query for comparison
   */
  private normalizeQuery(query: string): string {
    return query
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/(['"])(?:(?=(\\?))\2.)*?\1/g, '?')
      .replace(/\b\d+\b/g, '?')
      .trim();
  }

  /**
   * Capture stack trace
   */
  private captureStackTrace(): string {
    const stack = new Error().stack || '';
    const lines = stack.split('\n').slice(3, 8); // Skip first few lines
    return lines.join('\n');
  }

  /**
   * Detect query operation type
   */
  private detectOperation(query: string): string {
    const upperQuery = query.trim().toUpperCase();

    if (upperQuery.startsWith('SELECT')) return 'SELECT';
    if (upperQuery.startsWith('INSERT')) return 'INSERT';
    if (upperQuery.startsWith('UPDATE')) return 'UPDATE';
    if (upperQuery.startsWith('DELETE')) return 'DELETE';
    if (upperQuery.startsWith('CREATE')) return 'CREATE';
    if (upperQuery.startsWith('ALTER')) return 'ALTER';
    if (upperQuery.startsWith('DROP')) return 'DROP';

    return 'UNKNOWN';
  }

  /**
   * Extract table names from query
   */
  private extractTables(query: string): string[] {
    const tables = new Set<string>();

    // FROM clause
    const fromMatches = query.matchAll(/FROM\s+(\w+)/gi);
    for (const match of fromMatches) {
      tables.add(match[1].toLowerCase());
    }

    // JOIN clauses
    const joinMatches = query.matchAll(/JOIN\s+(\w+)/gi);
    for (const match of joinMatches) {
      tables.add(match[1].toLowerCase());
    }

    // UPDATE clause
    const updateMatches = query.matchAll(/UPDATE\s+(\w+)/gi);
    for (const match of updateMatches) {
      tables.add(match[1].toLowerCase());
    }

    // INSERT INTO clause
    const insertMatches = query.matchAll(/INSERT\s+INTO\s+(\w+)/gi);
    for (const match of insertMatches) {
      tables.add(match[1].toLowerCase());
    }

    return Array.from(tables);
  }

  /**
   * Get slow query logs with filters
   */
  getSlowQueries(options: {
    minDuration?: number;
    operation?: string;
    table?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
  } = {}): SlowQueryLog[] {
    let filtered = [...this.logs];

    if (options.minDuration) {
      filtered = filtered.filter(log => log.duration >= options.minDuration!);
    }

    if (options.operation) {
      filtered = filtered.filter(log => log.operation === options.operation);
    }

    if (options.table) {
      filtered = filtered.filter(log => log.tables.includes(options.table!));
    }

    if (options.startDate) {
      filtered = filtered.filter(log => log.timestamp >= options.startDate!);
    }

    if (options.endDate) {
      filtered = filtered.filter(log => log.timestamp <= options.endDate!);
    }

    // Sort by duration descending
    filtered.sort((a, b) => b.duration - a.duration);

    if (options.limit) {
      filtered = filtered.slice(0, options.limit);
    }

    return filtered;
  }

  /**
   * Get query statistics
   */
  getStatistics(): {
    totalSlowQueries: number;
    averageDuration: number;
    slowestQuery: SlowQueryLog | null;
    operationBreakdown: Record<string, number>;
    tableBreakdown: Record<string, number>;
  } {
    if (this.logs.length === 0) {
      return {
        totalSlowQueries: 0,
        averageDuration: 0,
        slowestQuery: null,
        operationBreakdown: {},
        tableBreakdown: {},
      };
    }

    const totalDuration = this.logs.reduce((sum, log) => sum + log.duration, 0);
    const operationBreakdown: Record<string, number> = {};
    const tableBreakdown: Record<string, number> = {};

    for (const log of this.logs) {
      operationBreakdown[log.operation] = (operationBreakdown[log.operation] || 0) + 1;

      for (const table of log.tables) {
        tableBreakdown[table] = (tableBreakdown[table] || 0) + 1;
      }
    }

    return {
      totalSlowQueries: this.logs.length,
      averageDuration: totalDuration / this.logs.length,
      slowestQuery: this.logs.reduce((slowest, log) =>
        log.duration > (slowest?.duration || 0) ? log : slowest
      ),
      operationBreakdown,
      tableBreakdown,
    };
  }

  /**
   * Get alerts summary
   */
  getAlerts(): SlowQueryAlert[] {
    return Array.from(this.alertThresholds.values())
      .filter(alert => alert.count >= 5)
      .sort((a, b) => b.avgDuration - a.avgDuration);
  }

  /**
   * Export logs as CSV
   */
  exportAsCSV(): string {
    let csv = 'ID,Timestamp,Operation,Duration,Tables,RowsAffected,Query\n';

    for (const log of this.logs) {
      csv += `"${log.id}","${log.timestamp.toISOString()}","${log.operation}",${log.duration},"${log.tables.join(';')}",${log.rowsAffected || ''},"${log.query.replace(/"/g, '""')}"\n`;
    }

    return csv;
  }

  /**
   * Clear logs
   */
  clearLogs(): void {
    this.logs = [];
    this.alertThresholds.clear();
  }

  /**
   * Get top slow queries
   */
  getTopSlowQueries(limit = 10): Array<{
    query: string;
    count: number;
    avgDuration: number;
    maxDuration: number;
    tables: string[];
  }> {
    const queryMap = new Map<string, {
      query: string;
      count: number;
      totalDuration: number;
      maxDuration: number;
      tables: Set<string>;
    }>();

    for (const log of this.logs) {
      const key = this.normalizeQuery(log.query);

      if (!queryMap.has(key)) {
        queryMap.set(key, {
          query: log.query,
          count: 0,
          totalDuration: 0,
          maxDuration: 0,
          tables: new Set(log.tables),
        });
      }

      const entry = queryMap.get(key)!;
      entry.count++;
      entry.totalDuration += log.duration;
      entry.maxDuration = Math.max(entry.maxDuration, log.duration);
      log.tables.forEach(t => entry.tables.add(t));
    }

    return Array.from(queryMap.values())
      .map(entry => ({
        query: entry.query,
        count: entry.count,
        avgDuration: entry.totalDuration / entry.count,
        maxDuration: entry.maxDuration,
        tables: Array.from(entry.tables),
      }))
      .sort((a, b) => b.avgDuration - a.avgDuration)
      .slice(0, limit);
  }
}

// Singleton instance
export const slowQueryLogger = new SlowQueryLogger();
