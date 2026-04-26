import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RideService } from '../services/rideService';
import { mockRideRepository } from '../__mocks__/rideRepository';
import {
  mockPricingClient,
  mockMatchingClient,
  mockDriverClient,
  mockNotificationClient,
  mockPaymentClient,
  mockRideCache,
  mockEventPublisher,
} from '../__mocks__/clients';
import { RideStatus, VehicleType, CancellationReason, PaymentMethod } from '../types/index';

// Mock dependencies
vi.mock('../database/repositories/rideRepository', () => ({
  rideRepository: mockRideRepository,
}));

vi.mock('../services/clients/pricingClient', () => ({
  pricingClient: mockPricingClient,
}));

vi.mock('../services/clients/matchingClient', () => ({
  matchingClient: mockMatchingClient,
}));

vi.mock('../services/clients/driverClient', () => ({
  driverClient: mockDriverClient,
}));

vi.mock('../services/clients/notificationClient', () => ({
  notificationClient: mockNotificationClient,
}));

vi.mock('../services/clients/paymentClient', () => ({
  paymentClient: mockPaymentClient,
}));

vi.mock('../services/rideCache', () => ({
  rideCache: mockRideCache,
}));

vi.mock('../events/publisher', () => ({
  eventPublisher: mockEventPublisher,
}));

vi.mock('../config/logger', () => ({
  logger: {
    child: () => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }),
  },
}));

vi.mock('../config/index', () => ({
  config: {
    timeouts: {
      driverAccept: 30000,
    },
  },
}));

