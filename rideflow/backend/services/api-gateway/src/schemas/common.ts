import { z } from 'zod';

// ===========================================
// PRIMITIVE VALIDATORS
// ===========================================

/**
 * UUID v4 validation
 * Used for: user IDs, ride IDs, driver IDs, payment IDs, etc.
 */
export const uuidSchema = z
  .string()
  .uuid('Invalid UUID format')
  .describe('A valid UUID v4 string');

/**
 * MongoDB ObjectId validation (24 hex characters)
 */
export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format')
  .describe('A valid MongoDB ObjectId');

/**
 * Generic ID that accepts either UUID or ObjectId
 */
export const idSchema = z.union([uuidSchema, objectIdSchema]).describe('A valid ID (UUID or ObjectId)');

// ===========================================
// STRING VALIDATORS
// ===========================================

/**
 * Email validation with reasonable length limits
 */
export const emailSchema = z
  .string()
  .email('Invalid email format')
  .min(5, 'Email must be at least 5 characters')
  .max(254, 'Email must be less than 254 characters')
  .toLowerCase()
  .describe('A valid email address');

/**
 * Phone number validation (E.164 format)
 * Supports international format: +[country code][number]
 */
export const phoneSchema = z
  .string()
  .min(10, 'Phone number must be at least 10 digits')
  .max(20, 'Phone number must be less than 20 characters')
  .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format (use E.164 format)')
  .describe('A valid phone number in E.164 format');

/**
 * Password validation with security requirements
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be less than 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character')
  .describe('A secure password');

/**
 * Name validation (for first name, last name, etc.)
 */
