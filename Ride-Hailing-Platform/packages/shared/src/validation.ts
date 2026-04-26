import { z } from 'zod';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ValidationError } from './errors';

/**
 * Common validation schemas for RideFlow
 */
export const CommonSchemas = {
  // UUID validation
  uuid: z.string().uuid('Invalid UUID format'),

  // Email validation
  email: z.string().email('Invalid email format').toLowerCase().trim(),

  // Phone number validation (international format)
  phone: z
    .string()
    .regex(/^\+?[1-9]\d{9,14}$/, 'Invalid phone number format'),

  // Password validation
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),

  // Coordinates
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),

  // Location object
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    address: z.string().optional(),
  }),

  // Pagination
  pagination: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  }),

  // Date range
  dateRange: z.object({
    from: z.coerce.date(),
    to: z.coerce.date(),
  }).refine(
    (data) => data.from <= data.to,
    { message: 'From date must be before or equal to to date' }
  ),

  // Rating
  rating: z.number().int().min(1).max(5),

  // Currency amount (in cents/smallest unit)
  amount: z.number().int().nonnegative(),

  // ISO currency code
  currency: z.string().length(3).toUpperCase(),
};

/**
 * Request validation middleware factory
 */
export function validateRequest<T extends z.ZodSchema>(config: {
  body?: T;
  query?: T;
  params?: T;
}): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (config.body) {
        req.body = await config.body.parseAsync(req.body);
      }
      if (config.query) {
        req.query = await config.query.parseAsync(req.query);
      }
      if (config.params) {
        req.params = await config.params.parseAsync(req.params);
      }
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        const details = error.errors.reduce(
          (acc, err) => ({
            ...acc,
            [err.path.join('.')]: err.message,
          }),
          {}
        );
        next(new ValidationError('Validation failed', details));
      } else {
        next(error);
      }
    }
  };
}

/**
 * Validate data against a schema
 */
export async function validate<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): Promise<T> {
  try {
    return await schema.parseAsync(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const details = error.errors.reduce(
        (acc, err) => ({
          ...acc,
          [err.path.join('.')]: err.message,
        }),
        {}
      );
      throw new ValidationError('Validation failed', details);
    }
    throw error;
  }
}

/**
 * Safe parse that returns result object instead of throwing
 */
export function safeParse<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { success: true; data: T } | { success: false; errors: Record<string, string> } {
  const result = schema.safeParse(data);

  if (result.success) {
    return { success: true, data: result.data };
  }

  const errors = result.error.errors.reduce(
    (acc, err) => ({
      ...acc,
      [err.path.join('.')]: err.message,
    }),
    {} as Record<string, string>
  );

  return { success: false, errors };
}

export { z };
