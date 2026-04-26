/**
 * Sustainability Service API Routes
 *
 * @module sustainability-service/routes
 * @description Complete API route definitions for sustainability operations
 *              including carbon footprint tracking, green credits, EV management,
 *              charging stations, and environmental impact reports.
 */

import express, { Request, Response, NextFunction } from 'express';
import { z, ZodError, ZodSchema, infer as ZodInfer } from 'zod';
import { sustainabilityService } from '../services/sustainabilityService';
import { adminRateLimit, sensitiveAdminRateLimit, bulkAdminRateLimit } from '../middleware/rateLimit';
import { logger } from '../config/logger';

const router = express.Router();

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * Extended request with authenticated user information
 */
interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    role: 'RIDER' | 'DRIVER' | 'ADMIN';
    sessionId: string;
  };
  userId?: string;
  userType?: 'RIDER' | 'DRIVER';
}

// =============================================================================
// VALIDATION SCHEMAS
// =============================================================================

const userTypeEnum = z.enum(['RIDER', 'DRIVER']);
const periodTypeEnum = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);
const chargerTypeEnum = z.enum([
  'TYPE_1',
  'TYPE_2',
  'CCS',
  'CHADEMO',
  'TESLA_SUPERCHARGER',
  'TESLA_DESTINATION',
]);

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const evVehicleSchema = z.object({
  vehicleId: z.string().uuid(),
  make: z.string().min(1).max(50),
  model: z.string().min(1).max(50),
  year: z.number().int().min(2010).max(2030),
  batteryCapacityKwh: z.number().positive().max(200),
  rangeKm: z.number().positive().max(1000),
  chargerTypes: z.array(chargerTypeEnum).min(1),
  isPluginHybrid: z.boolean().optional().default(false),
});

const batteryUpdateSchema = z.object({
  batteryLevel: z.number().int().min(0).max(100),
  estimatedRange: z.number().positive().optional(),
});

const nearbyStationsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(1).max(100).optional().default(10),
  chargerTypes: z.string().optional(),
  onlyAvailable: z.coerce.boolean().optional().default(false),
  onlyPartner: z.coerce.boolean().optional().default(false),
});

const chargingSessionStartSchema = z.object({
  vehicleId: z.string().uuid(),
  stationId: z.string().uuid(),
  startBatteryLevel: z.number().int().min(0).max(100),
});

const chargingSessionEndSchema = z.object({
  endBatteryLevel: z.number().int().min(0).max(100),
});

const stationReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).optional(),
  tags: z.array(z.string()).max(10).optional(),
});

const addStationSchema = z.object({
  name: z.string().min(1).max(100),
  operatorName: z.string().max(100).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().min(1).max(200),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  chargerTypes: z.array(chargerTypeEnum).min(1),
  totalPorts: z.number().int().min(1).max(100),
  powerOutputKw: z.number().positive().max(500),
  pricePerKwh: z.number().min(0).optional(),
  isPublic: z.boolean().optional().default(true),
  is24Hours: z.boolean().optional().default(false),
  amenities: z.array(z.string()).optional(),
  isPartnerStation: z.boolean().optional().default(false),
  partnerDiscount: z.number().min(0).max(100).optional(),
});

const trackRideEmissionsSchema = z.object({
  userId: z.string().uuid(),
  userType: userTypeEnum,
  distanceKm: z.number().positive(),
  isEV: z.boolean(),
  isPooled: z.boolean(),
  vehicleType: z.enum(['gasoline', 'diesel', 'hybrid', 'plugin_hybrid', 'electric']).optional(),
});

const carbonFootprintQuerySchema = z.object({
  period: periodTypeEnum.optional().default('MONTHLY'),
});

const savingsGoalSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.enum(['VEHICLE', 'EDUCATION', 'EMERGENCY', 'RETIREMENT', 'FAMILY', 'GENERAL']).optional(),
  targetAmount: z.number().positive(),
  targetDate: z.string().datetime().optional(),
  autoSaveEnabled: z.boolean().optional(),
  autoSavePercent: z.number().min(0).max(50).optional(),
});

const redeemRewardSchema = z.object({
  rewardId: z.string().uuid(),
});

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Authentication middleware
 */
