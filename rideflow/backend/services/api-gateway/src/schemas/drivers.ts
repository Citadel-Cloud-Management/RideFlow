import { z } from 'zod';
import {
  uuidSchema,
  coordinatesSchema,
  headingSchema,
  speedSchema,
  paginationQuerySchema,
  datetimeSchema,
  phoneSchema,
  emailSchema,
  nameSchema,
  ratingSchema,
  urlSchema,
} from './common';

// ===========================================
// ENUMS
// ===========================================

export const driverStatusEnum = z.enum([
  'online',
  'offline',
  'busy',
  'on_trip',
]);

export const driverVehicleTypeEnum = z.enum([
  'sedan',
  'suv',
  'van',
  'luxury',
  'motorcycle',
  'auto_rickshaw',
]);

export const documentTypeEnum = z.enum([
  'driving_license',
  'vehicle_registration',
  'insurance',
  'background_check',
  'profile_photo',
  'vehicle_photo',
]);

// ===========================================
// DRIVER LOCATION SCHEMAS
// ===========================================

/**
 * Driver location update schema
 */
export const updateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  heading: headingSchema.optional(),
  speed: speedSchema.optional(),
  accuracy: z.number().min(0).max(1000).optional(),
  altitude: z.number().optional(),
  timestamp: z.number().int().positive().optional(),
});

/**
 * Batch location updates (for offline sync)
 */
export const batchLocationUpdateSchema = z.object({
  locations: z.array(updateLocationSchema).min(1).max(100),
});

// ===========================================
// DRIVER STATUS SCHEMAS
// ===========================================

/**
 * Update driver status schema
 */
export const updateStatusSchema = z.object({
  status: driverStatusEnum,
  reason: z.string().max(200).optional(),
});

/**
 * Update driver availability schema
 */
export const updateAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
  acceptingRides: z.boolean().optional(),
  vehicleTypes: z.array(driverVehicleTypeEnum).optional(),
  serviceAreas: z.array(z.string().max(100)).optional(),
});

// ===========================================
// DRIVER PROFILE SCHEMAS
// ===========================================

/**
 * Update driver profile schema
 */
export const updateDriverProfileSchema = z.object({
  firstName: nameSchema.optional(),
  lastName: nameSchema.optional(),
  phone: phoneSchema.optional(),
  email: emailSchema.optional(),
  avatar: urlSchema.optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  emergencyContact: z.object({
    name: nameSchema,
    phone: phoneSchema,
    relationship: z.string().max(50),
  }).optional(),
  bankDetails: z.object({
    accountName: z.string().max(100),
    accountNumber: z.string().max(50),
    bankName: z.string().max(100),
    routingNumber: z.string().max(20).optional(),
  }).optional(),
  preferredLanguages: z.array(z.string().length(2)).max(5).optional(),
});

// ===========================================
// VEHICLE SCHEMAS
// ===========================================

/**
 * Register vehicle schema
 */
export const registerVehicleSchema = z.object({
  make: z.string().min(1).max(50, 'Make must be less than 50 characters'),
  model: z.string().min(1).max(50, 'Model must be less than 50 characters'),
  year: z.number().int().min(1990).max(new Date().getFullYear() + 1),
  color: z.string().min(1).max(30),
  licensePlate: z.string().min(1).max(20),
  vehicleType: driverVehicleTypeEnum,
  capacity: z.number().int().min(1).max(20),
  registrationNumber: z.string().max(50).optional(),
  vinNumber: z.string().length(17).optional(),
  insuranceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  features: z.array(z.enum([
    'air_conditioning',
    'wifi',
    'usb_charger',
    'child_seat',
    'wheelchair_accessible',
    'pet_friendly',
    'luggage_rack',
  ])).optional(),
});

/**
 * Update vehicle schema
 */
export const updateVehicleSchema = registerVehicleSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field must be provided for update' }
);

// ===========================================
// DOCUMENT SCHEMAS
// ===========================================

/**
 * Upload document schema
 */
export const uploadDocumentSchema = z.object({
  documentType: documentTypeEnum,
  documentNumber: z.string().max(50).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  issuingAuthority: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
});

