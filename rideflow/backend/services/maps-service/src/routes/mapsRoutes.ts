import { Router, Request, Response } from 'express';
import { mapsService } from '../services/mapsService';
import { z } from 'zod';
import { MapProvider, TravelMode } from '../types/maps';
import {
  authenticate,
  geocodingRateLimit,
  routingRateLimit,
  autocompleteRateLimit,
  placesRateLimit,
  requireRole,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// Apply authentication to all routes
router.use(authenticate);

// Validation schemas
const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const routeSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  waypoints: z.array(latLngSchema).optional(),
  optimizeWaypoints: z.boolean().optional(),
  mode: z.enum(['driving', 'walking', 'bicycling', 'transit']).optional(),
  departureTime: z.string().datetime().optional(),
  avoidTolls: z.boolean().optional(),
  avoidHighways: z.boolean().optional(),
  alternatives: z.boolean().optional(),
  provider: z.enum(['google', 'mapbox', 'here', 'osm']).optional(),
});

const etaSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  departureTime: z.string().datetime().optional(),
  mode: z.enum(['driving', 'walking', 'bicycling', 'transit']).optional(),
  provider: z.enum(['google', 'mapbox', 'here', 'osm']).optional(),
});

const geocodeSchema = z.object({
  address: z.string().optional(),
  location: latLngSchema.optional(),
  language: z.string().optional(),
  region: z.string().optional(),
  provider: z.enum(['google', 'mapbox', 'here', 'osm']).optional(),
});

const placesSchema = z.object({
  query: z.string().optional(),
  location: latLngSchema.optional(),
  radius: z.number().optional(),
  type: z.string().optional(),
  language: z.string().optional(),
  provider: z.enum(['google', 'mapbox', 'here', 'osm']).optional(),
});

const autocompleteSchema = z.object({
  input: z.string().min(1),
  location: latLngSchema.optional(),
  radius: z.number().optional(),
  sessionToken: z.string().optional(),
  types: z.array(z.string()).optional(),
  language: z.string().optional(),
  provider: z.enum(['google', 'mapbox', 'here', 'osm']).optional(),
});

// ============================================
// ROUTING ENDPOINTS
// ============================================

// POST /maps/route - Get route directions
router.post('/route', routingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const validated = routeSchema.parse(req.body);

  const routes = await mapsService.getRoute({
    origin: validated.origin,
    destination: validated.destination,
    waypoints: validated.waypoints,
    optimizeWaypoints: validated.optimizeWaypoints,
    mode: validated.mode as TravelMode,
    departureTime: validated.departureTime ? new Date(validated.departureTime) : undefined,
    avoidTolls: validated.avoidTolls,
    avoidHighways: validated.avoidHighways,
    alternatives: validated.alternatives,
  }, {
    provider: validated.provider as MapProvider,
  });

  res.json({
    success: true,
    data: routes,
    provider: validated.provider || 'auto',
  });
}));

// POST /maps/eta - Get estimated time of arrival
router.post('/eta', routingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const validated = etaSchema.parse(req.body);

  const eta = await mapsService.getETA({
    origin: validated.origin,
    destination: validated.destination,
    departureTime: validated.departureTime ? new Date(validated.departureTime) : undefined,
    mode: validated.mode as TravelMode,
  }, {
    provider: validated.provider as MapProvider,
  });

  res.json({
    success: true,
    data: eta,
  });
}));

// POST /maps/distance-matrix - Get distance matrix
router.post('/distance-matrix', routingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const { origins, destinations, mode, departureTime, provider } = req.body;

  if (!origins || !destinations || origins.length === 0 || destinations.length === 0) {
    res.status(400).json({ error: 'Origins and destinations are required' });
    return;
  }

  const results = await mapsService.getDistanceMatrix({
    origins,
    destinations,
    mode: mode as TravelMode,
    departureTime: departureTime ? new Date(departureTime) : undefined,
  }, {
    provider: provider as MapProvider,
  });

  res.json({
    success: true,
    data: results,
  });
}));