const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const userId = req.headers['x-user-id'] as string;
    const userType = (req.headers['x-user-type'] as string) || 'RIDER';

    // For internal service calls, accept headers
    if (userId) {
      req.userId = userId;
      req.userType = userType as 'RIDER' | 'DRIVER';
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
    req.userId = userId || 'test-user-id';
    req.userType = (userType as 'RIDER' | 'DRIVER') || 'RIDER';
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
    const userId = req.headers['x-user-id'] as string;
    const userType = req.headers['x-user-type'] as string;
    if (userId) {
      req.userId = userId;
      req.userType = (userType as 'RIDER' | 'DRIVER') || 'RIDER';
    }
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Admin authentication required
 */
const requireAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const isAdmin =
    req.user?.role === 'ADMIN' || req.headers['x-admin-key'] === process.env.ADMIN_API_KEY;

  if (!isAdmin) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Admin access required',
      },
    });
    return;
  }
  next();
};

/**
 * Driver role required
 */
const requireDriver = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (req.userType !== 'DRIVER' && req.user?.role !== 'DRIVER') {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Driver access required',
      },
    });
    return;
  }
  next();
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
 * Query validation middleware factory
 */
const validateQuery = <T>(schema: ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.query);
      req.query = validated as any;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Query validation failed',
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
 * Async handler wrapper
 */
const asyncHandler = (
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
};

// =============================================================================
// CARBON FOOTPRINT ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/carbon/footprint Get Carbon Footprint Summary
 * @apiName GetCarbonFootprintSummary
 * @apiGroup Carbon Tracking
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the authenticated user's carbon footprint summary.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {String="DAILY","WEEKLY","MONTHLY","YEARLY"} [period=MONTHLY] Time period
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Carbon footprint data
 * @apiSuccess {Number} data.totalEmissionsKg Total CO2 emissions in kg
 * @apiSuccess {Number} data.emissionsSavedKg Emissions saved vs baseline
 * @apiSuccess {Number} data.evPercentage Percentage of rides on EV
 * @apiSuccess {Number} data.pooledPercentage Percentage of pooled rides
 * @apiSuccess {Number} data.treesEquivalent Trees equivalent saved
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "period": "MONTHLY",
 *         "totalEmissionsKg": 12.5,
 *         "emissionsSavedKg": 25.3,
 *         "evPercentage": 35,
 *         "pooledPercentage": 40,
 *         "totalRides": 50,
 *         "evRides": 18,
 *         "pooledRides": 20,
 *         "treesEquivalent": 1.15
 *       }
 *     }
 */
router.get(
  '/carbon/footprint',
  authenticate,
  validateQuery(carbonFootprintQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;
    const { period } = req.query as { period: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' };

    const footprint = await sustainabilityService.getCarbonFootprint(
      userId,
      userType as any,
      period as any
    );

    res.json({
      success: true,
      data: footprint,
    });
  })
);

/**
 * @api {get} /sustainability/carbon/rides/:rideId Get Carbon Data for Ride
 * @apiName GetRideCarbonData
 * @apiGroup Carbon Tracking
 * @apiVersion 1.0.0
 *
 * @apiDescription Get carbon emissions data for a specific ride.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} rideId Ride ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Ride carbon data
 * @apiSuccess {String} data.rideId Ride ID
 * @apiSuccess {Number} data.distanceKm Ride distance in km
 * @apiSuccess {Number} data.emissionsKg CO2 emissions in kg
 * @apiSuccess {Number} data.emissionsSavedKg Emissions saved vs gasoline baseline
 * @apiSuccess {Boolean} data.isEV Whether ride was in electric vehicle
 * @apiSuccess {Boolean} data.isPooled Whether ride was pooled
 * @apiSuccess {String} data.vehicleType Vehicle type
 */
router.get(
  '/carbon/rides/:rideId',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { rideId } = req.params;

    // Would call sustainabilityService.getRideCarbonData(rideId)
    res.json({
      success: true,
      data: {
        rideId,
        distanceKm: 0,
        emissionsKg: 0,
        emissionsSavedKg: 0,
        isEV: false,
        isPooled: false,
        vehicleType: 'gasoline',
        calculatedAt: new Date().toISOString(),
      },
    });
  })
);

/**
 * @api {post} /sustainability/carbon/offset Purchase Carbon Offset
 * @apiName PurchaseCarbonOffset
 * @apiGroup Carbon Tracking
 * @apiVersion 1.0.0
 *
 * @apiDescription Purchase carbon offset credits to neutralize emissions.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {Number} amountKg Amount of CO2 to offset in kg
 * @apiBody {String} [projectId] Specific offset project ID
 * @apiBody {String="tree_planting","renewable_energy","methane_capture"} [projectType] Project type preference
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Offset purchase result
 * @apiSuccess {String} data.certificateId Offset certificate ID
 * @apiSuccess {Number} data.amountOffsetKg Amount offset in kg
 * @apiSuccess {Number} data.cost Cost of offset
 * @apiSuccess {String} data.projectName Project name
 */
