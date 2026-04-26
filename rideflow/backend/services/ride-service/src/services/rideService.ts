import { v4 as uuidv4 } from 'uuid';
import {
  Ride,
  RideStatus,
  RideRequest,
  RideEstimate,
  VehicleType,
  CancellationReason,
  Driver,
  Location,
} from '../types/index';
import { rideRepository } from '../database/repositories/rideRepository';
import { pricingClient } from './clients/pricingClient';
import { matchingClient } from './clients/matchingClient';
import { driverClient } from './clients/driverClient';
import { notificationClient } from './clients/notificationClient';
import { paymentClient } from './clients/paymentClient';
import { subscriptionClient } from './clients/subscriptionClient';
import { rideCache } from './rideCache';
import { eventPublisher } from '../events/publisher';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { AppError } from '../middleware/errorHandler';
import {
  scheduleDriverTimeout,
  cancelDriverTimeout,
  registerTimeoutHandler,
} from '../jobs/timeoutJob';

// ===========================================
// RIDE SERVICE
// ===========================================
export class RideService {
  // ===========================================
  // GET ESTIMATE
  // ===========================================
  async getEstimate(
    pickup: Location,
    dropoff: Location,
    vehicleTypes?: VehicleType[]
  ): Promise<RideEstimate[]> {
    const types = vehicleTypes || Object.values(VehicleType);

    const estimates = await pricingClient.getEstimates({
      pickup,
      dropoff,
      vehicleTypes: types,
    });

    return estimates;
  }

  // ===========================================
  // CREATE RIDE
  // ===========================================
  async createRide(request: RideRequest): Promise<Ride> {
    const log = logger.child({ riderId: request.riderId });

    // Check if rider has an active ride
    const activeRide = await rideRepository.findActiveByRiderId(request.riderId);
    if (activeRide) {
      throw new AppError('You already have an active ride', 400, 'ACTIVE_RIDE_EXISTS');
    }

    // Get pricing estimate
    const [estimate] = await pricingClient.getEstimates({
      pickup: request.pickup,
      dropoff: request.dropoff,
      vehicleTypes: [request.vehicleType],
    });

    if (!estimate) {
      throw new AppError('Unable to get fare estimate', 500, 'PRICING_ERROR');
    }

    // Validate payment method if not cash
    if (request.paymentMethod !== 'cash' && request.paymentMethodId) {
      const isValid = await paymentClient.validatePaymentMethod(
        request.riderId,
        request.paymentMethodId
      );
      if (!isValid) {
        throw new AppError('Invalid payment method', 400, 'INVALID_PAYMENT_METHOD');
      }
    }

    // Create ride in database
    const ride = await rideRepository.create({
      riderId: request.riderId,
      pickup: request.pickup,
      dropoff: request.dropoff,
      vehicleType: request.vehicleType,
      estimatedFare: estimate.estimatedFare,
      currency: estimate.currency,
      surgeMultiplier: estimate.surgeMultiplier,
      paymentMethod: request.paymentMethod,
      paymentMethodId: request.paymentMethodId,
      scheduledAt: request.scheduledAt,
      promoCode: request.promoCode,
      notes: request.notes,
    });

    log.info({ rideId: ride.id }, 'Ride created');

    // Cache ride data
    await rideCache.setRide(ride);

    // Publish event
    await eventPublisher.publishRideCreated(ride);

    // If scheduled ride, don't search for drivers yet
    if (request.scheduledAt && request.scheduledAt > new Date()) {
      log.info({ rideId: ride.id, scheduledAt: request.scheduledAt }, 'Scheduled ride created');
      return ride;
    }

    // Start searching for drivers
    await this.startDriverSearch(ride);

    return ride;
  }

