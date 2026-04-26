import { z } from 'zod';
import { phoneSchema, locationSchema, vehicleTypeSchema } from './ride.js';

// ===========================================
// DRIVER SCHEMAS
// ===========================================

/**
 * Driver status
 */
export const driverStatusSchema = z.enum(['offline', 'online', 'busy']);
export type DriverStatus = z.infer<typeof driverStatusSchema>;

/**
 * Document types
 */
export const documentTypeSchema = z.enum([
  'drivers_license',
  'vehicle_registration',
  'insurance',
  'vehicle_inspection',
  'profile_photo',
  'vehicle_photo',
]);
export type DocumentType = z.infer<typeof documentTypeSchema>;

/**
 * Document status
 */
export const documentStatusSchema = z.enum([
  'pending',
  'under_review',
  'approved',
  'rejected',
  'expired',
]);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/**
 * Vehicle info schema
 */
export const vehicleSchema = z.object({
  make: z.string().min(1).max(50),
  model: z.string().min(1).max(50),
  year: z.number().int().min(2000).max(new Date().getFullYear() + 1),
  color: z.string().min(1).max(30),
  licensePlate: z.string().min(1).max(20),
  vehicleType: vehicleTypeSchema,
});

/**
 * Driver registration schema
 */
export const driverRegistrationSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email(),
  phone: phoneSchema,
  dateOfBirth: z.coerce.date(),
  address: z.string().min(1).max(500),
  city: z.string().min(1).max(100),
  vehicle: vehicleSchema,
});

/**
 * Update driver profile schema
 */
export const updateDriverProfileSchema = z.object({
  firstName: z.string().min(1).max(50).optional(),
  lastName: z.string().min(1).max(50).optional(),
  phone: phoneSchema.optional(),
  avatar: z.string().url().optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
});

/**
 * Update vehicle schema
 */
export const updateVehicleSchema = vehicleSchema.partial();

/**
 * Upload document schema
 */
export const uploadDocumentSchema = z.object({
  type: documentTypeSchema,
  fileUrl: z.string().url(),
  expiryDate: z.coerce.date().optional(),
});

/**
 * Set driver status schema
 */
export const setDriverStatusSchema = z.object({
  status: driverStatusSchema,
  location: locationSchema.optional(),
});

/**
 * Bank account schema
 */
export const bankAccountSchema = z.object({
  bankCode: z.string().min(1).max(10),
  accountNumber: z.string().length(10, 'Account number must be 10 digits'),
  accountName: z.string().min(1).max(100),
});

/**
 * Withdrawal request schema
 */
export const withdrawalRequestSchema = z.object({
  amount: z.number().positive().min(1000, 'Minimum withdrawal is ₦1,000'),
  bankAccountId: z.string().uuid().optional(),
});

/**
 * Driver earnings query schema
 */
export const earningsQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'custom']).default('week'),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

/**
 * Driver availability schema
 */
export const availabilitySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/),
  endTime: z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/),
  isAvailable: z.boolean().default(true),
});

// ===========================================
// TYPE EXPORTS
// ===========================================
export type Vehicle = z.infer<typeof vehicleSchema>;
export type DriverRegistrationInput = z.infer<typeof driverRegistrationSchema>;
export type UpdateDriverProfileInput = z.infer<typeof updateDriverProfileSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;
export type SetDriverStatusInput = z.infer<typeof setDriverStatusSchema>;
export type BankAccount = z.infer<typeof bankAccountSchema>;
export type WithdrawalRequestInput = z.infer<typeof withdrawalRequestSchema>;
export type EarningsQuery = z.infer<typeof earningsQuerySchema>;
export type Availability = z.infer<typeof availabilitySchema>;
