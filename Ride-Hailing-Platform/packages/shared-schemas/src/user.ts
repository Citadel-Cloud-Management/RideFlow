import { z } from 'zod';
import { emailSchema, phoneSchema, locationSchema, addressSchema } from './common.js';

// ===========================================
// USER SCHEMAS
// ===========================================

/**
 * Update profile schema
 */
export const updateProfileSchema = z.object({
  firstName: z.string().min(1).max(50).optional(),
  lastName: z.string().min(1).max(50).optional(),
  phone: phoneSchema.optional(),
  avatar: z.string().url('Invalid avatar URL').optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
});

/**
 * Saved place schema
 */
export const savedPlaceSchema = z.object({
  name: z.string().min(1, 'Place name is required').max(100),
  address: addressSchema,
  location: locationSchema,
  type: z.enum(['home', 'work', 'favorite']).default('favorite'),
  icon: z.string().optional(),
});

/**
 * Add saved place schema
 */
export const addSavedPlaceSchema = savedPlaceSchema;

/**
 * Update saved place schema
 */
export const updateSavedPlaceSchema = savedPlaceSchema.partial();

/**
 * Notification preferences schema
 */
export const notificationPreferencesSchema = z.object({
  pushEnabled: z.boolean().default(true),
  emailEnabled: z.boolean().default(true),
  smsEnabled: z.boolean().default(true),
  promotions: z.boolean().default(true),
  rideUpdates: z.boolean().default(true),
  paymentAlerts: z.boolean().default(true),
  driverArrival: z.boolean().default(true),
});

/**
 * Emergency contact schema
 */
export const emergencyContactSchema = z.object({
  name: z.string().min(1).max(100),
  phone: phoneSchema,
  relationship: z.string().max(50).optional(),
});

/**
 * Update settings schema
 */
export const updateSettingsSchema = z.object({
  language: z.enum(['en', 'yo', 'ha', 'ig']).optional(),
  currency: z.enum(['NGN', 'USD']).optional(),
  notifications: notificationPreferencesSchema.partial().optional(),
  emergencyContacts: z.array(emergencyContactSchema).max(5).optional(),
});

// ===========================================
// TYPE EXPORTS
// ===========================================
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type SavedPlace = z.infer<typeof savedPlaceSchema>;
export type AddSavedPlaceInput = z.infer<typeof addSavedPlaceSchema>;
export type UpdateSavedPlaceInput = z.infer<typeof updateSavedPlaceSchema>;
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
export type EmergencyContact = z.infer<typeof emergencyContactSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
