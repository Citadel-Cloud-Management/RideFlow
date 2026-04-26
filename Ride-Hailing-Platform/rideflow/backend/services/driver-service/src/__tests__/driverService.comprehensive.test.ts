import { describe, it, expect, vi, beforeEach } from 'vitest';
import { driverService } from '../services/driverService';
import { prisma, redis } from '../database/index';

// Mock Prisma client
vi.mock('../database/index', () => ({
  prisma: {
    driver: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    vehicle: {
      upsert: vi.fn(),
    },
    rating: {
      create: vi.fn(),
      aggregate: vi.fn(),
    },
    earning: {
      create: vi.fn(),
      findMany: vi.fn(),
      aggregate: vi.fn(),
    },
  },
  redis: {
    setex: vi.fn(),
    get: vi.fn(),
  },
}));

// Mock event publisher
vi.mock('../events/publisher', () => ({
  eventPublisher: {
    publishDriverStatusChanged: vi.fn(),
    publishDriverLocationUpdated: vi.fn(),
  },
}));

// Mock logger
vi.mock('../config/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('DriverService - Driver Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createDriver', () => {
    it('should create a new driver profile', async () => {
      const mockDriver = {
        id: 'driver-123',
        user_id: 'user-456',
        first_name: 'John',
        last_name: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
        vehicle: null,
      };

      (prisma.driver.create as any).mockResolvedValue(mockDriver);

      const result = await driverService.createDriver({
        userId: 'user-456',
        firstName: 'John',
        lastName: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
      });

      expect(result.id).toBe('driver-123');
      expect(result.firstName).toBe('John');
      expect(prisma.driver.create).toHaveBeenCalled();
    });

    it('should create driver with license information', async () => {
      const mockDriver = {
        id: 'driver-123',
        user_id: 'user-456',
        first_name: 'John',
        last_name: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
        license_number: 'DL123456',
        license_expiry: new Date('2025-12-31'),
        vehicle: null,
      };

      (prisma.driver.create as any).mockResolvedValue(mockDriver);

      const result = await driverService.createDriver({
        userId: 'user-456',
        firstName: 'John',
        lastName: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
        licenseNumber: 'DL123456',
        licenseExpiry: new Date('2025-12-31'),
      });

      expect(result.id).toBe('driver-123');
    });
  });

  describe('getDriver', () => {
    it('should get driver by ID with vehicle and documents', async () => {
      const mockDriver = {
        id: 'driver-123',
        user_id: 'user-456',
        first_name: 'John',
        last_name: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
        vehicle: {
          id: 'vehicle-789',
          type: 'economy',
          make: 'Toyota',
          model: 'Corolla',
        },
        documents: [],
      };

      (prisma.driver.findUnique as any).mockResolvedValue(mockDriver);

      const result = await driverService.getDriver('driver-123');

      expect(result?.id).toBe('driver-123');
      expect(result?.vehicle?.make).toBe('Toyota');
    });

    it('should return null for non-existent driver', async () => {
      (prisma.driver.findUnique as any).mockResolvedValue(null);

      const result = await driverService.getDriver('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('updateDriver', () => {
    it('should update driver profile information', async () => {
      const updatedDriver = {
        id: 'driver-123',
        user_id: 'user-456',
        first_name: 'John',
        last_name: 'Updated',
        phone: '+2349087654321',
        vehicle: null,
      };

      (prisma.driver.update as any).mockResolvedValue(updatedDriver);

      const result = await driverService.updateDriver('driver-123', {
        lastName: 'Updated',
        phone: '+2349087654321',
      });

      expect(result.lastName).toBe('Updated');
      expect(result.phone).toBe('+2349087654321');
    });
  });
});

describe('DriverService - Vehicle Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('setVehicle', () => {
    it('should create vehicle for driver', async () => {
      const mockVehicle = {
        id: 'vehicle-123',
        driver_id: 'driver-456',
        type: 'economy',
        make: 'Toyota',
        model: 'Corolla',
        year: 2020,
        color: 'Silver',
        license_plate: 'ABC-123',
      };

      (prisma.vehicle.upsert as any).mockResolvedValue(mockVehicle);

      const result = await driverService.setVehicle('driver-456', {
        type: 'economy',
        make: 'Toyota',
        model: 'Corolla',
        year: 2020,
        color: 'Silver',
        licensePlate: 'ABC-123',
      });

      expect(result.make).toBe('Toyota');
      expect(result.model).toBe('Corolla');
    });

    it('should update existing vehicle', async () => {
      const updatedVehicle = {
        id: 'vehicle-123',
        driver_id: 'driver-456',
        type: 'economy',
        make: 'Honda',
        model: 'Civic',
        year: 2022,
        color: 'Blue',
        license_plate: 'XYZ-789',
      };

      (prisma.vehicle.upsert as any).mockResolvedValue(updatedVehicle);

      const result = await driverService.setVehicle('driver-456', {
        type: 'economy',
        make: 'Honda',
        model: 'Civic',
        year: 2022,
        color: 'Blue',
        licensePlate: 'XYZ-789',
      });

      expect(result.make).toBe('Honda');
    });
  });
});

