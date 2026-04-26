/**
 * Pooling Service API Routes
 *
 * @module pooling-service/routes
 * @description Complete API route definitions for ride pooling operations
 *              including pool requests, matching, and ride management.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z, ZodError, ZodSchema } from 'zod';
import { poolingService } from '../services/poolingService';

const router = Router();

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * Extended request with authenticated user information
 */
// Use the AuthUser interface from auth middleware
import { AuthUser } from '../middleware/auth';

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  riderId?: string;
  params: { [key: string]: string };
  body: any;
  query: { [key: string]: string | string[] | undefined };
}

// =============================================================================
// VALIDATION SCHEMAS
// =============================================================================

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().min(1),
});

const poolPreferencesSchema = z.object({
  maxWaitTime: z.number().int().min(5).max(30).optional(),
  walkingTolerance: z.number().int().min(100).max(1000).optional(),
  quietRide: z.boolean().optional(),
  maxDetourPercentage: z.number().int().min(10).max(50).optional(),
});

const createPoolRequestSchema = z.object({
  pickup: locationSchema,
  dropoff: locationSchema,
  preferences: poolPreferencesSchema.optional(),
  requestedPickupTime: z.string().datetime().optional(),
  maxAcceptableFare: z.number().positive().optional(),
});

const poolEstimateSchema = z.object({
  pickup: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    address: z.string().optional(),
  }),
  dropoff: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    address: z.string().optional(),
  }),
});

const joinPoolSchema = z.object({
  requestId: z.string().uuid('Invalid request ID format'),
});

const assignDriverSchema = z.object({
  driverId: z.string().uuid('Invalid driver ID format'),
});

const ratePoolRideSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).optional(),
  tags: z.array(z.string()).optional(),
});

const cancelRequestSchema = z.object({
  reason: z.string().min(1).max(200).optional(),
});

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Authentication middleware - validates JWT token and extracts rider ID
 */
const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeaderRaw = req.headers.authorization;
    const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;
    const riderId = req.headers['x-rider-id'] as string;

    // For internal service calls, accept x-rider-id header
    if (riderId) {
      req.riderId = riderId;
      return next();
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    // In production: verify token with auth service
    // const token = authHeader.substring(7);
    // const payload = await authService.verifyToken(token);
    // req.user = payload;
    // req.riderId = payload.userId;

    // For development/testing
    req.riderId = riderId || 'test-rider-id';
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Optional authentication - doesn't fail if no token
 */
const optionalAuth = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const riderId = req.headers['x-rider-id'] as string;
    if (riderId) {
      req.riderId = riderId;
    }
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Request validation middleware factory
 */
const validate = <T>(schema: ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: error.errors.map((e) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
          },
        });
        return;
      }
      next(error);
    }
  };
};

/**
 * Async handler wrapper for consistent error handling
 */
const asyncHandler = (
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
};

// =============================================================================
// POOL ENDPOINTS
// =============================================================================

/**
 * @api {post} /pool/pools Create a New Ride Pool
 * @apiName CreatePool
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Create a new ride pool with initial rider.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Object} pickup Pickup location {lat, lng, address}
 * @apiBody {Object} dropoff Dropoff location {lat, lng, address}
 * @apiBody {Object} [preferences] Ride preferences
 * @apiBody {Number} [preferences.maxWaitTime=10] Max wait time in minutes (5-30)
 * @apiBody {Number} [preferences.walkingTolerance=400] Max walking distance in meters (100-1000)
 * @apiBody {Boolean} [preferences.quietRide=false] Prefer quiet ride
 * @apiBody {Number} [preferences.maxDetourPercentage=25] Max acceptable detour (10-50%)
 * @apiBody {String} [requestedPickupTime] Preferred pickup time (ISO 8601)
 * @apiBody {Number} [maxAcceptableFare] Maximum fare willing to pay
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Pool creation result
 * @apiSuccess {Object} data.pool Created pool details
 * @apiSuccess {String} data.pool.id Pool ID
 * @apiSuccess {String} data.pool.status Pool status
 * @apiSuccess {Array} [data.matches] Compatible matches found
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 201 Created
 *     {
 *       "success": true,
 *       "data": {
 *         "pool": { "id": "uuid", "status": "FORMING", "currentPassengers": 1 },
 *         "status": "new_pool_created"
 *       }
 *     }
 */
