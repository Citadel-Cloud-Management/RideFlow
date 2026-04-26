import { Router, Request, Response } from 'express';
import { pricingService, VehicleType } from '../services/pricingService';
import { logger } from '../config/logger';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'pricing-service' });
});

// Get fare estimates
router.post('/pricing/estimate', async (req: Request, res: Response) => {
  try {
    const { pickup, dropoff, vehicleTypes } = req.body;

    const estimates = await pricingService.getEstimates(
      pickup,
      dropoff,
      vehicleTypes || ['economy', 'comfort', 'premium', 'xl', 'bike', 'pool']
    );

    res.json({ estimates });
  } catch (error) {
    logger.error({ error }, 'Failed to get estimates');
    res.status(500).json({ error: 'Failed to calculate estimates' });
  }
});

// Calculate actual fare
router.post('/pricing/calculate', async (req: Request, res: Response) => {
  try {
    const { rideId, estimatedFare, actualDistance, actualDuration, surgeMultiplier, vehicleType } =
      req.body;

    const actualFare = await pricingService.calculateActualFare({
      rideId,
      estimatedFare,
      actualDistance,
      actualDuration,
      surgeMultiplier,
      vehicleType,
    });

    res.json({ actualFare });
  } catch (error) {
    logger.error({ error }, 'Failed to calculate fare');
    res.status(500).json({ error: 'Failed to calculate fare' });
  }
});

// Get ETA
router.get('/pricing/eta', async (req: Request, res: Response) => {
  try {
    const { originLat, originLng, destLat, destLng } = req.query;

    const eta = await pricingService.calculateETA(
      { lat: parseFloat(originLat as string), lng: parseFloat(originLng as string) },
      { lat: parseFloat(destLat as string), lng: parseFloat(destLng as string) }
    );

    res.json({ eta });
  } catch (error) {
    logger.error({ error }, 'Failed to calculate ETA');
    res.status(500).json({ error: 'Failed to calculate ETA' });
  }
});

// Get surge multiplier
router.get('/pricing/surge', async (req: Request, res: Response) => {
  try {
    const { lat, lng } = req.query;

    const multiplier = await pricingService.getSurgeMultiplier({
      lat: parseFloat(lat as string),
      lng: parseFloat(lng as string),
    });

    res.json({ multiplier });
  } catch (error) {
    logger.error({ error }, 'Failed to get surge');
    res.status(500).json({ error: 'Failed to get surge' });
  }
});

// Update surge (admin/internal)
router.post('/pricing/surge', async (req: Request, res: Response) => {
  try {
    const { lat, lng, demandRatio, ttlMinutes } = req.body;

    const multiplier = await pricingService.updateSurgeMultiplier(
      { lat, lng },
      demandRatio,
      ttlMinutes
    );

    res.json({ multiplier });
  } catch (error) {
    logger.error({ error }, 'Failed to update surge');
    res.status(500).json({ error: 'Failed to update surge' });
  }
});

// Apply promo code
router.post('/pricing/promo/apply', async (req: Request, res: Response) => {
  try {
    const { code, riderId, fare } = req.body;
    const result = await pricingService.applyPromoCode(code, riderId, fare);

    if (!result.valid) {
      return res.status(400).json({ message: result.message });
    }

    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to apply promo');
    res.status(500).json({ error: 'Failed to apply promo' });
  }
});

// Create promo code (admin)
router.post('/pricing/promo', async (req: Request, res: Response) => {
  try {
    await pricingService.createPromoCode(req.body);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to create promo');
    res.status(500).json({ error: 'Failed to create promo' });
  }
});

export { router as routes };
