/**
 * Query Complexity Analyzer
 * Analyzes and limits query complexity to prevent resource exhaustion
 */

import { logger } from '../observability/logger';

interface ComplexityScore {
  total: number;
  breakdown: {
    depth: number;
    breadth: number;
    joins: number;
    aggregations: number;
    sorting: number;
  };
  warnings: string[];
}

export class QueryComplexityAnalyzer {
  private readonly MAX_COMPLEXITY = 1000;
  private readonly MAX_DEPTH = 10;
  private readonly MAX_BREADTH = 100;
  private readonly MAX_JOINS = 10;

  /**
   * Analyze query complexity
   */
  analyzeComplexity(query: any): ComplexityScore {
    const score: ComplexityScore = {
      total: 0,
      breakdown: {
        depth: 0,
        breadth: 0,
        joins: 0,
        aggregations: 0,
        sorting: 0,
      },
      warnings: [],
    };

    // Calculate depth
    score.breakdown.depth = this.calculateDepth(query);
    if (score.breakdown.depth > this.MAX_DEPTH) {
      score.warnings.push(`Query depth (${score.breakdown.depth}) exceeds maximum (${this.MAX_DEPTH})`);
    }

    // Calculate breadth (number of fields)
    score.breakdown.breadth = this.calculateBreadth(query);
    if (score.breakdown.breadth > this.MAX_BREADTH) {
      score.warnings.push(`Query breadth (${score.breakdown.breadth}) exceeds maximum (${this.MAX_BREADTH})`);
    }

    // Count joins/includes
    score.breakdown.joins = this.countJoins(query);
    if (score.breakdown.joins > this.MAX_JOINS) {
      score.warnings.push(`Number of joins (${score.breakdown.joins}) exceeds maximum (${this.MAX_JOINS})`);
    }

    // Count aggregations
    score.breakdown.aggregations = this.countAggregations(query);

    // Count sorting operations
    score.breakdown.sorting = this.countSorting(query);

    // Calculate total complexity score
    score.total = this.calculateTotalScore(score.breakdown);

    if (score.total > this.MAX_COMPLEXITY) {
      score.warnings.push(`Total complexity (${score.total}) exceeds maximum (${this.MAX_COMPLEXITY})`);
    }

    return score;
  }

  /**
   * Calculate query depth (nested includes)
   */
  private calculateDepth(query: any, currentDepth = 0): number {
    if (!query || typeof query !== 'object') {
      return currentDepth;
    }

    let maxDepth = currentDepth;

    // Check for nested includes
    if (query.include) {
      for (const key in query.include) {
        const nestedDepth = this.calculateDepth(query.include[key], currentDepth + 1);
        maxDepth = Math.max(maxDepth, nestedDepth);
      }
    }

    // Check for nested select
    if (query.select) {
      for (const key in query.select) {
        if (typeof query.select[key] === 'object') {
          const nestedDepth = this.calculateDepth(query.select[key], currentDepth + 1);
          maxDepth = Math.max(maxDepth, nestedDepth);
        }
      }
    }

    return maxDepth;
  }

  /**
   * Calculate query breadth (number of fields)
   */
  private calculateBreadth(query: any): number {
    if (!query || typeof query !== 'object') {
      return 0;
    }

    let count = 0;

    // Count select fields
    if (query.select) {
      count += Object.keys(query.select).length;

      // Recursively count nested fields
      for (const key in query.select) {
        if (typeof query.select[key] === 'object') {
          count += this.calculateBreadth(query.select[key]);
        }
      }
    }

    // Count include fields
    if (query.include) {
      count += Object.keys(query.include).length;

      // Recursively count nested fields
      for (const key in query.include) {
        count += this.calculateBreadth(query.include[key]);
      }
    }

    return count;
  }

  /**
   * Count joins/includes
   */
  private countJoins(query: any): number {
    if (!query || typeof query !== 'object') {
      return 0;
    }

    let count = 0;

    if (query.include) {
      count += Object.keys(query.include).length;

      // Recursively count nested joins
      for (const key in query.include) {
        count += this.countJoins(query.include[key]);
      }
    }

    return count;
  }

