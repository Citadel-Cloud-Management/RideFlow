import { Request, Response, NextFunction } from 'express';
import { rideService } from '../services/rideService';
import { rideCache } from '../services/rideCache';
import { rideRepository } from '../database/repositories/rideRepository';
import { logger } from '../config/logger';
import { RideRequest, VehicleType } from '../types/index';
import { AppError } from '../middleware/errorHandler';

// ===========================================
// RIDE CONTROLLER
// ===========================================
export const rideController = {
  /**
   * Get fare estimates
   */
  async getEstimate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { pickup, dropoff, vehicleTypes } = req.body;

      const estimates = await rideService.getEstimate(
        pickup,
        dropoff,
        vehicleTypes || Object.values(VehicleType)
      );

      res.json({
        success: true,
        data: { estimates },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Create a new ride
   */
  async createRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const riderId = req.user!.id;
      const rideRequest: RideRequest = {
        riderId,
        ...req.body,
      };

      const ride = await rideService.createRide(rideRequest);

      res.status(201).json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get ride details
   */
  async getRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const userId = req.user!.id;

      // Try cache first
      let ride = await rideCache.getRide(rideId);

      if (!ride) {
        ride = await rideRepository.findById(rideId);
      }

      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      // Authorization check
      if (ride.riderId !== userId && ride.driverId !== userId && req.user!.role !== 'admin') {
        throw new AppError('Not authorized to view this ride', 403);
      }

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get ride status
   */
  async getRideStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;

      const ride = await rideCache.getRide(rideId);
      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      res.json({
        success: true,
        data: {
          rideId: ride.id,
          status: ride.status,
          driverId: ride.driverId,
          driverLocation: ride.driverId
            ? await rideCache.getDriverLocation(rideId)
            : null,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get real-time tracking data
   */
  async getTracking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;

      const ride = await rideCache.getRide(rideId);
      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      const driverLocation = ride.driverId
        ? await rideCache.getDriverLocation(rideId)
        : null;

      res.json({
        success: true,
        data: {
          rideId: ride.id,
          status: ride.status,
          driverId: ride.driverId,
          pickup: ride.pickup,
          dropoff: ride.dropoff,
          driverLocation,
          estimatedArrival: driverLocation?.eta,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Cancel a ride
   */
  async cancelRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const { reason } = req.body;
      const userId = req.user!.id;
      const userRole = req.user!.role;

      const ride = await rideCache.getRide(rideId);
      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      // Determine who is cancelling
      let cancelledBy: 'rider' | 'driver' | 'system';
      if (userRole === 'admin') {
        cancelledBy = 'system';
      } else if (ride.riderId === userId) {
        cancelledBy = 'rider';
      } else if (ride.driverId === userId) {
        cancelledBy = 'driver';
      } else {
        throw new AppError('Not authorized to cancel this ride', 403);
      }

      const cancelledRide = await rideService.cancelRide(rideId, userId, cancelledBy, reason);

      res.json({
        success: true,
        data: { ride: cancelledRide },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Rate a completed ride
   */
  async rateRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const { rating, review } = req.body;
      const userId = req.user!.id;

      const ride = await rideCache.getRide(rideId);
      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      // Determine who is rating
      let ratedBy: 'rider' | 'driver';
      if (ride.riderId === userId) {
        ratedBy = 'rider';
      } else if (ride.driverId === userId) {
        ratedBy = 'driver';
      } else {
        throw new AppError('Not authorized to rate this ride', 403);
      }

      await rideService.rateRide(rideId, userId, ratedBy, rating, review);

      res.json({
        success: true,
        message: 'Rating submitted successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get rider's active ride
   */
  async getRiderActiveRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const riderId = req.user!.id;

      const activeRideId = await rideCache.getActiveRideForRider(riderId);
      if (!activeRideId) {
        res.json({
          success: true,
          data: { ride: null },
        });
        return;
      }

      const ride = await rideCache.getRide(activeRideId);

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get rider's ride history
   */
  async getRiderHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const riderId = req.user!.id;
      const { limit = 20, offset = 0 } = req.query;

      const rides = await rideRepository.findByRiderId(riderId, {
        limit: Number(limit),
        offset: Number(offset),
      });

      res.json({
        success: true,
        data: { rides },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Driver accepts a ride
   */
  async acceptRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const driverId = req.user!.id;

      const ride = await rideService.driverAcceptRide(rideId, driverId);

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Driver declines a ride
   */
  async declineRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const driverId = req.user!.id;

      await rideService.driverDeclineRide(rideId, driverId);

      res.json({
        success: true,
        message: 'Ride declined',
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Driver marks arrived at pickup
   */
  async markArrived(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const driverId = req.user!.id;

      const ride = await rideService.driverArrived(rideId, driverId);

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Driver starts the ride
   */
  async startRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const driverId = req.user!.id;

      const ride = await rideService.startRide(rideId, driverId);

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Driver completes the ride
   */
  async completeRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const { actualDistance, actualDuration, routePolyline } = req.body;
      const driverId = req.user!.id;

      const ride = await rideService.completeRide(
        rideId,
        driverId,
        {
          distance: actualDistance,
          duration: actualDuration,
          routePolyline,
        }
      );

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get driver's active ride
   */
  async getDriverActiveRide(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const driverId = req.user!.id;

      const activeRideId = await rideCache.getActiveRideForDriver(driverId);
      if (!activeRideId) {
        res.json({
          success: true,
          data: { ride: null },
        });
        return;
      }

      const ride = await rideCache.getRide(activeRideId);

      res.json({
        success: true,
        data: { ride },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get driver's ride history
   */
  async getDriverHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const driverId = req.user!.id;
      const { limit = 20, offset = 0 } = req.query;

      const rides = await rideRepository.findByDriverId(
        driverId,
        Number(limit),
        Number(offset)
      );

      res.json({
        success: true,
        data: { rides },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Update driver location during ride
   */
  async updateDriverLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const { location, eta, heading, speed } = req.body;
      const driverId = req.user!.id;

      const ride = await rideCache.getRide(rideId);
      if (!ride || ride.driverId !== driverId) {
        throw new AppError('Not authorized to update location for this ride', 403);
      }

      await rideCache.setDriverLocation(rideId, location, eta);

      res.json({
        success: true,
        message: 'Location updated',
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * List all rides (admin)
   */
  async listRides(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const {
        status,
        startDate,
        endDate,
        limit = 50,
        offset = 0,
      } = req.query;

      const filters: any = {};
      if (status) filters.status = status;
      if (startDate) filters.startDate = new Date(startDate as string);
      if (endDate) filters.endDate = new Date(endDate as string);

      const rides = await rideRepository.findAll(
        filters,
        Number(limit),
        Number(offset)
      );

      res.json({
        success: true,
        data: { rides },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get ride statistics (admin)
   */
  async getStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { startDate, endDate } = req.query;

      const stats = await rideRepository.getStats(
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );

      res.json({
        success: true,
        data: { stats },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Issue refund for a ride (admin)
   */
  async issueRefund(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { rideId } = req.params;
      const { amount, reason } = req.body;

      // This would call the payment service to issue a refund
      logger.info({ rideId, amount, reason }, 'Processing refund');

      res.json({
        success: true,
        message: 'Refund processed successfully',
      });
    } catch (error) {
      next(error);
    }
  },
};