describe('RideService', () => {
  let rideService: RideService;

  const mockPickup = { lat: 6.5244, lng: 3.3792 };
  const mockDropoff = { lat: 6.4549, lng: 3.3941 };

  const mockRide = {
    id: 'ride-123',
    riderId: 'rider-456',
    driverId: undefined,
    pickup: mockPickup,
    dropoff: mockDropoff,
    vehicleType: VehicleType.ECONOMY,
    status: RideStatus.PENDING,
    estimatedFare: 2500,
    currency: 'NGN',
    surgeMultiplier: 1.0,
    paymentMethod: PaymentMethod.CASH,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    rideService = new RideService();
  });

  describe('getEstimate', () => {
    it('should return fare estimates for all vehicle types', async () => {
      const mockEstimates = [
        { vehicleType: VehicleType.ECONOMY, estimatedFare: 2500, currency: 'NGN', surgeMultiplier: 1.0 },
        { vehicleType: VehicleType.COMFORT, estimatedFare: 4000, currency: 'NGN', surgeMultiplier: 1.0 },
        { vehicleType: VehicleType.PREMIUM, estimatedFare: 6500, currency: 'NGN', surgeMultiplier: 1.0 },
      ];

      mockPricingClient.getEstimates.mockResolvedValue(mockEstimates);

      const result = await rideService.getEstimate(mockPickup, mockDropoff);

      expect(result).toHaveLength(3);
      expect(mockPricingClient.getEstimates).toHaveBeenCalledWith({
        pickup: mockPickup,
        dropoff: mockDropoff,
        vehicleTypes: expect.any(Array),
      });
    });

    it('should filter estimates by requested vehicle types', async () => {
      const mockEstimates = [
        { vehicleType: VehicleType.ECONOMY, estimatedFare: 2500, currency: 'NGN', surgeMultiplier: 1.0 },
      ];

      mockPricingClient.getEstimates.mockResolvedValue(mockEstimates);

      const result = await rideService.getEstimate(mockPickup, mockDropoff, [VehicleType.ECONOMY]);

      expect(result).toHaveLength(1);
      expect(mockPricingClient.getEstimates).toHaveBeenCalledWith({
        pickup: mockPickup,
        dropoff: mockDropoff,
        vehicleTypes: [VehicleType.ECONOMY],
      });
    });
  });

  describe('createRide', () => {
    const rideRequest = {
      riderId: 'rider-456',
      pickup: mockPickup,
      dropoff: mockDropoff,
      vehicleType: VehicleType.ECONOMY,
      paymentMethod: PaymentMethod.CASH as const,
    };

    it('should create a new ride successfully', async () => {
      mockRideRepository.findActiveByRiderId.mockResolvedValue(null);
      mockPricingClient.getEstimates.mockResolvedValue([
        { vehicleType: VehicleType.ECONOMY, estimatedFare: 2500, currency: 'NGN', surgeMultiplier: 1.0 },
      ]);
      mockRideRepository.create.mockResolvedValue(mockRide);
      mockRideCache.setRide.mockResolvedValue(undefined);
      mockEventPublisher.publishRideCreated.mockResolvedValue(undefined);
      mockMatchingClient.findDrivers.mockResolvedValue({ drivers: [] });

      const result = await rideService.createRide(rideRequest);

      expect(result.id).toBe('ride-123');
      expect(mockRideRepository.create).toHaveBeenCalled();
      expect(mockRideCache.setRide).toHaveBeenCalledWith(mockRide);
      expect(mockEventPublisher.publishRideCreated).toHaveBeenCalledWith(mockRide);
    });

    it('should reject if rider has an active ride', async () => {
      mockRideRepository.findActiveByRiderId.mockResolvedValue(mockRide);

      await expect(rideService.createRide(rideRequest)).rejects.toThrow('already have an active ride');
    });

    it('should handle pricing error', async () => {
      mockRideRepository.findActiveByRiderId.mockResolvedValue(null);
      mockPricingClient.getEstimates.mockResolvedValue([]);

      await expect(rideService.createRide(rideRequest)).rejects.toThrow('Unable to get fare estimate');
    });

    it('should validate card payment method', async () => {
      const cardRequest = {
        ...rideRequest,
        paymentMethod: PaymentMethod.CARD,
        paymentMethodId: 'pm-123',
      };

      mockRideRepository.findActiveByRiderId.mockResolvedValue(null);
      mockPricingClient.getEstimates.mockResolvedValue([
        { vehicleType: VehicleType.ECONOMY, estimatedFare: 2500, currency: 'NGN', surgeMultiplier: 1.0 },
      ]);
      mockPaymentClient.validatePaymentMethod.mockResolvedValue(false);

      await expect(rideService.createRide(cardRequest)).rejects.toThrow('Invalid payment method');
    });

    it('should handle scheduled rides without searching for drivers', async () => {
      const scheduledRequest = {
        ...rideRequest,
        scheduledAt: new Date(Date.now() + 3600000), // 1 hour from now
      };

      mockRideRepository.findActiveByRiderId.mockResolvedValue(null);
      mockPricingClient.getEstimates.mockResolvedValue([
        { vehicleType: VehicleType.ECONOMY, estimatedFare: 2500, currency: 'NGN', surgeMultiplier: 1.0 },
      ]);
      mockRideRepository.create.mockResolvedValue({ ...mockRide, scheduledAt: scheduledRequest.scheduledAt });
      mockRideCache.setRide.mockResolvedValue(undefined);
      mockEventPublisher.publishRideCreated.mockResolvedValue(undefined);

      await rideService.createRide(scheduledRequest);

      expect(mockMatchingClient.findDrivers).not.toHaveBeenCalled();
    });
  });

  describe('driverAcceptRide', () => {
    const driverId = 'driver-789';

    it('should allow driver to accept ride', async () => {
      const searchingRide = { ...mockRide, status: RideStatus.SEARCHING };
      const assignedRide = { ...mockRide, status: RideStatus.DRIVER_ASSIGNED, driverId };

      mockRideCache.getRide.mockResolvedValue(searchingRide);
      mockRideCache.getPendingDriver.mockResolvedValue(driverId);
      mockRideRepository.findActiveByDriverId.mockResolvedValue(null);
      mockRideRepository.assignDriver.mockResolvedValue(assignedRide);
      mockDriverClient.getDriver.mockResolvedValue({
        id: driverId,
        firstName: 'John',
        lastName: 'Driver',
        phone: '+234123456789',
        rating: 4.8,
        vehicle: { make: 'Toyota', model: 'Camry', color: 'Black', plate: 'ABC123' },
        eta: 5,
      });

      const result = await rideService.driverAcceptRide('ride-123', driverId);

      expect(result.driverId).toBe(driverId);
      expect(result.status).toBe(RideStatus.DRIVER_ASSIGNED);
      expect(mockNotificationClient.notifyRiderDriverAssigned).toHaveBeenCalled();
    });

    it('should reject if ride not found', async () => {
      mockRideCache.getRide.mockResolvedValue(null);
      mockRideRepository.findById.mockResolvedValue(null);

      await expect(rideService.driverAcceptRide('ride-123', driverId)).rejects.toThrow('Ride not found');
    });

    it('should reject if ride is not in searching status', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.COMPLETED });

      await expect(rideService.driverAcceptRide('ride-123', driverId)).rejects.toThrow('no longer available');
    });

    it('should reject if driver request expired', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.SEARCHING });
      mockRideCache.getPendingDriver.mockResolvedValue('other-driver');

      await expect(rideService.driverAcceptRide('ride-123', driverId)).rejects.toThrow('expired');
    });

    it('should reject if driver already has an active ride', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.SEARCHING });
      mockRideCache.getPendingDriver.mockResolvedValue(driverId);
      mockRideRepository.findActiveByDriverId.mockResolvedValue({ id: 'other-ride' });

      await expect(rideService.driverAcceptRide('ride-123', driverId)).rejects.toThrow('already has an active ride');
    });
  });

  describe('driverArrived', () => {
    const driverId = 'driver-789';

    it('should mark driver as arrived', async () => {
      const assignedRide = { ...mockRide, status: RideStatus.DRIVER_ASSIGNED, driverId };
      const arrivedRide = { ...assignedRide, status: RideStatus.DRIVER_ARRIVED };

      mockRideCache.getRide.mockResolvedValue(assignedRide);
      mockRideRepository.markDriverArrived.mockResolvedValue(arrivedRide);

      const result = await rideService.driverArrived('ride-123', driverId);

      expect(result.status).toBe(RideStatus.DRIVER_ARRIVED);
      expect(mockNotificationClient.notifyRiderDriverArrived).toHaveBeenCalled();
    });

    it('should reject if not assigned to this ride', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, driverId: 'other-driver' });

      await expect(rideService.driverArrived('ride-123', driverId)).rejects.toThrow('Not assigned');
    });

    it('should reject if status is not DRIVER_ASSIGNED', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.IN_PROGRESS, driverId });

      await expect(rideService.driverArrived('ride-123', driverId)).rejects.toThrow('Invalid ride status');
    });
  });

  describe('startRide', () => {
    const driverId = 'driver-789';

    it('should start the ride successfully', async () => {
      const arrivedRide = { ...mockRide, status: RideStatus.DRIVER_ARRIVED, driverId };
      const startedRide = { ...arrivedRide, status: RideStatus.IN_PROGRESS, startedAt: new Date() };

      mockRideCache.getRide.mockResolvedValue(arrivedRide);
      mockRideRepository.startRide.mockResolvedValue(startedRide);

      const result = await rideService.startRide('ride-123', driverId);

      expect(result.status).toBe(RideStatus.IN_PROGRESS);
      expect(mockNotificationClient.notifyRiderRideStarted).toHaveBeenCalled();
    });

    it('should authorize card payment when starting ride', async () => {
      const arrivedRide = {
        ...mockRide,
        status: RideStatus.DRIVER_ARRIVED,
        driverId,
        paymentMethod: 'card',
        paymentMethodId: 'pm-123',
      };
      const startedRide = { ...arrivedRide, status: RideStatus.IN_PROGRESS };

      mockRideCache.getRide.mockResolvedValue(arrivedRide);
      mockRideRepository.startRide.mockResolvedValue(startedRide);

      await rideService.startRide('ride-123', driverId);

      expect(mockPaymentClient.authorizePayment).toHaveBeenCalledWith({
        userId: arrivedRide.riderId,
        rideId: 'ride-123',
        amount: arrivedRide.estimatedFare,
      });
    });

    it('should reject if driver not arrived', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.DRIVER_ASSIGNED, driverId });

      await expect(rideService.startRide('ride-123', driverId)).rejects.toThrow('must arrive before starting');
    });
  });

  describe('completeRide', () => {
    const driverId = 'driver-789';
    const completionData = { distance: 12.5, duration: 25 };

    it('should complete the ride successfully', async () => {
      const inProgressRide = { ...mockRide, status: RideStatus.IN_PROGRESS, driverId };
      const completedRide = {
        ...inProgressRide,
        status: RideStatus.COMPLETED,
        actualFare: 2800,
        distance: 12.5,
        duration: 25,
      };

      mockRideCache.getRide.mockResolvedValue(inProgressRide);
      mockPricingClient.calculateActualFare.mockResolvedValue(2800);
      mockRideRepository.completeRide.mockResolvedValue(completedRide);

      const result = await rideService.completeRide('ride-123', driverId, completionData);

      expect(result.status).toBe(RideStatus.COMPLETED);
      expect(mockEventPublisher.publishRideCompleted).toHaveBeenCalled();
      expect(mockNotificationClient.notifyRiderRideCompleted).toHaveBeenCalled();
    });

    it('should capture card payment on completion', async () => {
      const inProgressRide = {
        ...mockRide,
        status: RideStatus.IN_PROGRESS,
        driverId,
        paymentMethod: 'card',
        paymentMethodId: 'pm-123',
      };
      const completedRide = { ...inProgressRide, status: RideStatus.COMPLETED, actualFare: 2800 };

      mockRideCache.getRide.mockResolvedValue(inProgressRide);
      mockPricingClient.calculateActualFare.mockResolvedValue(2800);
      mockRideRepository.completeRide.mockResolvedValue(completedRide);

      await rideService.completeRide('ride-123', driverId, completionData);

      expect(mockPaymentClient.capturePayment).toHaveBeenCalledWith({
        transactionId: 'ride-123',
        rideId: 'ride-123',
        finalAmount: 2800,
      });
    });

    it('should reject if ride is not in progress', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.DRIVER_ARRIVED, driverId });

      await expect(rideService.completeRide('ride-123', driverId, completionData)).rejects.toThrow('not in progress');
    });
  });

  describe('cancelRide', () => {
    it('should allow rider to cancel ride', async () => {
      const pendingRide = { ...mockRide, status: RideStatus.PENDING };
      const cancelledRide = { ...pendingRide, status: RideStatus.CANCELLED };

      mockRideCache.getRide.mockResolvedValue(pendingRide);
      mockRideRepository.cancelRide.mockResolvedValue(cancelledRide);

      const result = await rideService.cancelRide('ride-123', 'rider-456', 'rider');

      expect(result.status).toBe(RideStatus.CANCELLED);
      expect(mockEventPublisher.publishRideCancelled).toHaveBeenCalled();
    });

    it('should allow driver to cancel assigned ride', async () => {
      const assignedRide = { ...mockRide, status: RideStatus.DRIVER_ASSIGNED, driverId: 'driver-789' };
      const cancelledRide = { ...assignedRide, status: RideStatus.CANCELLED };

      mockRideCache.getRide.mockResolvedValue(assignedRide);
      mockRideRepository.cancelRide.mockResolvedValue(cancelledRide);

      const result = await rideService.cancelRide('ride-123', 'driver-789', 'driver');

      expect(result.status).toBe(RideStatus.CANCELLED);
      expect(mockNotificationClient.notifyRiderRideCancelled).toHaveBeenCalled();
    });

    it('should reject if ride is in progress', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.IN_PROGRESS });

      await expect(rideService.cancelRide('ride-123', 'rider-456', 'rider')).rejects.toThrow('cannot be cancelled');
    });

    it('should reject unauthorized cancellation', async () => {
      mockRideCache.getRide.mockResolvedValue(mockRide);

      await expect(rideService.cancelRide('ride-123', 'other-rider', 'rider')).rejects.toThrow('Not authorized');
    });
  });

  describe('rateRide', () => {
    it('should allow rider to rate completed ride', async () => {
      const completedRide = { ...mockRide, status: RideStatus.COMPLETED, driverId: 'driver-789' };
      const ratedRide = { ...completedRide, driverRating: 5 };

      mockRideCache.getRide.mockResolvedValue(completedRide);
      mockRideRepository.addRating.mockResolvedValue(ratedRide);

      const result = await rideService.rateRide('ride-123', 'rider-456', 'rider', 5);

      expect(result.driverRating).toBe(5);
    });

    it('should allow driver to rate completed ride', async () => {
      const completedRide = { ...mockRide, status: RideStatus.COMPLETED, driverId: 'driver-789' };
      const ratedRide = { ...completedRide, riderRating: 4 };

      mockRideCache.getRide.mockResolvedValue(completedRide);
      mockRideRepository.addRating.mockResolvedValue(ratedRide);

      const result = await rideService.rateRide('ride-123', 'driver-789', 'driver', 4, 'Good passenger');

      expect(result.riderRating).toBe(4);
    });

    it('should reject rating non-completed rides', async () => {
      mockRideCache.getRide.mockResolvedValue({ ...mockRide, status: RideStatus.IN_PROGRESS });

      await expect(rideService.rateRide('ride-123', 'rider-456', 'rider', 5)).rejects.toThrow('only rate completed');
    });

    it('should reject invalid rating values', async () => {
      const completedRide = { ...mockRide, status: RideStatus.COMPLETED };
      mockRideCache.getRide.mockResolvedValue(completedRide);

      await expect(rideService.rateRide('ride-123', 'rider-456', 'rider', 6)).rejects.toThrow('between 1 and 5');
      await expect(rideService.rateRide('ride-123', 'rider-456', 'rider', 0)).rejects.toThrow('between 1 and 5');
    });

    it('should reject duplicate ratings', async () => {
      const completedRide = { ...mockRide, status: RideStatus.COMPLETED, driverRating: 5 };
      mockRideCache.getRide.mockResolvedValue(completedRide);

      await expect(rideService.rateRide('ride-123', 'rider-456', 'rider', 4)).rejects.toThrow('Already rated');
    });
  });

  describe('getRide', () => {
    it('should return cached ride if available', async () => {
      mockRideCache.getRide.mockResolvedValue(mockRide);

      const result = await rideService.getRide('ride-123');

      expect(result).toEqual(mockRide);
      expect(mockRideRepository.findById).not.toHaveBeenCalled();
    });

    it('should fall back to database if not cached', async () => {
      mockRideCache.getRide.mockResolvedValue(null);
      mockRideRepository.findById.mockResolvedValue(mockRide);

      const result = await rideService.getRide('ride-123');

      expect(result).toEqual(mockRide);
      expect(mockRideCache.setRide).toHaveBeenCalledWith(mockRide);
    });

    it('should return null if ride not found', async () => {
      mockRideCache.getRide.mockResolvedValue(null);
      mockRideRepository.findById.mockResolvedValue(null);

      const result = await rideService.getRide('ride-123');

      expect(result).toBeNull();
    });
  });

  describe('getRideHistory', () => {
    it('should return completed and cancelled rides', async () => {
      const history = [
        { ...mockRide, status: RideStatus.COMPLETED },
        { ...mockRide, id: 'ride-124', status: RideStatus.CANCELLED },
      ];
      mockRideRepository.findByRiderId.mockResolvedValue(history);

      const result = await rideService.getRideHistory('rider-456');

      expect(result).toHaveLength(2);
      expect(mockRideRepository.findByRiderId).toHaveBeenCalledWith('rider-456', {
        status: [RideStatus.COMPLETED, RideStatus.CANCELLED],
      });
    });

    it('should support pagination', async () => {
      mockRideRepository.findByRiderId.mockResolvedValue([]);

      await rideService.getRideHistory('rider-456', { limit: 10, offset: 20 });

      expect(mockRideRepository.findByRiderId).toHaveBeenCalledWith('rider-456', {
        status: [RideStatus.COMPLETED, RideStatus.CANCELLED],
        limit: 10,
        offset: 20,
      });
    });
  });

  describe('getActiveRide', () => {
    it('should return active ride for rider', async () => {
      mockRideRepository.findActiveByRiderId.mockResolvedValue(mockRide);

      const result = await rideService.getActiveRide('rider-456');

      expect(result).toEqual(mockRide);
    });

    it('should return null if no active ride', async () => {
      mockRideRepository.findActiveByRiderId.mockResolvedValue(null);

      const result = await rideService.getActiveRide('rider-456');

      expect(result).toBeNull();
    });
  });
});
