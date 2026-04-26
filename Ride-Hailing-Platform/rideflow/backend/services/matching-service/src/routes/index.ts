import { Router, Request, Response, NextFunction } from 'express';
import { matchingService } from '../services/matchingService';
import { subscriptionClient } from '../services/clients/subscriptionClient';
import { logger } from '../config/logger';
import { VehicleType } from '../types/index';

const router = Router();

/**
 * Internal service authentication middleware
 * Validates X-Internal-Service-Key header for service-to-service calls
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
router.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'matching-service',
    timestamp: new Date().toISOString(),
  });
});

// Find drivers for a ride with subscription priority (internal only)
router.post('/matching/find', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const {
      rideId,
      riderId,
      pickup,
      dropoff,
      vehicleType,
      maxDistance = 5,
      maxDrivers = 5,
      excludeDrivers,
      preferences,
    } = req.body;

    // Check subscription benefits for priority matching
    let subscriptionBenefits = null;
    let adjustedMaxDistance = maxDistance;
    let adjustedMaxDrivers = maxDrivers;

    if (riderId) {
      const benefits = await subscriptionClient.getBenefits(riderId);

      if (benefits.hasSubscription) {
        const adjustedParams = subscriptionClient.applyBenefitsToMatching(
          maxDistance,
          maxDrivers,
          benefits
        );

        adjustedMaxDistance = adjustedParams.maxDistance;
        adjustedMaxDrivers = adjustedParams.maxDrivers;

        subscriptionBenefits = {
          planName: benefits.planName,
          priorityMatching: benefits.priorityMatching,
          expandedSearchRadius: benefits.expandedSearchRadius,
        };

        logger.info(
          { riderId, benefits: subscriptionBenefits },
          'Subscription benefits applied to matching'
        );
      }
    }

    const result = await matchingService.findDrivers({
      rideId,
      riderId,
      pickup,
      dropoff,
      vehicleType,
      maxDistance: adjustedMaxDistance,
      maxDrivers: adjustedMaxDrivers,
      excludeDrivers,
      preferences,
    });

    res.json({
      ...result,
      subscriptionApplied: !!subscriptionBenefits,
      subscriptionBenefits,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to find drivers');
    res.status(500).json({ error: 'Failed to find drivers' });
  }
});

// Get best match for a ride (internal only)
router.post('/matching/best', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { rideId, riderId, pickup, dropoff, vehicleType, preferences } = req.body;

    const driver = await matchingService.getBestMatch({
      rideId,
      riderId,
      pickup,
      dropoff,
      vehicleType,
      preferences,
    });

    res.json({ driver });
  } catch (error) {
    logger.error({ error }, 'Failed to get best match');
    res.status(500).json({ error: 'Failed to get best match' });
  }
});

// Notify ride assignment (internal only)
router.post('/matching/assigned', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { rideId, driverId } = req.body;
    await matchingService.notifyAssignment(rideId, driverId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to notify assignment');
    res.status(500).json({ error: 'Failed to notify assignment' });
  }
});

// Notify ride cancellation (internal only)
router.post('/matching/cancelled', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { rideId, driverId } = req.body;
    await matchingService.notifyCancellation(rideId, driverId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to notify cancellation');
    res.status(500).json({ error: 'Failed to notify cancellation' });
  }
});

// Get area statistics (internal only)
router.get('/matching/stats', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { lat, lng, radius } = req.query;

    const stats = await matchingService.getAreaStats(
      parseFloat(lat as string),
      parseFloat(lng as string),
      parseFloat(radius as string) || 5
    );

    res.json(stats);
  } catch (error) {
    logger.error({ error }, 'Failed to get area stats');
    res.status(500).json({ error: 'Failed to get area stats' });
  }
});

// Check driver availability (internal only)
router.get('/matching/driver/:driverId/available', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { driverId } = req.params;
    const available = await matchingService.isDriverAvailable(driverId);
    res.json({ available });
  } catch (error) {
    logger.error({ error }, 'Failed to check driver availability');
    res.status(500).json({ error: 'Failed to check availability' });
  }
});

// Update driver location (internal only)
router.post('/drivers/:driverId/location', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { driverId } = req.params;
    const { location, status, vehicleType, heading, speed } = req.body;

    await matchingService.updateDriverLocation(
      driverId,
      location,
      status,
      vehicleType,
      heading,
      speed
    );

    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update driver location');
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// Remove driver from pool (internal only)
router.delete('/drivers/:driverId', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { driverId } = req.params;
    await matchingService.removeDriver(driverId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to remove driver');
    res.status(500).json({ error: 'Failed to remove driver' });
  }
});

export { router as routes };
