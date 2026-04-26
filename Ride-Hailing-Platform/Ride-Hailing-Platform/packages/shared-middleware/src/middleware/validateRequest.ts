import type { Request, Response, NextFunction } from 'express';
import { z, ZodError, ZodSchema } from 'zod';
import { AppError, errorCodes } from '../errors/AppError.js';

export interface ValidationSchema {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
  headers?: ZodSchema;
}

/**
 * Request validation middleware using Zod schemas
 */
export function validateRequest(schema: ValidationSchema) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      // Validate each part of the request
      if (schema.body) {
        req.body = await schema.body.parseAsync(req.body);
      }
      if (schema.query) {
        req.query = await schema.query.parseAsync(req.query);
      }
      if (schema.params) {
        req.params = await schema.params.parseAsync(req.params);
      }
      if (schema.headers) {
        // Only validate specified headers, don't modify
        await schema.headers.parseAsync(req.headers);
      }

      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = formatZodError(error);
        const appError = new AppError(
          'Validation failed',
          400,
          errorCodes.VALIDATION_ERROR,
          {
            details,
            requestId: req.requestId,
          }
        );
        return next(appError);
      }
      next(error);
    }
  };
}

/**
 * Format Zod errors into a user-friendly structure
 */
function formatZodError(error: ZodError): Record<string, unknown> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const path = issue.path.length > 0 ? issue.path.join('.') : '_root';

    if (!fieldErrors[path]) {
      fieldErrors[path] = [];
    }

    fieldErrors[path].push(formatIssueMessage(issue));
  }

  return {
    fields: fieldErrors,
    count: error.issues.length,
  };
}

/**
 * Format individual Zod issue message
 */
function formatIssueMessage(issue: z.ZodIssue): string {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.received === 'undefined') {
        return 'This field is required';
      }
      return `Expected ${issue.expected}, received ${issue.received}`;

    case 'too_small':
      if (issue.type === 'string') {
        return issue.minimum === 1
          ? 'This field cannot be empty'
          : `Must be at least ${issue.minimum} characters`;
      }
      if (issue.type === 'number') {
        return `Must be at least ${issue.minimum}`;
      }
      if (issue.type === 'array') {
        return `Must have at least ${issue.minimum} items`;
      }
      return issue.message;

    case 'too_big':
      if (issue.type === 'string') {
        return `Must be at most ${issue.maximum} characters`;
      }
      if (issue.type === 'number') {
        return `Must be at most ${issue.maximum}`;
      }
      if (issue.type === 'array') {
        return `Must have at most ${issue.maximum} items`;
      }
      return issue.message;

    case 'invalid_string':
      if (issue.validation === 'email') {
        return 'Invalid email address';
      }
      if (issue.validation === 'url') {
        return 'Invalid URL';
      }
      if (issue.validation === 'uuid') {
        return 'Invalid UUID';
      }
      return issue.message;

    case 'invalid_enum_value':
      return `Must be one of: ${issue.options.join(', ')}`;

    default:
      return issue.message;
  }
}