export const nameSchema = z
  .string()
  .min(1, 'Name is required')
  .max(100, 'Name must be less than 100 characters')
  .regex(/^[a-zA-Z\s'-]+$/, 'Name can only contain letters, spaces, hyphens, and apostrophes')
  .trim()
  .describe('A valid name');

/**
 * URL validation
 */
export const urlSchema = z
  .string()
  .url('Invalid URL format')
  .max(2048, 'URL must be less than 2048 characters')
  .describe('A valid URL');

/**
 * Safe string that prevents common injection patterns
 */
export const safeStringSchema = z
  .string()
  .max(1000, 'String is too long')
  .refine(
    (val) => !/<script|javascript:|on\w+=/i.test(val),
    'String contains potentially dangerous content'
  )
  .describe('A safe string without script injection patterns');

// ===========================================
// NUMERIC VALIDATORS
// ===========================================

/**
 * Positive integer validation
 */
export const positiveIntSchema = z
  .number()
  .int('Must be an integer')
  .positive('Must be a positive number')
  .describe('A positive integer');

/**
 * Non-negative integer validation (includes 0)
 */
export const nonNegativeIntSchema = z
  .number()
  .int('Must be an integer')
  .nonnegative('Must be non-negative')
  .describe('A non-negative integer');

/**
 * Pagination page number
 */
export const pageSchema = z
  .number()
  .int()
  .min(1, 'Page must be at least 1')
  .default(1)
  .describe('Page number for pagination');

/**
 * Pagination limit/page size
 */
export const limitSchema = z
  .number()
  .int()
  .min(1, 'Limit must be at least 1')
  .max(100, 'Limit must be at most 100')
  .default(20)
  .describe('Number of items per page');

/**
 * Amount validation for monetary values
 * Supports up to 2 decimal places
 */
export const amountSchema = z
  .number()
  .positive('Amount must be positive')
  .max(1000000, 'Amount exceeds maximum limit')
  .multipleOf(0.01, 'Amount must have at most 2 decimal places')
  .describe('A monetary amount');

/**
 * Rating validation (1-5 stars)
 */
export const ratingSchema = z
  .number()
  .min(1, 'Rating must be at least 1')
  .max(5, 'Rating must be at most 5')
  .multipleOf(0.5, 'Rating must be in 0.5 increments')
  .describe('A rating from 1 to 5');

// ===========================================
// GEOGRAPHIC VALIDATORS
// ===========================================

/**
 * Latitude validation (-90 to 90)
 */
export const latitudeSchema = z
  .number()
  .min(-90, 'Latitude must be between -90 and 90')
  .max(90, 'Latitude must be between -90 and 90')
  .describe('A valid latitude coordinate');

/**
 * Longitude validation (-180 to 180)
 */
export const longitudeSchema = z
  .number()
  .min(-180, 'Longitude must be between -180 and 180')
  .max(180, 'Longitude must be between -180 and 180')
  .describe('A valid longitude coordinate');

/**
 * Coordinate pair validation
 */
export const coordinatesSchema = z
  .object({
    latitude: latitudeSchema,
    longitude: longitudeSchema,
  })
  .describe('A geographic coordinate pair');

/**
 * Location with optional address information
 */
export const locationSchema = coordinatesSchema
  .extend({
    address: z
      .string()
      .max(500, 'Address must be less than 500 characters')
      .optional(),
    placeId: z
      .string()
      .max(100, 'Place ID must be less than 100 characters')
      .optional(),
    name: z
      .string()
      .max(200, 'Location name must be less than 200 characters')
      .optional(),
    city: z
      .string()
      .max(100, 'City name must be less than 100 characters')
      .optional(),
    country: z
      .string()
      .max(100, 'Country name must be less than 100 characters')
      .optional(),
  })
  .describe('A location with coordinates and optional address details');

/**
 * Heading/bearing validation (0-360 degrees)
 */
export const headingSchema = z
  .number()
  .min(0, 'Heading must be between 0 and 360')
  .max(360, 'Heading must be between 0 and 360')
  .describe('A compass heading in degrees');

/**
 * Speed validation (km/h)
 */
export const speedSchema = z
  .number()
  .min(0, 'Speed cannot be negative')
  .max(500, 'Speed exceeds maximum (500 km/h)')
  .describe('Speed in km/h');

/**
 * Distance validation (in meters)
 */
export const distanceSchema = z
  .number()
  .nonnegative('Distance cannot be negative')
  .max(100000000, 'Distance exceeds maximum')
  .describe('Distance in meters');

// ===========================================
// DATE/TIME VALIDATORS
// ===========================================

/**
 * ISO 8601 datetime string validation
 */
export const datetimeSchema = z
  .string()
  .datetime({ message: 'Invalid datetime format (use ISO 8601)' })
  .describe('An ISO 8601 datetime string');

/**
 * Future datetime validation (for scheduling)
 */
export const futureDatetimeSchema = z
  .string()
  .datetime({ message: 'Invalid datetime format (use ISO 8601)' })
  .refine(
    (val) => new Date(val) > new Date(),
    'Datetime must be in the future'
  )
  .describe('A future ISO 8601 datetime');

/**
 * Date string validation (YYYY-MM-DD)
 */
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (use YYYY-MM-DD)')
  .refine(
    (val) => !isNaN(Date.parse(val)),
    'Invalid date'
  )
  .describe('A date in YYYY-MM-DD format');

// ===========================================
// CURRENCY VALIDATORS
// ===========================================

/**
 * ISO 4217 currency code validation
 */
export const currencyCodeSchema = z
  .string()
  .length(3, 'Currency code must be 3 characters')
  .regex(/^[A-Z]{3}$/, 'Invalid currency code format')
  .describe('An ISO 4217 currency code');

/**
 * Money object with amount and currency
 */
export const moneySchema = z
  .object({
    amount: amountSchema,
    currency: currencyCodeSchema.default('USD'),
  })
  .describe('A monetary value with currency');

// ===========================================
// COMMON QUERY SCHEMAS
// ===========================================

/**
 * Standard pagination query parameters
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Sort order
 */
export const sortOrderSchema = z.enum(['asc', 'desc']).default('desc');

/**
 * Date range filter
 */
export const dateRangeSchema = z.object({
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
}).refine(
  (data) => {
    if (data.startDate && data.endDate) {
      return new Date(data.startDate) <= new Date(data.endDate);
    }
    return true;
  },
  { message: 'Start date must be before or equal to end date' }
);

// ===========================================
// COMMON PARAMS SCHEMAS
// ===========================================

/**
 * Standard ID parameter
 */
export const idParamSchema = z.object({
  id: idSchema,
});

/**
 * UUID parameter
 */
export const uuidParamSchema = z.object({
  id: uuidSchema,
});

// ===========================================
// TYPE EXPORTS
// ===========================================

export type Coordinates = z.infer<typeof coordinatesSchema>;
export type Location = z.infer<typeof locationSchema>;
export type Money = z.infer<typeof moneySchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type DateRange = z.infer<typeof dateRangeSchema>;
