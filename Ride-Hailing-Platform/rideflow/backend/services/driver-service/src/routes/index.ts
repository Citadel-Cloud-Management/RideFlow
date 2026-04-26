import { Router, Request, Response } from 'express';
import { driverService } from '../services/driverService';
import { logger } from '../config/logger';
import {
  authMiddleware,
  verifyDriverOwnership,
  internalApiMiddleware,
  requireDriverOrAdmin,
  requireAdmin,
} from '../middleware/auth';

const router = Router();

// Health check (public)
router.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'healthy', service: 'driver-service' });
});

// ===========================================
// AUTHENTICATED DRIVER ROUTES
// ===========================================

// Create driver (requires authentication)
router.post(
  '/drivers',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      // Use authenticated user ID for creating their driver profile
      const driver = await driverService.createDriver({
        ...req.body,
        userId: req.user!.id,
      });
      res.status(201).json(driver);
    } catch (error: unknown) {
      logger.error({ error }, 'Failed to create driver');
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(400).json({ error: message });
    }
  }
);

// Get driver (authenticated + ownership verified)
router.get(
  '/drivers/:driverId',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const driver = await driverService.getDriver(req.params.driverId);
      if (!driver) {
        res.status(404).json({ error: 'Driver not found' });
        return;
      }
      res.json(driver);
    } catch (error) {
      logger.error({ error }, 'Failed to get driver');
      res.status(500).json({ error: 'Failed to get driver' });
    }
  }
);

// Get driver by user ID (authenticated, self-only)
router.get(
  '/drivers/user/:userId',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      // SECURITY: Users can only get their own driver profile (unless admin)
      if (req.user!.role !== 'admin' && req.user!.id !== req.params.userId) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
      const driver = await driverService.getDriverByUserId(req.params.userId);
      if (!driver) {
        res.status(404).json({ error: 'Driver not found' });
        return;
      }
      res.json(driver);
    } catch (error) {
      logger.error({ error }, 'Failed to get driver');
      res.status(500).json({ error: 'Failed to get driver' });
    }
  }
);

// Update driver (authenticated + ownership verified)
router.patch(
  '/drivers/:driverId',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const driver = await driverService.updateDriver(req.params.driverId, req.body);
      res.json(driver);
    } catch (error) {
      logger.error({ error }, 'Failed to update driver');
      res.status(500).json({ error: 'Failed to update driver' });
    }
  }
);

// Set vehicle (authenticated + ownership verified)
router.put(
  '/drivers/:driverId/vehicle',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const vehicle = await driverService.setVehicle(req.params.driverId, req.body);
      res.json(vehicle);
    } catch (error) {
      logger.error({ error }, 'Failed to set vehicle');
      res.status(500).json({ error: 'Failed to set vehicle' });
    }
  }
);

// Update status (authenticated + ownership verified)
router.patch(
  '/drivers/:driverId/status',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { status } = req.body;
      const driver = await driverService.updateOnlineStatus(req.params.driverId, status);
      res.json(driver);
    } catch (error) {
      logger.error({ error }, 'Failed to update status');
      res.status(500).json({ error: 'Failed to update status' });
    }
  }
);

// Update location (authenticated + ownership verified)
router.post(
  '/drivers/:driverId/location',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      await driverService.updateLocation(req.params.driverId, req.body);
      res.json({ success: true });
    } catch (error) {
      logger.error({ error }, 'Failed to update location');
      res.status(500).json({ error: 'Failed to update location' });
    }
  }
);

// Get location (authenticated + ownership verified)
router.get(
  '/drivers/:driverId/location',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const location = await driverService.getLocation(req.params.driverId);
      res.json({ location });
    } catch (error) {
      logger.error({ error }, 'Failed to get location');
      res.status(500).json({ error: 'Failed to get location' });
    }
  }
);

// Set current ride (internal service use only)
router.patch(
  '/drivers/:driverId/current-ride',
  internalApiMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { rideId } = req.body;
      await driverService.setCurrentRide(req.params.driverId, rideId);
      res.json({ success: true });
    } catch (error) {
      logger.error({ error }, 'Failed to set current ride');
      res.status(500).json({ error: 'Failed to set current ride' });
    }
  }
);

// Get stats (authenticated + ownership verified)
router.get(
  '/drivers/:driverId/stats',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const stats = await driverService.getStats(req.params.driverId);
      res.json(stats);
    } catch (error) {
      logger.error({ error }, 'Failed to get stats');
      res.status(500).json({ error: 'Failed to get stats' });
    }
  }
);

// Add rating (internal service use only - called by ride-service)
router.post(
  '/drivers/:driverId/ratings',
  internalApiMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { rideId, riderId, rating, comment } = req.body;
      await driverService.addRating(req.params.driverId, rideId, riderId, rating, comment);
      res.json({ success: true });
    } catch (error) {
      logger.error({ error }, 'Failed to add rating');
      res.status(500).json({ error: 'Failed to add rating' });
    }
  }
);

// Get earnings (authenticated + ownership verified)
router.get(
  '/drivers/:driverId/earnings',
  authMiddleware,
  verifyDriverOwnership('driverId'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { startDate, endDate } = req.query;
      const earnings = await driverService.getEarnings(
        req.params.driverId,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );
      res.json(earnings);
    } catch (error) {
      logger.error({ error }, 'Failed to get earnings');
      res.status(500).json({ error: 'Failed to get earnings' });
    }
  }
);

// Bulk get drivers (internal service use only)
router.post(
  '/drivers/bulk',
  internalApiMiddleware,
  async (req: Request, res: Response): Promise<void> => {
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
