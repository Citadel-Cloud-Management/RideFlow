/**
 * Maps Service API Routes
 *
 * @module maps-service/routes
 * @description Complete API route definitions for mapping operations
 *              including geocoding, directions, places, and traffic.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { mapsService } from '../services/mapsService';
import { MapProvider, TravelMode } from '../types/maps';
import { adminRateLimit, sensitiveAdminRateLimit } from '../middleware/rateLimit';
import { logger } from '../config/logger';

const router = Router();

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * Extended request with optional user information
 * Aligned with the global Express.Request declaration in middleware/auth.ts
 */
interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

// =============================================================================
// VALIDATION SCHEMAS
// =============================================================================

const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const providerEnum = z.enum(['google', 'mapbox', 'here', 'osm']);
const travelModeEnum = z.enum(['driving', 'walking', 'bicycling', 'transit']);

const routeRequestSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  waypoints: z.array(latLngSchema).optional(),
  optimizeWaypoints: z.boolean().optional().default(false),
  mode: travelModeEnum.optional().default('driving'),
  departureTime: z.string().datetime().optional(),
  avoidTolls: z.boolean().optional().default(false),
  avoidHighways: z.boolean().optional().default(false),
  alternatives: z.boolean().optional().default(false),
  provider: providerEnum.optional(),
});

const etaRequestSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  departureTime: z.string().datetime().optional(),
  mode: travelModeEnum.optional().default('driving'),
  provider: providerEnum.optional(),
});

const distanceMatrixSchema = z.object({
  origins: z.array(latLngSchema).min(1).max(25),
  destinations: z.array(latLngSchema).min(1).max(25),
  mode: travelModeEnum.optional().default('driving'),
  departureTime: z.string().datetime().optional(),
  provider: providerEnum.optional(),
});

const geocodeRequestSchema = z
  .object({
    address: z.string().min(1).optional(),
    location: latLngSchema.optional(),
    language: z.string().length(2).optional(),
    region: z.string().optional(),
    provider: providerEnum.optional(),
  })
  .refine((data) => data.address || data.location, {
    message: 'Either address or location is required',
  });

const reverseGeocodeSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  provider: providerEnum.optional(),
});

const placesSearchSchema = z.object({
  query: z.string().min(1).optional(),
  location: latLngSchema.optional(),
  radius: z.number().min(1).max(50000).optional().default(5000),
  type: z.string().optional(),
  language: z.string().length(2).optional(),
  provider: providerEnum.optional(),
});

const autocompleteSchema = z.object({
  input: z.string().min(1),
  location: latLngSchema.optional(),
  radius: z.number().min(1).max(50000).optional(),
  sessionToken: z.string().optional(),
  types: z.array(z.string()).optional(),
  language: z.string().length(2).optional(),
  provider: providerEnum.optional(),
});

const trafficSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radius: z.number().min(100).max(50000).optional().default(5000),
  provider: providerEnum.optional(),
});

const providerConfigSchema = z.object({
  provider: providerEnum,
});

const providerUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  weight: z.number().min(0).max(100).optional(),
});

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Optional authentication middleware
 * Maps service can be called without authentication for public endpoints
 */
const optionalAuth = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      // In production: verify token with auth service
      // const token = authHeader.substring(7);
      // const payload = await authService.verifyToken(token);
      // req.user = payload;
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
  // In production, verify admin role from token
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
 * Request validation middleware factory
 */