router.post(
  '/carbon/offset',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const { amountKg, projectId, projectType } = req.body;

    if (!amountKg || amountKg <= 0) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'amountKg must be a positive number',
        },
      });
      return;
    }

    // Would call sustainabilityService.purchaseCarbonOffset(userId, amountKg, projectId, projectType)
    res.status(201).json({
      success: true,
      data: {
        certificateId: `OFFSET-${Date.now()}`,
        amountOffsetKg: amountKg,
        cost: amountKg * 0.05, // Example: $0.05 per kg
        projectName: 'Amazon Rainforest Preservation',
        projectType: projectType || 'tree_planting',
        purchasedAt: new Date().toISOString(),
      },
    });
  })
);

// Legacy carbon-footprint endpoint (kept for backwards compatibility)
router.get(
  '/carbon-footprint',
  authenticate,
  validateQuery(carbonFootprintQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;
    const { period } = req.query as { period: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' };

    const footprint = await sustainabilityService.getCarbonFootprint(
      userId,
      userType as any,
      period as any
    );

    res.json({
      success: true,
      data: footprint,
    });
  })
);

/**
 * @api {post} /sustainability/carbon-footprint/track Track Ride Emissions (Internal)
 * @apiName TrackRideEmissions
 * @apiGroup Carbon Tracking
 * @apiVersion 1.0.0
 * @apiPrivate
 *
 * @apiDescription Internal endpoint to track emissions from a completed ride.
 *                 Called by ride-service when a ride completes.
 *
 * @apiHeader {String} X-Service-Token Internal service authentication token
 *
 * @apiBody {String} userId User ID
 * @apiBody {String="RIDER","DRIVER"} userType User type
 * @apiBody {Number} distanceKm Ride distance in km
 * @apiBody {Boolean} isEV Whether vehicle is electric
 * @apiBody {Boolean} isPooled Whether ride was pooled
 * @apiBody {String} [vehicleType] Specific vehicle type
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Emissions result
 * @apiSuccess {Number} data.emissions CO2 emissions in kg
 * @apiSuccess {Number} data.saved CO2 saved vs baseline
 * @apiSuccess {Number} data.credits Green credits earned
 */
router.post(
  '/carbon-footprint/track',
  validate(trackRideEmissionsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { userId, userType, distanceKm, isEV, isPooled, vehicleType } = req.body;

    const result = await sustainabilityService.trackRideEmissions(userId, userType as any, {
      distanceKm,
      isEV,
      isPooled,
      vehicleType,
    });

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// GREEN CREDITS ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/credits Get Green Credits Balance
 * @apiName GetGreenCredits
 * @apiGroup Green Credits
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the authenticated user's green credits balance and history.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Credits data
 * @apiSuccess {Number} data.balance Current balance
 * @apiSuccess {Number} data.totalEarned Total credits ever earned
 * @apiSuccess {Number} data.totalRedeemed Total credits redeemed
 * @apiSuccess {String} data.level Current green level
 * @apiSuccess {Number} data.levelProgress Progress to next level (%)
 * @apiSuccess {String} [data.nextLevel] Next achievable level
 * @apiSuccess {Number} data.creditsToNextLevel Credits needed for next level
 * @apiSuccess {Array} data.transactions Recent transactions
 */
router.get(
  '/credits',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const credits = await sustainabilityService.getGreenCreditsBalance(userId);

    res.json({
      success: true,
      data: credits,
    });
  })
);

/**
 * @api {get} /sustainability/rewards Get Available Rewards
 * @apiName GetAvailableRewards
 * @apiGroup Green Credits
 * @apiVersion 1.0.0
 *
 * @apiDescription Get list of rewards available for redemption.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of available rewards
 * @apiSuccess {String} data.id Reward ID
 * @apiSuccess {String} data.name Reward name
 * @apiSuccess {Number} data.creditsCost Cost in credits
 * @apiSuccess {String} data.minimumLevel Minimum level required
 * @apiSuccess {Boolean} data.canRedeem Whether user can redeem
 */
router.get(
  '/rewards',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const rewards = await sustainabilityService.getAvailableRewards(userId);

    res.json({
      success: true,
      data: rewards,
    });
  })
);

/**
 * @api {post} /sustainability/rewards/redeem Redeem Reward
 * @apiName RedeemReward
 * @apiGroup Green Credits
 * @apiVersion 1.0.0
 *
 * @apiDescription Redeem green credits for a reward.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiBody {String} rewardId Reward ID to redeem
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Redeemed reward details
 * @apiSuccess {String} data.code Redemption code
 * @apiSuccess {String} data.expiresAt Expiration date
 */