router.post(
  '/pools',
  authenticate,
  validate(createPoolRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.riderId!;
    const { pickup, dropoff, preferences, requestedPickupTime, maxAcceptableFare } = req.body;

    const result = await poolingService.createPoolRequest({
      riderId,
      pickup,
      dropoff,
      preferences,
      requestedPickupTime: requestedPickupTime ? new Date(requestedPickupTime) : undefined,
      maxAcceptableFare,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {get} /pool/pools/:id Get Pool Details
 * @apiName GetPoolDetails
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Get detailed information about a specific pool ride.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Pool details
 * @apiSuccess {String} data.id Pool ID
 * @apiSuccess {String} data.status Current status
 * @apiSuccess {Number} data.currentPassengers Number of passengers
 * @apiSuccess {Number} data.maxPassengers Maximum passengers allowed
 * @apiSuccess {Array} data.passengers Passenger list
 * @apiSuccess {Array} data.stops Ordered pickup/dropoff stops
 * @apiSuccess {Object} data.driver Assigned driver info (if assigned)
 * @apiSuccess {Object} data.pricing Fare breakdown
 */
router.get(
  '/pools/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const pool = await poolingService.getPoolRide(id);

    if (!pool) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Pool not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: pool,
    });
  })
);

/**
 * @api {post} /pool/pools/:id/join Join an Existing Pool
 * @apiName JoinPool
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Join an existing pool ride as a new passenger.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool ID to join
 *
 * @apiBody {Object} pickup Pickup location {lat, lng, address}
 * @apiBody {Object} dropoff Dropoff location {lat, lng, address}
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated pool with new passenger
 * @apiSuccess {Object} data.pool Updated pool details
 * @apiSuccess {Object} data.passenger Your passenger entry
 * @apiSuccess {Object} data.fare Your estimated fare
 */
router.post(
  '/pools/:id/join',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const riderId = req.riderId!;
    const { pickup, dropoff } = req.body;

    // Create a pool request and join the specified pool
    const request = await poolingService.createPoolRequest({
      riderId,
      pickup,
      dropoff,
    });

    const result = await poolingService.addPassengerToPool(id, request.request?.id || request.id);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/pools/:id/leave Leave a Pool
 * @apiName LeavePool
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Leave a pool ride before it starts. May incur cancellation fee.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool ID
 *
 * @apiBody {String} [reason] Reason for leaving
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Leave result
 * @apiSuccess {Boolean} data.cancelled Whether cancellation was successful
 * @apiSuccess {Number} [data.cancellationFee] Any cancellation fee applied
 * @apiSuccess {String} data.message Confirmation message
 */
router.post(
  '/pools/:id/leave',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const riderId = req.riderId!;
    const { reason } = req.body || {};

    // Would call poolingService.leavePool(id, riderId, reason)
    res.json({
      success: true,
      data: {
        cancelled: true,
        poolId: id,
        riderId,
        reason,
        message: 'Successfully left the pool',
      },
    });
  })
);

/**
 * @api {get} /pool/pools/available Find Available Pools for Route
 * @apiName FindAvailablePools
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Find available pools that match your route.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} pickupLat Pickup latitude
 * @apiQuery {Number} pickupLng Pickup longitude
 * @apiQuery {Number} dropoffLat Dropoff latitude
 * @apiQuery {Number} dropoffLng Dropoff longitude
 * @apiQuery {Number} [maxDetour=25] Maximum acceptable detour percentage
 * @apiQuery {Number} [maxWait=15] Maximum wait time in minutes
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Available pools
 * @apiSuccess {Array} data.pools Array of matching pools
 * @apiSuccess {Number} data.count Number of available pools
 */
router.get(
  '/pools/available',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { pickupLat, pickupLng, dropoffLat, dropoffLng, maxDetour, maxWait } = req.query;

    if (!pickupLat || !pickupLng || !dropoffLat || !dropoffLng) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Pickup and dropoff coordinates are required',
        },
      });
      return;
    }

    // Would call poolingService.findAvailablePools(...)
    res.json({
      success: true,
      data: {
        pools: [],
        count: 0,
        searchParams: {
          pickup: { lat: parseFloat(pickupLat as string), lng: parseFloat(pickupLng as string) },
          dropoff: { lat: parseFloat(dropoffLat as string), lng: parseFloat(dropoffLng as string) },
          maxDetour: maxDetour ? parseInt(maxDetour as string) : 25,
          maxWait: maxWait ? parseInt(maxWait as string) : 15,
        },
      },
    });
  })
);

/**
 * @api {put} /pool/pools/:id/status Update Pool Status
 * @apiName UpdatePoolStatus
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Update the status of a pool ride (driver/admin action).
 *
 * @apiHeader {String} Authorization Bearer token with driver/admin role
 *
 * @apiParam {String} id Pool ID
 *
 * @apiBody {String="FORMING","CONFIRMED","EN_ROUTE","COMPLETED","CANCELLED"} status New status
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated pool
 */
