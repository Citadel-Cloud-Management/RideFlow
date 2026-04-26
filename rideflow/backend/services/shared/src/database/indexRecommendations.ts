/**
 * Index Recommendations
 * Analyzes query patterns and recommends optimal indexes
 */

import { logger } from '../observability/logger';

interface IndexRecommendation {
  table: string;
  columns: string[];
  type: 'btree' | 'hash' | 'gist' | 'gin' | 'brin';
  reason: string;
  priority: 'high' | 'medium' | 'low';
  estimatedImpact: string;
  createStatement: string;
  partialCondition?: string;
}

interface QueryPattern {
  query: string;
  frequency: number;
  avgDuration: number;
  tables: string[];
  whereColumns: string[];
  joinColumns: string[];
  orderByColumns: string[];
}

export class IndexRecommendationEngine {
  private queryPatterns: Map<string, QueryPattern> = new Map();
  private existingIndexes: Map<string, Set<string>> = new Map();

  /**
   * Record query pattern for analysis
   */
  recordQuery(query: string, duration: number, tables: string[]): void {
    const pattern = this.analyzeQueryPattern(query, tables);
    const key = this.generatePatternKey(pattern);

    if (this.queryPatterns.has(key)) {
      const existing = this.queryPatterns.get(key)!;
      existing.frequency++;
      existing.avgDuration = (existing.avgDuration + duration) / 2;
    } else {
      this.queryPatterns.set(key, {
        ...pattern,
        frequency: 1,
        avgDuration: duration,
      });
    }
  }

  /**
   * Analyze query pattern
   */
  private analyzeQueryPattern(query: string, tables: string[]): Omit<QueryPattern, 'frequency' | 'avgDuration'> {
    return {
      query,
      tables,
      whereColumns: this.extractWhereColumns(query),
      joinColumns: this.extractJoinColumns(query),
      orderByColumns: this.extractOrderByColumns(query),
    };
  }

  /**
   * Generate unique key for query pattern
   */
  private generatePatternKey(pattern: Omit<QueryPattern, 'frequency' | 'avgDuration'>): string {
    return `${pattern.tables.join(',')}_${pattern.whereColumns.join(',')}_${pattern.joinColumns.join(',')}`;
  }

  /**
   * Generate index recommendations
   */
  generateRecommendations(): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    for (const pattern of this.queryPatterns.values()) {
      // Skip infrequent queries
      if (pattern.frequency < 10) continue;

      // Recommend indexes for WHERE clauses
      recommendations.push(...this.recommendWhereIndexes(pattern));

      // Recommend indexes for JOINs
      recommendations.push(...this.recommendJoinIndexes(pattern));

      // Recommend composite indexes for ORDER BY
      recommendations.push(...this.recommendOrderByIndexes(pattern));

      // Recommend covering indexes
      recommendations.push(...this.recommendCoveringIndexes(pattern));

      // Recommend partial indexes for common filters
      recommendations.push(...this.recommendPartialIndexes(pattern));

      // Recommend geospatial indexes
      recommendations.push(...this.recommendGeospatialIndexes(pattern));
    }