  // ===========================================
  // SEARCH FOR DRIVERS
  // ===========================================
  async startDriverSearch(ride: Ride): Promise<void> {
    const log = logger.child({ rideId: ride.id });

    // Update status to searching
    const updatedRide = await rideRepository.updateStatus(ride.id, RideStatus.SEARCHING);
    await rideCache.setRide(updatedRide);

    log.info('Started searching for drivers');

    // Request driver matching
    try {
      const matchResult = await matchingClient.findDrivers({
        rideId: ride.id,
        pickup: ride.pickup,
        vehicleType: ride.vehicleType,
        maxDistance: 5000, // 5km
        maxDrivers: 5,
      });

      if (!matchResult.drivers || matchResult.drivers.length === 0) {
        log.warn('No drivers found');
        await this.handleNoDriversFound(ride.id);
        return;
      }

      log.info({ driverCount: matchResult.drivers.length }, 'Found potential drivers');

      // Send ride request to top driver
      await this.sendRideRequestToDriver(ride.id, matchResult.drivers[0]);

    } catch (error) {
      log.error({ error }, 'Driver matching failed');
      await this.handleNoDriversFound(ride.id);
    }
  }

  // ===========================================
  // SEND RIDE REQUEST TO DRIVER
  // ===========================================
  async sendRideRequestToDriver(rideId: string, matchedDriver: { driverId: string; eta: number }): Promise<void> {
    const log = logger.child({ rideId, driverId: matchedDriver.driverId });

    const ride = await this.getRide(rideId);
    if (!ride || ride.status !== RideStatus.SEARCHING) {
      log.warn('Ride not in searching status');
      return;
    }

    // Store pending driver request in cache
    await rideCache.setPendingDriver(rideId, matchedDriver.driverId, config.timeouts.driverAccept);

    // Send notification to driver
    await notificationClient.sendRideRequestToDriver({
      driverId: matchedDriver.driverId,
      rideId,
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      estimatedFare: ride.estimatedFare,
      eta: matchedDriver.eta,
    });

    log.info('Ride request sent to driver');

    // Schedule durable timeout job for driver response using Bull queue
    // This ensures the timeout survives service restarts/crashes
    try {
      await scheduleDriverTimeout(
        rideId,
        matchedDriver.driverId,
        config.timeouts.driverAccept
      );
      log.debug('Driver timeout job scheduled');
    } catch (error) {
      log.error({ error }, 'Failed to schedule driver timeout job');
      // Don't fail the request, the ride will still work but may get stuck if driver doesn't respond
    }
  }

  // ===========================================
  // DRIVER ACCEPTS RIDE
  // ===========================================
  async driverAcceptRide(rideId: string, driverId: string): Promise<Ride> {
    const log = logger.child({ rideId, driverId });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    if (ride.status !== RideStatus.SEARCHING) {
      throw new AppError('Ride is no longer available', 400, 'RIDE_NOT_AVAILABLE');
    }

    // Verify driver was the pending driver
    const pendingDriver = await rideCache.getPendingDriver(rideId);
    if (pendingDriver !== driverId) {
      throw new AppError('Ride request expired', 400, 'REQUEST_EXPIRED');
    }

    // Check if driver already has an active ride
    const driverActiveRide = await rideRepository.findActiveByDriverId(driverId);
    if (driverActiveRide) {
      throw new AppError('Driver already has an active ride', 400, 'DRIVER_BUSY');
    }

    // Cancel the timeout job since driver accepted
    try {
      await cancelDriverTimeout(rideId, driverId);
      log.debug('Driver timeout job cancelled');
    } catch (error) {
      log.warn({ error }, 'Failed to cancel driver timeout job');
      // Continue anyway - the job will check ride status before executing
    }

    // Assign driver to ride
    const updatedRide = await rideRepository.assignDriver(rideId, driverId);
    await rideCache.setRide(updatedRide);
    await rideCache.clearPendingDriver(rideId);

    log.info('Driver assigned to ride');

    // Get driver details
    const driver = await driverClient.getDriver(driverId);

    // Notify rider
    await notificationClient.notifyRiderDriverAssigned({
      riderId: ride.riderId,
      rideId,
      driver: {
        id: driver.id,
        firstName: driver.firstName,
        lastName: driver.lastName,
        phone: driver.phone,
        avatar: driver.avatar,
        rating: driver.rating,
        vehicle: driver.vehicle,
      },
      eta: driver.eta,
    });

    return updatedRide;
  }

