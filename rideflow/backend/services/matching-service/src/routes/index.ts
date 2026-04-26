import { Router, Request, Response } from 'express';
import { matchingService } from '../services/matchingService';
import { subscriptionClient } from '../services/clients/subscriptionClient';
import { logger } from '../config/logger';
import { VehicleType } from '../types/index';

const router = Router();

// Health check
router.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'matching-service',
    timestamp: new Date().toISOString(),
  });
});

// Find drivers for a ride with subscription priority
router.post('/matching/find', async (req: Request, res: Response) => {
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

// Get best match for a ride
router.post('/matching/best', async (req: Request, res: Response) => {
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

// Notify ride assignment
router.post('/matching/assigned', async (req: Request, res: Response) => {
  try {
    const { rideId, driverId } = req.body;
    await matchingService.notifyAssignment(rideId, driverId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to notify assignment');
    res.status(500).json({ error: 'Failed to notify assignment' });
  }
});

// Notify ride cancellation
router.post('/matching/cancelled', async (req: Request, res: Response) => {
  try {
    const { rideId, driverId } = req.body;
    await matchingService.notifyCancellation(rideId, driverId);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to notify cancellation');
    res.status(500).json({ error: 'Failed to notify cancellation' });
  }
});

// Get area statistics
router.get('/matching/stats', async (req: Request, res: Response) => {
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

// Check driver availability
router.get('/matching/driver/:driverId/available', async (req: Request, res: Response) => {
  try {
    const { driverId } = req.params;
    const available = await matchingService.isDriverAvailable(driverId);
    res.json({ available });
  } catch (error) {
    logger.error({ error }, 'Failed to check driver availability');
    res.status(500).json({ error: 'Failed to check availability' });
  }
});

// Update driver location (internal endpoint)
router.post('/drivers/:driverId/location', async (req: Request, res: Response) => {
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

// Remove driver from pool
router.delete('/drivers/:driverId', async (req: Request, res: Response) => {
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
