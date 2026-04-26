import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma, redis } from '../database/index';

describe('DriverService', () => {
  let driverService: typeof import('../services/driverService').driverService;

  const mockDriver = {
    id: 'driver-123',
    user_id: 'user-456',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    phone: '+2341234567890',
    date_of_birth: new Date('1990-01-01'),
    license_number: 'LIC123456',
    license_expiry: new Date('2025-12-31'),
    avatar_url: null,
    status: 'pending',
    online_status: 'offline',
    rating: 4.8,
    total_rides: 100,
    completed_rides: 95,
    cancelled_rides: 5,
    acceptance_rate: 0.92,
    total_earnings: 500000,
    total_online_hours: 500,
    last_location_lat: 6.5244,
    last_location_lng: 3.3792,
    last_location_update: new Date(),
    current_ride_id: null,
    created_at: new Date(),
    vehicle: {
      type: 'economy',
      make: 'Toyota',
      model: 'Corolla',
      year: 2020,
      color: 'White',
      license_plate: 'ABC-123',
    },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import('../services/driverService');
    driverService = module.driverService;
  });

  describe('createDriver', () => {
    it('should create a new driver profile', async () => {
      (prisma.driver.create as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      const result = await driverService.createDriver({
        userId: 'user-456',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        phone: '+2341234567890',
      });

      expect(prisma.driver.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'user-456',
            first_name: 'John',
            last_name: 'Doe',
          }),
        })
      );
      expect(result).toHaveProperty('id', 'driver-123');
      expect(result).toHaveProperty('firstName', 'John');
    });
  });

  describe('getDriver', () => {
    it('should return driver by ID', async () => {
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      const result = await driverService.getDriver('driver-123');

      expect(prisma.driver.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-123' },
        })
      );
      expect(result).toHaveProperty('id', 'driver-123');
    });

    it('should return null for non-existent driver', async () => {
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await driverService.getDriver('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('getDriverByUserId', () => {
    it('should return driver by user ID', async () => {
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      const result = await driverService.getDriverByUserId('user-456');

      expect(prisma.driver.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 'user-456' },
        })
      );
      expect(result).toHaveProperty('userId', 'user-456');
    });
  });

  describe('updateDriver', () => {
    it('should update driver profile', async () => {
      const updatedDriver = { ...mockDriver, phone: '+2349876543210' };
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(updatedDriver);

      const result = await driverService.updateDriver('driver-123', {
        phone: '+2349876543210',
      });

      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-123' },
        })
      );
      expect(result).toHaveProperty('phone', '+2349876543210');
    });
  });

  describe('setVehicle', () => {
    it('should add or update vehicle', async () => {
      const mockVehicle = {
        id: 'vehicle-123',
        driver_id: 'driver-123',
        type: 'comfort',
        make: 'Honda',
        model: 'Accord',
        year: 2022,
        color: 'Black',
        license_plate: 'XYZ-789',
      };
      (prisma.vehicle.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(mockVehicle);

      const result = await driverService.setVehicle('driver-123', {
        type: 'comfort',
        make: 'Honda',
        model: 'Accord',
        year: 2022,
        color: 'Black',
        licensePlate: 'XYZ-789',
      });

      expect(prisma.vehicle.upsert).toHaveBeenCalled();
      expect(result).toHaveProperty('type', 'comfort');
    });
  });

  describe('updateOnlineStatus', () => {
    it('should update driver online status', async () => {
      const { eventPublisher } = await import('../events/publisher');
      const updatedDriver = { ...mockDriver, online_status: 'online' };
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(updatedDriver);

      const result = await driverService.updateOnlineStatus('driver-123', 'online');

      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-123' },
          data: { online_status: 'online' },
        })
      );
      expect(eventPublisher.publishDriverStatusChanged).toHaveBeenCalledWith(
        'driver-123',
        'online',
        'economy'
      );
      expect(result).toHaveProperty('onlineStatus', 'online');
    });
  });

  describe('updateLocation', () => {
    it('should update driver location and cache in Redis', async () => {
      const { eventPublisher } = await import('../events/publisher');
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);
      (redis.setex as ReturnType<typeof vi.fn>).mockResolvedValue('OK');

      await driverService.updateLocation('driver-123', {
        lat: 6.5300,
        lng: 3.3800,
        heading: 90,
        speed: 40,
      });

      expect(prisma.driver.update).toHaveBeenCalled();
      expect(eventPublisher.publishDriverLocationUpdated).toHaveBeenCalledWith(
        'driver-123',
        expect.objectContaining({
          lat: 6.5300,
          lng: 3.3800,
        })
      );
      expect(redis.setex).toHaveBeenCalled();
    });
  });

  describe('getLocation', () => {
    it('should return cached location if available', async () => {
      const cachedLocation = JSON.stringify({ lat: 6.5244, lng: 3.3792, timestamp: Date.now() });
      (redis.get as ReturnType<typeof vi.fn>).mockResolvedValue(cachedLocation);

      const result = await driverService.getLocation('driver-123');

      expect(redis.get).toHaveBeenCalledWith('driver:driver-123:location');
      expect(result).toHaveProperty('lat', 6.5244);
    });

    it('should return database location if not cached', async () => {
      (redis.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        last_location_lat: 6.5244,
        last_location_lng: 3.3792,
        last_location_update: new Date(),
      });

      const result = await driverService.getLocation('driver-123');

      expect(result).toHaveProperty('lat', 6.5244);
    });

    it('should return null if no location available', async () => {
      (redis.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        last_location_lat: null,
      });

      const result = await driverService.getLocation('driver-123');

      expect(result).toBeNull();
    });
  });

  describe('setCurrentRide', () => {
    it('should set current ride and update status to on_trip', async () => {
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      await driverService.setCurrentRide('driver-123', 'ride-789');

      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            current_ride_id: 'ride-789',
            online_status: 'on_trip',
          },
        })
      );
    });

    it('should clear current ride and set status to online', async () => {
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      await driverService.setCurrentRide('driver-123', null);

      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            current_ride_id: null,
            online_status: 'online',
          },
        })
      );
    });
  });

  describe('getStats', () => {
    it('should return driver statistics', async () => {
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        rating: 4.8,
        total_rides: 100,
        completed_rides: 95,
        cancelled_rides: 5,
        acceptance_rate: 0.92,
        total_earnings: 500000,
        total_online_hours: 500,
      });

      const result = await driverService.getStats('driver-123');

      expect(result).toEqual({
        rating: 4.8,
        totalRides: 100,
        completedRides: 95,
        cancelledRides: 5,
        acceptanceRate: 0.92,
        totalEarnings: 500000,
        onlineHours: 500,
      });
    });

    it('should return null for non-existent driver', async () => {
      (prisma.driver.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await driverService.getStats('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('addRating', () => {
    it('should add rating and update driver average', async () => {
      (prisma.rating.create as ReturnType<typeof vi.fn>).mockResolvedValue({});
      (prisma.rating.aggregate as ReturnType<typeof vi.fn>).mockResolvedValue({
        _avg: { rating: 4.7 },
      });
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      await driverService.addRating('driver-123', 'ride-789', 'rider-456', 5, 'Great driver!');

      expect(prisma.rating.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            driver_id: 'driver-123',
            rating: 5,
          }),
        })
      );
      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { rating: 4.7 },
        })
      );
    });
  });

  describe('addEarning', () => {
    it('should add earning and update driver totals', async () => {
      (prisma.earning.create as ReturnType<typeof vi.fn>).mockResolvedValue({});
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue(mockDriver);

      await driverService.addEarning('driver-123', 'ride-789', 2000, 200, 400);

      expect(prisma.earning.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            amount: 2000,
            tip: 200,
            platform_fee: 400,
            net_amount: 1800, // 2000 - 400 + 200
          }),
        })
      );
      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            total_earnings: { increment: 1800 },
            completed_rides: { increment: 1 },
            total_rides: { increment: 1 },
          },
        })
      );
    });
  });

  describe('getEarnings', () => {
    it('should return earnings with totals', async () => {
      const mockEarnings = [
        {
          id: 'earn-1',
          ride_id: 'ride-1',
          amount: 2000,
          tip: 200,
          platform_fee: 400,
          net_amount: 1800,
          status: 'completed',
          created_at: new Date(),
        },
      ];
      (prisma.earning.findMany as ReturnType<typeof vi.fn>).mockResolvedValue(mockEarnings);
      (prisma.earning.aggregate as ReturnType<typeof vi.fn>).mockResolvedValue({
        _sum: { amount: 2000, tip: 200, platform_fee: 400, net_amount: 1800 },
      });

      const result = await driverService.getEarnings('driver-123');

      expect(result.earnings).toHaveLength(1);
      expect(result.totals).toEqual({
        grossAmount: 2000,
        tips: 200,
        platformFees: 400,
        netAmount: 1800,
      });
    });

    it('should filter earnings by date range', async () => {
      (prisma.earning.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      (prisma.earning.aggregate as ReturnType<typeof vi.fn>).mockResolvedValue({
        _sum: {},
      });

      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-31');

      await driverService.getEarnings('driver-123', startDate, endDate);

      expect(prisma.earning.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            driver_id: 'driver-123',
            created_at: { gte: startDate, lte: endDate },
          }),
        })
      );
    });
  });

  describe('approveDriver', () => {
    it('should approve driver and set approved_at', async () => {
      (prisma.driver.update as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockDriver,
        status: 'approved',
        approved_at: new Date(),
      });

      await driverService.approveDriver('driver-123');

      expect(prisma.driver.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'driver-123' },
          data: expect.objectContaining({
            status: 'approved',
          }),
        })
      );
    });
  });

  describe('getDrivers', () => {
    it('should return multiple drivers by IDs', async () => {
      (prisma.driver.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
        mockDriver,
        { ...mockDriver, id: 'driver-124' },
      ]);

      const result = await driverService.getDrivers(['driver-123', 'driver-124']);

      expect(prisma.driver.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['driver-123', 'driver-124'] } },
        })
      );
      expect(result).toHaveLength(2);
    });
  });
});
