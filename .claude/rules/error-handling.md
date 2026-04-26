# Structured Error Handling

## AppError Base Class

All application errors extend a common base:

```typescript
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly message: string,
    public readonly statusCode: number,
    public readonly details?: unknown,
    public readonly isOperational: boolean = true
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super(`${resource.toUpperCase()}_NOT_FOUND`, `${resource} with id ${id} not found`, 404);
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown) {
    super('VALIDATION_FAILED', 'Request validation failed', 400, details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super('CONFLICT', message, 409);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHORIZED', message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super('FORBIDDEN', message, 403);
  }
}

export class InternalError extends AppError {
  constructor(message: string, details?: unknown) {
    super('INTERNAL_ERROR', message, 500, details, false);
  }
}
```

## Express Error Middleware

Single error handler at the end of the middleware chain:

```typescript
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    req.log.error({ err, code: err.code }, err.message);
    return res.status(err.statusCode).json({
      success: false,
      data: null,
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // Unexpected errors — log full stack, return generic message
  req.log.error({ err }, 'Unhandled error');
  Sentry.captureException(err);
  return res.status(500).json({
    success: false,
    data: null,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
});
```

- Never leak stack traces or internal details to clients
- Log full error context (requestId, userId, route, body) for debugging
- Report non-operational errors to Sentry

## Zod Validation Errors

Transform Zod errors into the API error format:

```typescript
function handleZodError(error: ZodError): AppError {
  const details = error.errors.map((e) => ({
    field: e.path.join('.'),
    message: e.message,
  }));
  return new ValidationError(details);
}
```

## Prisma Error Handling

Map Prisma errors to domain errors in repositories:

```typescript
try {
  return await prisma.ride.create({ data });
} catch (error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw new ConflictError('Duplicate entry');
    if (error.code === 'P2025') throw new NotFoundError('Ride', data.id);
  }
  throw new InternalError('Database operation failed', { cause: error });
}
```

## Kafka Consumer Errors

```typescript
async function handleMessage(message: KafkaMessage): Promise<void> {
  try {
    const event = parseEvent(message);
    await processEvent(event);
  } catch (error) {
    if (isRetryable(error)) {
      throw error; // KafkaJS will retry based on consumer config
    }
    // Non-retryable: send to dead letter queue
    await deadLetterProducer.send({ topic: `${topic}.dlq`, messages: [message] });
    logger.error({ error, topic, offset: message.offset }, 'Sent to DLQ');
  }
}
```

## Retry with Exponential Backoff

```typescript
async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxRetries: number; baseDelayMs: number; maxDelayMs: number }
): Promise<T> {
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === options.maxRetries || !isRetryable(error)) throw error;
      const delay = Math.min(options.baseDelayMs * 2 ** attempt, options.maxDelayMs);
      const jitter = delay * (0.5 + Math.random() * 0.5);
      await new Promise((resolve) => setTimeout(resolve, jitter));
    }
  }
  throw new Error('Unreachable');
}
```

- Retry on: network timeouts, 429, 502, 503, 504
- Never retry on: 400, 401, 403, 404, 409
- Max 3 retries with exponential backoff + jitter
- Dead letter queue for messages that exhaust retries
