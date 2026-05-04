import { Prisma } from '@prisma/client';
import { logger } from './index';

// ===========================================
// TYPES
// ===========================================

export interface QueryFilter {
  readonly where?: Record<string, unknown>;
  readonly orderBy?: Record<string, 'asc' | 'desc'>;
  readonly limit?: number;
  readonly offset?: number;
  readonly select?: Record<string, boolean>;
  readonly includeSoftDeleted?: boolean;
}

export interface PaginatedResult<T> {
  readonly data: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly hasMore: boolean;
}

export interface RepositoryError {
  readonly code: string;
  readonly message: string;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;
}

// ===========================================
// ERROR HELPERS
// ===========================================

class NotFoundError extends Error {
  readonly statusCode = 404;
  readonly code: string;
  constructor(resource: string, id: string) {
    super(`${resource} with id ${id} not found`);
    this.name = 'NotFoundError';
    this.code = `${resource.toUpperCase()}_NOT_FOUND`;
  }
}

class ConflictError extends Error {
  readonly statusCode = 409;
  readonly code = 'CONFLICT';
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

class InternalError extends Error {
  readonly statusCode = 500;
  readonly code = 'INTERNAL_ERROR';
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'InternalError';
  }
}

export { NotFoundError, ConflictError, InternalError };

// ===========================================
// BASE REPOSITORY
// ===========================================

/**
 * Abstract base repository providing standardized CRUD operations with
 * Prisma error mapping, soft-delete support, and pagination.
 *
 * Concrete repositories extend this class, passing a Prisma model delegate
 * and a domain mapping function.
 *
 * @example
 * ```typescript
 * class UserRepository extends BaseRepository<User, CreateUserDto, UpdateUserDto> {
 *   constructor(prisma: PrismaClient) {
 *     super(prisma.user, 'User', mapPrismaUserToUser);
 *   }
 * }
 * ```
 */
export abstract class BaseRepository<T, CreateDto, UpdateDto> {
  protected readonly DEFAULT_LIMIT = 20;
  protected readonly MAX_LIMIT = 100;

  constructor(
    protected readonly model: any, // Prisma model delegate
    protected readonly resourceName: string,
    protected readonly mapToDomain: (record: any) => T
  ) {}

  /**
   * Find a single record by ID. Returns null if not found or soft-deleted.
   */
  async findById(id: string): Promise<T | null> {
    try {
      const record = await this.model.findUnique({
        where: { id },
      });

      if (!record || record.deleted_at) {
        return null;
      }

      return this.mapToDomain(record);
    } catch (error) {
      throw this.mapPrismaError(error, 'findById');
    }
  }

  /**
   * Find multiple records with filtering, pagination, and ordering.
   */
  async findMany(filter: QueryFilter = {}): Promise<PaginatedResult<T>> {
    const limit = Math.min(filter.limit ?? this.DEFAULT_LIMIT, this.MAX_LIMIT);
    const offset = filter.offset ?? 0;
    const page = Math.floor(offset / limit) + 1;

    const where = {
      ...filter.where,
      ...(filter.includeSoftDeleted ? {} : { deleted_at: null }),
    };

    try {
      const [records, total] = await Promise.all([
        this.model.findMany({
          where,
          orderBy: filter.orderBy ?? { created_at: 'desc' },
          take: limit,
          skip: offset,
          ...(filter.select ? { select: filter.select } : {}),
        }),
        this.model.count({ where }),
      ]);

      return {
        data: records.map((r: any) => this.mapToDomain(r)),
        total,
        page,
        limit,
        hasMore: offset + limit < total,
      };
    } catch (error) {
      throw this.mapPrismaError(error, 'findMany');
    }
  }

  /**
   * Create a new record.
   */
  async create(data: CreateDto): Promise<T> {
    try {
      const record = await this.model.create({ data });
      return this.mapToDomain(record);
    } catch (error) {
      throw this.mapPrismaError(error, 'create');
    }
  }

  /**
   * Update an existing record by ID.
   * @throws NotFoundError if record does not exist
   */
  async update(id: string, data: UpdateDto): Promise<T> {
    try {
      const record = await this.model.update({
        where: { id },
        data: { ...data as any, updated_at: new Date() },
      });
      return this.mapToDomain(record);
    } catch (error) {
      throw this.mapPrismaError(error, 'update');
    }
  }

  /**
   * Soft-delete a record by setting deleted_at timestamp.
   * @throws NotFoundError if record does not exist
   */
  async softDelete(id: string): Promise<void> {
    try {
      await this.model.update({
        where: { id },
        data: { deleted_at: new Date() },
      });
    } catch (error) {
      throw this.mapPrismaError(error, 'softDelete');
    }
  }

  /**
   * Count records matching an optional filter.
   */
  async count(where?: Record<string, unknown>): Promise<number> {
    try {
      return await this.model.count({
        where: { ...where, deleted_at: null },
      });
    } catch (error) {
      throw this.mapPrismaError(error, 'count');
    }
  }

  /**
   * Check if a record exists by ID.
   */
  async exists(id: string): Promise<boolean> {
    try {
      const count = await this.model.count({
        where: { id, deleted_at: null },
      });
      return count > 0;
    } catch (error) {
      throw this.mapPrismaError(error, 'exists');
    }
  }

  /**
   * Map Prisma client errors to domain-specific errors.
   */
  protected mapPrismaError(error: unknown, operation: string): Error {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      switch (error.code) {
        case 'P2002': {
          const fields = (error.meta?.target as string[])?.join(', ') ?? 'unknown';
          return new ConflictError(
            `${this.resourceName} with duplicate ${fields} already exists`
          );
        }
        case 'P2025':
          return new NotFoundError(this.resourceName, 'unknown');
        case 'P2003':
          return new ConflictError(
            `Cannot ${operation} ${this.resourceName}: referenced record not found`
          );
        default:
          return new InternalError(
            `Database error during ${operation} on ${this.resourceName}: ${error.code}`,
            error
          );
      }
    }

    if (error instanceof Prisma.PrismaClientValidationError) {
      return new InternalError(
        `Validation error during ${operation} on ${this.resourceName}`,
        error
      );
    }

    if (error instanceof NotFoundError || error instanceof ConflictError) {
      return error;
    }

    return new InternalError(
      `Unexpected error during ${operation} on ${this.resourceName}`,
      error
    );
  }
}
