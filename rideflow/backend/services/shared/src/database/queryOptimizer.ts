/**
 * Query Optimizer
 * Analyzes and optimizes database queries for better performance
 */

import { Prisma } from '@prisma/client';
import { logger } from '../observability/logger';

interface QueryAnalysis {
  query: string;
  duration: number;
  planComplexity: 'low' | 'medium' | 'high';
  suggestions: string[];
  indexRecommendations: string[];
}

interface QueryPlan {
  operation: string;
  cost: number;
  rows: number;
  indexes: string[];
}

export class QueryOptimizer {
  private queryHistory: Map<string, QueryAnalysis[]> = new Map();
  private readonly SLOW_QUERY_THRESHOLD = 1000; // ms
  private readonly ANALYSIS_CACHE_SIZE = 100;

  /**
   * Analyze query execution plan
   */
  async analyzeQuery(
    prisma: any,
    query: string,
    params?: any[]
  ): Promise<QueryAnalysis> {
    const startTime = Date.now();

    try {
      // Execute EXPLAIN ANALYZE
      const plan = await this.getQueryPlan(prisma, query, params);
      const duration = Date.now() - startTime;

      const analysis: QueryAnalysis = {
        query,
        duration,
        planComplexity: this.assessComplexity(plan),
        suggestions: this.generateSuggestions(plan, query),
        indexRecommendations: this.suggestIndexes(plan, query),
      };

      // Store in history
      this.addToHistory(query, analysis);

      // Log slow queries
      if (duration > this.SLOW_QUERY_THRESHOLD) {
        logger.warn('Slow query detected', {
          query,
          duration,
          suggestions: analysis.suggestions,
        });
      }

      return analysis;
    } catch (error) {
      logger.error('Query analysis failed', { error, query });
      throw error;
    }
  }

  /**
   * Get query execution plan from PostgreSQL
   */
  private async getQueryPlan(
    prisma: any,
    query: string,
    params?: any[]
  ): Promise<QueryPlan> {
    try {
      const explainQuery = `EXPLAIN (FORMAT JSON, ANALYZE, BUFFERS) ${query}`;
      const result = await prisma.$queryRawUnsafe(explainQuery, ...(params || []));

      return this.parseExplainOutput(result);
    } catch (error) {
      // Fallback to EXPLAIN without ANALYZE for planning phase
      const explainQuery = `EXPLAIN (FORMAT JSON) ${query}`;
      const result = await prisma.$queryRawUnsafe(explainQuery, ...(params || []));
      return this.parseExplainOutput(result);
    }
  }

  /**
   * Parse PostgreSQL EXPLAIN output
   */
  private parseExplainOutput(explainResult: any): QueryPlan {
    const plan = explainResult[0]?.['QUERY PLAN']?.[0]?.Plan || {};

    return {
      operation: plan['Node Type'] || 'Unknown',
      cost: plan['Total Cost'] || 0,
      rows: plan['Plan Rows'] || 0,
      indexes: this.extractIndexes(plan),
    };
  }

  /**
   * Extract indexes used in query plan
   */
  private extractIndexes(plan: any): string[] {
    const indexes: string[] = [];

    const traverse = (node: any) => {
      if (node['Index Name']) {
        indexes.push(node['Index Name']);
      }
      if (node.Plans) {
        node.Plans.forEach(traverse);
      }
    };

    traverse(plan);
    return indexes;
  }

  /**
   * Assess query complexity based on execution plan
   */
  private assessComplexity(plan: QueryPlan): 'low' | 'medium' | 'high' {
    const cost = plan.cost;

    if (cost < 100) return 'low';
    if (cost < 1000) return 'medium';
    return 'high';
  }

