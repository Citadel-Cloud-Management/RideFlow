import express, { Request, Response, NextFunction } from 'express';
import { sustainabilityService } from '../services/sustainabilityService';
import { z, ZodError } from 'zod';

// Define enums locally (matches Prisma schema)
enum UserType {
  RIDER = 'RIDER',
  DRIVER = 'DRIVER',
}

enum PeriodType {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

const router = express.Router();

// Middleware to extract user
const extractUser = (req: Request, res: Response, next: NextFunction) => {
  const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
  const userType = (req.headers['x-user-type'] as string) || 'RIDER';
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  (req as any).userId = userId;
  (req as any).userType = userType as UserType;
  next();
};

// ============================================
// EV VEHICLE ROUTES
// ============================================

const evVehicleSchema = z.object({
  vehicleId: z.string(),
  make: z.string(),
  model: z.string(),
  year: z.number(),
  batteryCapacityKwh: z.number(),
  rangeKm: z.number(),
  chargerTypes: z.array(z.string()),
  isPluginHybrid: z.boolean().optional(),
});

// POST /sustainability/ev-vehicles - Register EV vehicle
router.post('/ev-vehicles', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const validated = evVehicleSchema.parse(req.body);

    const vehicle = await sustainabilityService.registerEVVehicle(driverId, validated.vehicleId, {
      make: validated.make,
      model: validated.model,
      year: validated.year,
      batteryCapacityKwh: validated.batteryCapacityKwh,
      rangeKm: validated.rangeKm,
      chargerTypes: validated.chargerTypes,
      isPluginHybrid: validated.isPluginHybrid,
    });

    res.status(201).json({ success: true, data: vehicle });
  } catch (error: any) {
    if (error instanceof ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /sustainability/ev-vehicles - Get driver's EV vehicles
router.get('/ev-vehicles', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const vehicles = await sustainabilityService.getDriverEVVehicles(driverId);
    res.json({ success: true, data: vehicles });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /sustainability/ev-vehicles/:vehicleId/battery - Update battery status
router.put('/ev-vehicles/:vehicleId/battery', extractUser, async (req: Request, res: Response) => {
  try {
    const { vehicleId } = req.params;
    const { batteryLevel, estimatedRange } = req.body;

    const vehicle = await sustainabilityService.updateBatteryStatus(vehicleId, batteryLevel, estimatedRange);
    res.json({ success: true, data: vehicle });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// CHARGING STATIONS ROUTES
// ============================================

// GET /sustainability/charging-stations - Get nearby stations
router.get('/charging-stations', async (req: Request, res: Response) => {
  try {
    const { lat, lng, radius, chargerTypes, onlyAvailable, onlyPartner } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }

    const stations = await sustainabilityService.getNearbyChargingStations(
      parseFloat(lat as string),
      parseFloat(lng as string),
      {
        radiusKm: radius ? parseFloat(radius as string) : undefined,
        chargerTypes: chargerTypes ? (chargerTypes as string).split(',') : undefined,
        onlyAvailable: onlyAvailable === 'true',
        onlyPartner: onlyPartner === 'true',
      }
    );

    res.json({ success: true, data: stations });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /sustainability/charging-stations/:id - Get station details
router.get('/charging-stations/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const station = await sustainabilityService.getChargingStation(id);

    if (!station) {
      return res.status(404).json({ error: 'Station not found' });
    }

    res.json({ success: true, data: station });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /sustainability/charging-stations/:id/review - Add station review
router.post('/charging-stations/:id/review', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).userId;
    const { rating, comment, tags } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    const review = await sustainabilityService.addStationReview(id, userId, rating, comment, tags);
    res.status(201).json({ success: true, data: review });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// CHARGING SESSION ROUTES
// ============================================

// POST /sustainability/charging-sessions - Start charging session
router.post('/charging-sessions', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const { vehicleId, stationId, startBatteryLevel } = req.body;

    if (!vehicleId || !stationId || startBatteryLevel === undefined) {
      return res.status(400).json({ error: 'vehicleId, stationId, and startBatteryLevel are required' });
    }

    const session = await sustainabilityService.startChargingSession(
      driverId,
      vehicleId,
      stationId,
      startBatteryLevel
    );

    res.status(201).json({ success: true, data: session });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// PUT /sustainability/charging-sessions/:id/end - End charging session
router.put('/charging-sessions/:id/end', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { endBatteryLevel } = req.body;

    if (endBatteryLevel === undefined) {
      return res.status(400).json({ error: 'endBatteryLevel is required' });
    }

    const session = await sustainabilityService.endChargingSession(id, endBatteryLevel);
    res.json({ success: true, data: session });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// GET /sustainability/charging-sessions - Get driver's charging history
router.get('/charging-sessions', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const { limit } = req.query;

    const sessions = await sustainabilityService.getDriverChargingSessions(
      driverId,
      limit ? parseInt(limit as string) : undefined
    );

    res.json({ success: true, data: sessions });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// CARBON FOOTPRINT ROUTES
// ============================================

// POST /sustainability/carbon/track - Track ride emissions (internal)
router.post('/carbon/track', async (req: Request, res: Response) => {
  try {
    const { userId, userType, distanceKm, isEV, isPooled, vehicleType } = req.body;

    if (!userId || !userType || !distanceKm) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const result = await sustainabilityService.trackRideEmissions(userId, userType as UserType, {
      distanceKm,
      isEV: isEV || false,
      isPooled: isPooled || false,
      vehicleType,
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /sustainability/carbon/footprint - Get carbon footprint
router.get('/carbon/footprint', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const userType = (req as any).userType;
    const { period } = req.query;

    const periodType = (period as PeriodType) || PeriodType.MONTHLY;
    const footprint = await sustainabilityService.getCarbonFootprint(userId, userType, periodType);

    res.json({ success: true, data: footprint });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// GREEN CREDITS ROUTES
// ============================================

// GET /sustainability/credits - Get green credits balance
router.get('/credits', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const balance = await sustainabilityService.getGreenCreditsBalance(userId);
    res.json({ success: true, data: balance });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /sustainability/rewards - Get available rewards
router.get('/rewards', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const rewards = await sustainabilityService.getAvailableRewards(userId);
    res.json({ success: true, data: rewards });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /sustainability/rewards/:id/redeem - Redeem reward
router.post('/rewards/:id/redeem', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).userId;

    const redeemed = await sustainabilityService.redeemGreenCredits(userId, id);
    res.json({ success: true, data: redeemed });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============================================
// CAMPAIGNS ROUTES
// ============================================

// GET /sustainability/campaigns - Get active campaigns
router.get('/campaigns', async (req: Request, res: Response) => {
  try {
    const campaigns = await sustainabilityService.getActiveCampaigns();
    res.json({ success: true, data: campaigns });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