  // ===========================================
  // DRIVER DECLINES RIDE
  // ===========================================
  async driverDeclineRide(rideId: string, driverId: string): Promise<void> {
    const log = logger.child({ rideId, driverId });

    const pendingDriver = await rideCache.getPendingDriver(rideId);
    if (pendingDriver !== driverId) {
      return; // Not the pending driver
    }

    // Cancel the timeout job since driver explicitly declined
    try {
      await cancelDriverTimeout(rideId, driverId);
      log.debug('Driver timeout job cancelled');
    } catch (error) {
      log.warn({ error }, 'Failed to cancel driver timeout job');
    }

    log.info('Driver declined ride');
    await rideCache.addDeclinedDriver(rideId, driverId);
    await this.tryNextDriver(rideId);
  }

  // ===========================================
  // DRIVER ARRIVED
  // ===========================================
  async driverArrived(rideId: string, driverId: string): Promise<Ride> {
    const log = logger.child({ rideId, driverId });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    if (ride.driverId !== driverId) {
      throw new AppError('Not assigned to this ride', 403, 'NOT_ASSIGNED');
    }

    if (ride.status !== RideStatus.DRIVER_ASSIGNED) {
      throw new AppError('Invalid ride status', 400, 'INVALID_STATUS');
    }

    const updatedRide = await rideRepository.markDriverArrived(rideId);
    await rideCache.setRide(updatedRide);

    log.info('Driver arrived at pickup');

    // Notify rider
    await notificationClient.notifyRiderDriverArrived({
      riderId: ride.riderId,
      rideId,
    });

    return updatedRide;
  }

  // ===========================================
  // START RIDE
  // ===========================================
  async startRide(rideId: string, driverId: string): Promise<Ride> {
    const log = logger.child({ rideId, driverId });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    if (ride.driverId !== driverId) {
      throw new AppError('Not assigned to this ride', 403, 'NOT_ASSIGNED');
    }

    if (ride.status !== RideStatus.DRIVER_ARRIVED) {
      throw new AppError('Driver must arrive before starting ride', 400, 'INVALID_STATUS');
    }

    const updatedRide = await rideRepository.startRide(rideId);
    await rideCache.setRide(updatedRide);

    log.info('Ride started');

    // Authorize payment if card
    if (ride.paymentMethod === 'card' && ride.paymentMethodId) {
      await paymentClient.authorizePayment({
        userId: ride.riderId,
        rideId,
        amount: ride.estimatedFare,
      });
    }

    // Notify rider
    await notificationClient.notifyRiderRideStarted({
      riderId: ride.riderId,
      rideId,
    });

    return updatedRide;
  }

  // ===========================================
  // COMPLETE RIDE
  // ===========================================
  async completeRide(
    rideId: string,
    driverId: string,
    data: { distance: number; duration: number; routePolyline?: string }
  ): Promise<Ride> {
    const log = logger.child({ rideId, driverId });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    if (ride.driverId !== driverId) {
      throw new AppError('Not assigned to this ride', 403, 'NOT_ASSIGNED');
    }

    if (ride.status !== RideStatus.IN_PROGRESS) {
      throw new AppError('Ride is not in progress', 400, 'INVALID_STATUS');
    }

    // Calculate actual fare
    const actualFare = await pricingClient.calculateActualFare({
      rideId,
      estimatedFare: ride.estimatedFare,
      distance: data.distance,
      duration: data.duration,
      surgeMultiplier: ride.surgeMultiplier,
    });

    // Calculate platform fee and driver earnings
    const platformFee = Math.round(actualFare * config.platformCommissionRate * 100) / 100;
    const driverEarnings = Math.round((actualFare - platformFee) * 100) / 100;

    // Complete ride
    const updatedRide = await rideRepository.completeRide(rideId, {
      actualFare,
      platformFee,
      driverEarnings,
      distance: data.distance,
      duration: data.duration,
      routePolyline: data.routePolyline,
    });

    await rideCache.setRide(updatedRide);

    log.info({ actualFare, platformFee, driverEarnings, distance: data.distance, duration: data.duration }, 'Ride completed');

    // Process payment
    if (ride.paymentMethod === 'card' && ride.paymentMethodId) {
      await paymentClient.capturePayment({
        transactionId: rideId, // Using rideId as transaction reference
        rideId,
        finalAmount: actualFare,
      });
    }

    // Publish event
    await eventPublisher.publishRideCompleted(updatedRide);

    // Notify rider
    await notificationClient.notifyRiderRideCompleted({
      riderId: ride.riderId,
      rideId,
      fare: actualFare,
      distance: data.distance,
      duration: data.duration,
    });

    return updatedRide;
  }

