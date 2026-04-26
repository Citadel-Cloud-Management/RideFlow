import { Router } from 'express';
import { rideController } from '../controllers/ride.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { rideValidation } from '../validation/ride.validation';

const router = Router();

// ===========================================
// PUBLIC ROUTES (require authentication)
// ===========================================

/**
 * POST /api/v1/rides/estimate
 * Get fare estimates for a ride
 */
router.post(
  '/estimate',
  authenticate,
  validateRequest(rideValidation.getEstimate),
  rideController.getEstimate
);

/**
 * POST /api/v1/rides
 * Create a new ride request
 */
router.post(
  '/',
  authenticate,
  authorize('rider'),
  validateRequest(rideValidation.createRide),
  rideController.createRide
);

/**
 * GET /api/v1/rides/:rideId
 * Get ride details
 */
router.get(
  '/:rideId',
  authenticate,
  rideController.getRide
);

/**
 * GET /api/v1/rides/:rideId/status
 * Get ride status
 */
router.get(
  '/:rideId/status',
  authenticate,
  rideController.getRideStatus
);

/**
 * GET /api/v1/rides/:rideId/tracking
 * Get real-time tracking data
 */
router.get(
  '/:rideId/tracking',
  authenticate,
  rideController.getTracking
);

/**
 * POST /api/v1/rides/:rideId/cancel
 * Cancel a ride
 */
router.post(
  '/:rideId/cancel',
  authenticate,
  validateRequest(rideValidation.cancelRide),
  rideController.cancelRide
);

/**
 * POST /api/v1/rides/:rideId/rating
 * Rate a completed ride
 */
router.post(
  '/:rideId/rating',
  authenticate,
  validateRequest(rideValidation.rateRide),
  rideController.rateRide
);

// ===========================================
// RIDER ROUTES
// ===========================================

/**
 * GET /api/v1/rides/rider/active
 * Get rider's active ride
 */
router.get(
  '/rider/active',
  authenticate,
  authorize('rider'),
  rideController.getRiderActiveRide
);

/**
 * GET /api/v1/rides/rider/history
 * Get rider's ride history
 */
router.get(
  '/rider/history',
  authenticate,
  authorize('rider'),
  rideController.getRiderHistory
);

// ===========================================
// DRIVER ROUTES
// ===========================================

/**
 * POST /api/v1/rides/:rideId/accept
 * Driver accepts a ride request
 */
router.post(
  '/:rideId/accept',
  authenticate,
  authorize('driver'),
  rideController.acceptRide
);

/**
 * POST /api/v1/rides/:rideId/decline
 * Driver declines a ride request
 */
router.post(
  '/:rideId/decline',
  authenticate,
  authorize('driver'),
  validateRequest(rideValidation.declineRide),
  rideController.declineRide
);

/**
 * POST /api/v1/rides/:rideId/arrived
 * Driver marks arrived at pickup
 */
router.post(
  '/:rideId/arrived',
  authenticate,
  authorize('driver'),
  rideController.markArrived
);

/**
 * POST /api/v1/rides/:rideId/start
 * Driver starts the ride
 */
router.post(
  '/:rideId/start',
  authenticate,
  authorize('driver'),
  rideController.startRide
);

/**
 * POST /api/v1/rides/:rideId/complete
 * Driver completes the ride
 */
router.post(
  '/:rideId/complete',
  authenticate,
  authorize('driver'),
  validateRequest(rideValidation.completeRide),
  rideController.completeRide
);

/**
 * GET /api/v1/rides/driver/active
 * Get driver's active ride
 */
router.get(
  '/driver/active',
  authenticate,
  authorize('driver'),
  rideController.getDriverActiveRide
);

/**
 * GET /api/v1/rides/driver/history
 * Get driver's ride history
 */
router.get(
  '/driver/history',
  authenticate,
  authorize('driver'),
  rideController.getDriverHistory
);

/**
 * POST /api/v1/rides/:rideId/location
 * Update driver location during ride
 */
router.post(
  '/:rideId/location',
  authenticate,
  authorize('driver'),
  validateRequest(rideValidation.updateLocation),
  rideController.updateDriverLocation
);

// ===========================================
// ADMIN ROUTES
// ===========================================

/**
 * GET /api/v1/rides/admin/list
 * List all rides (admin)
 */
router.get(
  '/admin/list',
  authenticate,
  authorize('admin'),
  rideController.listRides
);

/**
 * GET /api/v1/rides/admin/stats
 * Get ride statistics (admin)
 */
router.get(
  '/admin/stats',
  authenticate,
  authorize('admin'),
  rideController.getStats
);

/**
 * POST /api/v1/rides/admin/:rideId/refund
 * Issue refund for a ride (admin)
 */
router.post(
  '/admin/:rideId/refund',
  authenticate,
  authorize('admin'),
  validateRequest(rideValidation.issueRefund),
  rideController.issueRefund
);

export { router as rideRoutes };
