import { z } from 'zod';
import { locationSchema, addressSchema, ratingSchema, amountSchema } from './common.js';

// ===========================================
// RIDE SCHEMAS
// ===========================================

/**
 * Vehicle types
 */
export const vehicleTypeSchema = z.enum(['economy', 'comfort', 'premium', 'xl']);
export type VehicleType = z.infer<typeof vehicleTypeSchema>;

/**
 * Ride status
 */
export const rideStatusSchema = z.enum([
  'pending',
  'searching',
  'driver_assigned',
  'driver_arrived',
  'in_progress',
  'completed',
  'cancelled',
  'no_drivers',
]);
export type RideStatus = z.infer<typeof rideStatusSchema>;

/**
 * Payment methods
 */
export const paymentMethodSchema = z.enum(['card', 'cash', 'wallet']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/**
 * Get estimate request schema
 */
export const getEstimateSchema = z.object({
  pickup: locationSchema,
  dropoff: locationSchema,
  vehicleTypes: z.array(vehicleTypeSchema).optional(),
});

/**
 * Stop schema (for multi-stop rides)
 */
export const stopSchema = z.object({
  location: locationSchema,
  address: addressSchema,
  order: z.number().int().positive().optional(),
});

/**
 * Create ride request schema
 */
export const createRideSchema = z.object({
  pickup: locationSchema,
  dropoff: locationSchema,
  pickupAddress: addressSchema,
  dropoffAddress: addressSchema,
  vehicleType: vehicleTypeSchema,
  paymentMethod: paymentMethodSchema.default('cash'),
  paymentMethodId: z.string().uuid().optional(),
  scheduledAt: z.coerce.date().optional(),
  stops: z.array(stopSchema).max(3).optional(),
  promoCode: z.string().max(50).optional(),
  notes: z.string().max(500).optional(),
});

/**
 * Cancel ride schema
 */
export const cancelRideSchema = z.object({
  reason: z.string().max(500).optional(),
});

/**
 * Rate ride schema
 */
export const rateRideSchema = z.object({
  rating: ratingSchema,
  review: z.string().max(1000).optional(),
  tags: z.array(z.string()).max(5).optional(),
});

/**
 * Driver accept ride schema
 */
export const acceptRideSchema = z.object({
  rideId: z.string().uuid(),
});

/**
 * Driver decline ride schema
 */
export const declineRideSchema = z.object({
  rideId: z.string().uuid(),
  reason: z.string().max(500).optional(),
});

/**
 * Complete ride schema (driver)
 */
export const completeRideSchema = z.object({
  actualDistance: z.number().positive().optional(),
  actualDuration: z.number().int().positive().optional(),
  routePolyline: z.string().optional(),
});

/**
 * Update driver location schema
 */
export const updateLocationSchema = z.object({
  location: locationSchema,
  heading: z.number().min(0).max(360).optional(),
  speed: z.number().min(0).optional(),
});

/**
 * Tip schema
 */
export const tipSchema = z.object({
  amount: amountSchema,
});

/**
 * Ride history query schema
 */
export const rideHistoryQuerySchema = z.object({
  status: z.array(rideStatusSchema).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// ===========================================
// TYPE EXPORTS
// ===========================================
export type GetEstimateInput = z.infer<typeof getEstimateSchema>;
export type Stop = z.infer<typeof stopSchema>;
export type CreateRideInput = z.infer<typeof createRideSchema>;
export type CancelRideInput = z.infer<typeof cancelRideSchema>;
export type RateRideInput = z.infer<typeof rateRideSchema>;
export type AcceptRideInput = z.infer<typeof acceptRideSchema>;
export type DeclineRideInput = z.infer<typeof declineRideSchema>;
export type CompleteRideInput = z.infer<typeof completeRideSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type TipInput = z.infer<typeof tipSchema>;
export type RideHistoryQuery = z.infer<typeof rideHistoryQuerySchema>;