describe('DriverService - Status Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('updateOnlineStatus', () => {
    it('should update driver online status', async () => {
      const mockDriver = {
        id: 'driver-123',
        online_status: 'online',
        vehicle: { type: 'economy' },
      };

      (prisma.driver.update as any).mockResolvedValue(mockDriver);

      const result = await driverService.updateOnlineStatus('driver-123', 'online');

      expect(result.onlineStatus).toBe('online');
      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: { online_status: 'online' },
        include: { vehicle: true },
      });
    });

    it('should handle offline status', async () => {
      const mockDriver = {
        id: 'driver-123',
        online_status: 'offline',
        vehicle: { type: 'economy' },
      };

      (prisma.driver.update as any).mockResolvedValue(mockDriver);

      const result = await driverService.updateOnlineStatus('driver-123', 'offline');

      expect(result.onlineStatus).toBe('offline');
    });

    it('should handle busy status', async () => {
      const mockDriver = {
        id: 'driver-123',
        online_status: 'busy',
        vehicle: { type: 'economy' },
      };

      (prisma.driver.update as any).mockResolvedValue(mockDriver);

      const result = await driverService.updateOnlineStatus('driver-123', 'busy');

      expect(result.onlineStatus).toBe('busy');
    });
  });

  describe('setCurrentRide', () => {
    it('should set current ride and update status to on_trip', async () => {
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.setCurrentRide('driver-123', 'ride-456');

      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: {
          current_ride_id: 'ride-456',
          online_status: 'on_trip',
        },
      });
    });

    it('should clear current ride and set status to online', async () => {
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.setCurrentRide('driver-123', null);

      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: {
          current_ride_id: null,
          online_status: 'online',
        },
      });
    });
  });
});

describe('DriverService - Location Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('updateLocation', () => {
    it('should update driver location in database and cache', async () => {
      const mockDriver = {
        id: 'driver-123',
        online_status: 'online',
        vehicle: { type: 'economy' },
      };

      (prisma.driver.update as any).mockResolvedValue(mockDriver);
      (redis.setex as any).mockResolvedValue('OK');

      await driverService.updateLocation('driver-123', {
        lat: 6.5244,
        lng: 3.3792,
        heading: 90,
        speed: 45,
      });

      expect(prisma.driver.update).toHaveBeenCalled();
      expect(redis.setex).toHaveBeenCalledWith(
        'driver:driver-123:location',
        60,
        expect.any(String)
      );
    });
  });

  describe('getLocation', () => {
    it('should return cached location if available', async () => {
      const cachedLocation = JSON.stringify({
        lat: 6.5244,
        lng: 3.3792,
        timestamp: Date.now(),
      });

      (redis.get as any).mockResolvedValue(cachedLocation);

      const result = await driverService.getLocation('driver-123');

      expect(result?.lat).toBe(6.5244);
      expect(result?.lng).toBe(3.3792);
      expect(prisma.driver.findUnique).not.toHaveBeenCalled();
    });

    it('should fetch from database if not cached', async () => {
      const mockDriver = {
        last_location_lat: 6.5244,
        last_location_lng: 3.3792,
        last_location_update: new Date(),
      };

      (redis.get as any).mockResolvedValue(null);
      (prisma.driver.findUnique as any).mockResolvedValue(mockDriver);

      const result = await driverService.getLocation('driver-123');

      expect(result?.lat).toBe(6.5244);
      expect(result?.lng).toBe(3.3792);
    });

    it('should return null if driver has no location', async () => {
      (redis.get as any).mockResolvedValue(null);
      (prisma.driver.findUnique as any).mockResolvedValue({
        last_location_lat: null,
        last_location_lng: null,
      });

      const result = await driverService.getLocation('driver-123');

      expect(result).toBeNull();
    });
  });
});