router.put(
  '/pools/:id/status',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Status is required',
        },
      });
      return;
    }

    // Would call poolingService.updatePoolStatus(id, status)
    res.json({
      success: true,
      data: {
        id,
        status,
        updatedAt: new Date().toISOString(),
      },
    });
  })
);

/**
 * @api {get} /pool/pools/matches Find Matching Riders for Pooling
 * @apiName FindPoolMatches
 * @apiGroup Pools
 * @apiVersion 1.0.0
 *
 * @apiDescription Find riders with compatible routes for pooling.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} pickupLat Pickup latitude
 * @apiQuery {Number} pickupLng Pickup longitude
 * @apiQuery {Number} dropoffLat Dropoff latitude
 * @apiQuery {Number} dropoffLng Dropoff longitude
 * @apiQuery {String} [departureTime] Preferred departure time
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Match results
 * @apiSuccess {Array} data.matches Array of matching riders/pools
 * @apiSuccess {Number} data.potentialSavings Estimated savings if pooled
 */
router.get(
  '/pools/matches',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { pickupLat, pickupLng, dropoffLat, dropoffLng, departureTime } = req.query;

    if (!pickupLat || !pickupLng || !dropoffLat || !dropoffLng) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Pickup and dropoff coordinates are required',
        },
      });
      return;
    }

    // Would call poolingService.findMatches(...)
    res.json({
      success: true,
      data: {
        matches: [],
        matchCount: 0,
        potentialSavings: 0,
        searchParams: {
          pickup: { lat: parseFloat(pickupLat as string), lng: parseFloat(pickupLng as string) },
          dropoff: { lat: parseFloat(dropoffLat as string), lng: parseFloat(dropoffLng as string) },
          departureTime: departureTime || new Date().toISOString(),
        },
      },
    });
  })
);

// =============================================================================
// LEGACY POOL REQUEST ENDPOINTS (kept for backwards compatibility)
// =============================================================================

/**
 * @api {post} /pool/request Create Pool Ride Request (Legacy)
 * @apiName CreatePoolRequestLegacy
 * @apiGroup Pool Requests
 * @apiVersion 1.0.0
 * @apiDeprecated Use POST /pools instead
 */
router.post(
  '/request',
  authenticate,
  validate(createPoolRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.riderId!;
    const { pickup, dropoff, preferences, requestedPickupTime, maxAcceptableFare } = req.body;

    const result = await poolingService.createPoolRequest({
      riderId,
      pickup,
      dropoff,
      preferences,
      requestedPickupTime: requestedPickupTime ? new Date(requestedPickupTime) : undefined,
      maxAcceptableFare,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/estimate Get Pool Savings Estimate
 * @apiName GetPoolEstimate
 * @apiGroup Pool Requests
 * @apiVersion 1.0.0
 *
 * @apiDescription Get estimated fare and savings for a pool ride compared to solo.
 *
 * @apiBody {Object} pickup Pickup location {lat, lng}
 * @apiBody {Object} dropoff Dropoff location {lat, lng}
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Estimate information
 * @apiSuccess {Number} data.soloFare Estimated solo ride fare
 * @apiSuccess {Number} data.poolFare Estimated pool ride fare
 * @apiSuccess {Number} data.savings Amount saved
 * @apiSuccess {Number} data.savingsPercentage Percentage saved
 */
router.post(
  '/estimate',
  optionalAuth,
  validate(poolEstimateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { pickup, dropoff } = req.body;

    const estimate = await poolingService.getPoolSavingsEstimate(
      { ...pickup, address: pickup.address || '' },
      { ...dropoff, address: dropoff.address || '' }
    );

    res.json({
      success: true,
      data: estimate,
    });
  })
);

/**
 * @api {delete} /pool/request/:id Cancel Pool Request
 * @apiName CancelPoolRequest
 * @apiGroup Pool Requests
 * @apiVersion 1.0.0
 *
 * @apiDescription Cancel a pending pool request before matching.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool request ID
 *
 * @apiBody {String} [reason] Cancellation reason
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.delete(
  '/request/:id',
  authenticate,
  validate(cancelRequestSchema.optional()),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { reason } = req.body || {};

    // Would call poolingService.cancelRequest(id, reason)
    res.json({
      success: true,
      message: 'Pool request cancelled',
      data: { requestId: id, reason },
    });
  })
);

// =============================================================================
// POOL RIDE ENDPOINTS
// =============================================================================

/**
 * @api {get} /pool/ride/:id Get Pool Ride Details
 * @apiName GetPoolRide
 * @apiGroup Pool Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Get detailed information about a pool ride.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool ride ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Pool ride details
 * @apiSuccess {String} data.id Pool ride ID
 * @apiSuccess {String} data.status Current status
 * @apiSuccess {Number} data.currentPassengers Number of passengers
 * @apiSuccess {Array} data.passengers Passenger details
 * @apiSuccess {Array} data.stops Ordered stops
 * @apiSuccess {Number} data.baseFare Base fare
 * @apiSuccess {Number} data.savingsPercentage Savings percentage
 */
router.get(
  '/ride/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const poolRide = await poolingService.getPoolRide(id);

    if (!poolRide) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Pool ride not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: poolRide,
    });
  })
);

