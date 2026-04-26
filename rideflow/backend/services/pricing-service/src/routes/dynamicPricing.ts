import { Router, Request, Response } from 'express';
import { dynamicPricingService } from '../services/dynamicPricing';
import { VehicleType } from '../services/pricingService';
import { logger } from '../config/logger';

const router = Router();

// ===========================================
// DYNAMIC PRICING ENDPOINTS
// ===========================================

/**
 * Get dynamic price with all factors
 * Considers: supply/demand, time of day, weather, events, historical patterns
 */
router.get('/pricing/dynamic', async (req: Request, res: Response) => {
  try {
    const { lat, lng, vehicleType } = req.query;

    const location = {
      lat: parseFloat(lat as string),
      lng: parseFloat(lng as string),
    };

    // Check cache first
    const cached = await dynamicPricingService.getCachedDynamicPrice(location);
    if (cached) {
      return res.json(cached);
    }

    const dynamicPrice = await dynamicPricingService.calculateDynamicPrice(
      location,
      (vehicleType as VehicleType) || 'economy'
    );

    res.json(dynamicPrice);
  } catch (error) {
    logger.error({ error }, 'Failed to get dynamic price');
    res.status(500).json({ error: 'Failed to calculate dynamic price' });
  }
});

/**
 * Update supply for an area
 * Called by matching service when drivers come online/offline
 */
router.post('/pricing/supply', async (req: Request, res: Response) => {
  try {
    const { lat, lng, count } = req.body;

    await dynamicPricingService.updateSupply({ lat, lng }, count);

    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update supply');
    res.status(500).json({ error: 'Failed to update supply' });
  }
});

/**
 * Update demand for an area
 * Called by ride service when ride requests come in
 */
router.post('/pricing/demand', async (req: Request, res: Response) => {
  try {
    const { lat, lng, count } = req.body;

    await dynamicPricingService.updateDemand({ lat, lng }, count);

    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update demand');
    res.status(500).json({ error: 'Failed to update demand' });
  }
});

/**
 * Update weather for an area
 * Called by external weather service or cron job
 */
router.post('/pricing/weather', async (req: Request, res: Response) => {
  try {
    const { lat, lng, condition } = req.body;

    // Valid conditions: clear, cloudy, rain, heavy_rain, storm, harmattan
    await dynamicPricingService.updateWeather({ lat, lng }, condition);

    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update weather');
    res.status(500).json({ error: 'Failed to update weather' });
  }
});

/**
 * Register an event that affects pricing
 * Admin endpoint to register concerts, sports events, etc.
 */
router.post('/pricing/event', async (req: Request, res: Response) => {
  try {
    const { lat, lng, date, name, impact, startTime, endTime } = req.body;

    await dynamicPricingService.registerEvent({
      location: { lat, lng },
      date: new Date(date),
      name,
      impact,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
    });

    res.json({ success: true, message: `Event '${name}' registered with impact ${impact}x` });
  } catch (error) {
    logger.error({ error }, 'Failed to register event');
    res.status(500).json({ error: 'Failed to register event' });
  }
});

/**
 * Get pricing factors breakdown for debugging/admin
 */
router.get('/pricing/factors', async (req: Request, res: Response) => {
  try {
    const { lat, lng, vehicleType } = req.query;

    const location = {
      lat: parseFloat(lat as string),
      lng: parseFloat(lng as string),
    };

    const dynamicPrice = await dynamicPricingService.calculateDynamicPrice(
      location,
      (vehicleType as VehicleType) || 'economy'
    );

    res.json({
      location,
      vehicleType: vehicleType || 'economy',
      ...dynamicPrice,
      explanation: {
        baseSurge: `Supply/demand ratio: ${dynamicPrice.factors.baseSurge.toFixed(2)}x`,
        timeFactor: `Time of day adjustment: ${dynamicPrice.factors.timeFactor.toFixed(2)}x`,
        weatherFactor: `Weather condition: ${dynamicPrice.factors.weatherFactor.toFixed(2)}x`,
        eventFactor: `Event impact: ${dynamicPrice.factors.eventFactor.toFixed(2)}x`,
        historicalFactor: `Historical pattern: ${dynamicPrice.factors.historicalFactor.toFixed(2)}x`,
        competitionFactor: `Competition adjustment: ${dynamicPrice.factors.competitionFactor.toFixed(2)}x`,
        finalMultiplier: `Final surge: ${dynamicPrice.adjustedMultiplier.toFixed(1)}x`,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to get pricing factors');
    res.status(500).json({ error: 'Failed to get pricing factors' });
  }
});

export { router as dynamicPricingRoutes };
