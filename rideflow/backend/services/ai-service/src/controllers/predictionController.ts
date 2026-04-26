import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { predictDemand, getHotspots } from '../services/demandPrediction';
import { predictETA, batchPredictETA } from '../services/etaPrediction';
import { predictPrice, getPriceRange } from '../services/pricePrediction';
import { scoreDrivers, getTopDrivers, DriverProfile } from '../services/driverRecommendation';
import { logger } from '../config/logger';

// Request validation schemas
const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const demandRequestSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timeWindow: z.string().optional().default('1h'),
});

const hotspotsRequestSchema = z.object({
  centerLat: z.number().min(-90).max(90),
  centerLon: z.number().min(-180).max(180),
  radiusKm: z.number().min(1).max(50).optional().default(10),
  limit: z.number().min(1).max(50).optional().default(10),
});

const etaRequestSchema = z.object({
  driverLat: z.number().min(-90).max(90),
  driverLon: z.number().min(-180).max(180),
  pickupLat: z.number().min(-90).max(90),
  pickupLon: z.number().min(-180).max(180),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLon: z.number().min(-180).max(180),
});

const priceRequestSchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLon: z.number().min(-180).max(180),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLon: z.number().min(-180).max(180),
  vehicleType: z.string().optional().default('standard'),
});

const driverScoreRequestSchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLon: z.number().min(-180).max(180),
  drivers: z.array(z.object({
    id: z.string(),
    rating: z.number().min(0).max(5),
    totalRides: z.number().min(0),
    acceptanceRate: z.number().min(0).max(100),
    cancellationRate: z.number().min(0).max(100),
    onTimeRate: z.number().min(0).max(100),
    distanceKm: z.number().min(0),
    vehicleType: z.string(),
    isOnline: z.boolean(),
    currentLat: z.number().min(-90).max(90),
    currentLon: z.number().min(-180).max(180),
  })),
  vehiclePreference: z.string().optional(),
  limit: z.number().min(1).max(20).optional().default(5),
});

export async function getDemandPrediction(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { latitude, longitude, timeWindow } = demandRequestSchema.parse(req.query);

    const prediction = await predictDemand(latitude, longitude, timeWindow);

    res.json({
      success: true,
      data: prediction,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getDemandHotspots(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { centerLat, centerLon, radiusKm, limit } = hotspotsRequestSchema.parse(req.query);

    const hotspots = await getHotspots(centerLat, centerLon, radiusKm, limit);

    res.json({
      success: true,
      data: {
        hotspots,
        count: hotspots.length,
        center: { latitude: centerLat, longitude: centerLon },
        radiusKm,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getETAPrediction(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const params = etaRequestSchema.parse(req.query);

    const prediction = await predictETA(
      params.driverLat,
      params.driverLon,
      params.pickupLat,
      params.pickupLon,
      params.dropoffLat,
      params.dropoffLon
    );

    res.json({
      success: true,
      data: prediction,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getBatchETAPrediction(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const requests = z.array(etaRequestSchema).parse(req.body.requests);

    const predictions = await batchPredictETA(requests);

    res.json({
      success: true,
      data: {
        predictions,
        count: predictions.length,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getPricePrediction(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const params = priceRequestSchema.parse(req.query);

    const prediction = await predictPrice(
      params.pickupLat,
      params.pickupLon,
      params.dropoffLat,
      params.dropoffLon,
      params.vehicleType
    );

    res.json({
      success: true,
      data: prediction,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getAllPriceOptions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const params = z.object({
      pickupLat: z.coerce.number().min(-90).max(90),
      pickupLon: z.coerce.number().min(-180).max(180),
      dropoffLat: z.coerce.number().min(-90).max(90),
      dropoffLon: z.coerce.number().min(-180).max(180),
    }).parse(req.query);

    const priceRange = await getPriceRange(
      params.pickupLat,
      params.pickupLon,
      params.dropoffLat,
      params.dropoffLon
    );

    res.json({
      success: true,
      data: priceRange,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function getDriverScores(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { pickupLat, pickupLon, drivers, vehiclePreference, limit } =
      driverScoreRequestSchema.parse(req.body);

    const scores = await getTopDrivers(
      pickupLat,
      pickupLon,
      drivers as DriverProfile[],
      limit,
      vehiclePreference
    );

    res.json({
      success: true,
      data: {
        scores,
        count: scores.length,
        totalDriversEvaluated: drivers.length,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        error: 'Invalid request parameters',
        details: error.errors,
      });
      return;
    }
    next(error);
  }
}

export async function healthCheck(
  req: Request,
  res: Response
): Promise<void> {
  res.json({
    success: true,
    service: 'ai-service',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
}