  /**
   * Generate optimization suggestions
   */
  private generateSuggestions(plan: QueryPlan, query: string): string[] {
    const suggestions: string[] = [];

    // Check for sequential scans
    if (plan.operation === 'Seq Scan') {
      suggestions.push('Sequential scan detected - consider adding an index');
    }

    // Check for high cost operations
    if (plan.cost > 1000) {
      suggestions.push('High-cost operation - review query structure and indexes');
    }

    // Check for large row counts
    if (plan.rows > 10000) {
      suggestions.push('Large result set - consider adding filters or pagination');
    }

    // Check for SELECT *
    if (query.includes('SELECT *')) {
      suggestions.push('Avoid SELECT * - specify only needed columns');
    }

    // Check for N+1 patterns
    if (this.detectN1Pattern(query)) {
      suggestions.push('Potential N+1 query - consider using joins or includes');
    }

    // Check for missing indexes
    if (plan.indexes.length === 0 && plan.operation !== 'Index Scan') {
      suggestions.push('No indexes used - consider adding relevant indexes');
    }

    // Check for subqueries
    if (query.match(/\(SELECT/gi)) {
      suggestions.push('Subqueries detected - consider using JOINs for better performance');
    }

    return suggestions;
  }

  /**
   * Suggest indexes based on query patterns
   */
  private suggestIndexes(plan: QueryPlan, query: string): string[] {
    const recommendations: string[] = [];

    // Extract WHERE clause columns
    const whereColumns = this.extractWhereColumns(query);
    whereColumns.forEach(col => {
      recommendations.push(`Consider index on ${col}`);
    });

    // Extract JOIN columns
    const joinColumns = this.extractJoinColumns(query);
    joinColumns.forEach(col => {
      recommendations.push(`Consider index on ${col} for joins`);
    });

    // Extract ORDER BY columns
    const orderColumns = this.extractOrderByColumns(query);
    if (orderColumns.length > 0) {
      recommendations.push(`Consider composite index on (${orderColumns.join(', ')})`);
    }

    return recommendations;
  }

  /**
   * Detect N+1 query patterns
   */
  private detectN1Pattern(query: string): boolean {
    const recentQueries = Array.from(this.queryHistory.values())
      .flat()
      .slice(-10)
      .map(a => a.query);

    // Check for repeated similar queries
    const similarQueries = recentQueries.filter(q =>
      this.calculateSimilarity(q, query) > 0.8
    );

    return similarQueries.length > 3;
  }

  /**
   * Calculate query similarity (simple Levenshtein-based)
   */
  private calculateSimilarity(str1: string, str2: string): number {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) return 1.0;

    const editDistance = this.levenshteinDistance(longer, shorter);
    return (longer.length - editDistance) / longer.length;
  }

  /**
   * Calculate Levenshtein distance
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
  }

  /**
   * Extract WHERE clause columns
   */
  private extractWhereColumns(query: string): string[] {
    const whereMatch = query.match(/WHERE\s+(.+?)(?:GROUP|ORDER|LIMIT|$)/i);
    if (!whereMatch) return [];

    const whereClause = whereMatch[1];
    const columns = whereClause.match(/\b(\w+)\s*[=<>]/g) || [];

    return columns.map(col => col.replace(/[=<>\s]/g, ''));
  }

  /**
   * Extract JOIN columns
   */
  private extractJoinColumns(query: string): string[] {
    const joinMatches = query.matchAll(/JOIN\s+\w+\s+ON\s+(.+?)(?:WHERE|GROUP|ORDER|JOIN|$)/gi);
    const columns: string[] = [];

    for (const match of joinMatches) {
      const onClause = match[1];
      const cols = onClause.match(/\b(\w+\.\w+)\b/g) || [];
      columns.push(...cols);
    }

    return columns;
  }

  /**
   * Extract ORDER BY columns
   */
  private extractOrderByColumns(query: string): string[] {
    const orderMatch = query.match(/ORDER\s+BY\s+(.+?)(?:LIMIT|$)/i);
    if (!orderMatch) return [];

    const orderClause = orderMatch[1];
    return orderClause.split(',').map(col => col.trim().split(/\s+/)[0]);
  }

  /**
   * Add analysis to history
   */
  private addToHistory(query: string, analysis: QueryAnalysis): void {
    if (!this.queryHistory.has(query)) {
      this.queryHistory.set(query, []);
    }

    const history = this.queryHistory.get(query)!;
    history.push(analysis);

    // Keep only recent analyses
    if (history.length > 10) {
      history.shift();
    }

    // Cleanup old queries
    if (this.queryHistory.size > this.ANALYSIS_CACHE_SIZE) {
      const oldestKey = this.queryHistory.keys().next().value;
      this.queryHistory.delete(oldestKey);
    }
  }

  /**
   * Get query statistics
   */
  getQueryStats(query: string): {
    avgDuration: number;
    executions: number;
    slowestExecution: number;
    fastestExecution: number;
  } | null {
    const history = this.queryHistory.get(query);
    if (!history || history.length === 0) return null;

    const durations = history.map(a => a.duration);

    return {
      avgDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
      executions: history.length,
      slowestExecution: Math.max(...durations),
      fastestExecution: Math.min(...durations),
    };
  }

  /**
   * Get all slow queries
   */
  getSlowQueries(threshold = this.SLOW_QUERY_THRESHOLD): QueryAnalysis[] {
    const slowQueries: QueryAnalysis[] = [];

    for (const analyses of this.queryHistory.values()) {
      const slow = analyses.filter(a => a.duration > threshold);
      slowQueries.push(...slow);
    }

    return slowQueries.sort((a, b) => b.duration - a.duration);
  }

  /**
   * Clear query history
   */
  clearHistory(): void {
    this.queryHistory.clear();
  }
}

// Singleton instance
export const queryOptimizer = new QueryOptimizer();