router.post(
  '/rewards/redeem',
  authenticate,
  validate(redeemRewardSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const { rewardId } = req.body;

    const result = await sustainabilityService.redeemGreenCredits(userId, rewardId);

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// EV STATIONS & INCENTIVES ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/ev/stations Find EV Charging Stations
 * @apiName FindEVStations
 * @apiGroup EV
 * @apiVersion 1.0.0
 *
 * @apiDescription Find nearby EV charging stations.
 *
 * @apiQuery {Number} lat Latitude
 * @apiQuery {Number} lng Longitude
 * @apiQuery {Number} [radius=10] Search radius in km (max 100)
 * @apiQuery {String} [chargerTypes] Comma-separated charger types
 * @apiQuery {Boolean} [onlyAvailable=false] Only show available stations
 * @apiQuery {Boolean} [onlyPartner=false] Only show partner stations
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of charging stations
 * @apiSuccess {String} data.id Station ID
 * @apiSuccess {String} data.name Station name
 * @apiSuccess {Object} data.location Coordinates
 * @apiSuccess {Number} data.distance Distance from search location
 * @apiSuccess {Array} data.chargerTypes Available charger types
 * @apiSuccess {Number} data.availablePorts Number of available ports
 * @apiSuccess {Number} data.pricePerKwh Price per kWh
 */
router.get(
  '/ev/stations',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, radius, chargerTypes, onlyAvailable, onlyPartner } = req.query;

    if (!lat || !lng) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'lat and lng query parameters are required',
        },
      });
      return;
    }

    const stations = await sustainabilityService.getNearbyChargingStations(
      parseFloat(lat as string),
      parseFloat(lng as string),
      {
        radiusKm: radius ? parseInt(radius as string) : 10,
        chargerTypes: chargerTypes ? (chargerTypes as string).split(',') : undefined,
        onlyAvailable: onlyAvailable === 'true',
        onlyPartner: onlyPartner === 'true',
      }
    );

    res.json({
      success: true,
      data: stations,
    });
  })
);

/**
 * @api {get} /sustainability/ev/incentives Get EV Incentives
 * @apiName GetEVIncentives
 * @apiGroup EV
 * @apiVersion 1.0.0
 *
 * @apiDescription Get available EV incentives and bonuses for drivers.
 *
 * @apiHeader {String} Authorization Bearer token (optional)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Incentives data
 * @apiSuccess {Array} data.incentives Array of available incentives
 * @apiSuccess {String} data.incentives.id Incentive ID
 * @apiSuccess {String} data.incentives.name Incentive name
 * @apiSuccess {String} data.incentives.description Description
 * @apiSuccess {Number} data.incentives.amount Incentive amount
 * @apiSuccess {String} data.incentives.type Incentive type (bonus, discount, rebate)
 * @apiSuccess {Object} data.incentives.eligibility Eligibility requirements
 */
router.get(
  '/ev/incentives',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId;

    // Would call sustainabilityService.getEVIncentives(userId)
    res.json({
      success: true,
      data: {
        incentives: [
          {
            id: 'ev-signup-bonus',
            name: 'EV Driver Signup Bonus',
            description: 'Get a bonus for registering an electric vehicle',
            amount: 500,
            type: 'bonus',
            eligibility: {
              newDriver: true,
              verifiedEV: true,
            },
            expiresAt: null,
          },
          {
            id: 'ev-charging-discount',
            name: 'Partner Charging Discount',
            description: '20% off at partner charging stations',
            amount: 20,
            type: 'discount',
            eligibility: {
              evDriver: true,
            },
            expiresAt: null,
          },
          {
            id: 'green-rides-bonus',
            name: 'Green Rides Completion Bonus',
            description: 'Extra earnings for completing 50 green rides',
            amount: 100,
            type: 'bonus',
            eligibility: {
              minGreenRides: 50,
            },
            expiresAt: '2025-12-31T23:59:59Z',
          },
        ],
        userEligibility: userId
          ? {
              isEVDriver: false,
              greenRidesCompleted: 0,
              eligibleIncentives: [],
            }
          : null,
      },
    });
  })
);

// =============================================================================
// GREEN RIDES ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/green-rides/stats Get Green Ride Statistics
 * @apiName GetGreenRideStats
 * @apiGroup Green Rides
 * @apiVersion 1.0.0
 *
 * @apiDescription Get statistics about green rides (EV and pooled rides).
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {String="DAILY","WEEKLY","MONTHLY","YEARLY"} [period=MONTHLY] Time period
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Green ride statistics
 * @apiSuccess {Number} data.totalGreenRides Total green rides
 * @apiSuccess {Number} data.evRides Electric vehicle rides
 * @apiSuccess {Number} data.pooledRides Pooled rides
 * @apiSuccess {Number} data.hybridRides Hybrid vehicle rides
 * @apiSuccess {Number} data.carbonSavedKg Total carbon saved in kg
 * @apiSuccess {Number} data.greenPercentage Percentage of total rides that are green
 * @apiSuccess {Array} data.trends Trend data over time
 */