  // ===========================================
  // CANCEL RIDE
  // ===========================================
  async cancelRide(
    rideId: string,
    userId: string,
    userType: 'rider' | 'driver' | 'system',
    reason?: string
  ): Promise<Ride> {
    const log = logger.child({ rideId, userId, userType });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    // Verify user is authorized to cancel (system can cancel any ride)
    if (userType === 'rider' && ride.riderId !== userId) {
      throw new AppError('Not authorized to cancel this ride', 403, 'NOT_AUTHORIZED');
    }
    if (userType === 'driver' && ride.driverId !== userId) {
      throw new AppError('Not authorized to cancel this ride', 403, 'NOT_AUTHORIZED');
    }

    // Check if ride can be cancelled (IN_PROGRESS rides cannot be cancelled)
    const cancellableStatuses = [
      RideStatus.PENDING,
      RideStatus.SEARCHING,
      RideStatus.DRIVER_ASSIGNED,
      RideStatus.DRIVER_ARRIVED,
    ];

    if (!cancellableStatuses.includes(ride.status)) {
      throw new AppError('Ride cannot be cancelled', 400, 'CANNOT_CANCEL');
    }

    // Determine cancellation fee
    let cancellationFee = 0;

    // Fee applies only if driver was assigned (DRIVER_ASSIGNED or DRIVER_ARRIVED status)
    // and the rider is cancelling (not driver or system)
    if (
      userType === 'rider' &&
      [RideStatus.DRIVER_ASSIGNED, RideStatus.DRIVER_ARRIVED].includes(ride.status)
    ) {
      // Check if user has free cancellation benefit from subscription
      const hasFreeCancellation = await this.checkFreeCancellationBenefit(ride.riderId);
      if (!hasFreeCancellation) {
        cancellationFee = config.cancellationFee;
        log.info({ cancellationFee }, 'Cancellation fee applies');
      } else {
        log.info('User has free cancellation benefit, no fee charged');
      }
    }

    // Process cancellation fee if applicable
    if (cancellationFee > 0) {
      await this.chargeCancellationFee(ride.riderId, rideId, cancellationFee);
    }

    let cancellationReason: CancellationReason;
    if (userType === 'rider') {
      cancellationReason = CancellationReason.RIDER_CANCELLED;
    } else if (userType === 'driver') {
      cancellationReason = CancellationReason.DRIVER_CANCELLED;
    } else {
      cancellationReason = CancellationReason.OTHER;
    }

    const updatedRide = await rideRepository.cancelRide(rideId, cancellationReason, userType);
    await rideCache.setRide(updatedRide);
    await rideCache.clearPendingDriver(rideId);

    log.info({ reason: cancellationReason, cancellationFee }, 'Ride cancelled');

    // Publish event
    await eventPublisher.publishRideCancelled(updatedRide, userType, reason);

    // Publish cancellation fee event for payment service if fee was charged
    if (cancellationFee > 0) {
      await eventPublisher.publishCancellationFeeCharged({
        rideId,
        riderId: ride.riderId,
        driverId: ride.driverId,
        amount: cancellationFee,
        currency: ride.currency,
        cancelledBy: userType,
      });
    }

    // Notify other party
    if (userType === 'rider' && ride.driverId) {
      await notificationClient.notifyDriverRideCancelled({
        driverId: ride.driverId,
        rideId,
        reason: reason || 'Rider cancelled the ride',
      });
    } else if (userType === 'driver') {
      await notificationClient.notifyRiderRideCancelled({
        riderId: ride.riderId,
        rideId,
        reason: reason || 'Driver cancelled the ride',
      });

      // Try to find another driver
      if (ride.status === RideStatus.DRIVER_ASSIGNED) {
        await this.startDriverSearch({
          ...ride,
          status: RideStatus.PENDING,
          driverId: undefined,
        });
      }
    }

    return updatedRide;
  }

