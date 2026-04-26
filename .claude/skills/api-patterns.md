# Express API Patterns

> RideFlow platform patterns for building robust Express.js APIs with TypeScript.

## Middleware Chain Architecture

### Standard Middleware Order

```typescript
// src/app.ts
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { correlationId } from './middleware/correlationId';
import { rateLimiter } from './middleware/rateLimiter';
import { authenticate } from './middleware/authenticate';
import { errorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFoundHandler';

const app = express();

// 1. Security headers
app.use(helmet());

// 2. CORS
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') ?? [],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-ID'],
}));

// 3. Correlation ID (before logging)
app.use(correlationId);

// 4. Request logging
app.use(pinoHttp({ logger }));

// 5. Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// 6. Rate limiting
app.use('/api/', rateLimiter);

// 7. Health check (before auth)
app.get('/health', healthCheckHandler);

// 8. API routes (auth applied per-route)
app.use('/api/v1', apiRouter);

// 9. 404 handler
app.use(notFoundHandler);

// 10. Global error handler (MUST be last)
app.use(errorHandler);
```

### Correlation ID Middleware

```typescript
// src/middleware/correlationId.ts
import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';

export function correlationId(req: Request, res: Response, next: NextFunction): void {
  const id = (req.headers['x-correlation-id'] as string) ?? randomUUID();
  req.correlationId = id;
  res.setHeader('X-Correlation-ID', id);
  next();
}
```

## Error Handling

### Custom Error Class

```typescript
// src/errors/AppError.ts
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly code: string;

  constructor(
    message: string,
    statusCode: number,
    code?: string,
    isOperational = true,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.code = code ?? `ERR_${statusCode}`;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  public readonly errors: Array<{ field: string; message: string }>;

  constructor(errors: Array<{ field: string; message: string }>) {
    super('Validation failed', 400, 'VALIDATION_ERROR');
    this.errors = errors;
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super(
      id ? `${resource} with ID ${id} not found` : `${resource} not found`,
      404,
      'NOT_FOUND',
    );
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 403, 'FORBIDDEN');
  }
}
```

### Global Error Handler

```typescript
// src/middleware/errorHandler.ts
import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { AppError } from '../errors/AppError';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const correlationId = req.correlationId;

  // Zod validation errors
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      data: null,
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
      correlationId,
    });
    return;
  }

  // Prisma errors
  if (err instanceof PrismaClientKnownRequestError) {
    const prismaError = handlePrismaError(err);
    res.status(prismaError.statusCode).json({
      success: false,
      data: null,
      error: prismaError.message,
      correlationId,
    });
    return;
  }

  // Application errors
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      data: null,
      error: err.message,
      code: err.code,
      correlationId,
    });
    return;
  }

  // Unknown errors - log full details, return generic message
  req.log.error({ err, correlationId }, 'Unhandled error');

  res.status(500).json({
    success: false,
    data: null,
    error: 'Internal server error',
    correlationId,
  });
}

function handlePrismaError(error: PrismaClientKnownRequestError): {
  statusCode: number;
  message: string;
} {
  switch (error.code) {
    case 'P2002':
      return { statusCode: 409, message: 'A record with this value already exists' };
    case 'P2025':
      return { statusCode: 404, message: 'Record not found' };
    case 'P2003':
      return { statusCode: 400, message: 'Related record not found' };
    default:
      return { statusCode: 500, message: 'Database error' };
  }
}
```

## Pagination

### Pagination Helper

```typescript
// src/utils/pagination.ts
import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.string().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationParams = z.infer<typeof paginationSchema>;

export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  error: null;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  params: PaginationParams,
): PaginatedResponse<T> {
  const totalPages = Math.ceil(total / params.limit);
  return {
    success: true,
    data: items,
    error: null,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages,
      hasNext: params.page < totalPages,
      hasPrev: params.page > 1,
    },
  };
}

export function buildPrismaArgs(params: PaginationParams) {
  return {
    skip: (params.page - 1) * params.limit,
    take: params.limit,
    orderBy: { [params.sortBy]: params.sortOrder },
  };
}
```

## API Versioning

### URL-Based Versioning

```typescript
// src/routes/index.ts
import { Router } from 'express';
import { v1Router } from './v1';
import { v2Router } from './v2';

const apiRouter = Router();

apiRouter.use('/v1', v1Router);
apiRouter.use('/v2', v2Router);

// Version negotiation via Accept header (optional)
apiRouter.use('/', (req, res, next) => {
  const version = req.headers['accept-version'] ?? 'v1';
  if (version === 'v2') {
    v2Router(req, res, next);
  } else {
    v1Router(req, res, next);
  }
});
```

## Zod Validation Middleware

```typescript
// src/middleware/validate.ts
import { Request, Response, NextFunction } from 'express';
import { AnyZodObject, ZodError } from 'zod';

export function validate(schema: AnyZodObject) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const validated = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });

      req.body = validated.body ?? req.body;
      req.query = validated.query ?? req.query;
      req.params = validated.params ?? req.params;

      next();
    } catch (error) {
      next(error); // Caught by errorHandler
    }
  };
}
```

## Response Envelope

All API responses use a consistent envelope:

```typescript
// Success response
{
  "success": true,
  "data": { /* payload */ },
  "error": null,
  "meta": { /* pagination, optional */ }
}

// Error response
{
  "success": false,
  "data": null,
  "error": "Human-readable error message",
  "code": "MACHINE_READABLE_CODE",
  "correlationId": "uuid"
}
```

## OpenAPI/Swagger Integration

```typescript
// src/docs/swagger.ts
import swaggerJsdoc from 'swagger-jsdoc';

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'RideFlow API',
      version: '1.0.0',
      description: 'RideFlow ride-hailing platform API',
    },
    servers: [
      { url: '/api/v1', description: 'Version 1' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            data: { type: 'null' },
            error: { type: 'string' },
            code: { type: 'string' },
          },
        },
        PaginationMeta: {
          type: 'object',
          properties: {
            page: { type: 'integer' },
            limit: { type: 'integer' },
            total: { type: 'integer' },
            totalPages: { type: 'integer' },
            hasNext: { type: 'boolean' },
            hasPrev: { type: 'boolean' },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/routes/**/*.ts'],
});
```

## Health Check Endpoint

```typescript
// src/routes/health.ts
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

export function createHealthRouter(deps: {
  prisma: PrismaClient;
  redis: Redis;
}): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    const checks: Record<string, 'ok' | 'error'> = {};

    try {
      await deps.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
    }

    try {
      await deps.redis.ping();
      checks.redis = 'ok';
    } catch {
      checks.redis = 'error';
    }

    const isHealthy = Object.values(checks).every((s) => s === 'ok');

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version ?? 'unknown',
      checks,
    });
  });

  return router;
}
```
