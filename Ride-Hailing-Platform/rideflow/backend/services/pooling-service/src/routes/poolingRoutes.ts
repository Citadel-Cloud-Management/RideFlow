import { Router, Request, Response, NextFunction } from 'express';
import { poolingService } from '../services/poolingService';
import { z } from 'zod';
import { extractRiderId as authExtractRiderId, extractDriverId, optionalAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// Validation schemas
const createPoolRequestSchema = z.object({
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
  preferences: z.object({
    maxWaitTime: z.number().optional(),
    walkingTolerance: z.number().optional(),
    quietRide: z.boolean().optional(),
    maxDetourPercentage: z.number().optional(),
  }).optional(),
  requestedPickupTime: z.string().datetime().optional(),
  maxAcceptableFare: z.number().optional(),
});

const estimateSchema = z.object({
  pickup: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string().optional(),
  }),
  dropoff: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string().optional(),
  }),
});

// Middleware to extract rider ID from auth token
const extractRiderId = (req: Request, res: Response, next: NextFunction): void => {
  const riderId = (req as any).user?.id || req.headers['x-rider-id'] as string;
  if (!riderId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as any).riderId = riderId;
  next();
};

// POST /pool/request - Create a new pool ride request
router.post('/request', extractRiderId, async (req: Request, res: Response): Promise<void> => {
  try {
    const validated = createPoolRequestSchema.parse(req.body);
    const riderId = (req as any).riderId;

    const result = await poolingService.createPoolRequest({
      riderId,
      pickup: validated.pickup,
      dropoff: validated.dropoff,
      preferences: validated.preferences,
      requestedPickupTime: validated.requestedPickupTime
        ? new Date(validated.requestedPickupTime)
        : undefined,
      maxAcceptableFare: validated.maxAcceptableFare,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/estimate - Get fare estimate for pool ride
router.post('/estimate', async (req: Request, res: Response): Promise<void> => {
  try {
    const validated = estimateSchema.parse(req.body);

    const estimate = await poolingService.getPoolSavingsEstimate(
      { ...validated.pickup, address: validated.pickup.address || '' },
      { ...validated.dropoff, address: validated.dropoff.address || '' }
    );

    res.json({
      success: true,
      data: estimate,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /pool/ride/:id - Get pool ride details
router.get('/ride/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const poolRide = await poolingService.getPoolRide(id);

    if (!poolRide) {
      res.status(404).json({ error: 'Pool ride not found' });
      return;
    }

    res.json({
      success: true,
      data: poolRide,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:id/match - Find matches for a pool request
router.post('/ride/:id/match', async (req: Request, res: Response) => {
  try {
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
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:poolId/join - Join an existing pool ride
router.post('/ride/:poolId/join', extractRiderId, async (req: Request, res: Response): Promise<void> => {
  try {
    const { poolId } = req.params;
    const { requestId } = req.body;

    if (!requestId) {
      res.status(400).json({ error: 'requestId is required' });
      return;
    }

    const result = await poolingService.addPassengerToPool(poolId, requestId);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:id/confirm - Confirm pool ride
router.post('/ride/:id/confirm', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await poolingService.confirmPoolRide(id);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:id/assign-driver - Assign driver to pool ride
router.post('/ride/:id/assign-driver', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { driverId } = req.body;

    if (!driverId) {
      res.status(400).json({ error: 'driverId is required' });
      return;
    }

    const result = await poolingService.assignDriver(id, driverId);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:poolId/passenger/:passengerId/pickup - Mark passenger as picked up
router.post('/ride/:poolId/passenger/:passengerId/pickup', async (req: Request, res: Response) => {
  try {
    const { poolId, passengerId } = req.params;
    const result = await poolingService.pickupPassenger(poolId, passengerId);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /pool/ride/:poolId/passenger/:passengerId/dropoff - Mark passenger as dropped off
router.post('/ride/:poolId/passenger/:passengerId/dropoff', async (req: Request, res: Response) => {
  try {
    const { poolId, passengerId } = req.params;
    const result = await poolingService.dropoffPassenger(poolId, passengerId);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