    // Deduplicate and prioritize
    return this.deduplicateAndPrioritize(recommendations);
  }

  /**
   * Recommend indexes for WHERE clauses
   */
  private recommendWhereIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    for (const table of pattern.tables) {
      for (const column of pattern.whereColumns) {
        if (this.hasIndex(table, [column])) continue;

        recommendations.push({
          table,
          columns: [column],
          type: 'btree',
          reason: `Frequent WHERE clause on ${column}`,
          priority: this.calculatePriority(pattern),
          estimatedImpact: this.estimateImpact(pattern),
          createStatement: this.generateCreateStatement(table, [column], 'btree'),
        });
      }
    }

    return recommendations;
  }

  /**
   * Recommend indexes for JOIN columns
   */
  private recommendJoinIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    for (const column of pattern.joinColumns) {
      const [table, col] = column.split('.');
      if (!table || !col) continue;

      if (this.hasIndex(table, [col])) continue;

      recommendations.push({
        table,
        columns: [col],
        type: 'btree',
        reason: `JOIN operation on ${column}`,
        priority: 'high',
        estimatedImpact: 'High - JOINs benefit significantly from indexes',
        createStatement: this.generateCreateStatement(table, [col], 'btree'),
      });
    }

    return recommendations;
  }

  /**
   * Recommend composite indexes for ORDER BY
   */
  private recommendOrderByIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    if (pattern.orderByColumns.length === 0) return recommendations;

    for (const table of pattern.tables) {
      if (this.hasIndex(table, pattern.orderByColumns)) continue;

      recommendations.push({
        table,
        columns: pattern.orderByColumns,
        type: 'btree',
        reason: `ORDER BY optimization for (${pattern.orderByColumns.join(', ')})`,
        priority: this.calculatePriority(pattern),
        estimatedImpact: 'Medium - Improves sorting performance',
        createStatement: this.generateCreateStatement(table, pattern.orderByColumns, 'btree'),
      });
    }

    return recommendations;
  }

  /**
   * Recommend covering indexes
   */
  private recommendCoveringIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    // Covering index includes all columns in WHERE, ORDER BY, and SELECT
    for (const table of pattern.tables) {
      const allColumns = [
        ...new Set([
          ...pattern.whereColumns,
          ...pattern.orderByColumns,
        ]),
      ];

      if (allColumns.length > 1 && allColumns.length <= 5) {
        if (this.hasIndex(table, allColumns)) continue;

        recommendations.push({
          table,
          columns: allColumns,
          type: 'btree',
          reason: `Covering index for frequent query pattern`,
          priority: pattern.frequency > 100 ? 'high' : 'medium',
          estimatedImpact: 'High - Index-only scans possible',
          createStatement: this.generateCreateStatement(table, allColumns, 'btree'),
        });
      }
    }

    return recommendations;
  }

  /**
   * Recommend partial indexes for common filters
   */
  private recommendPartialIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    // Common patterns for partial indexes
    const partialPatterns = [
      { column: 'status', condition: "WHERE status = 'active'" },
      { column: 'deleted_at', condition: 'WHERE deleted_at IS NULL' },
      { column: 'is_verified', condition: 'WHERE is_verified = true' },
      { column: 'payment_status', condition: "WHERE payment_status = 'pending'" },
    ];

    for (const table of pattern.tables) {
      for (const partial of partialPatterns) {
        if (pattern.whereColumns.includes(partial.column)) {
          recommendations.push({
            table,
            columns: [partial.column],
            type: 'btree',
            reason: `Partial index for common ${partial.column} filter`,
            priority: 'medium',
            estimatedImpact: 'Medium - Reduces index size and improves performance',
            createStatement: this.generatePartialIndexStatement(
              table,
              [partial.column],
              partial.condition
            ),
            partialCondition: partial.condition,
          });
        }
      }
    }

    return recommendations;
  }

  /**
   * Recommend geospatial indexes
   */
  private recommendGeospatialIndexes(pattern: QueryPattern): IndexRecommendation[] {
    const recommendations: IndexRecommendation[] = [];

    // Check for geospatial columns
    const geoColumns = ['location', 'coordinates', 'position', 'geo_point'];

    for (const table of pattern.tables) {
      for (const column of geoColumns) {
        if (pattern.whereColumns.includes(column) || pattern.query.includes(column)) {
          recommendations.push({
            table,
            columns: [column],
            type: 'gist',
            reason: `Geospatial queries on ${column}`,
            priority: 'high',
            estimatedImpact: 'High - Essential for location-based queries',
            createStatement: this.generateGeospatialIndexStatement(table, column),
          });
        }
      }
    }

    return recommendations;
  }

  /**
   * Calculate recommendation priority
   */
  private calculatePriority(pattern: QueryPattern): 'high' | 'medium' | 'low' {
    if (pattern.frequency > 100 || pattern.avgDuration > 1000) {
      return 'high';
    }
    if (pattern.frequency > 50 || pattern.avgDuration > 500) {
      return 'medium';
    }
    return 'low';
  }

  /**
   * Estimate impact of index
   */
  private estimateImpact(pattern: QueryPattern): string {
    if (pattern.avgDuration > 1000) {
      return 'High - Significant performance improvement expected';
    }
    if (pattern.avgDuration > 500) {
      return 'Medium - Moderate performance improvement expected';
    }
    return 'Low - Minor performance improvement expected';
  }

  /**
   * Generate CREATE INDEX statement
   */
  private generateCreateStatement(
    table: string,
    columns: string[],
    type: string
  ): string {
    const indexName = `idx_${table}_${columns.join('_')}`;
    const columnList = columns.join(', ');

    return `CREATE INDEX CONCURRENTLY ${indexName} ON ${table} USING ${type} (${columnList});`;
  }

  /**
   * Generate partial index statement
   */
  private generatePartialIndexStatement(
    table: string,
    columns: string[],
    condition: string
  ): string {
    const indexName = `idx_${table}_${columns.join('_')}_partial`;
    const columnList = columns.join(', ');

    return `CREATE INDEX CONCURRENTLY ${indexName} ON ${table} (${columnList}) ${condition};`;
  }

  /**
   * Generate geospatial index statement
   */
  private generateGeospatialIndexStatement(table: string, column: string): string {
    const indexName = `idx_${table}_${column}_gist`;

    return `CREATE INDEX CONCURRENTLY ${indexName} ON ${table} USING GIST (${column});`;
  }

  /**
   * Check if index exists
   */
  private hasIndex(table: string, columns: string[]): boolean {
    const tableIndexes = this.existingIndexes.get(table);
    if (!tableIndexes) return false;

    const indexKey = columns.sort().join(',');
    return tableIndexes.has(indexKey);
  }

  /**
   * Register existing index
   */
  registerExistingIndex(table: string, columns: string[]): void {
    if (!this.existingIndexes.has(table)) {
      this.existingIndexes.set(table, new Set());
    }

    const indexKey = columns.sort().join(',');
    this.existingIndexes.get(table)!.add(indexKey);
  }

  /**
   * Deduplicate and prioritize recommendations
   */
  private deduplicateAndPrioritize(
    recommendations: IndexRecommendation[]
  ): IndexRecommendation[] {
    const seen = new Set<string>();
    const unique: IndexRecommendation[] = [];

    for (const rec of recommendations) {
      const key = `${rec.table}_${rec.columns.sort().join(',')}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(rec);
      }
    }

    // Sort by priority
    return unique.sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 };
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    });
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
   * Export recommendations as SQL file
   */
  exportRecommendationsAsSQL(recommendations: IndexRecommendation[]): string {
    let sql = '-- Index Recommendations\n';
    sql += `-- Generated: ${new Date().toISOString()}\n\n`;

    recommendations.forEach((rec, idx) => {
      sql += `-- Recommendation ${idx + 1}\n`;
      sql += `-- Priority: ${rec.priority.toUpperCase()}\n`;
      sql += `-- Reason: ${rec.reason}\n`;
      sql += `-- Impact: ${rec.estimatedImpact}\n`;
      sql += `${rec.createStatement}\n\n`;
    });

    return sql;
  }

  /**
   * Get statistics
   */
  getStats(): {
    totalPatterns: number;
    totalRecommendations: number;
    highPriorityCount: number;
  } {
    const recommendations = this.generateRecommendations();

    return {
      totalPatterns: this.queryPatterns.size,
      totalRecommendations: recommendations.length,
      highPriorityCount: recommendations.filter(r => r.priority === 'high').length,
    };
  }

  /**
   * Clear recorded patterns
   */
  clearPatterns(): void {
    this.queryPatterns.clear();
  }
}

// Singleton instance
export const indexRecommendationEngine = new IndexRecommendationEngine();
