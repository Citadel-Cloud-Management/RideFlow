import { Router, Request, Response } from 'express';
import { driverService } from '../services/driverService';
import { logger } from '../config/logger';
import {
  authenticate,
  authorize,
  authorizeDriverOwnership,
  authorizeUserIdParam,
} from '../middleware/auth';

const router = Router();

// ===========================================
// HEALTH CHECK (Public)
// ===========================================

router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'driver-service' });
});

// ===========================================
// DRIVER MANAGEMENT (Authenticated)
// ===========================================

/**
 * Create driver profile
 * Only authenticated users can create a driver profile, and it's linked to their user ID
 */
router.post('/drivers', authenticate, async (req: Request, res: Response) => {
  try {
    // Link driver to authenticated user - prevents creating drivers for other users
    const driver = await driverService.createDriver({
      ...req.body,
      userId: req.user!.id, // Always use authenticated user's ID
    });
    res.status(201).json(driver);
  } catch (error: any) {
    logger.error({ error, userId: req.user?.id }, 'Failed to create driver');
    res.status(400).json({ error: error.message });
  }
});

/**
 * Get driver by ID
 * Driver can access their own profile, admin can access any
 */
router.get(
  '/drivers/:driverId',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const driver = await driverService.getDriver(req.params.driverId);
      if (!driver) {
        return res.status(404).json({ error: 'Driver not found' });
      }
      res.json(driver);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to get driver');
      res.status(500).json({ error: 'Failed to get driver' });
    }
  }
);

/**
 * Get driver by user ID
 * Users can only access their own driver profile
 */
router.get(
  '/drivers/user/:userId',
  authenticate,
  authorizeUserIdParam(),
  async (req: Request, res: Response) => {
    try {
      const driver = await driverService.getDriverByUserId(req.params.userId);
      if (!driver) {
        return res.status(404).json({ error: 'Driver not found' });
      }
      res.json(driver);
    } catch (error) {
      logger.error({ error, userId: req.params.userId }, 'Failed to get driver');
      res.status(500).json({ error: 'Failed to get driver' });
    }
  }
);

/**
 * Update driver profile
 * Driver can only update their own profile
 */
router.patch(
  '/drivers/:driverId',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      // Prevent changing userId through update
      const { userId, ...updateData } = req.body;
      const driver = await driverService.updateDriver(req.params.driverId, updateData);
      res.json(driver);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to update driver');
      res.status(500).json({ error: 'Failed to update driver' });
    }
  }
);

/**
 * Set vehicle for driver
 * Driver can only set their own vehicle
 */
router.put(
  '/drivers/:driverId/vehicle',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const vehicle = await driverService.setVehicle(req.params.driverId, req.body);
      res.json(vehicle);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to set vehicle');
      res.status(500).json({ error: 'Failed to set vehicle' });
    }
  }
);

/**
 * Update online status
 * Driver can only update their own status
 */
router.patch(
  '/drivers/:driverId/status',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const { status } = req.body;
      const driver = await driverService.updateOnlineStatus(req.params.driverId, status);
      res.json(driver);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to update status');
      res.status(500).json({ error: 'Failed to update status' });
    }
  }
);

/**
 * Update driver location
 * Driver can only update their own location
 */
router.post(
  '/drivers/:driverId/location',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      await driverService.updateLocation(req.params.driverId, req.body);
      res.json({ success: true });
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to update location');
      res.status(500).json({ error: 'Failed to update location' });
    }
  }
);

/**
 * Get driver location
 * Driver can get their own location, admin can get any
 */
router.get(
  '/drivers/:driverId/location',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const location = await driverService.getLocation(req.params.driverId);
      res.json({ location });
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to get location');
      res.status(500).json({ error: 'Failed to get location' });
    }
  }
);

/**
 * Set current ride for driver
 * Internal/Admin only - typically called by ride-service
 */
router.patch(
  '/drivers/:driverId/current-ride',
  authenticate,
  authorize('admin'),
  async (req: Request, res: Response) => {
    try {
      const { rideId } = req.body;
      await driverService.setCurrentRide(req.params.driverId, rideId);
      res.json({ success: true });
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to set current ride');
      res.status(500).json({ error: 'Failed to set current ride' });
    }
  }
);

/**
 * Get driver statistics
 * Driver can only view their own stats
 */
router.get(
  '/drivers/:driverId/stats',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const stats = await driverService.getStats(req.params.driverId);
      res.json(stats);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to get stats');
      res.status(500).json({ error: 'Failed to get stats' });
    }
  }
);

/**
 * Add rating for driver
 * Authenticated riders can add ratings
 */
router.post(
  '/drivers/:driverId/ratings',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const { rideId, rating, comment } = req.body;
      // Use authenticated user's ID as riderId - prevents rating manipulation
      await driverService.addRating(
        req.params.driverId,
        rideId,
        req.user!.id, // riderId from authenticated user
        rating,
        comment
      );
      res.json({ success: true });
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to add rating');
      res.status(500).json({ error: 'Failed to add rating' });
    }
  }
);

/**
 * Get driver earnings
 * Driver can only view their own earnings
 */
router.get(
  '/drivers/:driverId/earnings',
  authenticate,
  authorizeDriverOwnership(),
  async (req: Request, res: Response) => {
    try {
      const { startDate, endDate } = req.query;
      const earnings = await driverService.getEarnings(
        req.params.driverId,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );
      res.json(earnings);
    } catch (error) {
      logger.error({ error, driverId: req.params.driverId }, 'Failed to get earnings');
      res.status(500).json({ error: 'Failed to get earnings' });
    }
  }
);

/**
 * Bulk get drivers
 * Admin only - for internal service communication
 */
router.post(
  '/drivers/bulk',
  authenticate,
  authorize('admin'),
  async (req: Request, res: Response) => {
    try {
      const { ids } = req.body;
      const drivers = await driverService.getDrivers(ids);
      res.json({ drivers });
    } catch (error) {
      logger.error({ error }, 'Failed to get bulk drivers');
      res.status(500).json({ error: 'Failed to get drivers' });
    }
  }
);

export { router as routes };