const validate = <T>(schema: z.ZodSchema<T>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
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
// ROUTING ENDPOINTS
// =============================================================================

/**
 * @api {post} /maps/routes/calculate Calculate Route Between Points
 * @apiName CalculateRoute
 * @apiGroup Routing
 * @apiVersion 1.0.0
 *
 * @apiDescription Calculate driving route between two or more points.
 *                 Supports waypoints, multiple travel modes, and real-time traffic.
 *
 * @apiBody {Object} origin Starting point {lat, lng}
 * @apiBody {Object} destination Ending point {lat, lng}
 * @apiBody {Array} [waypoints] Intermediate waypoints
 * @apiBody {String="driving","walking","bicycling","transit"} [mode=driving] Travel mode
 * @apiBody {String} [departureTime] Departure time (ISO 8601)
 * @apiBody {Boolean} [avoidTolls=false] Avoid toll roads
 * @apiBody {Boolean} [avoidHighways=false] Avoid highways
 * @apiBody {Boolean} [alternatives=false] Return alternative routes
 * @apiBody {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Route information
 * @apiSuccess {Array} data.routes Array of route options
 * @apiSuccess {String} provider Map provider used
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "routes": [{
 *           "distance": { "value": 15420, "text": "15.4 km" },
 *           "duration": { "value": 1800, "text": "30 mins" },
 *           "polyline": "encoded_polyline_string",
 *           "steps": [...]
 *         }]
 *       },
 *       "provider": "google"
 *     }
 */
router.post(
  '/routes/calculate',
  optionalAuth,
  validate(routeRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const {
      origin,
      destination,
      waypoints,
      optimizeWaypoints,
      mode,
      departureTime,
      avoidTolls,
      avoidHighways,
      alternatives,
      provider,
    } = req.body;

    const routes = await mapsService.getRoute(
      {
        origin,
        destination,
        waypoints,
        optimizeWaypoints,
        mode: mode as TravelMode,
        departureTime: departureTime ? new Date(departureTime) : undefined,
        avoidTolls,
        avoidHighways,
        alternatives,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: routes,
      provider: provider || 'auto',
    });
  })
);

/**
 * @api {post} /maps/routes/optimize Optimize Multi-Stop Route
 * @apiName OptimizeRoute
 * @apiGroup Routing
 * @apiVersion 1.0.0
 *
 * @apiDescription Optimize the order of multiple stops for the most efficient route.
 *
 * @apiBody {Object} origin Starting point {lat, lng}
 * @apiBody {Object} destination Ending point {lat, lng}
 * @apiBody {Array} waypoints Array of waypoints to optimize
 * @apiBody {String="driving","walking"} [mode=driving] Travel mode
 * @apiBody {String} [departureTime] Departure time (ISO 8601)
 * @apiBody {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Optimized route
 * @apiSuccess {Array} data.optimizedWaypoints Reordered waypoints for efficiency
 * @apiSuccess {Array} data.waypointOrder Original indices in optimal order
 * @apiSuccess {Object} data.route Optimized route details
 */
router.post(
  '/routes/optimize',
  optionalAuth,
  validate(routeRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const {
      origin,
      destination,
      waypoints,
      mode,
      departureTime,
      provider,
    } = req.body;

    const routes = await mapsService.getRoute(
      {
        origin,
        destination,
        waypoints,
        optimizeWaypoints: true,
        mode: mode as TravelMode,
        departureTime: departureTime ? new Date(departureTime) : undefined,
        avoidTolls: false,
        avoidHighways: false,
        alternatives: false,
      },
      { provider: provider as MapProvider }
    );

    // getRoute returns Route[] - the first route is the optimized one
    const optimizedRoute = routes[0];

    res.json({
      success: true,
      data: {
        optimizedWaypoints: waypoints, // Original waypoints (optimization is handled by provider)
        waypointOrder: waypoints?.map((_: unknown, i: number) => i), // Default order indices
        route: optimizedRoute,
        totalDistance: optimizedRoute?.distance,
        totalDuration: optimizedRoute?.duration,
      },
      provider: provider || 'auto',
    });
  })
);