describe('DriverService - Stats and Ratings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getStats', () => {
    it('should return driver statistics', async () => {
      const mockStats = {
        rating: 4.8,
        total_rides: 150,
        completed_rides: 145,
        cancelled_rides: 5,
        acceptance_rate: 0.92,
        total_earnings: 125000.50,
        total_online_hours: 240,
      };

      (prisma.driver.findUnique as any).mockResolvedValue(mockStats);

      const result = await driverService.getStats('driver-123');

      expect(result?.rating).toBe(4.8);
      expect(result?.totalRides).toBe(150);
      expect(result?.completedRides).toBe(145);
      expect(result?.totalEarnings).toBe(125000.50);
    });

    it('should return null if driver not found', async () => {
      (prisma.driver.findUnique as any).mockResolvedValue(null);

      const result = await driverService.getStats('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('addRating', () => {
    it('should add rating and update average', async () => {
      const mockAverage = { _avg: { rating: 4.7 } };

      (prisma.rating.create as any).mockResolvedValue({});
      (prisma.rating.aggregate as any).mockResolvedValue(mockAverage);
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.addRating('driver-123', 'ride-456', 'rider-789', 5, 'Great driver!');

      expect(prisma.rating.create).toHaveBeenCalledWith({
        data: {
          driver_id: 'driver-123',
          ride_id: 'ride-456',
          rider_id: 'rider-789',
          rating: 5,
          comment: 'Great driver!',
        },
      });

      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: { rating: 4.7 },
      });
    });

    it('should handle first rating', async () => {
      const mockAverage = { _avg: { rating: null } };

      (prisma.rating.create as any).mockResolvedValue({});
      (prisma.rating.aggregate as any).mockResolvedValue(mockAverage);
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.addRating('driver-123', 'ride-456', 'rider-789', 5);

      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: { rating: 5.0 },
      });
    });
  });
});

describe('DriverService - Earnings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('addEarning', () => {
    it('should add earning and update totals', async () => {
      (prisma.earning.create as any).mockResolvedValue({});
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.addEarning('driver-123', 'ride-456', 5000, 500, 750);

      const netAmount = 5000 - 750 + 500; // 4750

      expect(prisma.earning.create).toHaveBeenCalledWith({
        data: {
          driver_id: 'driver-123',
          ride_id: 'ride-456',
          amount: 5000,
          tip: 500,
          platform_fee: 750,
          net_amount: netAmount,
        },
      });

      expect(prisma.driver.update).toHaveBeenCalledWith({
        where: { id: 'driver-123' },
        data: {
          total_earnings: { increment: netAmount },
          completed_rides: { increment: 1 },
          total_rides: { increment: 1 },
        },
      });
    });

    it('should handle earnings without tip', async () => {
      (prisma.earning.create as any).mockResolvedValue({});
      (prisma.driver.update as any).mockResolvedValue({});

      await driverService.addEarning('driver-123', 'ride-456', 5000, 0, 750);

      const netAmount = 5000 - 750; // 4250

      expect(prisma.earning.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tip: 0,
          net_amount: netAmount,
        }),
      });
    });
  });

  describe('getEarnings', () => {
    it('should get earnings with totals', async () => {
      const mockEarnings = [
        {
          id: 'earning-1',
          ride_id: 'ride-1',
          amount: 5000,
          tip: 500,
          platform_fee: 750,
          net_amount: 4750,
          status: 'paid',
          created_at: new Date(),
        },
        {
          id: 'earning-2',
          ride_id: 'ride-2',
          amount: 3000,
          tip: 0,
          platform_fee: 450,
          net_amount: 2550,
          status: 'paid',
          created_at: new Date(),
        },
      ];

      const mockTotals = {
        _sum: {
          amount: 8000,
          tip: 500,
          platform_fee: 1200,
          net_amount: 7300,
        },
      };

      (prisma.earning.findMany as any).mockResolvedValue(mockEarnings);
      (prisma.earning.aggregate as any).mockResolvedValue(mockTotals);

      const result = await driverService.getEarnings('driver-123');

      expect(result.earnings).toHaveLength(2);
      expect(result.totals.grossAmount).toBe(8000);
      expect(result.totals.tips).toBe(500);
      expect(result.totals.netAmount).toBe(7300);
    });

    it('should filter by date range', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-31');

      (prisma.earning.findMany as any).mockResolvedValue([]);
      (prisma.earning.aggregate as any).mockResolvedValue({ _sum: {} });

      await driverService.getEarnings('driver-123', startDate, endDate);

      expect(prisma.earning.findMany).toHaveBeenCalledWith({
        where: {
          driver_id: 'driver-123',
          created_at: {
            gte: startDate,
            lte: endDate,
          },
        },
        orderBy: { created_at: 'desc' },
      });
    });
  });
});