// ============================================
// GEOCODING ENDPOINTS
// ============================================

// POST /maps/geocode - Forward geocode
router.post('/geocode', geocodingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const validated = geocodeSchema.parse(req.body);

  if (!validated.address && !validated.location) {
    res.status(400).json({ error: 'Either address or location is required' });
    return;
  }

  const results = await mapsService.geocode({
    address: validated.address,
    location: validated.location,
    language: validated.language,
    region: validated.region,
  }, {
    provider: validated.provider as MapProvider,
  });

  res.json({
    success: true,
    data: results,
  });
}));

// POST /maps/reverse-geocode - Reverse geocode
router.post('/reverse-geocode', geocodingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng, provider } = req.body;

  if (lat === undefined || lng === undefined) {
    res.status(400).json({ error: 'lat and lng are required' });
    return;
  }

  const result = await mapsService.reverseGeocode({ lat, lng }, {
    provider: provider as MapProvider,
  });

  res.json({
    success: true,
    data: result,
  });
}));

// ============================================
// PLACES ENDPOINTS
// ============================================

// POST /maps/places/search - Search places
router.post('/places/search', placesRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const validated = placesSchema.parse(req.body);

  const results = await mapsService.searchPlaces({
    query: validated.query,
    location: validated.location,
    radius: validated.radius,
    type: validated.type,
    language: validated.language,
  }, {
    provider: validated.provider as MapProvider,
  });

  res.json({
    success: true,
    data: results,
  });
}));

// GET /maps/places/:id - Get place details
router.get('/places/:id', placesRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { provider } = req.query;

  const result = await mapsService.getPlaceDetails(id, {
    provider: provider as MapProvider,
  });

  res.json({
    success: true,
    data: result,
  });
}));

// POST /maps/autocomplete - Place autocomplete
router.post('/autocomplete', autocompleteRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const validated = autocompleteSchema.parse(req.body);

  const predictions = await mapsService.autocomplete({
    input: validated.input,
    location: validated.location,
    radius: validated.radius,
    sessionToken: validated.sessionToken,
    types: validated.types,
    language: validated.language,
  }, {
    provider: validated.provider as MapProvider,
  });

  res.json({
    success: true,
    data: predictions,
  });
}));

// ============================================
// TRAFFIC ENDPOINTS
// ============================================

// POST /maps/traffic - Get traffic info
router.post('/traffic', routingRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng, radius, provider } = req.body;

  if (lat === undefined || lng === undefined) {
    res.status(400).json({ error: 'lat and lng are required' });
    return;
  }

  const result = await mapsService.getTraffic({
    location: { lat, lng },
    radius,
  }, {
    provider: provider as MapProvider,
  });

  res.json({
    success: true,
    data: result,
  });
}));

// ============================================
// ADMIN/CONFIG ENDPOINTS
// ============================================

// GET /maps/providers/status - Get provider status
router.get('/providers/status', asyncHandler(async (req: Request, res: Response) => {
  const status = await mapsService.getProviderStatus();
  res.json({
    success: true,
    data: status,
  });
}));

// GET /maps/providers/health - Health check for all providers
router.get('/providers/health', asyncHandler(async (req: Request, res: Response) => {
  const health = await mapsService.checkProvidersHealth();
  res.json({
    success: true,
    data: health,
  });
}));

// PUT /maps/providers/primary - Set primary provider (admin only)
router.put('/providers/primary', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  const { provider } = req.body;

  if (!provider) {
    res.status(400).json({ error: 'provider is required' });
    return;
  }

  mapsService.setPrimaryProvider(provider as MapProvider);
  res.json({
    success: true,
    message: `Primary provider set to ${provider}`,
  });
}));

// PUT /maps/providers/:provider/config - Configure provider (admin only)
router.put('/providers/:provider/config', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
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
}));

export default router;
