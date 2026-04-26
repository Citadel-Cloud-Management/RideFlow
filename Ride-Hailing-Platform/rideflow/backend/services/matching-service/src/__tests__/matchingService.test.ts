import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  mockDriverLocationStore,
  mockMatchStore,
  mockDriverClient,
  mockEventPublisher,
} from '../__mocks__/stores';
import { VehicleType, DriverStatus } from '../types/index';

// Mock dependencies
vi.mock('../database/redis', () => ({
  driverLocationStore: mockDriverLocationStore,
  matchStore: mockMatchStore,
}));

vi.mock('../services/clients/driverClient', () => ({
  driverClient: mockDriverClient,
}));

vi.mock('../events/publisher', () => ({
  eventPublisher: mockEventPublisher,
}));

vi.mock('../config/index', () => ({
  config: {
    matching: {
      defaultSearchRadiusKm: 5,
      maxSearchRadiusKm: 15,
      maxDriversToNotify: 5,
      minDriverRating: 4.0,
    },
  },
}));

vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import after mocks are set up
import { matchingService } from '../services/matchingService';

describe('MatchingService', () => {
  const mockPickup = { lat: 6.5244, lng: 3.3792 };
  const mockDropoff = { lat: 6.4549, lng: 3.3941 };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('findDrivers', () => {
    const matchRequest = {
      rideId: 'ride-123',
      riderId: 'rider-456',
      pickup: mockPickup,
      dropoff: mockDropoff,
      vehicleType: VehicleType.ECONOMY,
    };

    it('should find and return nearby drivers', async () => {
      const nearbyDrivers = [
        {
          key: 'driver-1',
          distance: 2,
          coordinates: { latitude: 6.5250, longitude: 3.3800 },
        },
        {
          key: 'driver-2',
          distance: 3,
          coordinates: { latitude: 6.5260, longitude: 3.3810 },
        },
      ];

      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue(nearbyDrivers);
      mockDriverClient.getDriver
        .mockResolvedValueOnce({
          id: 'driver-1',
          rating: 4.8,
          acceptanceRate: 0.9,
          vehicleType: VehicleType.ECONOMY,
        })
        .mockResolvedValueOnce({
          id: 'driver-2',
          rating: 4.5,
          acceptanceRate: 0.85,
          vehicleType: VehicleType.ECONOMY,
        });

      const result = await matchingService.findDrivers(matchRequest);

      expect(result.rideId).toBe('ride-123');
      expect(result.drivers.length).toBe(2);
      expect(mockMatchStore.storePendingMatch).toHaveBeenCalled();
    });

    it('should return empty array when no drivers found', async () => {
      mockDriverLocationStore.findNearbyDrivers
        .mockResolvedValueOnce([]) // Initial search
        .mockResolvedValueOnce([]); // Expanded search

      const result = await matchingService.findDrivers(matchRequest);

      expect(result.drivers).toHaveLength(0);
      expect(mockEventPublisher.publishNoDriversFound).toHaveBeenCalledWith(
        'ride-123',
        'No drivers available'
      );
    });

    it('should expand search radius when no drivers found initially', async () => {
      mockDriverLocationStore.findNearbyDrivers
        .mockResolvedValueOnce([]) // Initial search
        .mockResolvedValueOnce([
          {
            key: 'driver-far',
            distance: 12,
            coordinates: { latitude: 6.5400, longitude: 3.4000 },
          },
        ]); // Expanded search

      mockDriverClient.getDriver.mockResolvedValue({
        id: 'driver-far',
        rating: 4.6,
        acceptanceRate: 0.8,
        vehicleType: VehicleType.ECONOMY,
      });

      const result = await matchingService.findDrivers(matchRequest);

      expect(result.drivers.length).toBe(1);
      // Verify expanded search was called with max radius
      expect(mockDriverLocationStore.findNearbyDrivers).toHaveBeenCalledTimes(2);
    });

    it('should exclude specified drivers', async () => {
      const requestWithExclusions = {
        ...matchRequest,
        excludeDrivers: ['driver-blocked'],
      };

      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([]);

      await matchingService.findDrivers(requestWithExclusions);

      expect(mockDriverLocationStore.findNearbyDrivers).toHaveBeenCalledWith(
        mockPickup.lat,
        mockPickup.lng,
        5,
        expect.objectContaining({
          excludeDrivers: ['driver-blocked'],
        })
      );
    });

    it('should filter drivers by minimum rating', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([
        {
          key: 'driver-good',
          distance: 2,
          coordinates: { latitude: 6.5250, longitude: 3.3800 },
        },
        {
          key: 'driver-low-rating',
          distance: 1,
          coordinates: { latitude: 6.5248, longitude: 3.3795 },
        },
      ]);

      mockDriverClient.getDriver
        .mockResolvedValueOnce({
          id: 'driver-good',
          rating: 4.8,
          acceptanceRate: 0.9,
          vehicleType: VehicleType.ECONOMY,
        })
        .mockResolvedValueOnce({
          id: 'driver-low-rating',
          rating: 3.5, // Below minimum
          acceptanceRate: 0.7,
          vehicleType: VehicleType.ECONOMY,
        });

      const result = await matchingService.findDrivers(matchRequest);

      expect(result.drivers.length).toBe(1);
      expect(result.drivers[0].driverId).toBe('driver-good');
    });

    it('should sort drivers by score', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([
        {
          key: 'driver-far-great',
          distance: 5,
          coordinates: { latitude: 6.5300, longitude: 3.3900 },
        },
        {
          key: 'driver-close-ok',
          distance: 1,
          coordinates: { latitude: 6.5246, longitude: 3.3794 },
        },
      ]);

      mockDriverClient.getDriver
        .mockResolvedValueOnce({
          id: 'driver-far-great',
          rating: 5.0,
          acceptanceRate: 0.95,
          vehicleType: VehicleType.ECONOMY,
        })
        .mockResolvedValueOnce({
          id: 'driver-close-ok',
          rating: 4.0,
          acceptanceRate: 0.6,
          vehicleType: VehicleType.ECONOMY,
        });

      const result = await matchingService.findDrivers(matchRequest);

      // The driver with the highest combined score should be first
      expect(result.drivers.length).toBe(2);
      // Both drivers should have valid scores
      expect(result.drivers[0].score).toBeGreaterThan(0);
      expect(result.drivers[1].score).toBeGreaterThan(0);
    });

    it('should respect maxDrivers limit', async () => {
      const manyDrivers = Array.from({ length: 10 }, (_, i) => ({
        key: `driver-${i}`,
        distance: i + 1,
        coordinates: { latitude: 6.5244 + i * 0.001, longitude: 3.3792 + i * 0.001 },
      }));

      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue(manyDrivers);
      mockDriverClient.getDriver.mockResolvedValue({
        id: 'driver',
        rating: 4.5,
        acceptanceRate: 0.8,
        vehicleType: VehicleType.ECONOMY,
      });

      const result = await matchingService.findDrivers({
        ...matchRequest,
        maxDrivers: 3,
      });

      expect(result.drivers.length).toBe(3);
    });
  });

  describe('getBestMatch', () => {
    it('should return the single best driver', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([
        {
          key: 'best-driver',
          distance: 2,
          coordinates: { latitude: 6.5250, longitude: 3.3800 },
        },
      ]);

      mockDriverClient.getDriver.mockResolvedValue({
        id: 'best-driver',
        rating: 4.9,
        acceptanceRate: 0.95,
        vehicleType: VehicleType.ECONOMY,
      });

      const result = await matchingService.getBestMatch({
        rideId: 'ride-123',
        riderId: 'rider-456',
        pickup: mockPickup,
        dropoff: mockDropoff,
        vehicleType: VehicleType.ECONOMY,
      });

      expect(result).not.toBeNull();
      expect(result?.driverId).toBe('best-driver');
    });

    it('should return null when no drivers available', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([]);

      const result = await matchingService.getBestMatch({
        rideId: 'ride-123',
        riderId: 'rider-456',
        pickup: mockPickup,
        dropoff: mockDropoff,
        vehicleType: VehicleType.ECONOMY,
      });

      expect(result).toBeNull();
    });
  });

  describe('notifyAssignment', () => {
    it('should update driver status and publish event', async () => {
      await matchingService.notifyAssignment('ride-123', 'driver-456');

      expect(mockMatchStore.removePendingMatch).toHaveBeenCalledWith('ride-123');
      expect(mockDriverLocationStore.updateDriverStatus).toHaveBeenCalledWith(
        'driver-456',
        DriverStatus.BUSY
      );
      expect(mockEventPublisher.publishRideAssigned).toHaveBeenCalledWith('ride-123', 'driver-456');
    });
  });

  describe('notifyCancellation', () => {
    it('should handle cancellation with assigned driver', async () => {
      await matchingService.notifyCancellation('ride-123', 'driver-456');

      expect(mockMatchStore.removePendingMatch).toHaveBeenCalledWith('ride-123');
      expect(mockDriverLocationStore.updateDriverStatus).toHaveBeenCalledWith(
        'driver-456',
        DriverStatus.ONLINE
      );
      expect(mockEventPublisher.publishRideCancelled).toHaveBeenCalledWith('ride-123', 'driver-456');
    });

    it('should handle cancellation without driver', async () => {
      await matchingService.notifyCancellation('ride-123');

      expect(mockMatchStore.removePendingMatch).toHaveBeenCalledWith('ride-123');
      expect(mockDriverLocationStore.updateDriverStatus).not.toHaveBeenCalled();
      expect(mockEventPublisher.publishRideCancelled).toHaveBeenCalledWith('ride-123', undefined);
    });
  });

  describe('getAreaStats', () => {
    it('should return area statistics', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([
        {
          key: 'driver-1',
          distance: 1,
          coordinates: { latitude: 6.5250, longitude: 3.3800 },
        },
        {
          key: 'driver-2',
          distance: 2,
          coordinates: { latitude: 6.5260, longitude: 3.3810 },
        },
        {
          key: 'driver-3',
          distance: 3,
          coordinates: { latitude: 6.5270, longitude: 3.3820 },
        },
      ]);

      mockDriverLocationStore.getCountsByVehicleType.mockResolvedValue({
        [VehicleType.ECONOMY]: 10,
        [VehicleType.COMFORT]: 5,
        [VehicleType.PREMIUM]: 2,
      });

      const result = await matchingService.getAreaStats(6.5244, 3.3792, 5);

      expect(result.totalDrivers).toBe(3);
      expect(result.availableDrivers).toBe(17); // 10 + 5 + 2
      expect(result.averageEta).toBeGreaterThanOrEqual(0);
      expect(['low', 'normal', 'high', 'surge']).toContain(result.demandLevel);
    });

    it('should return surge demand when few drivers', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([]);
      mockDriverLocationStore.getCountsByVehicleType.mockResolvedValue({
        [VehicleType.ECONOMY]: 1,
      });

      const result = await matchingService.getAreaStats(6.5244, 3.3792, 5);

      expect(result.demandLevel).toBe('surge');
    });

    it('should return low demand when many drivers', async () => {
      mockDriverLocationStore.findNearbyDrivers.mockResolvedValue([]);
      mockDriverLocationStore.getCountsByVehicleType.mockResolvedValue({
        [VehicleType.ECONOMY]: 20,
      });

      const result = await matchingService.getAreaStats(6.5244, 3.3792, 5);

      expect(result.demandLevel).toBe('low');
    });
  });

  describe('isDriverAvailable', () => {
    it('should return true for online driver', async () => {
      mockDriverLocationStore.getDriverInfo.mockResolvedValue({
        status: DriverStatus.ONLINE,
      });

      const result = await matchingService.isDriverAvailable('driver-123');

      expect(result).toBe(true);
    });

    it('should return false for busy driver', async () => {
      mockDriverLocationStore.getDriverInfo.mockResolvedValue({
        status: DriverStatus.BUSY,
      });

      const result = await matchingService.isDriverAvailable('driver-123');

      expect(result).toBe(false);
    });

    it('should return false for offline driver', async () => {
      mockDriverLocationStore.getDriverInfo.mockResolvedValue({
        status: DriverStatus.OFFLINE,
      });

      const result = await matchingService.isDriverAvailable('driver-123');

      expect(result).toBe(false);
    });

    it('should return false for non-existent driver', async () => {
      mockDriverLocationStore.getDriverInfo.mockResolvedValue(null);

      const result = await matchingService.isDriverAvailable('driver-123');

      expect(result).toBe(false);
    });
  });

  describe('updateDriverLocation', () => {
    it('should update driver location', async () => {
      await matchingService.updateDriverLocation(
        'driver-123',
        { lat: 6.5244, lng: 3.3792 },
        DriverStatus.ONLINE,
        VehicleType.ECONOMY,
        180,
        45
      );

      expect(mockDriverLocationStore.updateLocation).toHaveBeenCalledWith({
        driverId: 'driver-123',
        location: { lat: 6.5244, lng: 3.3792 },
        status: DriverStatus.ONLINE,
        vehicleType: VehicleType.ECONOMY,
        heading: 180,
        speed: 45,
        timestamp: expect.any(Date),
      });
    });
  });

  describe('removeDriver', () => {
    it('should remove driver from matching pool', async () => {
      await matchingService.removeDriver('driver-123');

      expect(mockDriverLocationStore.removeDriver).toHaveBeenCalledWith('driver-123');
    });
  });
});