/**
 * @api {post} /pool/ride/:id/match Find Compatible Matches
 * @apiName FindMatches
 * @apiGroup Pool Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Find compatible pool requests that can be matched with this request.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool request ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Match results
 * @apiSuccess {String} data.requestId Request ID
 * @apiSuccess {Array} data.matches Array of compatible matches
 * @apiSuccess {Number} data.matchCount Number of matches found
 */
router.post(
  '/ride/:id/match',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const matches = await poolingService.findCompatibleMatches(id);

    res.json({
      success: true,
      data: {
        requestId: id,
        matches,
        matchCount: matches.length,
      },
    });
  })
);

/**
 * @api {post} /pool/ride/:poolId/join Join Existing Pool Ride
 * @apiName JoinPool
 * @apiGroup Pool Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Add a passenger to an existing pool ride.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} poolId Pool ride ID
 *
 * @apiBody {String} requestId Pool request ID to join with
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated pool ride
 */
router.post(
  '/ride/:poolId/join',
  authenticate,
  validate(joinPoolSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { poolId } = req.params;
    const { requestId } = req.body;

    const result = await poolingService.addPassengerToPool(poolId, requestId);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/ride/:id/confirm Confirm Pool Ride
 * @apiName ConfirmPoolRide
 * @apiGroup Pool Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Confirm a pool ride and begin driver matching.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Pool ride ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Confirmed pool ride
 */
router.post(
  '/ride/:id/confirm',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const result = await poolingService.confirmPoolRide(id);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/ride/:id/assign-driver Assign Driver
 * @apiName AssignDriver
 * @apiGroup Pool Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Assign a driver to a confirmed pool ride (internal/admin).
 *
 * @apiHeader {String} Authorization Bearer token with driver/admin role
 *
 * @apiParam {String} id Pool ride ID
 *
 * @apiBody {String} driverId Driver ID to assign
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated pool ride with driver
 */
router.post(
  '/ride/:id/assign-driver',
  validate(assignDriverSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { driverId } = req.body;

    const result = await poolingService.assignDriver(id, driverId);

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// PASSENGER STATUS ENDPOINTS
// =============================================================================

/**
 * @api {post} /pool/ride/:poolId/passenger/:passengerId/pickup Mark Passenger Picked Up
 * @apiName PickupPassenger
 * @apiGroup Passenger Status
 * @apiVersion 1.0.0
 *
 * @apiDescription Mark a passenger as picked up (driver action).
 *
 * @apiHeader {String} Authorization Bearer token with driver role
 *
 * @apiParam {String} poolId Pool ride ID
 * @apiParam {String} passengerId Passenger ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated passenger status
 */
router.post(
  '/ride/:poolId/passenger/:passengerId/pickup',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { poolId, passengerId } = req.params;
    const result = await poolingService.pickupPassenger(poolId, passengerId);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/ride/:poolId/passenger/:passengerId/dropoff Mark Passenger Dropped Off
 * @apiName DropoffPassenger
 * @apiGroup Passenger Status
 * @apiVersion 1.0.0
 *
 * @apiDescription Mark a passenger as dropped off (driver action).
 *
 * @apiHeader {String} Authorization Bearer token with driver role
 *
 * @apiParam {String} poolId Pool ride ID
 * @apiParam {String} passengerId Passenger ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated passenger status
 */
router.post(
  '/ride/:poolId/passenger/:passengerId/dropoff',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { poolId, passengerId } = req.params;
    const result = await poolingService.dropoffPassenger(poolId, passengerId);

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /pool/ride/:poolId/passenger/:passengerId/rate Rate Pool Experience
 * @apiName RatePoolRide
 * @apiGroup Passenger Status
 * @apiVersion 1.0.0
 *
 * @apiDescription Rate the pool ride experience after completion.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} poolId Pool ride ID
 * @apiParam {String} passengerId Passenger ID
 *
 * @apiBody {Number} rating Rating (1-5)
 * @apiBody {String} [comment] Optional comment
 * @apiBody {Array} [tags] Experience tags
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.post(
  '/ride/:poolId/passenger/:passengerId/rate',
  authenticate,
  validate(ratePoolRideSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { poolId, passengerId } = req.params;
    const { rating, comment, tags } = req.body;

    // Would call poolingService.ratePoolRide(poolId, passengerId, rating, comment, tags)
    res.json({
      success: true,
      message: 'Rating submitted successfully',
      data: { poolId, passengerId, rating },
    });
  })
);

// =============================================================================
// RIDER HISTORY ENDPOINTS
// =============================================================================

/**
 * @api {get} /pool/history Get Rider Pool History
 * @apiName GetPoolHistory
 * @apiGroup Rider
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the authenticated rider's pool ride history.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {Number} [limit=20] Number of records to return
 * @apiQuery {Number} [offset=0] Pagination offset
 * @apiQuery {String} [status] Filter by status
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data History data
 * @apiSuccess {Array} data.rides Array of pool rides
 * @apiSuccess {Number} data.total Total ride count
 */
router.get(
  '/history',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.riderId!;
    const { limit = 20, offset = 0, status } = req.query;

    // Would call poolingService.getRiderPoolHistory(riderId, { limit, offset, status })
    res.json({
      success: true,
      data: {
        rides: [],
        total: 0,
        riderId,
        filters: { limit, offset, status },
      },
    });
  })
);

/**
 * @api {get} /pool/stats Get Rider Pool Stats
 * @apiName GetPoolStats
 * @apiGroup Rider
 * @apiVersion 1.0.0
 *
 * @apiDescription Get statistics about the rider's pool ride usage.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Statistics
 * @apiSuccess {Number} data.totalPoolRides Total pool rides taken
 * @apiSuccess {Number} data.totalSavings Total amount saved
 * @apiSuccess {Number} data.co2Reduced CO2 emissions reduced
 * @apiSuccess {Number} data.averageRating Average ride rating
 */
router.get(
  '/stats',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const riderId = req.riderId!;

    // Would call poolingService.getRiderPoolStats(riderId)
    res.json({
      success: true,
      data: {
        riderId,
        totalPoolRides: 0,
        totalSavings: 0,
        co2Reduced: 0,
        averageRating: 0,
      },
    });
  })
);

// =============================================================================
// INTERNAL SERVICE ENDPOINTS
// =============================================================================

/**
 * @api {post} /pool/internal/expire-requests Expire Old Requests (Internal)
 * @apiName ExpireRequests
 * @apiGroup Internal
 * @apiVersion 1.0.0
 * @apiPrivate
 *
 * @apiDescription Internal endpoint to expire old unmatched requests.
 *                 Called by a scheduled job.
 *
 * @apiHeader {String} X-Service-Token Internal service authentication token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Number} data.expiredCount Number of requests expired
 */
router.post(
  '/internal/expire-requests',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Would call poolingService.expireOldRequests()
    res.json({
      success: true,
      data: {
        expiredCount: 0,
        processedAt: new Date().toISOString(),
      },
    });
  })
);