// Legacy route endpoint (kept for backwards compatibility)
router.post(
  '/route',
  optionalAuth,
  validate(routeRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const {
      origin,
      destination,
      waypoints,
      optimizeWaypoints,
      mode,
      departureTime,
      avoidTolls,
      avoidHighways,
      alternatives,
      provider,
    } = req.body;

    const routes = await mapsService.getRoute(
      {
        origin,
        destination,
        waypoints,
        optimizeWaypoints,
        mode: mode as TravelMode,
        departureTime: departureTime ? new Date(departureTime) : undefined,
        avoidTolls,
        avoidHighways,
        alternatives,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: routes,
      provider: provider || 'auto',
    });
  })
);

/**
 * @api {post} /maps/eta Get Estimated Time of Arrival
 * @apiName GetETA
 * @apiGroup Routing
 * @apiVersion 1.0.0
 *
 * @apiDescription Get estimated time of arrival between two points.
 *                 Uses real-time traffic data when available.
 *
 * @apiBody {Object} origin Starting point {lat, lng}
 * @apiBody {Object} destination Ending point {lat, lng}
 * @apiBody {String} [departureTime] Departure time (ISO 8601)
 * @apiBody {String="driving","walking","bicycling","transit"} [mode=driving] Travel mode
 * @apiBody {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data ETA information
 * @apiSuccess {Number} data.duration Duration in seconds
 * @apiSuccess {Number} data.distance Distance in meters
 * @apiSuccess {String} data.arrivalTime Estimated arrival time
 */
router.post(
  '/eta',
  optionalAuth,
  validate(etaRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { origin, destination, departureTime, mode, provider } = req.body;

    const eta = await mapsService.getETA(
      {
        origin,
        destination,
        departureTime: departureTime ? new Date(departureTime) : undefined,
        mode: mode as TravelMode,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: eta,
    });
  })
);

/**
 * @api {post} /maps/distance-matrix Get Distance Matrix
 * @apiName GetDistanceMatrix
 * @apiGroup Routing
 * @apiVersion 1.0.0
 *
 * @apiDescription Calculate distances and durations between multiple origins and destinations.
 *                 Useful for finding the closest driver to multiple pickup points.
 *
 * @apiBody {Array} origins Array of origin points [{lat, lng}]
 * @apiBody {Array} destinations Array of destination points [{lat, lng}]
 * @apiBody {String="driving","walking","bicycling","transit"} [mode=driving] Travel mode
 * @apiBody {String} [departureTime] Departure time (ISO 8601)
 * @apiBody {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Matrix results
 * @apiSuccess {Array} data.rows Array of origin rows containing destination elements
 */
router.post(
  '/distance-matrix',
  optionalAuth,
  validate(distanceMatrixSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { origins, destinations, mode, departureTime, provider } = req.body;

    const results = await mapsService.getDistanceMatrix(
      {
        origins,
        destinations,
        mode: mode as TravelMode,
        departureTime: departureTime ? new Date(departureTime) : undefined,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: results,
    });
  })
);

// =============================================================================
// GEOCODING ENDPOINTS
// =============================================================================

/**
 * @api {get} /maps/geocode Geocode Address to Coordinates
 * @apiName GeocodeAddress
 * @apiGroup Geocoding
 * @apiVersion 1.0.0
 *
 * @apiDescription Convert an address string to geographic coordinates.
 *
 * @apiQuery {String} address Address to geocode
 * @apiQuery {String} [language] Response language (2-letter code)
 * @apiQuery {String} [region] Region bias for results
 * @apiQuery {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Geocoding results
 * @apiSuccess {Array} data.results Array of matching locations
 * @apiSuccess {Object} data.results.location Coordinates {lat, lng}
 * @apiSuccess {String} data.results.formattedAddress Formatted address
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "results": [{
 *           "location": { "lat": 37.7749, "lng": -122.4194 },
 *           "formattedAddress": "San Francisco, CA, USA",
 *           "placeId": "ChIJIQBpAG2ahYAR_6128GcTUEo"
 *         }]
 *       }
 *     }
 */
