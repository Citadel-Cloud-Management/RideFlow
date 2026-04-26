/**
 * Pagination Optimization Middleware
 * Efficient pagination with cursor-based and offset-based strategies
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../observability/logger';

interface PaginationParams {
  page?: number;
  limit?: number;
  cursor?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    total?: number;
    page?: number;
    limit: number;
    pages?: number;
    hasNext: boolean;
    hasPrev: boolean;
    nextCursor?: string;
    prevCursor?: string;
  };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Parse pagination parameters from request
 */
export function parsePaginationParams(req: Request): PaginationParams {
  const {
    page = '1',
    limit = DEFAULT_LIMIT.toString(),
    cursor,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = req.query;

  return {
    page: Math.max(1, parseInt(page as string, 10)),
    limit: Math.min(MAX_LIMIT, Math.max(1, parseInt(limit as string, 10))),
    cursor: cursor as string | undefined,
    sortBy: sortBy as string,
    sortOrder: (sortOrder as string).toLowerCase() === 'asc' ? 'asc' : 'desc',
  };
}

/**
 * Offset-based pagination (traditional page/limit)
 */
export function offsetPagination<T>(
  data: T[],
  total: number,
  params: PaginationParams
): PaginatedResponse<T> {
  const { page = 1, limit = DEFAULT_LIMIT } = params;
  const pages = Math.ceil(total / limit);

  return {
    data,
    pagination: {
      total,
      page,
      limit,
      pages,
      hasNext: page < pages,
      hasPrev: page > 1,
    },
  };
}

/**
 * Cursor-based pagination (more efficient for large datasets)
 */
export function cursorPagination<T extends { id: string }>(
  data: T[],
  params: PaginationParams
): PaginatedResponse<T> {
  const { limit = DEFAULT_LIMIT } = params;

  // Check if there are more results
  const hasNext = data.length > limit;
  const hasPrev = !!params.cursor;

  // Remove extra item used for hasNext check
  const results = hasNext ? data.slice(0, limit) : data;

  // Generate cursors
  const nextCursor = hasNext ? encodeCursor(results[results.length - 1].id) : undefined;
  const prevCursor = results.length > 0 ? encodeCursor(results[0].id) : undefined;

  return {
    data: results,
    pagination: {
      limit,
      hasNext,
      hasPrev,
      nextCursor,
      prevCursor,
    },
  };
}

/**
 * Encode cursor
 */
export function encodeCursor(id: string): string {
  return Buffer.from(id).toString('base64');
}

/**
 * Decode cursor
 */
export function decodeCursor(cursor: string): string {
  return Buffer.from(cursor, 'base64').toString('utf-8');
}

/**
 * Pagination middleware
 */
export function paginationMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    // Attach pagination params to request
    req.pagination = parsePaginationParams(req);

    // Add helper method to response
    res.paginate = function <T>(
      data: T[],
      total?: number,
      useCursor = false
    ): Response {
      if (useCursor) {
        return this.json(cursorPagination(data as any, req.pagination));
      } else {
        if (total === undefined) {
          throw new Error('Total count required for offset pagination');
        }
        return this.json(offsetPagination(data, total, req.pagination));
      }
    };

    next();
  };
}

/**
 * Keyset pagination (most efficient for sequential access)
 */
export class KeysetPagination {
  /**
   * Generate WHERE clause for keyset pagination
   */
  static getWhereClause(
    cursor: string | undefined,
    sortBy: string,
    sortOrder: 'asc' | 'desc'
  ): any {
    if (!cursor) {
      return {};
    }

    const decodedCursor = decodeCursor(cursor);
    const [id, value] = decodedCursor.split(':');

    if (sortOrder === 'asc') {
      return {
        OR: [
          { [sortBy]: { gt: value } },
          { [sortBy]: value, id: { gt: id } },
        ],
      };
    } else {
      return {
        OR: [
          { [sortBy]: { lt: value } },
          { [sortBy]: value, id: { lt: id } },
        ],
      };
    }
  }

  /**
   * Generate cursor for keyset pagination
   */
  static generateCursor(item: any, sortBy: string): string {
    const value = item[sortBy];
    return encodeCursor(`${item.id}:${value}`);
  }
}

/**
 * Prisma pagination helper
 */
export class PrismaPagination {
  /**
   * Get offset pagination query
   */
  static getOffsetQuery(params: PaginationParams): {
    skip: number;
    take: number;
    orderBy: any;
  } {
    const { page = 1, limit = DEFAULT_LIMIT, sortBy = 'createdAt', sortOrder = 'desc' } = params;

    return {
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
    };
  }

  /**
   * Get cursor pagination query
   */
  static getCursorQuery(params: PaginationParams): {
    cursor?: { id: string };
    take: number;
    orderBy: any;
    skip?: number;
  } {
    const { cursor, limit = DEFAULT_LIMIT, sortBy = 'createdAt', sortOrder = 'desc' } = params;

    const query: any = {
      take: limit + 1, // Fetch one extra to check if there's a next page
      orderBy: { [sortBy]: sortOrder },
    };

    if (cursor) {
      query.cursor = { id: decodeCursor(cursor) };
      query.skip = 1; // Skip the cursor itself
    }

    return query;
  }
}

/**
 * Pagination performance monitor
 */
export function paginationMetrics() {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    const originalJson = res.json;

    res.json = function (body: any): Response {
      const duration = Date.now() - startTime;

      if (body && body.pagination) {
        logger.debug('Pagination metrics', {
          path: req.path,
          method: req.method,
          page: body.pagination.page,
          limit: body.pagination.limit,
          total: body.pagination.total,
          dataSize: body.data?.length,
          duration,
        });
      }

      return originalJson.call(this, body);
    };

    next();
  };
}

// Extend Express types
declare global {
  namespace Express {
    interface Request {
      pagination: PaginationParams;
    }
    interface Response {
      paginate<T>(data: T[], total?: number, useCursor?: boolean): Response;
    }
  }
}

export default paginationMiddleware;