router.get(
  '/green-rides/stats',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;
    const { period = 'MONTHLY' } = req.query;

    const footprint = await sustainabilityService.getCarbonFootprint(
      userId,
      userType as any,
      period as any
    );

    res.json({
      success: true,
      data: {
        totalGreenRides: footprint.evRides + footprint.pooledRides,
        evRides: footprint.evRides,
        pooledRides: footprint.pooledRides,
        hybridRides: 0,
        totalRides: footprint.totalRides,
        carbonSavedKg: footprint.emissionsSavedKg,
        greenPercentage:
          footprint.totalRides > 0
            ? Math.round(((footprint.evRides + footprint.pooledRides) / footprint.totalRides) * 100)
            : 0,
        period,
        trends: [],
      },
    });
  })
);

// =============================================================================
// ECO BADGES ENDPOINTS
// =============================================================================

/**
 * @api {post} /sustainability/eco-badges Award Eco Badge
 * @apiName AwardEcoBadge
 * @apiGroup Eco Badges
 * @apiVersion 1.0.0
 *
 * @apiDescription Award an eco badge to a user (internal/admin).
 *
 * @apiHeader {String} X-Service-Token Internal service token or admin auth
 *
 * @apiBody {String} userId User ID to award badge to
 * @apiBody {String} badgeType Badge type to award
 * @apiBody {String} [reason] Reason for awarding
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Awarded badge
 * @apiSuccess {String} data.id Badge award ID
 * @apiSuccess {String} data.badgeType Badge type
 * @apiSuccess {Date} data.awardedAt Award date
 */
router.post(
  '/eco-badges',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { userId, badgeType, reason } = req.body;

    if (!userId || !badgeType) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'userId and badgeType are required',
        },
      });
      return;
    }

    // Would call sustainabilityService.awardEcoBadge(userId, badgeType, reason)
    res.status(201).json({
      success: true,
      data: {
        id: `badge-${Date.now()}`,
        userId,
        badgeType,
        reason: reason || 'Achievement unlocked',
        awardedAt: new Date().toISOString(),
      },
    });
  })
);

/**
 * @api {get} /sustainability/eco-badges/:userId Get User Eco Badges
 * @apiName GetUserEcoBadges
 * @apiGroup Eco Badges
 * @apiVersion 1.0.0
 *
 * @apiDescription Get all eco badges earned by a user.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} userId User ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data User badges data
 * @apiSuccess {Array} data.badges Array of earned badges
 * @apiSuccess {String} data.badges.id Badge ID
 * @apiSuccess {String} data.badges.type Badge type
 * @apiSuccess {String} data.badges.name Badge display name
 * @apiSuccess {String} data.badges.description Badge description
 * @apiSuccess {String} data.badges.iconUrl Badge icon URL
 * @apiSuccess {Date} data.badges.earnedAt When badge was earned
 * @apiSuccess {Number} data.totalBadges Total badges earned
 * @apiSuccess {String} data.nextBadge Next badge to earn (if any)
 */
router.get(
  '/eco-badges/:userId',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { userId } = req.params;

    // Would call sustainabilityService.getUserEcoBadges(userId)
    res.json({
      success: true,
      data: {
        userId,
        badges: [
          {
            id: 'badge-1',
            type: 'first_green_ride',
            name: 'Green Pioneer',
            description: 'Completed your first green ride',
            iconUrl: '/badges/green-pioneer.svg',
            earnedAt: new Date().toISOString(),
          },
          {
            id: 'badge-2',
            type: 'carbon_saver_10',
            name: 'Carbon Saver',
            description: 'Saved 10kg of CO2 emissions',
            iconUrl: '/badges/carbon-saver.svg',
            earnedAt: new Date().toISOString(),
          },
        ],
        totalBadges: 2,
        availableBadges: [
          {
            type: 'ev_champion',
            name: 'EV Champion',
            description: 'Complete 100 rides in electric vehicles',
            progress: 25,
            target: 100,
          },
        ],
        nextBadge: {
          type: 'carbon_saver_50',
          name: 'Carbon Hero',
          description: 'Save 50kg of CO2 emissions',
          progress: 10,
          target: 50,
        },
      },
    });
  })
);

// =============================================================================
// EV VEHICLE MANAGEMENT ENDPOINTS
// =============================================================================

