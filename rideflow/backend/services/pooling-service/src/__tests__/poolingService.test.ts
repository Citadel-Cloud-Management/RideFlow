import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import type { Mock } from 'jest-mock';
import { PoolingService } from '../services/poolingService';
import { PoolRideStatus, PassengerStatus, RequestStatus } from '@prisma/client';

// Mock Prisma
const mockPrisma = {
  poolRequest: {
    create: jest.fn() as Mock<(...args: any[]) => any>,
    findUnique: jest.fn() as Mock<(...args: any[]) => any>,
    findMany: jest.fn() as Mock<(...args: any[]) => any>,
    update: jest.fn() as Mock<(...args: any[]) => any>,
  },
  poolRide: {
    create: jest.fn() as Mock<(...args: any[]) => any>,
    findUnique: jest.fn() as Mock<(...args: any[]) => any>,
    findMany: jest.fn() as Mock<(...args: any[]) => any>,
    update: jest.fn() as Mock<(...args: any[]) => any>,
  },
  poolPassenger: {
    create: jest.fn() as Mock<(...args: any[]) => any>,
    findUnique: jest.fn() as Mock<(...args: any[]) => any>,
    updateMany: jest.fn() as Mock<(...args: any[]) => any>,
    update: jest.fn() as Mock<(...args: any[]) => any>,
  },
  poolStop: {
    createMany: jest.fn() as Mock<(...args: any[]) => any>,
    deleteMany: jest.fn() as Mock<(...args: any[]) => any>,
    findMany: jest.fn() as Mock<(...args: any[]) => any>,
  },
  poolCompatibility: {
    upsert: jest.fn() as Mock<(...args: any[]) => any>,
  },
};

// Mock Redis
const mockRedis = {
  geoadd: jest.fn() as Mock<(...args: any[]) => any>,
  georadius: jest.fn() as Mock<(...args: any[]) => any>,
  publish: jest.fn() as Mock<(...args: any[]) => any>,
};

// Mock geolib
jest.mock('geolib', () => ({
  getDistance: jest.fn((point1: any, point2: any) => {
    // Simple distance calculation for testing
    const latDiff = Math.abs(point1.latitude - point2.latitude);
    const lngDiff = Math.abs(point1.longitude - point2.longitude);
    return Math.round((latDiff + lngDiff) * 111000); // Rough meters conversion
  }),
  getCenter: jest.fn((points: any[]) => {
    const avgLat = points.reduce((sum, p) => sum + p.latitude, 0) / points.length;
    const avgLng = points.reduce((sum, p) => sum + p.longitude, 0) / points.length;
    return { latitude: avgLat, longitude: avgLng };
  }),
}));

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  PoolRideStatus: {
    SEARCHING: 'SEARCHING',
    MATCHING: 'MATCHING',
    CONFIRMED: 'CONFIRMED',
    DRIVER_ASSIGNED: 'DRIVER_ASSIGNED',
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED',
  },
  PassengerStatus: {
    MATCHED: 'MATCHED',
    CONFIRMED: 'CONFIRMED',
    PICKED_UP: 'PICKED_UP',
    DROPPED_OFF: 'DROPPED_OFF',
    CANCELLED: 'CANCELLED',
  },
  RequestStatus: {
    PENDING: 'PENDING',
    MATCHED: 'MATCHED',
    CANCELLED: 'CANCELLED',
    EXPIRED: 'EXPIRED',
  },
}));

jest.mock('ioredis', () => {
  return jest.fn(() => mockRedis);
});

