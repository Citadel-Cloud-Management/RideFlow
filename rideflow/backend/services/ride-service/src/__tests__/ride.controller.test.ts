import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Request, Response, NextFunction } from 'express';
import { rideController } from '../controllers/ride.controller';
import { rideService } from '../services/rideService';
import { rideCache } from '../services/rideCache';
import { rideRepository } from '../database/repositories/rideRepository';
import { RideStatus, VehicleType, PaymentMethod, Location, Ride } from '../types/index';
import { AppError } from '../middleware/errorHandler';

// ===========================================
// MOCKS
// ===========================================
vi.mock('../services/rideService');
vi.mock('../services/rideCache');
vi.mock('../database/repositories/rideRepository');
vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// ===========================================
// TEST HELPERS
// ===========================================
const createMockRequest = (overrides: Partial<Request> = {}): Partial<Request> => ({
  params: {},
  query: {},
  body: {},
  headers: {},
  user: undefined,
  ...overrides,
});

const createMockResponse = (): Partial<Response> => {
  const res: Partial<Response> = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res;
};

const createMockNext = (): NextFunction => vi.fn() as any;

const mockLocation: Location = {
  lat: 40.7128,
  lng: -74.006,
  address: '123 Main St, New York, NY',
};

const mockRide: Ride = {
  id: 'ride-123',
  riderId: 'rider-123',
  driverId: 'driver-123',
  status: RideStatus.DRIVER_ASSIGNED,
  vehicleType: VehicleType.ECONOMY,
  pickup: mockLocation,
  dropoff: { lat: 40.758, lng: -73.9855, address: '456 Park Ave, New York, NY' },
  estimatedFare: 15.5,
  currency: 'USD',
  surgeMultiplier: 1.0,
  paymentMethod: PaymentMethod.CARD,
  requestedAt: new Date('2024-01-01T10:00:00Z'),
  createdAt: new Date('2024-01-01T10:00:00Z'),
  updatedAt: new Date('2024-01-01T10:00:00Z'),
};

