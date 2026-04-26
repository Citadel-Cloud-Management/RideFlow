import { Router, Request, Response, NextFunction } from 'express';
import { pricingService, VehicleType, FareEstimate } from '../services/pricingService';
import { subscriptionClient } from '../services/subscriptionClient';
import { logger } from '../config/logger';

const router = Router();

/**
 * Internal service authentication middleware
 * Validates X-Internal-Service-Key header for admin/internal operations
 */
const internalAuthMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;

  if (!serviceSecret) {
    logger.error('INTERNAL_SERVICE_SECRET environment variable not configured');
    res.status(500).json({
      success: false,
      error: 'Service authentication not configured',
    });
    return;
  }

  const serviceKey = req.headers['x-internal-service-key'] as string;

  if (!serviceKey) {
    res.status(401).json({
      success: false,
      error: 'Internal service authentication required',
    });
    return;
  }

  if (serviceKey !== serviceSecret) {
    res.status(403).json({
      success: false,
      error: 'Invalid internal service credentials',
    });
    return;
  }

  next();
};

// Health check (no auth - used by load balancers)
router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'pricing-service' });
});

// Get fare estimates with subscription benefits
router.post('/pricing/estimate', async (req: Request, res: Response) => {
  try {
    const { pickup, dropoff, vehicleTypes, riderId } = req.body;

    const estimates = await pricingService.getEstimates(
      pickup,
      dropoff,
      vehicleTypes || ['economy', 'comfort', 'premium', 'xl', 'bike', 'pool']
    );

    // Apply subscription benefits if riderId provided
    let subscriptionBenefits = null;
    let adjustedEstimates = estimates;

    if (riderId) {
      const benefits = await subscriptionClient.getBenefits(riderId);

      if (benefits.hasSubscription) {
        subscriptionBenefits = {
          planName: benefits.planName,
          discountPercentage: benefits.discountPercentage,
          noSurgePricing: benefits.noSurgePricing,
        };

        // Apply benefits to each estimate
        adjustedEstimates = estimates.map((estimate) => {
          const { adjustedFare, adjustedSurge, savingsAmount } =
            subscriptionClient.applyBenefitsToFare(
              estimate.estimatedFare,
              estimate.surgeMultiplier,
              benefits
            );

          return {
            ...estimate,
            estimatedFare: adjustedFare,
            surgeMultiplier: adjustedSurge,
            subscriptionSavings: savingsAmount,
            originalFare: estimate.estimatedFare,
          };
        });
      }
    }

    res.json({
      estimates: adjustedEstimates,
      subscriptionApplied: !!subscriptionBenefits,
      subscriptionBenefits,
    });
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

// Update surge (admin/internal - requires authentication)
router.post('/pricing/surge', internalAuthMiddleware, async (req: Request, res: Response) => {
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

// Create promo code (admin - requires authentication)
router.post('/pricing/promo', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    await pricingService.createPromoCode(req.body);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to create promo');
    res.status(500).json({ error: 'Failed to create promo' });
  }
});

export { router as routes };