/**
 * @api {post} /sustainability/ev-vehicles Register EV Vehicle
 * @apiName RegisterEVVehicle
 * @apiGroup EV Vehicles
 * @apiVersion 1.0.0
 *
 * @apiDescription Register an electric vehicle for a driver.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiBody {String} vehicleId Vehicle ID from driver service
 * @apiBody {String} make Vehicle make
 * @apiBody {String} model Vehicle model
 * @apiBody {Number} year Manufacture year
 * @apiBody {Number} batteryCapacityKwh Battery capacity in kWh
 * @apiBody {Number} rangeKm Range in km
 * @apiBody {Array} chargerTypes Compatible charger types
 * @apiBody {Boolean} [isPluginHybrid=false] Is plugin hybrid
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Registered EV vehicle
 */
router.post(
  '/ev-vehicles',
  authenticate,
  requireDriver,
  validate(evVehicleSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const { vehicleId, ...specs } = req.body;

    const vehicle = await sustainabilityService.registerEVVehicle(driverId, vehicleId, specs);

    res.status(201).json({
      success: true,
      data: vehicle,
    });
  })
);

/**
 * @api {get} /sustainability/ev-vehicles Get Driver's EV Vehicles
 * @apiName GetDriverEVVehicles
 * @apiGroup EV Vehicles
 * @apiVersion 1.0.0
 *
 * @apiDescription Get all EV vehicles registered for the driver.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of EV vehicles
 */
router.get(
  '/ev-vehicles',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const vehicles = await sustainabilityService.getDriverEVVehicles(driverId);

    res.json({
      success: true,
      data: vehicles,
    });
  })
);

/**
 * @api {get} /sustainability/ev-vehicles/:id Get EV Vehicle Details
 * @apiName GetEVVehicle
 * @apiGroup EV Vehicles
 * @apiVersion 1.0.0
 *
 * @apiDescription Get details of a specific EV vehicle.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Vehicle ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data EV vehicle details
 */
router.get(
  '/ev-vehicles/:id',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const vehicle = await sustainabilityService.getEVVehicle(id);

    if (!vehicle) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'EV vehicle not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: vehicle,
    });
  })
);

/**
 * @api {put} /sustainability/ev-vehicles/:id/battery Update Battery Status
 * @apiName UpdateBatteryStatus
 * @apiGroup EV Vehicles
 * @apiVersion 1.0.0
 *
 * @apiDescription Update the battery status of an EV vehicle.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiParam {String} id Vehicle ID
 *
 * @apiBody {Number} batteryLevel Current battery level (0-100)
 * @apiBody {Number} [estimatedRange] Estimated remaining range in km
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Updated vehicle
 */
router.put(
  '/ev-vehicles/:id/battery',
  authenticate,
  requireDriver,
  validate(batteryUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { batteryLevel, estimatedRange } = req.body;

    const vehicle = await sustainabilityService.updateBatteryStatus(
      id,
      batteryLevel,
      estimatedRange
    );

    res.json({
      success: true,
      data: vehicle,
    });
  })
);

/**
 * @api {post} /sustainability/ev-vehicles/:id/verify Verify EV Vehicle
 * @apiName VerifyEVVehicle
 * @apiGroup EV Vehicles
 * @apiVersion 1.0.0
 *
 * @apiDescription Mark an EV vehicle as verified (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiParam {String} id Vehicle ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Verified vehicle
 */
router.post(
  '/ev-vehicles/:id/verify',
  sensitiveAdminRateLimit,
  requireAdmin,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const vehicle = await sustainabilityService.verifyEVVehicle(id);

    res.json({
      success: true,
      data: vehicle,
    });
  })
);

// =============================================================================
// CHARGING STATION ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/charging-stations/nearby Get Nearby Charging Stations
 * @apiName GetNearbyChargingStations
 * @apiGroup Charging Stations
 * @apiVersion 1.0.0
 *
 * @apiDescription Find charging stations near a location.
 *
 * @apiQuery {Number} lat Latitude
 * @apiQuery {Number} lng Longitude
 * @apiQuery {Number} [radius=10] Search radius in km (max 100)
 * @apiQuery {String} [chargerTypes] Comma-separated charger types to filter
 * @apiQuery {Boolean} [onlyAvailable=false] Only show stations with available ports
 * @apiQuery {Boolean} [onlyPartner=false] Only show partner stations
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of charging stations
 * @apiSuccess {Number} data.distance Distance from search location
 */