// ===========================================
// TESTS
// ===========================================
describe('Ride Controller', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================
  // GET ESTIMATE
  // ===========================================
  describe('getEstimate', () => {
    it('should return fare estimates successfully', async () => {
      const req = createMockRequest({
        body: {
          pickup: mockLocation,
          dropoff: { lat: 40.758, lng: -73.9855 },
          vehicleTypes: [VehicleType.ECONOMY, VehicleType.COMFORT],
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockEstimates = [
        {
          vehicleType: VehicleType.ECONOMY,
          estimatedFare: 15.5,
          platformFee: 3.1,
          driverEarnings: 12.4,
          estimatedDuration: 900,
          estimatedDistance: 5000,
          currency: 'USD',
          surgeMultiplier: 1.0,
          breakdown: {
            baseFare: 5,
            distanceFare: 8,
            timeFare: 2,
            surgeFee: 0,
            bookingFee: 0.5,
            taxes: 0,
          },
        },
      ];

      vi.mocked(rideService.getEstimate).mockResolvedValue(mockEstimates);

      await rideController.getEstimate(req as Request, res as Response, next);

      expect(rideService.getEstimate).toHaveBeenCalledWith(
        mockLocation,
        { lat: 40.758, lng: -73.9855 },
        [VehicleType.ECONOMY, VehicleType.COMFORT]
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { estimates: mockEstimates },
      });
    });

    it('should use all vehicle types if not specified', async () => {
      const req = createMockRequest({
        body: {
          pickup: mockLocation,
          dropoff: { lat: 40.758, lng: -73.9855 },
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideService.getEstimate).mockResolvedValue([]);

      await rideController.getEstimate(req as Request, res as Response, next);

      expect(rideService.getEstimate).toHaveBeenCalledWith(
        mockLocation,
        { lat: 40.758, lng: -73.9855 },
        Object.values(VehicleType)
      );
    });

    it('should handle errors and pass to next', async () => {
      const req = createMockRequest({
        body: { pickup: mockLocation, dropoff: { lat: 40.758, lng: -73.9855 } },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const error = new Error('Service error');
      vi.mocked(rideService.getEstimate).mockRejectedValue(error);

      await rideController.getEstimate(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ===========================================
  // CREATE RIDE
  // ===========================================
  describe('createRide', () => {
    it('should create a ride successfully', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
        body: {
          pickup: mockLocation,
          dropoff: { lat: 40.758, lng: -73.9855 },
          vehicleType: VehicleType.ECONOMY,
          paymentMethod: PaymentMethod.CARD,
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideService.createRide).mockResolvedValue(mockRide);

      await rideController.createRide(req as Request, res as Response, next);

      expect(rideService.createRide).toHaveBeenCalledWith({
        riderId: 'rider-123',
        pickup: mockLocation,
        dropoff: { lat: 40.758, lng: -73.9855 },
        vehicleType: VehicleType.ECONOMY,
        paymentMethod: PaymentMethod.CARD,
      });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should handle errors during ride creation', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
        body: {
          pickup: mockLocation,
          dropoff: { lat: 40.758, lng: -73.9855 },
          vehicleType: VehicleType.ECONOMY,
          paymentMethod: PaymentMethod.CARD,
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const error = new AppError('Payment method invalid', 400);
      vi.mocked(rideService.createRide).mockRejectedValue(error);

      await rideController.createRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ===========================================
  // GET RIDE
  // ===========================================
  describe('getRide', () => {
    it('should return ride details from cache', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getRide(req as Request, res as Response, next);

      expect(rideCache.getRide).toHaveBeenCalledWith('ride-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should fallback to repository if not in cache', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(null);
      vi.mocked(rideRepository.findById).mockResolvedValue(mockRide);

      await rideController.getRide(req as Request, res as Response, next);

      expect(rideCache.getRide).toHaveBeenCalledWith('ride-123');
      expect(rideRepository.findById).toHaveBeenCalledWith('ride-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should throw 404 error if ride not found', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(null);
      vi.mocked(rideRepository.findById).mockResolvedValue(null);

      await rideController.getRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Ride not found');
      expect(error.statusCode).toBe(404);
    });

    it('should throw 403 error if user is not authorized to view ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'different-user', email: 'other@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Not authorized to view this ride');
      expect(error.statusCode).toBe(403);
    });

    it('should allow admin to view any ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'admin-123', email: 'admin@test.com', role: 'admin' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getRide(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should allow driver to view their assigned ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getRide(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });
  });

  // ===========================================
  // GET RIDE STATUS
  // ===========================================
  describe('getRideStatus', () => {
    it('should return ride status successfully', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockDriverLocation = { location: { lat: 40.72, lng: -74.0 }, eta: 300, timestamp: Date.now() };
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideCache.getDriverLocation).mockResolvedValue(mockDriverLocation);

      await rideController.getRideStatus(req as Request, res as Response, next);

      expect(rideCache.getRide).toHaveBeenCalledWith('ride-123');
      expect(rideCache.getDriverLocation).toHaveBeenCalledWith('ride-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: {
          rideId: 'ride-123',
          status: RideStatus.DRIVER_ASSIGNED,
          driverId: 'driver-123',
          driverLocation: mockDriverLocation,
        },
      });
    });

    it('should return null driver location if no driver assigned', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const rideWithoutDriver = { ...mockRide, driverId: undefined };
      vi.mocked(rideCache.getRide).mockResolvedValue(rideWithoutDriver);

      await rideController.getRideStatus(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: {
          rideId: 'ride-123',
          status: RideStatus.DRIVER_ASSIGNED,
          driverId: undefined,
          driverLocation: null,
        },
      });
    });

    it('should throw 404 if ride not found', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(null);

      await rideController.getRideStatus(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Ride not found');
      expect(error.statusCode).toBe(404);
    });
  });

  // ===========================================
  // GET TRACKING
  // ===========================================
  describe('getTracking', () => {
    it('should return tracking data with driver location', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockDriverLocation = { location: { lat: 40.72, lng: -74.0 }, eta: 300, timestamp: Date.now() };
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideCache.getDriverLocation).mockResolvedValue(mockDriverLocation);

      await rideController.getTracking(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: {
          rideId: 'ride-123',
          status: RideStatus.DRIVER_ASSIGNED,
          driverId: 'driver-123',
          pickup: mockLocation,
          dropoff: mockRide.dropoff,
          driverLocation: mockDriverLocation,
          estimatedArrival: 300,
        },
      });
    });

    it('should handle ride without driver', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const rideWithoutDriver = { ...mockRide, driverId: undefined };
      vi.mocked(rideCache.getRide).mockResolvedValue(rideWithoutDriver);

      await rideController.getTracking(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: {
          rideId: 'ride-123',
          status: RideStatus.DRIVER_ASSIGNED,
          driverId: undefined,
          pickup: mockLocation,
          dropoff: mockRide.dropoff,
          driverLocation: null,
          estimatedArrival: undefined,
        },
      });
    });
  });

  // ===========================================
  // CANCEL RIDE
  // ===========================================
  describe('cancelRide', () => {
    it('should allow rider to cancel their ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { reason: 'Changed my mind' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const cancelledRide = { ...mockRide, status: RideStatus.CANCELLED };
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideService.cancelRide).mockResolvedValue(cancelledRide);

      await rideController.cancelRide(req as Request, res as Response, next);

      expect(rideService.cancelRide).toHaveBeenCalledWith(
        'ride-123',
        'rider-123',
        'rider',
        'Changed my mind'
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: cancelledRide },
      });
    });

    it('should allow driver to cancel their ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { reason: 'Emergency' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const cancelledRide = { ...mockRide, status: RideStatus.CANCELLED };
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideService.cancelRide).mockResolvedValue(cancelledRide);

      await rideController.cancelRide(req as Request, res as Response, next);

      expect(rideService.cancelRide).toHaveBeenCalledWith(
        'ride-123',
        'driver-123',
        'driver',
        'Emergency'
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: cancelledRide },
      });
    });

    it('should allow admin to cancel any ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { reason: 'System issue' },
        user: { id: 'admin-123', email: 'admin@test.com', role: 'admin' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const cancelledRide = { ...mockRide, status: RideStatus.CANCELLED };
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideService.cancelRide).mockResolvedValue(cancelledRide);

      await rideController.cancelRide(req as Request, res as Response, next);

      expect(rideService.cancelRide).toHaveBeenCalledWith(
        'ride-123',
        'admin-123',
        'system',
        'System issue'
      );
    });

    it('should throw 403 if user is not authorized to cancel', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { reason: 'Test' },
        user: { id: 'other-user', email: 'other@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.cancelRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Not authorized to cancel this ride');
      expect(error.statusCode).toBe(403);
    });

    it('should throw 404 if ride not found', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { reason: 'Test' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(null);

      await rideController.cancelRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Ride not found');
      expect(error.statusCode).toBe(404);
    });
  });

  // ===========================================
  // RATE RIDE
  // ===========================================
  describe('rateRide', () => {
    it('should allow rider to rate completed ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { rating: 5, review: 'Great ride!' },
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const completedRide = { ...mockRide, status: RideStatus.COMPLETED };
      vi.mocked(rideCache.getRide).mockResolvedValue(completedRide);
      vi.mocked(rideService.rateRide).mockResolvedValue(undefined);

      await rideController.rateRide(req as Request, res as Response, next);

      expect(rideService.rateRide).toHaveBeenCalledWith(
        'ride-123',
        'rider-123',
        'rider',
        5,
        'Great ride!'
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: 'Rating submitted successfully',
      });
    });

    it('should allow driver to rate rider', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { rating: 4, review: 'Nice passenger' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const completedRide = { ...mockRide, status: RideStatus.COMPLETED };
      vi.mocked(rideCache.getRide).mockResolvedValue(completedRide);
      vi.mocked(rideService.rateRide).mockResolvedValue(undefined);

      await rideController.rateRide(req as Request, res as Response, next);

      expect(rideService.rateRide).toHaveBeenCalledWith(
        'ride-123',
        'driver-123',
        'driver',
        4,
        'Nice passenger'
      );
    });

    it('should throw 403 if user is not authorized to rate', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { rating: 5 },
        user: { id: 'other-user', email: 'other@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.rateRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Not authorized to rate this ride');
      expect(error.statusCode).toBe(403);
    });
  });

  // ===========================================
  // GET RIDER ACTIVE RIDE
  // ===========================================
  describe('getRiderActiveRide', () => {
    it('should return active ride for rider', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getActiveRideForRider).mockResolvedValue('ride-123');
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getRiderActiveRide(req as Request, res as Response, next);

      expect(rideCache.getActiveRideForRider).toHaveBeenCalledWith('rider-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should return null if no active ride', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getActiveRideForRider).mockResolvedValue(null);

      await rideController.getRiderActiveRide(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: null },
      });
    });
  });

  // ===========================================
  // GET RIDER HISTORY
  // ===========================================
  describe('getRiderHistory', () => {
    it('should return ride history for rider', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
        query: { limit: '10', offset: '0' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockRides = [mockRide];
      vi.mocked(rideRepository.findByRiderId).mockResolvedValue(mockRides);

      await rideController.getRiderHistory(req as Request, res as Response, next);

      expect(rideRepository.findByRiderId).toHaveBeenCalledWith('rider-123', {
        limit: 10,
        offset: 0,
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { rides: mockRides },
      });
    });

    it('should use default limit and offset', async () => {
      const req = createMockRequest({
        user: { id: 'rider-123', email: 'rider@test.com', role: 'rider' },
        query: {},
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideRepository.findByRiderId).mockResolvedValue([]);

      await rideController.getRiderHistory(req as Request, res as Response, next);

      expect(rideRepository.findByRiderId).toHaveBeenCalledWith('rider-123', {
        limit: 20,
        offset: 0,
      });
    });
  });

  // ===========================================
  // DRIVER ACCEPTS RIDE
  // ===========================================
  describe('acceptRide', () => {
    it('should allow driver to accept ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const acceptedRide = { ...mockRide, status: RideStatus.DRIVER_ASSIGNED };
      vi.mocked(rideService.driverAcceptRide).mockResolvedValue(acceptedRide);

      await rideController.acceptRide(req as Request, res as Response, next);

      expect(rideService.driverAcceptRide).toHaveBeenCalledWith('ride-123', 'driver-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: acceptedRide },
      });
    });

    it('should handle errors during ride acceptance', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const error = new AppError('Ride already accepted', 409);
      vi.mocked(rideService.driverAcceptRide).mockRejectedValue(error);

      await rideController.acceptRide(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ===========================================
  // DRIVER DECLINES RIDE
  // ===========================================
  describe('declineRide', () => {
    it('should allow driver to decline ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideService.driverDeclineRide).mockResolvedValue(undefined);

      await rideController.declineRide(req as Request, res as Response, next);

      expect(rideService.driverDeclineRide).toHaveBeenCalledWith('ride-123', 'driver-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: 'Ride declined',
      });
    });
  });

  // ===========================================
  // DRIVER MARKS ARRIVED
  // ===========================================
  describe('markArrived', () => {
    it('should mark driver as arrived at pickup', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const arrivedRide = { ...mockRide, status: RideStatus.DRIVER_ARRIVED };
      vi.mocked(rideService.driverArrived).mockResolvedValue(arrivedRide);

      await rideController.markArrived(req as Request, res as Response, next);

      expect(rideService.driverArrived).toHaveBeenCalledWith('ride-123', 'driver-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: arrivedRide },
      });
    });
  });

  // ===========================================
  // START RIDE
  // ===========================================
  describe('startRide', () => {
    it('should start the ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const startedRide = { ...mockRide, status: RideStatus.IN_PROGRESS };
      vi.mocked(rideService.startRide).mockResolvedValue(startedRide);

      await rideController.startRide(req as Request, res as Response, next);

      expect(rideService.startRide).toHaveBeenCalledWith('ride-123', 'driver-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: startedRide },
      });
    });
  });

  // ===========================================
  // COMPLETE RIDE
  // ===========================================
  describe('completeRide', () => {
    it('should complete the ride with trip details', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: {
          actualDistance: 5500,
          actualDuration: 1200,
          routePolyline: 'encoded_polyline_data',
        },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const completedRide = { ...mockRide, status: RideStatus.COMPLETED };
      vi.mocked(rideService.completeRide).mockResolvedValue(completedRide);

      await rideController.completeRide(req as Request, res as Response, next);

      expect(rideService.completeRide).toHaveBeenCalledWith('ride-123', 'driver-123', {
        distance: 5500,
        duration: 1200,
        routePolyline: 'encoded_polyline_data',
      });
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: completedRide },
      });
    });
  });

  // ===========================================
  // GET DRIVER ACTIVE RIDE
  // ===========================================
  describe('getDriverActiveRide', () => {
    it('should return active ride for driver', async () => {
      const req = createMockRequest({
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getActiveRideForDriver).mockResolvedValue('ride-123');
      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.getDriverActiveRide(req as Request, res as Response, next);

      expect(rideCache.getActiveRideForDriver).toHaveBeenCalledWith('driver-123');
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: mockRide },
      });
    });

    it('should return null if no active ride', async () => {
      const req = createMockRequest({
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getActiveRideForDriver).mockResolvedValue(null);

      await rideController.getDriverActiveRide(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { ride: null },
      });
    });
  });

  // ===========================================
  // GET DRIVER HISTORY
  // ===========================================
  describe('getDriverHistory', () => {
    it('should return ride history for driver', async () => {
      const req = createMockRequest({
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
        query: { limit: '15', offset: '5' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockRides = [mockRide];
      vi.mocked(rideRepository.findByDriverId).mockResolvedValue(mockRides);

      await rideController.getDriverHistory(req as Request, res as Response, next);

      expect(rideRepository.findByDriverId).toHaveBeenCalledWith('driver-123', 15, 5);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { rides: mockRides },
      });
    });

    it('should use default limit and offset', async () => {
      const req = createMockRequest({
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
        query: {},
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideRepository.findByDriverId).mockResolvedValue([]);

      await rideController.getDriverHistory(req as Request, res as Response, next);

      expect(rideRepository.findByDriverId).toHaveBeenCalledWith('driver-123', 20, 0);
    });
  });

  // ===========================================
  // UPDATE DRIVER LOCATION
  // ===========================================
  describe('updateDriverLocation', () => {
    it('should update driver location during ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: {
          location: { lat: 40.73, lng: -74.01 },
          eta: 600,
          heading: 90,
          speed: 15,
        },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);
      vi.mocked(rideCache.setDriverLocation).mockResolvedValue(undefined);

      await rideController.updateDriverLocation(req as Request, res as Response, next);

      expect(rideCache.setDriverLocation).toHaveBeenCalledWith(
        'ride-123',
        { lat: 40.73, lng: -74.01 },
        600
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: 'Location updated',
      });
    });

    it('should throw 403 if driver is not assigned to ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { location: { lat: 40.73, lng: -74.01 }, eta: 600 },
        user: { id: 'other-driver', email: 'other@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(mockRide);

      await rideController.updateDriverLocation(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Not authorized to update location for this ride');
      expect(error.statusCode).toBe(403);
    });

    it('should throw 403 if ride not found', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: { location: { lat: 40.73, lng: -74.01 }, eta: 600 },
        user: { id: 'driver-123', email: 'driver@test.com', role: 'driver' },
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideCache.getRide).mockResolvedValue(null);

      await rideController.updateDriverLocation(req as Request, res as Response, next);

      expect(next).toHaveBeenCalled();
      const error = (next as any).mock.calls[0][0];
      expect(error).toBeInstanceOf(AppError);
      expect(error.message).toBe('Not authorized to update location for this ride');
      expect(error.statusCode).toBe(403);
    });
  });

  // ===========================================
  // ADMIN - LIST RIDES
  // ===========================================
  describe('listRides', () => {
    it('should list all rides with filters', async () => {
      const req = createMockRequest({
        query: {
          status: 'completed',
          startDate: '2024-01-01',
          endDate: '2024-01-31',
          limit: '25',
          offset: '10',
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockRides = [mockRide];
      vi.mocked(rideRepository.findAll).mockResolvedValue(mockRides);

      await rideController.listRides(req as Request, res as Response, next);

      expect(rideRepository.findAll).toHaveBeenCalledWith(
        {
          status: 'completed',
          startDate: new Date('2024-01-01'),
          endDate: new Date('2024-01-31'),
        },
        25,
        10
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { rides: mockRides },
      });
    });

    it('should use default values when no query params provided', async () => {
      const req = createMockRequest({
        query: {},
      });
      const res = createMockResponse();
      const next = createMockNext();

      vi.mocked(rideRepository.findAll).mockResolvedValue([]);

      await rideController.listRides(req as Request, res as Response, next);

      expect(rideRepository.findAll).toHaveBeenCalledWith({}, 50, 0);
    });
  });

  // ===========================================
  // ADMIN - GET STATS
  // ===========================================
  describe('getStats', () => {
    it('should return ride statistics', async () => {
      const req = createMockRequest({
        query: {
          startDate: '2024-01-01',
          endDate: '2024-01-31',
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockStats = {
        totalRides: 1000,
        completedRides: 950,
        cancelledRides: 50,
        totalRevenue: 25000,
        platformRevenue: 5000,
        totalDriverPayouts: 20000,
        averageFare: 26.32,
        averageRating: 4.7,
      };
      vi.mocked(rideRepository.getStats).mockResolvedValue(mockStats);

      await rideController.getStats(req as Request, res as Response, next);

      expect(rideRepository.getStats).toHaveBeenCalledWith(
        new Date('2024-01-01'),
        new Date('2024-01-31')
      );
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { stats: mockStats },
      });
    });

    it('should work without date filters', async () => {
      const req = createMockRequest({
        query: {},
      });
      const res = createMockResponse();
      const next = createMockNext();

      const mockStats = { totalRides: 5000, completedRides: 4500, cancelledRides: 500, totalRevenue: 125000, platformRevenue: 25000, totalDriverPayouts: 100000, averageFare: 27.78, averageRating: 4.6 };
      vi.mocked(rideRepository.getStats).mockResolvedValue(mockStats);

      await rideController.getStats(req as Request, res as Response, next);

      expect(rideRepository.getStats).toHaveBeenCalledWith(undefined, undefined);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { stats: mockStats },
      });
    });
  });

  // ===========================================
  // ADMIN - ISSUE REFUND
  // ===========================================
  describe('issueRefund', () => {
    it('should process refund for a ride', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: {
          amount: 15.5,
          reason: 'Service issue',
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      await rideController.issueRefund(req as Request, res as Response, next);

      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: 'Refund processed successfully',
      });
    });

    it('should handle errors during refund processing', async () => {
      const req = createMockRequest({
        params: { rideId: 'ride-123' },
        body: {
          amount: 15.5,
          reason: 'Service issue',
        },
      });
      const res = createMockResponse();
      const next = createMockNext();

      // Simulate an error by making the logger throw
      const error = new Error('Refund processing failed');
      vi.mocked(res.json).mockImplementation(() => {
        throw error;
      });

      await rideController.issueRefund(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });
});
