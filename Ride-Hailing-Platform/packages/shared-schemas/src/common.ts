import { z } from 'zod';

// ===========================================
// COMMON SCHEMAS
// ===========================================

/**
 * UUID schema
 */
export const uuidSchema = z.string().uuid('Invalid UUID format');

/**
 * Email schema with normalization
 */
export const emailSchema = z
  .string()
  .email('Invalid email address')
  .min(5, 'Email too short')
  .max(255, 'Email too long')
  .transform((email) => email.toLowerCase().trim());

/**
 * Phone number schema (Nigerian format)
 */
export const phoneSchema = z
  .string()
  .regex(
    /^\+?[0-9]{10,15}$/,
    'Invalid phone number. Use format: +234xxxxxxxxxx'
  );

/**
 * Password schema with strength requirements
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password too long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

/**
 * Simple password schema (for login - no strength check)
 */
export const simplePasswordSchema = z
  .string()
  .min(1, 'Password is required')
  .max(128, 'Password too long');

/**
 * Location schema (latitude/longitude)
 */
export const locationSchema = z.object({
  lat: z.number().min(-90).max(90, 'Latitude must be between -90 and 90'),
  lng: z.number().min(-180).max(180, 'Longitude must be between -180 and 180'),
});

/**
 * Address schema
 */
export const addressSchema = z
  .string()
  .min(1, 'Address is required')
  .max(500, 'Address too long');

/**
 * Pagination schema
 */
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

/**
 * Date range schema
 */
export const dateRangeSchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
}).refine(
  (data) => {
    if (data.startDate && data.endDate) {
      return data.startDate <= data.endDate;
    }
    return true;
  },
  { message: 'Start date must be before end date' }
);

/**
 * Currency amount schema (in smallest unit)
 */
export const amountSchema = z
  .number()
  .int('Amount must be in smallest currency unit')
  .positive('Amount must be positive');

/**
 * Rating schema (1-5 stars)
 */
export const ratingSchema = z
  .number()
  .min(1, 'Rating must be at least 1')
  .max(5, 'Rating cannot exceed 5');

/**
 * OTP schema
 */
export const otpSchema = z
  .string()
  .length(6, 'OTP must be 6 digits')
  .regex(/^[0-9]+$/, 'OTP must contain only numbers');

/**
 * Search query schema
 */
export const searchQuerySchema = z
  .string()
  .min(1)
  .max(100)
  .transform((q) => q.trim());

// ===========================================
// TYPE EXPORTS
// ===========================================
export type Location = z.infer<typeof locationSchema>;
export type Pagination = z.infer<typeof paginationSchema>;
export type DateRange = z.infer<typeof dateRangeSchema>;