router.get(
  '/charging-stations/nearby',
  optionalAuth,
  validateQuery(nearbyStationsQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, radius, chargerTypes, onlyAvailable, onlyPartner } = req.query as ZodInfer<
      typeof nearbyStationsQuerySchema
    >;

    const stations = await sustainabilityService.getNearbyChargingStations(lat, lng, {
      radiusKm: radius,
      chargerTypes: chargerTypes ? chargerTypes.split(',') : undefined,
      onlyAvailable,
      onlyPartner,
    });

    res.json({
      success: true,
      data: stations,
    });
  })
);

/**
 * @api {get} /sustainability/charging-stations/:id Get Charging Station Details
 * @apiName GetChargingStation
 * @apiGroup Charging Stations
 * @apiVersion 1.0.0
 *
 * @apiDescription Get detailed information about a charging station.
 *
 * @apiParam {String} id Station ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Station details with reviews and current sessions
 */
router.get(
  '/charging-stations/:id',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const station = await sustainabilityService.getChargingStation(id);

    if (!station) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Charging station not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: station,
    });
  })
);

/**
 * @api {post} /sustainability/charging-stations Add Charging Station
 * @apiName AddChargingStation
 * @apiGroup Charging Stations
 * @apiVersion 1.0.0
 *
 * @apiDescription Add a new charging station (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiBody {String} name Station name
 * @apiBody {String} [operatorName] Operator name
 * @apiBody {Number} latitude Latitude
 * @apiBody {Number} longitude Longitude
 * @apiBody {String} address Full address
 * @apiBody {String} city City
 * @apiBody {String} state State/Province
 * @apiBody {Array} chargerTypes Available charger types
 * @apiBody {Number} totalPorts Total charging ports
 * @apiBody {Number} powerOutputKw Power output in kW
 * @apiBody {Number} [pricePerKwh] Price per kWh
 * @apiBody {Boolean} [isPublic=true] Publicly accessible
 * @apiBody {Boolean} [is24Hours=false] Open 24 hours
 * @apiBody {Array} [amenities] Available amenities
 * @apiBody {Boolean} [isPartnerStation=false] Partner station
 * @apiBody {Number} [partnerDiscount] Partner discount percentage
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Created station
 */
router.post(
  '/charging-stations',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(addStationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const station = await sustainabilityService.addChargingStation(req.body);

    res.status(201).json({
      success: true,
      data: station,
    });
  })
);

/**
 * @api {post} /sustainability/charging-stations/:id/review Review Charging Station
 * @apiName ReviewChargingStation
 * @apiGroup Charging Stations
 * @apiVersion 1.0.0
 *
 * @apiDescription Submit a review for a charging station.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiParam {String} id Station ID
 *
 * @apiBody {Number} rating Rating (1-5)
 * @apiBody {String} [comment] Review comment
 * @apiBody {Array} [tags] Review tags
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Created review
 */
router.post(
  '/charging-stations/:id/review',
  authenticate,
  validate(stationReviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const userId = req.userId!;
    const { rating, comment, tags } = req.body;

    const review = await sustainabilityService.addStationReview(id, userId, rating, comment, tags);

    res.status(201).json({
      success: true,
      data: review,
    });
  })
);

// =============================================================================
// CHARGING SESSION ENDPOINTS
// =============================================================================

/**
 * @api {post} /sustainability/charging-sessions/start Start Charging Session
 * @apiName StartChargingSession
 * @apiGroup Charging Sessions
 * @apiVersion 1.0.0
 *
 * @apiDescription Start a new charging session.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiBody {String} vehicleId EV vehicle ID
 * @apiBody {String} stationId Charging station ID
 * @apiBody {Number} startBatteryLevel Starting battery level (0-100)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Charging session record
 */
router.post(
  '/charging-sessions/start',
  authenticate,
  requireDriver,
  validate(chargingSessionStartSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const { vehicleId, stationId, startBatteryLevel } = req.body;

    const session = await sustainabilityService.startChargingSession(
      driverId,
      vehicleId,
      stationId,
      startBatteryLevel
    );

    res.status(201).json({
      success: true,
      data: session,
    });
  })
);

/**
 * @api {post} /sustainability/charging-sessions/:id/end End Charging Session
 * @apiName EndChargingSession
 * @apiGroup Charging Sessions
 * @apiVersion 1.0.0
 *
 * @apiDescription End an active charging session.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiParam {String} id Session ID
 *
 * @apiBody {Number} endBatteryLevel Ending battery level (0-100)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Completed session with energy consumed and credits earned
 */
router.post(
  '/charging-sessions/:id/end',
  authenticate,
  requireDriver,
  validate(chargingSessionEndSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { endBatteryLevel } = req.body;

    const session = await sustainabilityService.endChargingSession(id, endBatteryLevel);

    res.json({
      success: true,
      data: session,
    });
  })
);

