import { z } from 'zod';
import {
  emailSchema,
  phoneSchema,
  nameSchema,
  urlSchema,
  paginationQuerySchema,
  datetimeSchema,
  coordinatesSchema,
  uuidSchema,
} from './common';

// ===========================================
// USER PROFILE SCHEMAS
// ===========================================

/**
 * Update user profile schema
 */
export const updateProfileSchema = z.object({
  firstName: nameSchema.optional(),
  lastName: nameSchema.optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  avatar: urlSchema.optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format').optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  language: z.string().length(2, 'Language code must be 2 characters').optional(),
  timezone: z.string().max(50).optional(),
  bio: z.string().max(500, 'Bio must be less than 500 characters').optional(),
});

/**
 * User preferences schema
 */
export const updatePreferencesSchema = z.object({
  notifications: z.object({
    pushEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    smsEnabled: z.boolean().optional(),
    rideUpdates: z.boolean().optional(),
    promotions: z.boolean().optional(),
    newsletter: z.boolean().optional(),
  }).optional(),
  ride: z.object({
    defaultVehicleType: z.enum(['economy', 'comfort', 'premium', 'xl', 'luxury']).optional(),
    defaultPaymentMethod: z.enum(['cash', 'card', 'wallet']).optional(),
    quietRide: z.boolean().optional(),
    musicPreference: z.enum(['no_music', 'soft', 'upbeat', 'no_preference']).optional(),
    temperaturePreference: z.enum(['cold', 'moderate', 'warm', 'no_preference']).optional(),
  }).optional(),
  privacy: z.object({
    shareRideStatus: z.boolean().optional(),
    showOnlineStatus: z.boolean().optional(),
    allowDataCollection: z.boolean().optional(),
  }).optional(),
  accessibility: z.object({
    highContrast: z.boolean().optional(),
    largeText: z.boolean().optional(),
    screenReader: z.boolean().optional(),
    reducedMotion: z.boolean().optional(),
  }).optional(),
});

// ===========================================
// SAVED PLACES SCHEMAS
// ===========================================

/**
 * Add saved place schema
 */
export const addSavedPlaceSchema = z.object({
  name: z.string().min(1).max(100, 'Name must be less than 100 characters'),
  type: z.enum(['home', 'work', 'favorite', 'other']),
  address: z.string().max(500, 'Address must be less than 500 characters'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  placeId: z.string().max(100).optional(),
  icon: z.string().max(50).optional(),
  notes: z.string().max(200).optional(),
});

/**
 * Update saved place schema
 */
export const updateSavedPlaceSchema = addSavedPlaceSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

// ===========================================
// EMERGENCY CONTACTS SCHEMAS
// ===========================================

/**
 * Add emergency contact schema
 */
export const addEmergencyContactSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  relationship: z.enum(['family', 'friend', 'spouse', 'other']),
  isPrimary: z.boolean().optional().default(false),
});

/**
 * Update emergency contact schema
 */
export const updateEmergencyContactSchema = addEmergencyContactSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

// ===========================================
// USER QUERY SCHEMAS
// ===========================================

/**
 * Search users query (admin)
 */
export const searchUsersQuerySchema = paginationQuerySchema.extend({
  query: z.string().max(200).optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  status: z.enum(['active', 'inactive', 'suspended', 'pending']).optional(),
  role: z.enum(['user', 'driver', 'admin']).optional(),
  createdAfter: datetimeSchema.optional(),
  createdBefore: datetimeSchema.optional(),
  sortBy: z.enum(['createdAt', 'email', 'firstName', 'lastActive']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

/**
 * User ride history query
 */
export const userRideHistoryQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['completed', 'cancelled', 'all']).optional().default('all'),
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
});

// ===========================================
// USER PARAMS SCHEMAS
// ===========================================

/**
 * User ID parameter
 */
export const userIdParamSchema = z.object({
  userId: uuidSchema,
});

/**
 * Saved place ID parameter
 */
export const savedPlaceIdParamSchema = z.object({
  placeId: uuidSchema,
});

/**
 * Emergency contact ID parameter
 */
export const emergencyContactIdParamSchema = z.object({
  contactId: uuidSchema,
});

// ===========================================
// ACCOUNT MANAGEMENT SCHEMAS
// ===========================================

/**
 * Delete account request
 */
export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Password is required'),
  reason: z.enum([
    'not_using',
    'privacy_concerns',
    'found_alternative',
    'too_expensive',
    'poor_service',
    'other',
  ]).optional(),
  feedback: z.string().max(1000).optional(),
  confirmDeletion: z.boolean().refine((val) => val === true, {
    message: 'You must confirm account deletion',
  }),
});

/**
 * Export data request
 */
export const exportDataSchema = z.object({
  dataTypes: z.array(z.enum([
    'profile',
    'rides',
    'payments',
    'preferences',
    'activity',
  ])).min(1, 'Select at least one data type'),
  format: z.enum(['json', 'csv']).optional().default('json'),
});

// ===========================================
// TYPE EXPORTS
// ===========================================

export type UpdateProfileRequest = z.infer<typeof updateProfileSchema>;
export type UpdatePreferencesRequest = z.infer<typeof updatePreferencesSchema>;
export type AddSavedPlaceRequest = z.infer<typeof addSavedPlaceSchema>;
export type AddEmergencyContactRequest = z.infer<typeof addEmergencyContactSchema>;
export type SearchUsersQuery = z.infer<typeof searchUsersQuerySchema>;
export type DeleteAccountRequest = z.infer<typeof deleteAccountSchema>;
