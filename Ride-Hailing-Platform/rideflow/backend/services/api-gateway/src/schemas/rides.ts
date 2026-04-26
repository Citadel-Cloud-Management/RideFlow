import { z } from 'zod';
import {
  uuidSchema,
  locationSchema,
  coordinatesSchema,
  amountSchema,
  ratingSchema,
  paginationQuerySchema,
  futureDatetimeSchema,
  datetimeSchema,
  safeStringSchema,
} from './common';

// ===========================================
// ENUMS
// ===========================================

export const vehicleTypeEnum = z.enum([
  'economy',
  'comfort',
  'premium',
  'xl',
  'luxury',
  'pool',
  'bike',
  'auto',
]);

export const rideStatusEnum = z.enum([
  'pending',
  'searching',
  'accepted',
  'driver_arriving',
  'driver_arrived',
  'in_progress',
  'completed',
  'cancelled',
  'no_drivers',
]);

export const paymentMethodEnum = z.enum([
  'cash',
  'card',
  'wallet',
  'corporate',
]);

export const cancellationReasonEnum = z.enum([
  'driver_not_coming',
  'driver_asked_to_cancel',
  'changed_mind',
  'found_alternative',
  'pickup_location_wrong',
  'wait_time_too_long',
  'safety_concern',
  'other',
]);

// ===========================================
// RIDE REQUEST SCHEMAS
// ===========================================

/**
 * Create ride request schema
 */
export const createRideSchema = z.object({
  pickup: locationSchema,
  dropoff: locationSchema,
  vehicleType: vehicleTypeEnum.optional().default('economy'),
  paymentMethod: paymentMethodEnum.optional().default('cash'),
  scheduledTime: futureDatetimeSchema.optional(),
  notes: z.string().max(500, 'Notes must be less than 500 characters').optional(),
  promoCode: z.string().max(50, 'Promo code must be less than 50 characters').optional(),
  stopPoints: z.array(locationSchema).max(3, 'Maximum 3 stop points allowed').optional(),
  isRoundTrip: z.boolean().optional().default(false),
  passengers: z.number().int().min(1).max(8).optional().default(1),
  luggageCount: z.number().int().min(0).max(10).optional().default(0),
  specialRequirements: z.array(z.enum([
    'wheelchair_accessible',
    'child_seat',
    'pet_friendly',
    'female_driver',
    'quiet_ride',
  ])).optional(),
});

/**
 * Update ride request schema
 */
export const updateRideSchema = z.object({
  dropoff: locationSchema.optional(),
  notes: z.string().max(500).optional(),
  stopPoints: z.array(locationSchema).max(3).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
});

/**
 * Cancel ride request schema
 */
export const cancelRideSchema = z.object({
  reason: cancellationReasonEnum,
  additionalInfo: z.string().max(500).optional(),
});

/**
 * Rate ride request schema
 */
export const rateRideSchema = z.object({
  rating: ratingSchema,
  comment: z.string().max(1000, 'Comment must be less than 1000 characters').optional(),
  tags: z.array(z.enum([
    'great_conversation',
    'clean_car',
    'safe_driving',
    'professional',
    'on_time',
    'good_navigation',
  ])).optional(),
  tip: amountSchema.optional(),
});

/**
 * Report ride issue schema
 */
export const reportRideIssueSchema = z.object({
  issueType: z.enum([
    'safety_concern',
    'driver_behavior',
    'route_issue',
    'payment_issue',
    'vehicle_condition',
    'lost_item',
    'other',
  ]),
  description: z.string().min(10, 'Description must be at least 10 characters').max(1000, 'Description is too long'),
  attachments: z.array(z.string().url()).max(5).optional(),
});

// ===========================================
// RIDE ESTIMATE SCHEMAS
// ===========================================

/**
 * Fare estimate request schema
 */
export const fareEstimateSchema = z.object({
  pickup: coordinatesSchema,
  dropoff: coordinatesSchema,
  vehicleType: vehicleTypeEnum.optional(),
  promoCode: z.string().max(50).optional(),
  scheduledTime: futureDatetimeSchema.optional(),
  stopPoints: z.array(coordinatesSchema).max(3).optional(),
});

/**
 * ETA estimate request schema
 */
export const etaEstimateSchema = z.object({
  pickup: coordinatesSchema,
  vehicleType: vehicleTypeEnum.optional(),
});

// ===========================================
// RIDE QUERY SCHEMAS
// ===========================================

/**
 * List rides query parameters
 */
export const listRidesQuerySchema = paginationQuerySchema.extend({
  status: rideStatusEnum.optional(),
  startDate: datetimeSchema.optional(),
  endDate: datetimeSchema.optional(),
  sortBy: z.enum(['createdAt', 'scheduledTime', 'fare']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

/**
 * Search rides query parameters
 */
export const searchRidesQuerySchema = paginationQuerySchema.extend({
  query: z.string().max(200).optional(),
  pickupAddress: z.string().max(500).optional(),
  dropoffAddress: z.string().max(500).optional(),
  minFare: z.coerce.number().min(0).optional(),
  maxFare: z.coerce.number().min(0).optional(),
  vehicleType: vehicleTypeEnum.optional(),
});

// ===========================================
// RIDE PARAMS SCHEMAS
// ===========================================

/**
 * Ride ID parameter
 */
export const rideIdParamSchema = z.object({
  rideId: uuidSchema,
});

/**
 * Ride ID and action parameter
 */
export const rideActionParamSchema = z.object({
  rideId: uuidSchema,
  action: z.enum(['accept', 'start', 'complete', 'cancel']),
});

// ===========================================
// NEGOTIATION SCHEMAS
// ===========================================

/**
 * Propose fare negotiation
 */
export const proposeFareSchema = z.object({
  rideId: uuidSchema,
  proposedFare: amountSchema,
  message: z.string().max(200).optional(),
});

/**
 * Respond to fare negotiation
 */
export const respondToNegotiationSchema = z.object({
  accept: z.boolean(),
  counterOffer: amountSchema.optional(),
  message: z.string().max(200).optional(),
}).refine((data) => {
  // If not accepting, counterOffer should be provided
  if (!data.accept && !data.counterOffer) {
    return true; // Just reject without counter
  }
  return true;
});

// ===========================================
// TYPE EXPORTS
// ===========================================

export type VehicleType = z.infer<typeof vehicleTypeEnum>;
export type RideStatus = z.infer<typeof rideStatusEnum>;
export type PaymentMethod = z.infer<typeof paymentMethodEnum>;
export type CreateRideRequest = z.infer<typeof createRideSchema>;
export type UpdateRideRequest = z.infer<typeof updateRideSchema>;
export type CancelRideRequest = z.infer<typeof cancelRideSchema>;
export type RateRideRequest = z.infer<typeof rateRideSchema>;
export type FareEstimateRequest = z.infer<typeof fareEstimateSchema>;
export type ListRidesQuery = z.infer<typeof listRidesQuerySchema>;