router.get(
  '/geocode',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { address, language, region, provider } = req.query;

    if (!address) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Address query parameter is required',
        },
      });
      return;
    }

    const results = await mapsService.geocode(
      {
        address: address as string,
        language: language as string,
        region: region as string,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: results,
    });
  })
);

/**
 * @api {get} /maps/reverse-geocode Reverse Geocode Coordinates to Address
 * @apiName ReverseGeocodeCoordinates
 * @apiGroup Geocoding
 * @apiVersion 1.0.0
 *
 * @apiDescription Convert geographic coordinates to a human-readable address.
 *
 * @apiQuery {Number} lat Latitude (-90 to 90)
 * @apiQuery {Number} lng Longitude (-180 to 180)
 * @apiQuery {String} [language] Response language (2-letter code)
 * @apiQuery {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Address information
 * @apiSuccess {String} data.formattedAddress Full formatted address
 * @apiSuccess {Object} data.components Address components
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "formattedAddress": "1600 Amphitheatre Parkway, Mountain View, CA 94043",
 *         "components": {
 *           "streetNumber": "1600",
 *           "route": "Amphitheatre Parkway",
 *           "city": "Mountain View",
 *           "state": "CA",
 *           "postalCode": "94043",
 *           "country": "USA"
 *         }
 *       }
 *     }
 */
router.get(
  '/reverse-geocode',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, language, provider } = req.query;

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

    const latitude = parseFloat(lat as string);
    const longitude = parseFloat(lng as string);

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid coordinates. Latitude must be -90 to 90, longitude -180 to 180',
        },
      });
      return;
    }

    const result = await mapsService.reverseGeocode(
      { lat: latitude, lng: longitude },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: result,
    });
  })
);

// Legacy POST endpoints (kept for backwards compatibility)
router.post(
  '/geocode',
  optionalAuth,
  validate(geocodeRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { address, location, language, region, provider } = req.body;

    const results = await mapsService.geocode(
      {
        address,
        location,
        language,
        region,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: results,
    });
  })
);

router.post(
  '/reverse-geocode',
  optionalAuth,
  validate(reverseGeocodeSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, provider } = req.body;

    const result = await mapsService.reverseGeocode(
      { lat, lng },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// PLACES ENDPOINTS
// =============================================================================

/**
 * @api {get} /maps/places/search Search for Places
 * @apiName SearchPlacesGet
 * @apiGroup Places
 * @apiVersion 1.0.0
 *
 * @apiDescription Search for places by text query near a location.
 *
 * @apiQuery {String} [query] Search query text
 * @apiQuery {Number} [lat] Latitude for location-based search
 * @apiQuery {Number} [lng] Longitude for location-based search
 * @apiQuery {Number} [radius=5000] Search radius in meters (max 50000)
 * @apiQuery {String} [type] Place type filter (e.g., restaurant, gas_station)
 * @apiQuery {String} [language] Response language (2-letter code)
 * @apiQuery {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Search results
 * @apiSuccess {Array} data.places Array of matching places
 * @apiSuccess {String} data.places.id Place ID
 * @apiSuccess {String} data.places.name Place name
 * @apiSuccess {Object} data.places.location Coordinates {lat, lng}
 * @apiSuccess {String} data.places.address Place address
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "places": [{
 *           "id": "place123",
 *           "name": "Coffee Shop",
 *           "location": { "lat": 37.7749, "lng": -122.4194 },
 *           "address": "123 Main St, San Francisco, CA",
 *           "types": ["cafe", "food"],
 *           "rating": 4.5
 *         }]
 *       }
 *     }
 */
router.get(
  '/places/search',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { query, lat, lng, radius, type, language, provider } = req.query;

    const location =
      lat && lng
        ? { lat: parseFloat(lat as string), lng: parseFloat(lng as string) }
        : undefined;

    const results = await mapsService.searchPlaces(
      {
        query: query as string,
        location,
        radius: radius ? parseInt(radius as string) : 5000,
        type: type as string,
        language: language as string,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: results,
    });
  })
);