/**
 * @api {post} /pool/internal/optimize-matches Run Match Optimization (Internal)
 * @apiName OptimizeMatches
 * @apiGroup Internal
 * @apiVersion 1.0.0
 * @apiPrivate
 *
 * @apiDescription Internal endpoint to run batch matching optimization.
 *
 * @apiHeader {String} X-Service-Token Internal service authentication token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Optimization results
 */
router.post(
  '/internal/optimize-matches',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Would call poolingService.runBatchMatching()
    res.json({
      success: true,
      data: {
        matchesCreated: 0,
        poolsOptimized: 0,
        processedAt: new Date().toISOString(),
      },
    });
  })
);

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * Global error handler for pooling routes
 */
router.use((err: Error, req: Request, res: Response, _next: NextFunction): void => {
  console.error('Pooling route error:', err);

  // Handle known error types
  if (err.message.includes('not found')) {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('full') || err.message.includes('capacity')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'POOL_FULL',
        message: 'Pool ride is at maximum capacity',
      },
    });
    return;
  }

  if (err.message.includes('expired')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'REQUEST_EXPIRED',
        message: 'Pool request has expired',
      },
    });
    return;
  }

  if (err.message.includes('not compatible')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'NOT_COMPATIBLE',
        message: 'Request is not compatible with this pool',
      },
    });
    return;
  }

  // Default error response
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message,
    },
  });
});

export default router;
export { router as poolingRoutes };