  // ===========================================
  // CHECK FREE CANCELLATION BENEFIT
  // ===========================================
  private async checkFreeCancellationBenefit(userId: string): Promise<boolean> {
    const log = logger.child({ userId });
    try {
      const hasFreeCancellation = await subscriptionClient.hasFreeCancellationBenefit(userId);
      log.debug({ hasFreeCancellation }, 'Checked free cancellation benefit');
      return hasFreeCancellation;
    } catch (error) {
      log.error({ error }, 'Failed to check free cancellation benefit, defaulting to false');
      return false;
    }
  }

  // ===========================================
  // CHARGE CANCELLATION FEE
  // ===========================================
  private async chargeCancellationFee(
    userId: string,
    rideId: string,
    amount: number
  ): Promise<void> {
    const log = logger.child({ userId, rideId, amount });
    try {
      const result = await paymentClient.chargeCancellationFee({
        rideId,
        userId,
        amount,
        cancelledBy: 'rider',
      });

      if (result.status === 'failed') {
        log.warn({ result }, 'Failed to charge cancellation fee');
        // Don't block cancellation if payment fails, but log it
      } else {
        log.info({ transactionId: result.transactionId }, 'Cancellation fee charged successfully');
      }
    } catch (error) {
      log.error({ error }, 'Error charging cancellation fee');
      // Don't block cancellation if payment fails
    }
  }

  // ===========================================
  // RATE RIDE
  // ===========================================
  async rateRide(
    rideId: string,
    userId: string,
    userType: 'rider' | 'driver',
    rating: number,
    comment?: string
  ): Promise<Ride> {
    const log = logger.child({ rideId, userId, userType, rating });

    const ride = await this.getRide(rideId);
    if (!ride) {
      throw new AppError('Ride not found', 404, 'RIDE_NOT_FOUND');
    }

    if (ride.status !== RideStatus.COMPLETED) {
      throw new AppError('Can only rate completed rides', 400, 'RIDE_NOT_COMPLETED');
    }

    if (rating < 1 || rating > 5) {
      throw new AppError('Rating must be between 1 and 5', 400, 'INVALID_RATING');
    }

    let updatedRide: Ride;

    if (userType === 'rider') {
      if (ride.riderId !== userId) {
        throw new AppError('Not authorized to rate this ride', 403, 'NOT_AUTHORIZED');
      }
      if (ride.driverRating !== undefined) {
        throw new AppError('Already rated this ride', 400, 'ALREADY_RATED');
      }
      updatedRide = await rideRepository.addRating(rideId, {
        driverRating: rating,
        driverComment: comment,
      });
    } else {
      if (ride.driverId !== userId) {
        throw new AppError('Not authorized to rate this ride', 403, 'NOT_AUTHORIZED');
      }
      if (ride.riderRating !== undefined) {
        throw new AppError('Already rated this ride', 400, 'ALREADY_RATED');
      }
      updatedRide = await rideRepository.addRating(rideId, {
        riderRating: rating,
        riderComment: comment,
      });
    }

    log.info('Rating added');

    return updatedRide;
  }