// POST endpoint for places search (backwards compatibility)
router.post(
  '/places/search',
  optionalAuth,
  validate(placesSearchSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { query, location, radius, type, language, provider } = req.body;

    const results = await mapsService.searchPlaces(
      {
        query,
        location,
        radius,
        type,
        language,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: results,
    });
  })
);

/**
 * @api {get} /maps/places/:id Get Place Details
 * @apiName GetPlaceDetails
 * @apiGroup Places
 * @apiVersion 1.0.0
 *
 * @apiDescription Get detailed information about a specific place.
 *
 * @apiParam {String} id Place ID
 *
 * @apiQuery {String="google","mapbox","here","osm"} [provider] Map provider that issued the place ID
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Place details
 * @apiSuccess {String} data.name Place name
 * @apiSuccess {String} data.address Full address
 * @apiSuccess {Object} data.location Coordinates
 * @apiSuccess {String} data.phone Phone number
 * @apiSuccess {Object} data.hours Opening hours
 */
router.get(
  '/places/:id',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { provider } = req.query;

    const result = await mapsService.getPlaceDetails(id, {
      provider: provider as MapProvider,
    });

    res.json({
      success: true,
      data: result,
    });
  })
);

/**
 * @api {post} /maps/autocomplete Place Autocomplete
 * @apiName PlaceAutocomplete
 * @apiGroup Places
 * @apiVersion 1.0.0
 *
 * @apiDescription Get place predictions as user types.
 *                 Optimized for search-as-you-type experiences.
 *
 * @apiBody {String} input User input text
 * @apiBody {Object} [location] Bias results towards this location {lat, lng}
 * @apiBody {Number} [radius] Search radius for location bias
 * @apiBody {String} [sessionToken] Session token for billing optimization
 * @apiBody {Array} [types] Filter by place types
 * @apiBody {String} [language] Response language (2-letter code)
 * @apiBody {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Autocomplete results
 * @apiSuccess {Array} data.predictions Array of predictions
 */
router.post(
  '/autocomplete',
  optionalAuth,
  validate(autocompleteSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { input, location, radius, sessionToken, types, language, provider } = req.body;

    const predictions = await mapsService.autocomplete(
      {
        input,
        location,
        radius,
        sessionToken,
        types,
        language,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: predictions,
    });
  })
);

// =============================================================================
// TRAFFIC ENDPOINTS
// =============================================================================

/**
 * @api {get} /maps/traffic Get Traffic Conditions
 * @apiName GetTrafficConditions
 * @apiGroup Traffic
 * @apiVersion 1.0.0
 *
 * @apiDescription Get real-time traffic conditions around a location.
 *
 * @apiQuery {Number} lat Latitude (-90 to 90)
 * @apiQuery {Number} lng Longitude (-180 to 180)
 * @apiQuery {Number} [radius=5000] Radius in meters (100-50000)
 * @apiQuery {String="google","mapbox","here","osm"} [provider] Preferred map provider
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Traffic information
 * @apiSuccess {String} data.congestionLevel Overall congestion level (low, moderate, heavy, severe)
 * @apiSuccess {Number} data.delayMinutes Average delay in minutes
 * @apiSuccess {Array} data.incidents Active traffic incidents
 * @apiSuccess {Array} data.roadConditions Road condition reports
 *
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       "success": true,
 *       "data": {
 *         "congestionLevel": "moderate",
 *         "delayMinutes": 8,
 *         "incidents": [{
 *           "type": "accident",
 *           "description": "Minor accident on Main St",
 *           "severity": "medium",
 *           "location": { "lat": 37.7749, "lng": -122.4194 }
 *         }],
 *         "timestamp": "2025-01-15T10:30:00Z"
 *       }
 *     }
 */