// ===========================================
// DRIVER RIDE SCHEMAS
// ===========================================

/**
 * Accept ride request schema
 */
export const acceptRideSchema = z.object({
  rideId: uuidSchema,
  estimatedArrival: z.number().int().min(1).max(60), // minutes
});

/**
 * Start ride schema
 */
export const startRideSchema = z.object({
  rideId: uuidSchema,
  otp: z.string().length(4).regex(/^\d+$/).optional(), // OTP verification
  startLocation: coordinatesSchema.optional(),
});

/**
 * Complete ride schema
 */
export const completeRideSchema = z.object({
  rideId: uuidSchema,
  endLocation: coordinatesSchema.optional(),
  tollCharges: z.number().min(0).optional(),
  waitingCharges: z.number().min(0).optional(),
  extras: z.array(z.object({
    description: z.string().max(100),
    amount: z.number().min(0),
  })).max(5).optional(),
});

/**
 * Cancel ride schema (driver)
 */
export const driverCancelRideSchema = z.object({
  rideId: uuidSchema,
  reason: z.enum([
    'passenger_not_at_pickup',
    'passenger_cancelled',
    'vehicle_breakdown',
    'emergency',
    'unsafe_situation',
    'wrong_address',
    'other',
  ]),
  additionalInfo: z.string().max(500).optional(),
});

// ===========================================
// EARNINGS SCHEMAS
// ===========================================

/**
 * Earnings query schema
 */
export const earningsQuerySchema = z.object({
  startDate: datetimeSchema,
  endDate: datetimeSchema,
  groupBy: z.enum(['day', 'week', 'month']).optional().default('day'),
});

/**
 * Withdrawal request schema
 */
export const withdrawalRequestSchema = z.object({
  amount: z.number().positive().max(100000),
  paymentMethod: z.enum(['bank_transfer', 'instant_pay', 'paypal']),
  notes: z.string().max(200).optional(),
});

// ===========================================
// DRIVER QUERY SCHEMAS
// ===========================================

/**
 * Search drivers query (admin)
 */
export const searchDriversQuerySchema = paginationQuerySchema.extend({
  query: z.string().max(200).optional(),
  status: driverStatusEnum.optional(),
  vehicleType: driverVehicleTypeEnum.optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  verified: z.coerce.boolean().optional(),
  city: z.string().max(100).optional(),
  sortBy: z.enum(['createdAt', 'rating', 'totalRides', 'lastActive']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

/**
 * Driver ride history query
 */
export const driverRideHistoryQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['completed', 'cancelled', 'all']).optional().default('all'),
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
});

/**
 * Nearby drivers query
 */
export const nearbyDriversQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(100).max(50000).optional().default(5000), // meters
  vehicleType: driverVehicleTypeEnum.optional(),
  limit: z.coerce.number().min(1).max(50).optional().default(10),
});

// ===========================================
// DRIVER PARAMS SCHEMAS
// ===========================================

/**
 * Driver ID parameter
 */
export const driverIdParamSchema = z.object({
  driverId: uuidSchema,
});

/**
 * Vehicle ID parameter
 */
export const vehicleIdParamSchema = z.object({
  vehicleId: uuidSchema,
});

/**
 * Document ID parameter
 */
export const documentIdParamSchema = z.object({
  documentId: uuidSchema,
});

// ===========================================
// TYPE EXPORTS
// ===========================================

export type DriverStatus = z.infer<typeof driverStatusEnum>;
export type DriverVehicleType = z.infer<typeof driverVehicleTypeEnum>;
export type UpdateLocationRequest = z.infer<typeof updateLocationSchema>;
export type UpdateDriverStatusRequest = z.infer<typeof updateStatusSchema>;
export type UpdateDriverProfileRequest = z.infer<typeof updateDriverProfileSchema>;
export type RegisterVehicleRequest = z.infer<typeof registerVehicleSchema>;
export type AcceptRideRequest = z.infer<typeof acceptRideSchema>;
export type CompleteRideRequest = z.infer<typeof completeRideSchema>;
export type EarningsQuery = z.infer<typeof earningsQuerySchema>;