  // ===========================================
  // GET RIDE
  // ===========================================
  async getRide(rideId: string): Promise<Ride | null> {
    // Try cache first
    const cached = await rideCache.getRide(rideId);
    if (cached) {
      return cached;
    }

    // Fall back to database
    const ride = await rideRepository.findById(rideId);
    if (ride) {
      await rideCache.setRide(ride);
    }

    return ride;
  }

  // ===========================================
  // GET RIDE HISTORY
  // ===========================================
  async getRideHistory(
    riderId: string,
    options?: { limit?: number; offset?: number }
  ): Promise<Ride[]> {
    return rideRepository.findByRiderId(riderId, {
      status: [RideStatus.COMPLETED, RideStatus.CANCELLED],
      ...options,
    });
  }

  // ===========================================
  // GET ACTIVE RIDE
  // ===========================================
  async getActiveRide(riderId: string): Promise<Ride | null> {
    return rideRepository.findActiveByRiderId(riderId);
  }

  // ===========================================
  // PRIVATE HELPERS
  // ===========================================
  private async handleNoDriversFound(rideId: string): Promise<void> {
    const ride = await rideRepository.updateStatus(rideId, RideStatus.NO_DRIVERS, {
      cancellationReason: CancellationReason.NO_DRIVERS_AVAILABLE,
      cancelledBy: 'system',
      cancelledAt: new Date(),
    });

    await rideCache.setRide(ride);

    await notificationClient.sendRiderNoDrivers({
      riderId: ride.riderId,
      rideId,
    });
  }

  // Made public to be called from the timeout job processor
  async handleDriverTimeout(rideId: string): Promise<void> {
    const log = logger.child({ rideId });
    log.info('Handling driver timeout');

    const pendingDriver = await rideCache.getPendingDriver(rideId);
    if (pendingDriver) {
      await rideCache.addDeclinedDriver(rideId, pendingDriver);
    }
    await this.tryNextDriver(rideId);
  }

  private async tryNextDriver(rideId: string): Promise<void> {
    const log = logger.child({ rideId });

    const ride = await this.getRide(rideId);
    if (!ride || ride.status !== RideStatus.SEARCHING) {
      return;
    }

    // Get declined drivers
    const declinedDrivers = await rideCache.getDeclinedDrivers(rideId);

    // Find new drivers
    const matchResult = await matchingClient.findDrivers({
      rideId,
      pickup: ride.pickup,
      vehicleType: ride.vehicleType,
      maxDistance: 5000,
      maxDrivers: 5,
      excludeDrivers: declinedDrivers,
    });

    if (!matchResult.drivers || matchResult.drivers.length === 0) {
      log.warn('No more drivers available');
      await this.handleNoDriversFound(rideId);
      return;
    }

    // Send to next driver
    await this.sendRideRequestToDriver(rideId, matchResult.drivers[0]);
  }

  // ===========================================
  // UPDATE DRIVER LOCATION
  // ===========================================
  async updateDriverLocation(rideId: string, driverId: string, location: Location): Promise<{ eta: number }> {
    const ride = await this.getRide(rideId);
    if (!ride || ride.driverId !== driverId) {
      throw new AppError('Not authorized', 403, 'NOT_AUTHORIZED');
    }

    // Calculate ETA to destination
    const destination = ride.status === RideStatus.DRIVER_ASSIGNED || ride.status === RideStatus.DRIVER_ARRIVED
      ? ride.pickup
      : ride.dropoff;

    const eta = await pricingClient.calculateETA(location, destination);

    // Update cache with location and ETA
    await rideCache.setDriverLocation(rideId, location, eta);

    return { eta };
  }
}

export const rideService = new RideService();

// Register the timeout handler with the job processor
// This must be done after rideService is created to avoid circular dependency issues
registerTimeoutHandler(async (rideId: string) => {
  await rideService.handleDriverTimeout(rideId);
});