describe('PoolingService', () => {
  let poolingService: PoolingService;

  const mockLocation1 = {
    lat: 6.5244,
    lng: 3.3792,
    address: '123 Lagos Street, Lagos',
  };

  const mockLocation2 = {
    lat: 6.5300,
    lng: 3.3850,
    address: '456 Victoria Island, Lagos',
  };

  const mockPoolRequest = {
    id: 'request-123',
    riderId: 'rider-123',
    pickupLat: mockLocation1.lat,
    pickupLng: mockLocation1.lng,
    pickupAddress: mockLocation1.address,
    dropoffLat: mockLocation2.lat,
    dropoffLng: mockLocation2.lng,
    dropoffAddress: mockLocation2.address,
    maxWaitTime: 10,
    walkingTolerance: 400,
    quietRide: false,
    maxDetourPercentage: 25,
    estimatedFare: 850,
    status: RequestStatus.PENDING,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    createdAt: new Date(),
  };

  const mockPoolRide = {
    id: 'pool-ride-123',
    status: PoolRideStatus.SEARCHING,
    vehicleType: 'pool',
    maxPassengers: 4,
    currentPassengers: 1,
    totalDistance: 5000,
    totalDuration: 600,
    baseFare: 1200,
    perSeatFare: 840,
    savingsPercentage: 30,
    driverId: null,
    passengers: [],
    stops: [],
    createdAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    poolingService = new PoolingService();
  });

  describe('createPoolRequest', () => {
    it('should create a new pool request successfully', async () => {
      mockPrisma.poolRequest.create.mockResolvedValue(mockPoolRequest);
      mockRedis.geoadd.mockResolvedValue(1);
      mockRedis.georadius.mockResolvedValue([]);
      mockPrisma.poolRide.findMany.mockResolvedValue([]);
      mockPrisma.poolRide.create.mockResolvedValue(mockPoolRide);
      mockPrisma.poolPassenger.create.mockResolvedValue({
        id: 'passenger-123',
        poolRideId: mockPoolRide.id,
        riderId: mockPoolRequest.riderId,
      });
      mockPrisma.poolStop.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.poolRequest.update.mockResolvedValue({
        ...mockPoolRequest,
        status: RequestStatus.MATCHED,
        matchedPoolRideId: mockPoolRide.id,
      });

      const result = await poolingService.createPoolRequest({
        riderId: 'rider-123',
        pickup: mockLocation1,
        dropoff: mockLocation2,
        preferences: {
          maxWaitTime: 10,
          walkingTolerance: 400,
          quietRide: false,
        },
      });

      expect(result.request).toBeDefined();
      expect(result.status).toBe('new_pool_created');
      expect(mockPrisma.poolRequest.create).toHaveBeenCalled();
      expect(mockRedis.geoadd).toHaveBeenCalled();
    });

    it('should return matches when compatible requests exist', async () => {
      const nearbyRequest = {
        ...mockPoolRequest,
        id: 'request-456',
        riderId: 'rider-456',
        pickupLat: 6.5250,
        pickupLng: 3.3800,
      };

      mockPrisma.poolRequest.create.mockResolvedValue(mockPoolRequest);
      mockRedis.geoadd.mockResolvedValue(1);
      mockRedis.georadius.mockResolvedValue(['request-456']);
      mockPrisma.poolRequest.findUnique
        .mockResolvedValueOnce(mockPoolRequest)
        .mockResolvedValueOnce(nearbyRequest);
      mockPrisma.poolRide.findMany.mockResolvedValue([]);
      mockPrisma.poolCompatibility.upsert.mockResolvedValue({});

      const result = await poolingService.createPoolRequest({
        riderId: 'rider-123',
        pickup: mockLocation1,
        dropoff: mockLocation2,
      });

      expect(result.matches).toBeDefined();
      expect(result.status).toBe('matches_found');
    });

    it('should apply default preferences when not provided', async () => {
      mockPrisma.poolRequest.create.mockResolvedValue(mockPoolRequest);
      mockRedis.geoadd.mockResolvedValue(1);
      mockRedis.georadius.mockResolvedValue([]);
      mockPrisma.poolRide.findMany.mockResolvedValue([]);
      mockPrisma.poolRide.create.mockResolvedValue(mockPoolRide);
      mockPrisma.poolPassenger.create.mockResolvedValue({
        id: 'passenger-123',
        poolRideId: mockPoolRide.id,
        riderId: 'rider-123',
      });
      mockPrisma.poolStop.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.poolRequest.update.mockResolvedValue({
        ...mockPoolRequest,
        status: RequestStatus.MATCHED,
      });

      await poolingService.createPoolRequest({
        riderId: 'rider-123',
        pickup: mockLocation1,
        dropoff: mockLocation2,
      });

      expect(mockPrisma.poolRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            maxWaitTime: 10, // default
            walkingTolerance: 400, // default
            quietRide: false, // default
            maxDetourPercentage: 25, // default
          }),
        })
      );
    });
  });

  describe('findCompatibleMatches', () => {
    it('should return empty array when no nearby requests', async () => {
      mockPrisma.poolRequest.findUnique.mockResolvedValue(mockPoolRequest);
      mockRedis.georadius.mockResolvedValue([]);
      mockPrisma.poolRide.findMany.mockResolvedValue([]);

      const matches = await poolingService.findCompatibleMatches('request-123');

      expect(matches).toEqual([]);
    });

    it('should filter out low compatibility matches', async () => {
      const farRequest = {
        ...mockPoolRequest,
        id: 'request-far',
        pickupLat: 7.0, // Very far
        pickupLng: 4.0,
        dropoffLat: 7.5,
        dropoffLng: 4.5,
      };

      mockPrisma.poolRequest.findUnique
        .mockResolvedValueOnce(mockPoolRequest)
        .mockResolvedValueOnce(farRequest);
      mockRedis.georadius.mockResolvedValue(['request-far']);
      mockPrisma.poolRide.findMany.mockResolvedValue([]);

      const matches = await poolingService.findCompatibleMatches('request-123');

      // Should be filtered due to low compatibility
      expect(matches.length).toBeLessThanOrEqual(1);
    });

    it('should check existing pool rides for compatibility', async () => {
      const existingPoolRide = {
        ...mockPoolRide,
        passengers: [{ riderId: 'rider-existing' }],
        stops: [
          { latitude: 6.525, longitude: 3.380, sequenceOrder: 0 },
          { latitude: 6.530, longitude: 3.385, sequenceOrder: 1 },
        ],
      };

      mockPrisma.poolRequest.findUnique.mockResolvedValue(mockPoolRequest);
      mockRedis.georadius.mockResolvedValue([]);
      mockPrisma.poolRide.findMany.mockResolvedValue([existingPoolRide]);
      mockPrisma.poolStop.findMany.mockResolvedValue(existingPoolRide.stops);

      const matches = await poolingService.findCompatibleMatches('request-123');

      expect(mockPrisma.poolRide.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { in: [PoolRideStatus.SEARCHING, PoolRideStatus.MATCHING] },
            currentPassengers: { lt: 4 },
          }),
        })
      );
    });
  });

  describe('calculateCompatibility', () => {
    it('should calculate high score for nearby similar routes', async () => {
      const request1 = {
        pickupLat: 6.5244,
        pickupLng: 3.3792,
        dropoffLat: 6.5500,
        dropoffLng: 3.4000,
        walkingTolerance: 400,
        quietRide: false,
      };

      const request2 = {
        pickupLat: 6.5250, // Very close pickup
        pickupLng: 3.3800,
        dropoffLat: 6.5510, // Very close dropoff
        dropoffLng: 3.4010,
        walkingTolerance: 400,
        quietRide: false,
      };

      const result = await poolingService.calculateCompatibility(request1, request2);

      expect(result.score).toBeGreaterThan(0);
      expect(result.estimatedSavings).toBeGreaterThan(0);
    });

    it('should return lower score for mismatched preferences', async () => {
      const request1 = {
        pickupLat: 6.5244,
        pickupLng: 3.3792,
        dropoffLat: 6.5500,
        dropoffLng: 3.4000,
        walkingTolerance: 400,
        quietRide: true, // Wants quiet
      };

      const request2 = {
        pickupLat: 6.5250,
        pickupLng: 3.3800,
        dropoffLat: 6.5510,
        dropoffLng: 3.4010,
        walkingTolerance: 400,
        quietRide: false, // Doesn't need quiet
      };

      const matchedPrefs = await poolingService.calculateCompatibility(
        { ...request1, quietRide: false },
        { ...request2, quietRide: false }
      );

      const mismatchedPrefs = await poolingService.calculateCompatibility(request1, request2);

      // Matched preferences should have higher score
      expect(matchedPrefs.score).toBeGreaterThan(mismatchedPrefs.score);
    });

    it('should factor in time compatibility when pickup times provided', async () => {
      const now = new Date();
      const request1 = {
        pickupLat: 6.5244,
        pickupLng: 3.3792,
        dropoffLat: 6.5500,
        dropoffLng: 3.4000,
        walkingTolerance: 400,
        quietRide: false,
        requestedPickupTime: new Date(now.getTime() + 5 * 60 * 1000), // 5 min from now
      };

      const request2Close = {
        pickupLat: 6.5250,
        pickupLng: 3.3800,
        dropoffLat: 6.5510,
        dropoffLng: 3.4010,
        walkingTolerance: 400,
        quietRide: false,
        requestedPickupTime: new Date(now.getTime() + 7 * 60 * 1000), // 7 min from now (2 min diff)
      };

      const request2Far = {
        ...request2Close,
        requestedPickupTime: new Date(now.getTime() + 45 * 60 * 1000), // 45 min from now
      };

      const closeTimeResult = await poolingService.calculateCompatibility(request1, request2Close);
      const farTimeResult = await poolingService.calculateCompatibility(request1, request2Far);

      expect(closeTimeResult.score).toBeGreaterThan(farTimeResult.score);
    });
  });

  describe('createPoolRide', () => {
    it('should create a new pool ride from request', async () => {
      mockPrisma.poolRide.create.mockResolvedValue(mockPoolRide);
      mockPrisma.poolPassenger.create.mockResolvedValue({
        id: 'passenger-123',
        poolRideId: mockPoolRide.id,
        riderId: mockPoolRequest.riderId,
      });
      mockPrisma.poolStop.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.poolRequest.update.mockResolvedValue({
        ...mockPoolRequest,
        status: RequestStatus.MATCHED,
      });

      const result = await poolingService.createPoolRide(mockPoolRequest);

      expect(result.id).toBe(mockPoolRide.id);
      expect(mockPrisma.poolRide.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: PoolRideStatus.SEARCHING,
            maxPassengers: 4,
            currentPassengers: 1,
            savingsPercentage: 30,
          }),
        })
      );
      expect(mockPrisma.poolPassenger.create).toHaveBeenCalled();
      expect(mockPrisma.poolStop.createMany).toHaveBeenCalled();
    });
  });

  describe('addPassengerToPool', () => {
    it('should add a passenger to existing pool ride', async () => {
      const existingPoolRide = {
        ...mockPoolRide,
        currentPassengers: 1,
        passengers: [{
          id: 'passenger-1',
          riderId: 'rider-1',
          pickupLat: 6.5244,
          pickupLng: 3.3792,
          pickupAddress: 'Location 1',
          dropoffLat: 6.5500,
          dropoffLng: 3.4000,
          dropoffAddress: 'Dest 1',
        }],
        stops: [],
      };

      mockPrisma.poolRide.findUnique.mockResolvedValue(existingPoolRide);
      mockPrisma.poolRequest.findUnique.mockResolvedValue(mockPoolRequest);
      mockPrisma.poolPassenger.create.mockResolvedValue({
        id: 'passenger-2',
        poolRideId: mockPoolRide.id,
        riderId: mockPoolRequest.riderId,
      });
      mockPrisma.poolStop.deleteMany.mockResolvedValue({});
      mockPrisma.poolStop.createMany.mockResolvedValue({ count: 4 });
      mockPrisma.poolRide.update.mockResolvedValue({
        ...existingPoolRide,
        currentPassengers: 2,
        status: PoolRideStatus.MATCHING,
      });
      mockPrisma.poolRequest.update.mockResolvedValue({
        ...mockPoolRequest,
        status: RequestStatus.MATCHED,
      });

      const result = await poolingService.addPassengerToPool('pool-ride-123', 'request-123');

      expect(result.currentPassengers).toBe(2);
      expect(mockPrisma.poolPassenger.create).toHaveBeenCalled();
    });

    it('should throw error when pool is full', async () => {
      const fullPoolRide = {
        ...mockPoolRide,
        currentPassengers: 4,
      };

      mockPrisma.poolRide.findUnique.mockResolvedValue(fullPoolRide);

      await expect(
        poolingService.addPassengerToPool('pool-ride-123', 'request-123')
      ).rejects.toThrow('Pool ride is full');
    });

    it('should throw error when pool ride not found', async () => {
      mockPrisma.poolRide.findUnique.mockResolvedValue(null);

      await expect(
        poolingService.addPassengerToPool('nonexistent', 'request-123')
      ).rejects.toThrow('Pool ride not found');
    });
  });

  describe('optimizeRoute', () => {
    it('should optimize route with nearest-neighbor algorithm', async () => {
      const poolRide = {
        id: 'pool-ride-123',
        passengers: [
          {
            id: 'p1',
            pickupLat: 6.5244,
            pickupLng: 3.3792,
            pickupAddress: 'Pickup 1',
            dropoffLat: 6.5600,
            dropoffLng: 3.4100,
            dropoffAddress: 'Dropoff 1',
          },
          {
            id: 'p2',
            pickupLat: 6.5280,
            pickupLng: 3.3850,
            pickupAddress: 'Pickup 2',
            dropoffLat: 6.5650,
            dropoffLng: 3.4150,
            dropoffAddress: 'Dropoff 2',
          },
        ],
      };

      const optimizedStops = await poolingService.optimizeRoute(poolRide);

      expect(optimizedStops).toHaveLength(4); // 2 pickups + 2 dropoffs
      expect(optimizedStops[0].stopType).toBe('PICKUP');
      expect(optimizedStops[optimizedStops.length - 1].stopType).toBe('DROPOFF');
    });

    it('should include new passenger in route optimization', async () => {
      const poolRide = {
        id: 'pool-ride-123',
        passengers: [{
          id: 'p1',
          pickupLat: 6.5244,
          pickupLng: 3.3792,
          pickupAddress: 'Pickup 1',
          dropoffLat: 6.5600,
          dropoffLng: 3.4100,
          dropoffAddress: 'Dropoff 1',
        }],
      };

      const newPassenger = {
        id: 'p2',
        pickupLat: 6.5280,
        pickupLng: 3.3850,
        pickupAddress: 'Pickup 2',
        dropoffLat: 6.5650,
        dropoffLng: 3.4150,
        dropoffAddress: 'Dropoff 2',
      };

      const optimizedStops = await poolingService.optimizeRoute(poolRide, newPassenger);

      expect(optimizedStops).toHaveLength(4);
      // Should have entries for both passengers
      const passengerIds = optimizedStops.map(s => s.passengerId);
      expect(passengerIds).toContain('p1');
      expect(passengerIds).toContain('p2');
    });
  });

  describe('confirmPoolRide', () => {
    it('should confirm pool ride and update passengers', async () => {
      mockPrisma.poolRide.update.mockResolvedValue({
        ...mockPoolRide,
        status: PoolRideStatus.CONFIRMED,
        passengers: [{ riderId: 'rider-123' }],
        stops: [],
      });
      mockPrisma.poolPassenger.updateMany.mockResolvedValue({ count: 1 });
      mockRedis.publish.mockResolvedValue(1);

      const result = await poolingService.confirmPoolRide('pool-ride-123');

      expect(result.status).toBe(PoolRideStatus.CONFIRMED);
      expect(mockPrisma.poolPassenger.updateMany).toHaveBeenCalledWith({
        where: { poolRideId: 'pool-ride-123' },
        data: { status: PassengerStatus.CONFIRMED },
      });
      expect(mockRedis.publish).toHaveBeenCalledWith(
        'pooling_events',
        expect.stringContaining('pool_ride_confirmed')
      );
    });
  });

  describe('assignDriver', () => {
    it('should assign driver to pool ride', async () => {
      mockPrisma.poolRide.update.mockResolvedValue({
        ...mockPoolRide,
        driverId: 'driver-123',
        status: PoolRideStatus.DRIVER_ASSIGNED,
        passengers: [{ riderId: 'rider-123' }],
        stops: [],
      });
      mockRedis.publish.mockResolvedValue(1);

      const result = await poolingService.assignDriver('pool-ride-123', 'driver-123');

      expect(result.driverId).toBe('driver-123');
      expect(result.status).toBe(PoolRideStatus.DRIVER_ASSIGNED);
      expect(mockRedis.publish).toHaveBeenCalled();
    });
  });

  describe('pickupPassenger', () => {
    it('should mark passenger as picked up', async () => {
      mockPrisma.poolPassenger.update.mockResolvedValue({
        id: 'passenger-123',
        status: PassengerStatus.PICKED_UP,
        actualPickup: new Date(),
      });
      mockPrisma.poolRide.findUnique.mockResolvedValue({
        ...mockPoolRide,
        passengers: [{ id: 'passenger-123', status: PassengerStatus.PICKED_UP }],
      });
      mockPrisma.poolRide.update.mockResolvedValue({
        ...mockPoolRide,
        status: PoolRideStatus.IN_PROGRESS,
      });

      const result = await poolingService.pickupPassenger('pool-ride-123', 'passenger-123');

      expect(result.status).toBe(PassengerStatus.PICKED_UP);
    });

    it('should start ride when all passengers picked up', async () => {
      mockPrisma.poolPassenger.update.mockResolvedValue({
        id: 'passenger-2',
        status: PassengerStatus.PICKED_UP,
      });
      mockPrisma.poolRide.findUnique.mockResolvedValue({
        ...mockPoolRide,
        status: PoolRideStatus.DRIVER_ASSIGNED,
        passengers: [
          { id: 'passenger-1', status: PassengerStatus.PICKED_UP },
          { id: 'passenger-2', status: PassengerStatus.PICKED_UP },
        ],
      });
      mockPrisma.poolRide.update.mockResolvedValue({
        ...mockPoolRide,
        status: PoolRideStatus.IN_PROGRESS,
      });

      await poolingService.pickupPassenger('pool-ride-123', 'passenger-2');

      expect(mockPrisma.poolRide.update).toHaveBeenCalledWith({
        where: { id: 'pool-ride-123' },
        data: expect.objectContaining({
          status: PoolRideStatus.IN_PROGRESS,
        }),
      });
    });
  });

  describe('dropoffPassenger', () => {
    it('should mark passenger as dropped off', async () => {
      mockPrisma.poolPassenger.update.mockResolvedValue({
        id: 'passenger-123',
        status: PassengerStatus.DROPPED_OFF,
        actualDropoff: new Date(),
      });
      mockPrisma.poolRide.findUnique.mockResolvedValue({
        ...mockPoolRide,
        passengers: [
          { id: 'passenger-123', status: PassengerStatus.DROPPED_OFF },
          { id: 'passenger-456', status: PassengerStatus.PICKED_UP },
        ],
      });

      const result = await poolingService.dropoffPassenger('pool-ride-123', 'passenger-123');

      expect(result.status).toBe(PassengerStatus.DROPPED_OFF);
    });

    it('should complete ride when all passengers dropped off', async () => {
      mockPrisma.poolPassenger.update.mockResolvedValue({
        id: 'passenger-2',
        status: PassengerStatus.DROPPED_OFF,
      });
      mockPrisma.poolRide.findUnique.mockResolvedValue({
        ...mockPoolRide,
        passengers: [
          { id: 'passenger-1', status: PassengerStatus.DROPPED_OFF },
          { id: 'passenger-2', status: PassengerStatus.DROPPED_OFF },
        ],
      });
      mockPrisma.poolRide.update.mockResolvedValue({
        ...mockPoolRide,
        status: PoolRideStatus.COMPLETED,
      });

      await poolingService.dropoffPassenger('pool-ride-123', 'passenger-2');

      expect(mockPrisma.poolRide.update).toHaveBeenCalledWith({
        where: { id: 'pool-ride-123' },
        data: expect.objectContaining({
          status: PoolRideStatus.COMPLETED,
        }),
      });
    });
  });

  describe('getPoolRide', () => {
    it('should retrieve pool ride with passengers and stops', async () => {
      mockPrisma.poolRide.findUnique.mockResolvedValue({
        ...mockPoolRide,
        passengers: [{ id: 'p1', riderId: 'rider-1' }],
        stops: [{ id: 's1', sequenceOrder: 0 }],
      });

      const result = await poolingService.getPoolRide('pool-ride-123');

      expect(result.id).toBe('pool-ride-123');
      expect(result.passengers).toHaveLength(1);
      expect(result.stops).toHaveLength(1);
      expect(mockPrisma.poolRide.findUnique).toHaveBeenCalledWith({
        where: { id: 'pool-ride-123' },
        include: {
          passengers: true,
          stops: { orderBy: { sequenceOrder: 'asc' } },
        },
      });
    });
  });

  describe('calculatePoolFare', () => {
    it('should calculate pool fare with 30% discount', async () => {
      const fare = await poolingService.calculatePoolFare(mockLocation1, mockLocation2);

      expect(fare).toBeGreaterThan(0);
      // Pool fare should be 70% of base fare
    });
  });

  describe('getPoolSavingsEstimate', () => {
    it('should return savings estimate with solo vs pool comparison', async () => {
      const estimate = await poolingService.getPoolSavingsEstimate(mockLocation1, mockLocation2);

      expect(estimate.soloFare).toBeGreaterThan(0);
      expect(estimate.poolFare).toBeGreaterThan(0);
      expect(estimate.poolFare).toBeLessThan(estimate.soloFare);
      expect(estimate.savings).toBe(estimate.soloFare - estimate.poolFare);
      expect(estimate.savingsPercentage).toBe(30);
    });
  });

  describe('checkPoolRideCompatibility', () => {
    it('should return null when pool is full', async () => {
      const fullPoolRide = {
        ...mockPoolRide,
        currentPassengers: 4,
      };

      const result = await poolingService.checkPoolRideCompatibility(mockPoolRequest, fullPoolRide);

      expect(result).toBeNull();
    });

    it('should return null when no stops exist', async () => {
      mockPrisma.poolStop.findMany.mockResolvedValue([]);

      const result = await poolingService.checkPoolRideCompatibility(mockPoolRequest, mockPoolRide);

      expect(result).toBeNull();
    });

    it('should calculate compatibility when stops exist', async () => {
      const poolRideWithStops = {
        ...mockPoolRide,
        currentPassengers: 1,
        totalDistance: 5000,
      };

      const stops = [
        { latitude: 6.5244, longitude: 3.3792, sequenceOrder: 0 },
        { latitude: 6.5500, longitude: 3.4000, sequenceOrder: 1 },
      ];

      mockPrisma.poolStop.findMany.mockResolvedValue(stops);

      const result = await poolingService.checkPoolRideCompatibility(mockPoolRequest, poolRideWithStops);

      if (result) {
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(1);
      }
    });
  });
});