  /**
   * Count aggregation operations
   */
  private countAggregations(query: any): number {
    if (!query || typeof query !== 'object') {
      return 0;
    }

    let count = 0;

    // Check for _count, _sum, _avg, _min, _max
    const aggregationFields = ['_count', '_sum', '_avg', '_min', '_max'];
    for (const field of aggregationFields) {
      if (query[field]) {
        count++;
      }
    }

    // Check for groupBy
    if (query.groupBy) {
      count++;
    }

    return count;
  }

  /**
   * Count sorting operations
   */
  private countSorting(query: any): number {
    if (!query || typeof query !== 'object') {
      return 0;
    }

    let count = 0;

    if (query.orderBy) {
      if (Array.isArray(query.orderBy)) {
        count += query.orderBy.length;
      } else {
        count += Object.keys(query.orderBy).length;
      }
    }

    return count;
  }

  /**
   * Calculate total complexity score
   */
  private calculateTotalScore(breakdown: ComplexityScore['breakdown']): number {
    return (
      breakdown.depth * 10 +
      breakdown.breadth * 2 +
      breakdown.joins * 20 +
      breakdown.aggregations * 15 +
      breakdown.sorting * 5
    );
  }

  /**
   * Validate query complexity
   */
  validateComplexity(query: any): { valid: boolean; score: ComplexityScore } {
    const score = this.analyzeComplexity(query);

    if (score.warnings.length > 0) {
      logger.warn('Query complexity validation failed', {
        score: score.total,
        warnings: score.warnings,
      });
    }

    return {
      valid: score.warnings.length === 0,
      score,
    };
  }

  /**
   * Create Prisma middleware for complexity checking
   */
  createMiddleware() {
    return async (params: any, next: any) => {
      const validation = this.validateComplexity(params.args);

      if (!validation.valid) {
        logger.error('Query rejected due to high complexity', {
          model: params.model,
          action: params.action,
          complexity: validation.score.total,
          warnings: validation.score.warnings,
        });

        throw new Error(
          `Query complexity too high (${validation.score.total}). ${validation.score.warnings.join(', ')}`
        );
      }

      return next(params);
    };
  }
}

/**
 * GraphQL Query Complexity Limiter
 */
export class GraphQLComplexityLimiter {
  private readonly MAX_COMPLEXITY = 1000;

  /**
   * Calculate GraphQL query complexity
   */
  calculateComplexity(query: any, schema: any): number {
    let complexity = 0;

    // Traverse the query AST
    const traverse = (node: any, depth: number) => {
      if (!node) return;

      // Add base cost
      complexity += 1;

      // Add depth penalty
      complexity += depth * 2;

      // Add cost for lists
      if (node.kind === 'Field') {
        const fieldDef = this.getFieldDefinition(schema, node);
        if (fieldDef?.type?.ofType?.kind === 'LIST') {
          complexity += 10;
        }
      }

      // Traverse child nodes
      if (node.selectionSet) {
        for (const selection of node.selectionSet.selections) {
          traverse(selection, depth + 1);
        }
      }
    };

    traverse(query, 0);
    return complexity;
  }

  /**
   * Get field definition from schema
   */
  private getFieldDefinition(schema: any, node: any): any {
    // This is a simplified version - actual implementation would
    // depend on your GraphQL schema structure
    return null;
  }

  /**
   * Create GraphQL validation rule
   */
  createValidationRule(schema: any) {
    return {
      validate: (query: any) => {
        const complexity = this.calculateComplexity(query, schema);

        if (complexity > this.MAX_COMPLEXITY) {
          throw new Error(
            `Query complexity (${complexity}) exceeds maximum allowed (${this.MAX_COMPLEXITY})`
          );
        }

        return true;
      },
    };
  }
}

// Export singleton instances
export const queryComplexityAnalyzer = new QueryComplexityAnalyzer();
export const graphqlComplexityLimiter = new GraphQLComplexityLimiter();