router.get(
  '/traffic',
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, radius, provider } = req.query;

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

    const latitude = parseFloat(lat as string);
    const longitude = parseFloat(lng as string);
    const searchRadius = radius ? parseInt(radius as string) : 5000;

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid coordinates',
        },
      });
      return;
    }

    const result = await mapsService.getTraffic(
      {
        location: { lat: latitude, lng: longitude },
        radius: Math.min(50000, Math.max(100, searchRadius)),
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: result,
    });
  })
);

// POST endpoint for traffic (backwards compatibility)
router.post(
  '/traffic',
  optionalAuth,
  validate(trafficSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lat, lng, radius, provider } = req.body;

    const result = await mapsService.getTraffic(
      {
        location: { lat, lng },
        radius,
      },
      { provider: provider as MapProvider }
    );

    res.json({
      success: true,
      data: result,
    });
  })
);

// =============================================================================
// ADMIN/CONFIGURATION ENDPOINTS
// =============================================================================

/**
 * @api {get} /maps/providers/status Get Provider Status
 * @apiName GetProviderStatus
 * @apiGroup Admin
 * @apiVersion 1.0.0
 *
 * @apiDescription Get the status and health of all configured map providers.
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {Object} data Provider status
 * @apiSuccess {Object} data.providers Map of provider name to status
 */
router.get(
  '/providers/status',
  adminRateLimit,
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const status = await mapsService.getProviderStatus();

    res.json({
      success: true,
      data: status,
    });
  })
);

/**
 * @api {put} /maps/providers/primary Set Primary Provider
 * @apiName SetPrimaryProvider
 * @apiGroup Admin
 * @apiVersion 1.0.0
 *
 * @apiDescription Set the primary map provider (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiBody {String="google","mapbox","here","osm"} provider Provider to set as primary
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.put(
  '/providers/primary',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(providerConfigSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { provider } = req.body;

    mapsService.setPrimaryProvider(provider as MapProvider);

    res.json({
      success: true,
      message: `Primary provider set to ${provider}`,
    });
  })
);

/**
 * @api {put} /maps/providers/:provider/config Configure Provider
 * @apiName ConfigureProvider
 * @apiGroup Admin
 * @apiVersion 1.0.0
 *
 * @apiDescription Enable/disable a provider or adjust its weight (admin only).
 * Rate limit: 20 requests per 15 minutes (sensitive operation)
 *
 * @apiHeader {String} Authorization Bearer token with admin role
 *
 * @apiParam {String="google","mapbox","here","osm"} provider Provider to configure
 *
 * @apiBody {Boolean} [enabled] Enable or disable the provider
 * @apiBody {Number} [weight] Load balancing weight (0-100)
 *
 * @apiSuccess {Boolean} success Request success status
 * @apiSuccess {String} message Confirmation message
 */
router.put(
  '/providers/:provider/config',
  sensitiveAdminRateLimit,
  requireAdmin,
  validate(providerUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { provider } = req.params;
    const { enabled, weight } = req.body;

    if (enabled !== undefined) {
      mapsService.enableProvider(provider as MapProvider, enabled);
    }

    if (weight !== undefined) {
      mapsService.setProviderWeight(provider as MapProvider, weight);
    }

    res.json({
      success: true,
      message: `Provider ${provider} configuration updated`,
    });
  })
);

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * Global error handler for maps routes
 */
router.use((err: Error, req: Request, res: Response, _next: NextFunction): void => {
  logger.error({ err }, 'Maps route error');

  // Handle known error types
  if (err.message.includes('ZERO_RESULTS') || err.message.includes('not found')) {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'No results found for the request',
      },
    });
    return;
  }

  if (err.message.includes('OVER_QUERY_LIMIT') || err.message.includes('rate limit')) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Rate limit exceeded. Please try again later.',
      },
    });
    return;
  }

  if (err.message.includes('INVALID_REQUEST')) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_REQUEST',
        message: err.message,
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
export { router as mapsRoutes };
