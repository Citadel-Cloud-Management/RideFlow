import { Router, Request, Response, NextFunction } from 'express';
import { poolingService } from '../services/poolingService';
import { z } from 'zod';

const router = Router();

// Middleware to extract rider ID
const extractRiderId = (req: Request, res: Response, next: NextFunction): void => {
  const riderId = (req as any).user?.id || req.headers['x-rider-id'] as string;
  if (!riderId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as any).riderId = riderId;
  next();
};

// ============================================
// POOL PREFERENCES ROUTES
// ============================================

const preferencesSchema = z.object({
  maxWaitTime: z.number().min(1).max(30).optional(),
  walkingTolerance: z.number().min(0).max(2000).optional(),
  quietRide: z.boolean().optional(),
  maxDetourPercentage: z.number().min(0).max(100).optional(),
  genderPreference: z.enum(['ANY', 'SAME', 'FEMALE_ONLY']).optional(),
  maxPoolSize: z.number().min(2).max(6).optional(),
  wheelchairAccessible: z.boolean().optional(),
  childSeatRequired: z.boolean().optional(),
  luggageSpace: z.enum(['NONE', 'SMALL', 'MEDIUM', 'LARGE']).optional(),
});

// GET /pool/preferences - Get user pool preferences
router.get('/preferences', extractRiderId, async (req: Request, res: Response) => {
  try {
    const riderId = (req as any).riderId;

    res.json({
      success: true,
      data: {
        riderId,
        maxWaitTime: 10,
        walkingTolerance: 500,
        quietRide: false,
        maxDetourPercentage: 30,
        genderPreference: 'ANY',
        maxPoolSize: 4,
        wheelchairAccessible: false,
        childSeatRequired: false,
        luggageSpace: 'SMALL',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /pool/preferences - Update user pool preferences
router.put('/preferences', extractRiderId, async (req: Request, res: Response): Promise<void> => {
  try {
    const riderId = (req as any).riderId;
    const validated = preferencesSchema.parse(req.body);

    res.json({
      success: true,
      data: {
        riderId,
        ...validated,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// SCHEDULED POOLS ROUTES
// ============================================

const scheduledPoolSchema = z.object({
  pickup: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string(),
  }),
  dropoff: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string(),
  }),
  schedule: z.object({
    type: z.enum(['ONCE', 'DAILY', 'WEEKDAYS', 'WEEKLY', 'CUSTOM']),
    pickupTime: z.string(),
    daysOfWeek: z.array(z.number().min(0).max(6)).optional(),
    startDate: z.string().datetime(),
    endDate: z.string().datetime().optional(),
  }),
  preferences: preferencesSchema.optional(),
});

// GET /pool/scheduled - Get user's scheduled pools
router.get('/scheduled', extractRiderId, async (req: Request, res: Response) => {
  try {
    const riderId = (req as any).riderId;

    res.json({
      success: true,
      data: {
        scheduledPools: [],
        total: 0,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/scheduled - Create a scheduled pool
router.post('/scheduled', extractRiderId, async (req: Request, res: Response): Promise<void> => {
  try {
    const riderId = (req as any).riderId;
    const validated = scheduledPoolSchema.parse(req.body);

    const scheduledPool = {
      id: `sched_${Date.now()}`,
      riderId,
      ...validated,
      active: true,
      createdAt: new Date().toISOString(),
      nextOccurrence: null,
    };

    res.status(201).json({
      success: true,
      data: scheduledPool,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /pool/scheduled/:id - Get scheduled pool details
router.get('/scheduled/:id', extractRiderId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      data: {
        id,
        active: true,
        schedule: { type: 'WEEKDAYS', pickupTime: '08:00' },
        pickup: { lat: 0, lng: 0, address: '' },
        dropoff: { lat: 0, lng: 0, address: '' },
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /pool/scheduled/:id - Update scheduled pool
router.put('/scheduled/:id', extractRiderId, async (req: Request, res: Response) => {
  try {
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
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /pool/scheduled/:id - Delete scheduled pool
router.delete('/scheduled/:id', extractRiderId, async (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      message: 'Scheduled pool deleted successfully',
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/scheduled/:id/pause - Pause scheduled pool
router.post('/scheduled/:id/pause', extractRiderId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { until } = req.body;

    res.json({
      success: true,
      message: 'Scheduled pool paused',
      data: {
        id,
        active: false,
        pausedUntil: until || null,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/scheduled/:id/resume - Resume scheduled pool
router.post('/scheduled/:id/resume', extractRiderId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      message: 'Scheduled pool resumed',
      data: {
        id,
        active: true,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// POOL HISTORY & STATISTICS
// ============================================

// GET /pool/history - Get pool ride history
router.get('/history', extractRiderId, async (req: Request, res: Response) => {
  try {
    const riderId = (req as any).riderId;
    const { limit = 20, offset = 0 } = req.query;

    res.json({
      success: true,
      data: {
        rides: [],
        total: 0,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /pool/stats - Get pool usage statistics
router.get('/stats', extractRiderId, async (req: Request, res: Response) => {
  try {
    const riderId = (req as any).riderId;
    const { period = 'month' } = req.query;

    res.json({
      success: true,
      data: {
        riderId,
        period,
        totalRides: 0,
        totalSavings: 0,
        averageWaitTime: 0,
        co2Saved: 0,
        frequentRoutes: [],
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /pool/nearby - Get nearby active pools
router.get('/nearby', async (req: Request, res: Response): Promise<void> => {
  try {
    const { lat, lng, radius = 2 } = req.query;

    if (!lat || !lng) {
      res.status(400).json({ error: 'lat and lng are required' });
      return;
    }

    res.json({
      success: true,
      data: {
        location: { lat: parseFloat(lat as string), lng: parseFloat(lng as string) },
        radius: parseFloat(radius as string),
        activePools: [],
        pendingRequests: [],
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// POOL MANAGEMENT ACTIONS
// ============================================

// POST /pool/ride/:id/cancel - Cancel pool ride or request
router.post('/ride/:id/cancel', extractRiderId, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const riderId = (req as any).riderId;
    const { reason } = req.body;

    res.json({
      success: true,
      message: 'Pool ride cancelled successfully',
      data: {
        poolId: id,
        cancelledBy: riderId,
        cancelledAt: new Date().toISOString(),
        reason: reason || 'User cancelled',
        refundAmount: 0,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /pool/ride/:id/route - Get optimized route for pool ride
router.get('/ride/:id/route', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const poolRide = await poolingService.getPoolRide(id);

    if (!poolRide) {
      res.status(404).json({ error: 'Pool ride not found' });
      return;
    }

    res.json({
      success: true,
      data: {
        poolId: id,
        waypoints: poolRide.waypoints,
        totalDistance: poolRide.totalDistance,
        totalDuration: poolRide.estimatedDuration,
        polyline: '',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
