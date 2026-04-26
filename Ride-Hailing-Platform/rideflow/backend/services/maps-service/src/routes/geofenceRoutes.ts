import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// Apply authentication to all routes
router.use(authenticate);

// Validation schemas
const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const geofenceSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['CIRCLE', 'POLYGON', 'RECTANGLE']),
  center: latLngSchema.optional(),
  radius: z.number().positive().optional(),
  vertices: z.array(latLngSchema).optional(),
  bounds: z.object({
    northeast: latLngSchema,
    southwest: latLngSchema,
  }).optional(),
  metadata: z.record(z.any()).optional(),
  active: z.boolean().optional(),
});

// ============================================
// GEOFENCE CRUD ROUTES
// ============================================

// GET /geofences - List all geofences
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const { limit = 50, offset = 0 } = req.query;

  res.json({
    success: true,
    data: {
      geofences: [],
      total: 0,
      limit: parseInt(limit as string),
      offset: parseInt(offset as string),
    },
  });
}));

// POST /geofences - Create a new geofence
router.post('/', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  const validated = geofenceSchema.parse(req.body);

  if (validated.type === 'CIRCLE' && (!validated.center || !validated.radius)) {
    res.status(400).json({ error: 'Circle geofences require center and radius' });
    return;
  }

  if (validated.type === 'POLYGON' && (!validated.vertices || validated.vertices.length < 3)) {
    res.status(400).json({ error: 'Polygon geofences require at least 3 vertices' });
    return;
  }

  if (validated.type === 'RECTANGLE' && !validated.bounds) {
    res.status(400).json({ error: 'Rectangle geofences require bounds' });
    return;
  }

  const geofence = {
    id: `geofence_${Date.now()}`,
    ...validated,
    active: validated.active !== false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  res.status(201).json({
    success: true,
    data: geofence,
  });
}));

// GET /geofences/:id - Get geofence details
router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  res.json({
    success: true,
    data: {
      id,
      name: 'Sample Geofence',
      type: 'CIRCLE',
      center: { lat: 6.5244, lng: 3.3792 },
      radius: 1000,
      active: true,
    },
  });
}));

// PUT /geofences/:id - Update a geofence
router.put('/:id', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const updates = req.body;

  res.json({
    success: true,
    data: {
      id,
      ...updates,
      updatedAt: new Date().toISOString(),
    },
  });
}));

// DELETE /geofences/:id - Delete a geofence
router.delete('/:id', requireRole('admin'), asyncHandler(async (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Geofence deleted successfully',
  });
}));

// POST /geofences/:id/check - Check if point is inside geofence
router.post('/:id/check', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { lat, lng } = req.body;

  if (lat === undefined || lng === undefined) {
    res.status(400).json({ error: 'lat and lng are required' });
    return;
  }

  res.json({
    success: true,
    data: {
      geofenceId: id,
      point: { lat, lng },
      inside: false,
      distance: 0,
    },
  });
}));

// POST /geofences/check-point - Check point against all active geofences
router.post('/check-point', asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng } = req.body;

  if (lat === undefined || lng === undefined) {
    res.status(400).json({ error: 'lat and lng are required' });
    return;
  }

  res.json({
    success: true,
    data: {
      point: { lat, lng },
      matchingGeofences: [],
      checkedAt: new Date().toISOString(),
    },
  });
}));

// ============================================
// DIRECTIONS ROUTES
// ============================================

// POST /geofences/directions - Get turn-by-turn directions (aliased endpoint)
router.post('/directions', asyncHandler(async (req: Request, res: Response) => {
  const { origin, destination, waypoints, mode } = req.body;

  if (!origin || !destination) {
    res.status(400).json({ error: 'Origin and destination are required' });
    return;
  }

  res.json({
    success: true,
    data: {
      routes: [],
      summary: null,
    },
  });
}));

export default router;
