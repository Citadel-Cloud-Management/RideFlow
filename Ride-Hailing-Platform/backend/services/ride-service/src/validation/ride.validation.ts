import { z } from 'zod';
import { VehicleType } from '../types/index';

// ===========================================
// SHARED SCHEMAS
// ===========================================
const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const addressSchema = z.string().min(1).max(500);

// ===========================================
// RIDE VALIDATION SCHEMAS
// ===========================================
export const rideValidation = {
  /**
   * Get fare estimate validation
   */
  getEstimate: z.object({
    body: z.object({
      pickup: locationSchema,
      dropoff: locationSchema,
      vehicleTypes: z.array(z.nativeEnum(VehicleType)).optional(),
    }),
  }),

  /**
   * Create ride validation
   */
  createRide: z.object({
    body: z.object({
      pickup: locationSchema,
      dropoff: locationSchema,
      pickupAddress: addressSchema,
      dropoffAddress: addressSchema,
      vehicleType: z.nativeEnum(VehicleType),
      scheduledAt: z.string().datetime().optional(),
      paymentMethod: z.enum(['card', 'wallet', 'cash']).optional(),
      stops: z.array(z.object({
        location: locationSchema,
        address: addressSchema,
      })).max(3).optional(),
      notes: z.string().max(500).optional(),
      promoCode: z.string().max(50).optional(),
    }),
  }),

  /**
   * Cancel ride validation
   */
  cancelRide: z.object({
    body: z.object({
      reason: z.string().max(500).optional(),
    }),
  }),

  /**
   * Rate ride validation
   */
  rateRide: z.object({
    body: z.object({
      rating: z.number().min(1).max(5),
      review: z.string().max(1000).optional(),
    }),
  }),

  /**
   * Decline ride validation (driver)
   */
  declineRide: z.object({
    body: z.object({
      reason: z.string().max(500).optional(),
    }),
  }),

  /**
   * Complete ride validation (driver)
   */
  completeRide: z.object({
    body: z.object({
      actualDistance: z.number().min(0).optional(),
      actualDuration: z.number().min(0).optional(),
    }),
  }),

  /**
   * Update location validation (driver)
   */
  updateLocation: z.object({
    body: z.object({
      location: locationSchema,
      eta: z.number().min(0).optional(),
      heading: z.number().min(0).max(360).optional(),
      speed: z.number().min(0).optional(),
    }),
  }),

  /**
   * Issue refund validation (admin)
   */
  issueRefund: z.object({
    body: z.object({
      amount: z.number().positive(),
      reason: z.string().min(1).max(500),
    }),
  }),
};