describe('DriverService - Batch Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getDrivers', () => {
    it('should fetch multiple drivers by IDs', async () => {
      const mockDrivers = [
        { id: 'driver-1', user_id: 'user-1', first_name: 'Driver', last_name: 'One', vehicle: { type: 'economy' } },
        { id: 'driver-2', user_id: 'user-2', first_name: 'Driver', last_name: 'Two', vehicle: { type: 'comfort' } },
      ];

      (prisma.driver.findMany as any).mockResolvedValue(mockDrivers);

      const result = await driverService.getDrivers(['driver-1', 'driver-2', 'driver-3']);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('driver-1');
      expect(result[1].id).toBe('driver-2');
    });

    it('should return drivers in same order as input IDs', async () => {
      const mockDrivers = [
        { id: 'driver-2', user_id: 'user-2', first_name: 'Driver', last_name: 'Two', vehicle: { type: 'economy' } },
        { id: 'driver-1', user_id: 'user-1', first_name: 'Driver', last_name: 'One', vehicle: { type: 'economy' } },
      ];

      (prisma.driver.findMany as any).mockResolvedValue(mockDrivers);

      const result = await driverService.getDrivers(['driver-1', 'driver-2']);

      expect(result[0].id).toBe('driver-1');
      expect(result[1].id).toBe('driver-2');
    });

    it('should filter out missing drivers', async () => {
      const mockDrivers = [
        { id: 'driver-1', user_id: 'user-1', first_name: 'Driver', last_name: 'One', vehicle: { type: 'economy' } },
      ];

      (prisma.driver.findMany as any).mockResolvedValue(mockDrivers);

      const result = await driverService.getDrivers(['driver-1', 'missing', 'driver-2']);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('driver-1');
    });
  });

  describe('getDriversWithNulls', () => {
    it('should preserve null for missing drivers', async () => {
      const mockDrivers = [
        { id: 'driver-1', user_id: 'user-1', first_name: 'Driver', last_name: 'One', vehicle: { type: 'economy' } },
      ];

      (prisma.driver.findMany as any).mockResolvedValue(mockDrivers);

      const result = await driverService.getDriversWithNulls(['driver-1', 'missing', 'driver-2']);

      expect(result).toHaveLength(3);
      expect(result[0]?.id).toBe('driver-1');
      expect(result[1]).toBeNull();
      expect(result[2]).toBeNull();
    });
  });
});

describe('DriverService - Edge Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should handle database errors in createDriver', async () => {
    (prisma.driver.create as any).mockRejectedValue(new Error('Database error'));

    await expect(
      driverService.createDriver({
        userId: 'user-456',
        firstName: 'John',
        lastName: 'Driver',
        email: 'john@driver.com',
        phone: '+2348012345678',
      })
    ).rejects.toThrow('Database error');
  });

  it('should handle Redis errors in location update', async () => {
    (prisma.driver.update as any).mockResolvedValue({ id: 'driver-123', online_status: 'online', vehicle: null });
    (redis.setex as any).mockRejectedValue(new Error('Redis error'));

    // Should still complete despite Redis error
    await expect(
      driverService.updateLocation('driver-123', {
        lat: 6.5244,
        lng: 3.3792,
      })
    ).rejects.toThrow('Redis error');
  });

  it('should approve driver', async () => {
    const approvedDriver = {
      id: 'driver-123',
      status: 'approved',
      approved_at: new Date(),
    };

    (prisma.driver.update as any).mockResolvedValue(approvedDriver);

    const result = await driverService.approveDriver('driver-123');

    expect(result.status).toBe('approved');
    expect(result.approved_at).toBeDefined();
  });
});