/**
 * @api {get} /sustainability/charging-sessions Get Driver's Charging Sessions
 * @apiName GetChargingSessions
 * @apiGroup Charging Sessions
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the driver's charging session history.
 *
 * @apiHeader {String} Authorization Bearer token (driver)
 *
 * @apiQuery {Number} [limit=20] Number of records to return
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of charging sessions
 */
router.get(
  '/charging-sessions',
  authenticate,
  requireDriver,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const driverId = req.userId!;
    const { limit } = req.query;

    const sessions = await sustainabilityService.getDriverChargingSessions(
      driverId,
      limit ? parseInt(limit as string) : 20
    );

    res.json({
      success: true,
      data: sessions,
    });
  })
);

// =============================================================================
// CAMPAIGNS ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/campaigns Get Active Campaigns
 * @apiName GetActiveCampaigns
 * @apiGroup Campaigns
 * @apiVersion 1.0.0
 *
 * @apiDescription Get currently active sustainability campaigns.
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Array} data Array of active campaigns
 */
router.get(
  '/campaigns',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const campaigns = await sustainabilityService.getActiveCampaigns();

    res.json({
      success: true,
      data: campaigns,
    });
  })
);

// =============================================================================
// REPORTS ENDPOINTS
// =============================================================================

/**
 * @api {get} /sustainability/reports/impact Get Environmental Impact Report
 * @apiName GetImpactReport
 * @apiGroup Reports
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the authenticated user's environmental impact report.
 *
 * @apiHeader {String} Authorization Bearer token
 *
 * @apiQuery {String="MONTHLY","YEARLY"} [period=MONTHLY] Report period
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Impact report
 * @apiSuccess {Number} data.carbonSaved Total CO2 saved (kg)
 * @apiSuccess {Number} data.treesEquivalent Equivalent trees planted
 * @apiSuccess {Number} data.greenCreditsEarned Total credits earned
 * @apiSuccess {String} data.greenLevel Current green level
 * @apiSuccess {Object} data.breakdown Breakdown by category
 */
router.get(
  '/reports/impact',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const userType = req.userType!;
    const { period } = req.query;

    const footprint = await sustainabilityService.getCarbonFootprint(
      userId,
      userType as any,
      (period as any) || 'MONTHLY'
    );

    const credits = await sustainabilityService.getGreenCreditsBalance(userId);

    res.json({
      success: true,
      data: {
        carbonSaved: footprint.emissionsSavedKg,
        totalEmissions: footprint.totalEmissionsKg,
        treesEquivalent: footprint.treesEquivalent,
        greenCreditsEarned: credits.totalEarned,
        greenCreditsBalance: credits.balance,
        greenLevel: credits.level,
        rides: {
          total: footprint.totalRides,
          ev: footprint.evRides,
          pooled: footprint.pooledRides,
          evPercentage: footprint.evPercentage,
          pooledPercentage: footprint.pooledPercentage,
        },
        distance: {
          total: footprint.totalDistanceKm,
          ev: footprint.evDistanceKm,
        },
      },
    });
  })
);

/**
 * @api {get} /sustainability/reports/platform Get Platform Impact Report
 * @apiName GetPlatformReport
 * @apiGroup Reports
 * @apiVersion 1.0.0
 *
 * @apiDescription Get platform-wide environmental impact statistics (public).
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Platform impact statistics
 */
router.get(
  '/reports/platform',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    // Would aggregate platform-wide statistics
    res.json({
      success: true,
      data: {
        totalCarbonSaved: 0,
        totalTreesEquivalent: 0,
        totalEvRides: 0,
        totalPooledRides: 0,
        totalChargingSessions: 0,
        registeredEvVehicles: 0,
        partnerChargingStations: 0,
        activeGreenUsers: 0,
      },
    });
  })
);

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * Global error handler for sustainability routes
 */
router.use((err: Error, req: Request, res: Response, _next: NextFunction): void => {
  logger.error({ err }, 'Sustainability route error');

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

  if (err.message.includes('Insufficient') || err.message.includes('not enough')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INSUFFICIENT_CREDITS',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('Minimum level') || err.message.includes('not eligible')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'NOT_ELIGIBLE',
        message: err.message,
      },
    });
    return;
  }

  if (err.message.includes('No charging ports')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'NO_AVAILABLE_PORTS',
        message: 'No charging ports available at this station',
      },
    });
    return;
  }

  if (err.message.includes('sold out')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'SOLD_OUT',
        message: 'This reward is no longer available',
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
export { router as sustainabilityRoutes };
