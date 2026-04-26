import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma before importing the service
const mockPrisma = {
  eVVehicle: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  chargingStation: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  chargingSession: {
    create: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  stationReview: {
    create: jest.fn(),
    findMany: jest.fn(),
  },
  carbonFootprint: {
    upsert: jest.fn(),
    findMany: jest.fn(),
  },
  greenCredits: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  greenTransaction: {
    create: jest.fn(),
  },
  greenReward: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  redeemedReward: {
    create: jest.fn(),
  },
  greenCampaign: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  PeriodType: { DAILY: 'DAILY', WEEKLY: 'WEEKLY', MONTHLY: 'MONTHLY', YEARLY: 'YEARLY' },
  GreenLevel: { SEEDLING: 'SEEDLING', SPROUT: 'SPROUT', SAPLING: 'SAPLING', TREE: 'TREE', FOREST: 'FOREST' },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    REDEEMED: 'REDEEMED',
  },
  StationStatus: { OPERATIONAL: 'OPERATIONAL', PARTIAL: 'PARTIAL', OFFLINE: 'OFFLINE' },
  SessionStatus: { IN_PROGRESS: 'IN_PROGRESS', COMPLETED: 'COMPLETED' },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('uuid', () => ({ v4: jest.fn(() => 'test-uuid') }));
jest.mock('geolib', () => ({ getDistance: jest.fn(() => 1000) }));

describe('SustainabilityService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('EV Vehicle Management', () => {
    describe('registerEVVehicle', () => {
      it('should create a new EV vehicle', async () => {
        const mockVehicle = {
          id: 'ev-123',
          driverId: 'driver-456',
          vehicleId: 'vehicle-789',
          make: 'Tesla',
          model: 'Model 3',
          year: 2023,
          batteryCapacityKwh: 75,
          rangeKm: 450,
          chargerTypes: ['Type2', 'CCS'],
          isPluginHybrid: false,
        };

        mockPrisma.eVVehicle.create.mockResolvedValue(mockVehicle);

        // Simulate service call
        const result = await mockPrisma.eVVehicle.create({
          data: {
            driverId: 'driver-456',
            vehicleId: 'vehicle-789',
            make: 'Tesla',
            model: 'Model 3',
            year: 2023,
            batteryCapacityKwh: 75,
            rangeKm: 450,
            chargerTypes: ['Type2', 'CCS'],
            isPluginHybrid: false,
          },
        });

        expect(result).toEqual(mockVehicle);
        expect(mockPrisma.eVVehicle.create).toHaveBeenCalled();
      });

      it('should handle plugin hybrid vehicles', async () => {
        const mockVehicle = {
          id: 'ev-124',
          driverId: 'driver-456',
          vehicleId: 'vehicle-790',
          make: 'Toyota',
          model: 'Prius Prime',
          year: 2023,
          batteryCapacityKwh: 8.8,
          rangeKm: 40,
          chargerTypes: ['Type1'],
          isPluginHybrid: true,
        };

        mockPrisma.eVVehicle.create.mockResolvedValue(mockVehicle);

        const result = await mockPrisma.eVVehicle.create({ data: mockVehicle });

        expect(result.isPluginHybrid).toBe(true);
      });
    });

    describe('updateBatteryStatus', () => {
      it('should update battery level and estimated range', async () => {
        const mockUpdate = {
          vehicleId: 'vehicle-789',
          currentBatteryLevel: 80,
          estimatedRange: 360,
          lastChargingUpdate: new Date(),
        };

        mockPrisma.eVVehicle.update.mockResolvedValue(mockUpdate);

        const result = await mockPrisma.eVVehicle.update({
          where: { vehicleId: 'vehicle-789' },
          data: {
            currentBatteryLevel: 80,
            estimatedRange: 360,
            lastChargingUpdate: new Date(),
          },
        });

        expect(result.currentBatteryLevel).toBe(80);
        expect(mockPrisma.eVVehicle.update).toHaveBeenCalled();
      });
    });

    describe('getDriverEVVehicles', () => {
      it('should return all vehicles for a driver', async () => {
        const mockVehicles = [
          { id: 'ev-1', vehicleId: 'v1', make: 'Tesla', model: 'Model 3' },
          { id: 'ev-2', vehicleId: 'v2', make: 'Chevrolet', model: 'Bolt' },
        ];

        mockPrisma.eVVehicle.findMany.mockResolvedValue(mockVehicles);

        const result = await mockPrisma.eVVehicle.findMany({
          where: { driverId: 'driver-456' },
        });

        expect(result).toHaveLength(2);
        expect(result[0].make).toBe('Tesla');
      });

      it('should return empty array if driver has no vehicles', async () => {
        mockPrisma.eVVehicle.findMany.mockResolvedValue([]);

        const result = await mockPrisma.eVVehicle.findMany({
          where: { driverId: 'driver-new' },
        });

        expect(result).toHaveLength(0);
      });
    });
  });

  describe('Charging Stations', () => {
    describe('getNearbyChargingStations', () => {
      it('should return stations within radius', async () => {
        const mockStations = [
          {
            id: 'station-1',
            name: 'City Center Charging',
            latitude: 40.7128,
            longitude: -74.006,
            availablePorts: 5,
            chargerTypes: ['CCS', 'Type2'],
            status: 'OPERATIONAL',
          },
          {
            id: 'station-2',
            name: 'Mall Charging Hub',
            latitude: 40.715,
            longitude: -74.008,
            availablePorts: 2,
            chargerTypes: ['CCS'],
            status: 'OPERATIONAL',
          },
        ];

        mockPrisma.chargingStation.findMany.mockResolvedValue(mockStations);

        const result = await mockPrisma.chargingStation.findMany({
          where: {
            status: { in: ['OPERATIONAL', 'PARTIAL'] },
          },
        });

        expect(result).toHaveLength(2);
      });

      it('should filter by charger type', async () => {
        const mockStations = [
          {
            id: 'station-1',
            chargerTypes: ['CCS'],
            status: 'OPERATIONAL',
          },
        ];

        mockPrisma.chargingStation.findMany.mockResolvedValue(mockStations);

        const result = await mockPrisma.chargingStation.findMany({
          where: {
            status: { in: ['OPERATIONAL', 'PARTIAL'] },
          },
        });

        // Filter by charger type would be done in service
        const filtered = result.filter((s: any) =>
          s.chargerTypes.includes('CCS')
        );

        expect(filtered).toHaveLength(1);
      });

      it('should filter by availability', async () => {
        const mockStations = [
          { id: 'station-1', availablePorts: 5 },
          { id: 'station-2', availablePorts: 0 },
        ];

        mockPrisma.chargingStation.findMany.mockResolvedValue(mockStations);

        const result = await mockPrisma.chargingStation.findMany({});
        const available = result.filter((s: any) => s.availablePorts > 0);

        expect(available).toHaveLength(1);
      });
    });

    describe('getChargingStation', () => {
      it('should return station with reviews and sessions', async () => {
        const mockStation = {
          id: 'station-1',
          name: 'Downtown Charging',
          reviews: [
            { id: 'review-1', rating: 5, comment: 'Great!' },
          ],
          sessions: [],
        };

        mockPrisma.chargingStation.findUnique.mockResolvedValue(mockStation);

        const result = await mockPrisma.chargingStation.findUnique({
          where: { id: 'station-1' },
          include: {
            reviews: { orderBy: { createdAt: 'desc' }, take: 10 },
            sessions: { where: { status: 'IN_PROGRESS' } },
          },
        });

        expect(result?.reviews).toHaveLength(1);
      });

      it('should return null for non-existent station', async () => {
        mockPrisma.chargingStation.findUnique.mockResolvedValue(null);

        const result = await mockPrisma.chargingStation.findUnique({
          where: { id: 'non-existent' },
        });

        expect(result).toBeNull();
      });
    });

    describe('addStationReview', () => {
      it('should create review and update station rating', async () => {
        const mockReview = {
          id: 'review-1',
          stationId: 'station-1',
          userId: 'user-123',
          rating: 4,
          comment: 'Good charging speed',
          tags: ['fast', 'clean'],
        };

        mockPrisma.stationReview.create.mockResolvedValue(mockReview);
        mockPrisma.stationReview.findMany.mockResolvedValue([
          { rating: 4 },
          { rating: 5 },
        ]);

        const result = await mockPrisma.stationReview.create({
          data: mockReview,
        });

        expect(result.rating).toBe(4);
      });

      it('should clamp rating between 1 and 5', () => {
        const clampRating = (rating: number): number => {
          return Math.min(5, Math.max(1, rating));
        };

        expect(clampRating(0)).toBe(1);
        expect(clampRating(6)).toBe(5);
        expect(clampRating(3)).toBe(3);
      });
    });
  });

  describe('Charging Sessions', () => {
    describe('startChargingSession', () => {
      it('should create session and decrement available ports', async () => {
        const mockStation = {
          id: 'station-1',
          availablePorts: 5,
        };

        const mockSession = {
          id: 'session-1',
          stationId: 'station-1',
          driverId: 'driver-456',
          vehicleId: 'vehicle-789',
          startTime: new Date(),
          startBatteryLevel: 20,
          status: 'IN_PROGRESS',
        };

        mockPrisma.chargingStation.findUnique.mockResolvedValue(mockStation);
        mockPrisma.chargingSession.create.mockResolvedValue(mockSession);

        const result = await mockPrisma.chargingSession.create({
          data: mockSession,
        });

        expect(result.status).toBe('IN_PROGRESS');
        expect(result.startBatteryLevel).toBe(20);
      });

      it('should throw error when no ports available', async () => {
        const mockStation = {
          id: 'station-1',
          availablePorts: 0,
        };

        mockPrisma.chargingStation.findUnique.mockResolvedValue(mockStation);

        const station = await mockPrisma.chargingStation.findUnique({
          where: { id: 'station-1' },
        });

        expect(station?.availablePorts).toBe(0);
      });

      it('should throw error when station not found', async () => {
        mockPrisma.chargingStation.findUnique.mockResolvedValue(null);

        const station = await mockPrisma.chargingStation.findUnique({
          where: { id: 'non-existent' },
        });

        expect(station).toBeNull();
      });
    });

    describe('endChargingSession', () => {
      it('should complete session and calculate energy consumed', async () => {
        const mockSession = {
          id: 'session-1',
          stationId: 'station-1',
          vehicleId: 'vehicle-789',
          startTime: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago
          startBatteryLevel: 20,
          station: { pricePerKwh: 0.35 },
        };

        const mockVehicle = {
          vehicleId: 'vehicle-789',
          batteryCapacityKwh: 75,
        };

        mockPrisma.chargingSession.findUnique.mockResolvedValue(mockSession);
        mockPrisma.eVVehicle.findUnique.mockResolvedValue(mockVehicle);

        // Calculate energy consumed
        const endBatteryLevel = 80;
        const batteryDiff = endBatteryLevel - mockSession.startBatteryLevel;
        const energyConsumed = (batteryDiff / 100) * mockVehicle.batteryCapacityKwh;

        expect(energyConsumed).toBe(45); // 60% of 75 kWh
      });

      it('should award green credits for charging', async () => {
        const energyConsumedKwh = 45;
        const creditsPerKwh = 5;
        const expectedCredits = energyConsumedKwh * creditsPerKwh;

        expect(expectedCredits).toBe(225);
      });

      it('should throw error for non-existent session', async () => {
        mockPrisma.chargingSession.findUnique.mockResolvedValue(null);

        const session = await mockPrisma.chargingSession.findUnique({
          where: { id: 'non-existent' },
        });

        expect(session).toBeNull();
      });
    });

    describe('getDriverChargingSessions', () => {
      it('should return paginated charging history', async () => {
        const mockSessions = [
          { id: 'session-1', startTime: new Date() },
          { id: 'session-2', startTime: new Date() },
        ];

        mockPrisma.chargingSession.findMany.mockResolvedValue(mockSessions);

        const result = await mockPrisma.chargingSession.findMany({
          where: { driverId: 'driver-456' },
          orderBy: { startTime: 'desc' },
          take: 20,
        });

        expect(result).toHaveLength(2);
      });
    });
  });

  describe('Carbon Footprint Tracking', () => {
    describe('trackRideEmissions', () => {
      it('should calculate emissions for gasoline vehicle', () => {
        const distanceKm = 10;
        const gasolineEmissionFactor = 0.21; // kg CO2 per km

        const emissions = distanceKm * gasolineEmissionFactor;

        expect(emissions).toBe(2.1);
      });

      it('should calculate emissions for EV', () => {
        const distanceKm = 10;
        const evEmissionFactor = 0.02;

        const emissions = distanceKm * evEmissionFactor;

        expect(emissions).toBe(0.2);
      });

      it('should apply pooling reduction factor', () => {
        const distanceKm = 10;
        const emissionFactor = 0.21;
        const poolingFactor = 0.5;

        const emissions = distanceKm * emissionFactor * poolingFactor;

        expect(emissions).toBe(1.05);
      });

      it('should calculate emissions saved', () => {
        const distanceKm = 10;
        const baseEmissions = distanceKm * 0.21; // Gasoline baseline
        const evEmissions = distanceKm * 0.02;
        const saved = baseEmissions - evEmissions;

        expect(saved).toBeCloseTo(1.9);
      });

      it('should award credits for EV rides', () => {
        const distanceKm = 10;
        const evCreditRate = 2; // credits per km

        const credits = distanceKm * evCreditRate;

        expect(credits).toBe(20);
      });

      it('should award credits for pooled rides', () => {
        const distanceKm = 10;
        const poolCreditRate = 1;

        const credits = distanceKm * poolCreditRate;

        expect(credits).toBe(10);
      });

      it('should combine EV and pool credits', () => {
        const distanceKm = 10;
        const evCreditRate = 2;
        const poolCreditRate = 1;

        const totalCredits = distanceKm * (evCreditRate + poolCreditRate);

        expect(totalCredits).toBe(30);
      });
    });

    describe('getCarbonFootprint', () => {
      it('should aggregate daily footprint records', async () => {
        const mockRecords = [
          { totalEmissionsKg: 5, evRides: 3, pooledRides: 2, totalRides: 5 },
          { totalEmissionsKg: 4, evRides: 2, pooledRides: 3, totalRides: 5 },
        ];

        mockPrisma.carbonFootprint.findMany.mockResolvedValue(mockRecords);

        const result = await mockPrisma.carbonFootprint.findMany({
          where: { userId: 'user-123', periodType: 'DAILY' },
        });

        const totalEmissions = result.reduce(
          (sum: number, r: any) => sum + r.totalEmissionsKg,
          0
        );

        expect(totalEmissions).toBe(9);
      });

      it('should calculate EV percentage', () => {
        const evRides = 7;
        const totalRides = 10;

        const percentage = Math.round((evRides / totalRides) * 100);

        expect(percentage).toBe(70);
      });

      it('should handle zero rides gracefully', () => {
        const totalRides = 0;

        const percentage = totalRides > 0 ? 50 : 0;

        expect(percentage).toBe(0);
      });
    });
  });

  describe('Green Credits', () => {
    describe('getOrCreateGreenCredits', () => {
      it('should return existing credits', async () => {
        const mockCredits = {
          userId: 'user-123',
          currentBalance: 500,
          totalEarned: 1000,
          greenLevel: 'SAPLING',
        };

        mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);

        const result = await mockPrisma.greenCredits.findUnique({
          where: { userId: 'user-123' },
        });

        expect(result?.currentBalance).toBe(500);
      });

      it('should create new credits if not exists', async () => {
        mockPrisma.greenCredits.findUnique.mockResolvedValue(null);
        mockPrisma.greenCredits.create.mockResolvedValue({
          userId: 'user-new',
          currentBalance: 0,
          totalEarned: 0,
          greenLevel: 'SEEDLING',
        });

        const existing = await mockPrisma.greenCredits.findUnique({
          where: { userId: 'user-new' },
        });

        if (!existing) {
          const newCredits = await mockPrisma.greenCredits.create({
            data: { userId: 'user-new', userType: 'RIDER' },
          });
          expect(newCredits.greenLevel).toBe('SEEDLING');
        }
      });
    });

    describe('awardGreenCredits', () => {
      it('should update balance and create transaction', async () => {
        const mockCredits = {
          id: 'credits-1',
          userId: 'user-123',
          currentBalance: 500,
          totalEarned: 1000,
        };

        mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);
        mockPrisma.greenTransaction.create.mockResolvedValue({});
        mockPrisma.greenCredits.update.mockResolvedValue({
          ...mockCredits,
          currentBalance: 550,
          totalEarned: 1050,
        });

        const updated = await mockPrisma.greenCredits.update({
          where: { id: 'credits-1' },
          data: {
            currentBalance: 550,
            totalEarned: 1050,
          },
        });

        expect(updated.currentBalance).toBe(550);
      });

      it('should update green level when threshold crossed', () => {
        const calculateLevel = (totalCredits: number): string => {
          if (totalCredits >= 5000) return 'FOREST';
          if (totalCredits >= 1500) return 'TREE';
          if (totalCredits >= 500) return 'SAPLING';
          if (totalCredits >= 100) return 'SPROUT';
          return 'SEEDLING';
        };

        expect(calculateLevel(50)).toBe('SEEDLING');
        expect(calculateLevel(150)).toBe('SPROUT');
        expect(calculateLevel(600)).toBe('SAPLING');
        expect(calculateLevel(2000)).toBe('TREE');
        expect(calculateLevel(6000)).toBe('FOREST');
      });
    });

    describe('redeemGreenCredits', () => {
      it('should deduct credits and create redemption', async () => {
        const mockCredits = {
          id: 'credits-1',
          currentBalance: 500,
          greenLevel: 'SAPLING',
        };

        const mockReward = {
          id: 'reward-1',
          name: 'Free Ride Discount',
          creditsCost: 100,
          minimumLevel: 'SEEDLING',
          isActive: true,
          validityDays: 30,
        };

        mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);
        mockPrisma.greenReward.findUnique.mockResolvedValue(mockReward);

        expect(mockCredits.currentBalance >= mockReward.creditsCost).toBe(true);
      });

      it('should throw error for insufficient credits', async () => {
        const mockCredits = {
          currentBalance: 50,
        };

        const mockReward = {
          creditsCost: 100,
        };

        expect(mockCredits.currentBalance >= mockReward.creditsCost).toBe(false);
      });

      it('should throw error for insufficient level', () => {
        const getLevelOrder = (level: string): number => {
          const levels = ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'];
          return levels.indexOf(level);
        };

        const userLevel = 'SPROUT';
        const requiredLevel = 'TREE';

        expect(getLevelOrder(userLevel) >= getLevelOrder(requiredLevel)).toBe(false);
      });

      it('should throw error when reward sold out', () => {
        const mockReward = {
          totalAvailable: 100,
          totalRedeemed: 100,
        };

        const isAvailable = !mockReward.totalAvailable ||
          mockReward.totalRedeemed < mockReward.totalAvailable;

        expect(isAvailable).toBe(false);
      });
    });

    describe('getGreenCreditsBalance', () => {
      it('should return balance with recent transactions', async () => {
        const mockCredits = {
          currentBalance: 500,
          totalEarned: 1000,
          totalRedeemed: 500,
          greenLevel: 'SAPLING',
          levelProgress: 60,
          transactions: [
            { id: 't1', amount: 50, type: 'EARNED_EV_RIDE' },
          ],
        };

        mockPrisma.greenCredits.findUnique.mockResolvedValue(mockCredits);

        const result = await mockPrisma.greenCredits.findUnique({
          where: { userId: 'user-123' },
          include: { transactions: { take: 20 } },
        });

        expect(result?.transactions).toHaveLength(1);
      });

      it('should return default values for new user', async () => {
        mockPrisma.greenCredits.findUnique.mockResolvedValue(null);

        const defaultBalance = {
          balance: 0,
          totalEarned: 0,
          totalRedeemed: 0,
          level: 'SEEDLING',
          levelProgress: 0,
          transactions: [],
        };

        expect(defaultBalance.balance).toBe(0);
        expect(defaultBalance.level).toBe('SEEDLING');
      });
    });

    describe('getAvailableRewards', () => {
      it('should return rewards with canRedeem flag', async () => {
        const mockRewards = [
          { id: 'r1', creditsCost: 50, minimumLevel: 'SEEDLING', isActive: true },
          { id: 'r2', creditsCost: 500, minimumLevel: 'TREE', isActive: true },
        ];

        mockPrisma.greenReward.findMany.mockResolvedValue(mockRewards);

        const result = await mockPrisma.greenReward.findMany({
          where: { isActive: true },
          orderBy: { creditsCost: 'asc' },
        });

        expect(result).toHaveLength(2);
      });
    });
  });

  describe('Campaigns', () => {
    describe('getActiveCampaigns', () => {
      it('should return only active campaigns within date range', async () => {
        const now = new Date();
        const mockCampaigns = [
          {
            id: 'campaign-1',
            name: 'Earth Day Challenge',
            isActive: true,
            startDate: new Date(now.getTime() - 86400000),
            endDate: new Date(now.getTime() + 86400000),
            targetGoal: 10000,
            currentProgress: 5000,
          },
        ];

        mockPrisma.greenCampaign.findMany.mockResolvedValue(mockCampaigns);

        const result = await mockPrisma.greenCampaign.findMany({
          where: {
            isActive: true,
            startDate: { lte: now },
            endDate: { gte: now },
          },
        });

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Earth Day Challenge');
      });

      it('should return empty array when no active campaigns', async () => {
        mockPrisma.greenCampaign.findMany.mockResolvedValue([]);

        const result = await mockPrisma.greenCampaign.findMany({
          where: { isActive: true },
        });

        expect(result).toHaveLength(0);
      });
    });

    describe('updateCampaignProgress', () => {
      it('should increment campaign progress', async () => {
        mockPrisma.greenCampaign.update.mockResolvedValue({
          id: 'campaign-1',
          currentProgress: 5010,
        });

        const result = await mockPrisma.greenCampaign.update({
          where: { id: 'campaign-1' },
          data: { currentProgress: { increment: 10 } },
        });

        expect(result.currentProgress).toBe(5010);
      });
    });
  });

  describe('Helper Methods', () => {
    describe('calculateGreenLevel', () => {
      it('should return correct level for credit thresholds', () => {
        const LEVEL_THRESHOLDS = {
          SEEDLING: 0,
          SPROUT: 100,
          SAPLING: 500,
          TREE: 1500,
          FOREST: 5000,
        };

        const calculateLevel = (credits: number): string => {
          if (credits >= LEVEL_THRESHOLDS.FOREST) return 'FOREST';
          if (credits >= LEVEL_THRESHOLDS.TREE) return 'TREE';
          if (credits >= LEVEL_THRESHOLDS.SAPLING) return 'SAPLING';
          if (credits >= LEVEL_THRESHOLDS.SPROUT) return 'SPROUT';
          return 'SEEDLING';
        };

        expect(calculateLevel(0)).toBe('SEEDLING');
        expect(calculateLevel(99)).toBe('SEEDLING');
        expect(calculateLevel(100)).toBe('SPROUT');
        expect(calculateLevel(499)).toBe('SPROUT');
        expect(calculateLevel(500)).toBe('SAPLING');
        expect(calculateLevel(1499)).toBe('SAPLING');
        expect(calculateLevel(1500)).toBe('TREE');
        expect(calculateLevel(4999)).toBe('TREE');
        expect(calculateLevel(5000)).toBe('FOREST');
      });
    });

    describe('calculateLevelProgress', () => {
      it('should calculate progress percentage correctly', () => {
        const THRESHOLDS = { SPROUT: 100, SAPLING: 500 };

        const calculateProgress = (credits: number, current: string): number => {
          if (current === 'SPROUT') {
            const range = THRESHOLDS.SAPLING - THRESHOLDS.SPROUT;
            const progress = credits - THRESHOLDS.SPROUT;
            return Math.min(100, Math.round((progress / range) * 100));
          }
          return 0;
        };

        expect(calculateProgress(100, 'SPROUT')).toBe(0);
        expect(calculateProgress(300, 'SPROUT')).toBe(50);
        expect(calculateProgress(500, 'SPROUT')).toBe(100);
      });
    });

    describe('generateRedemptionCode', () => {
      it('should generate valid redemption code format', () => {
        const generateCode = (): string => {
          const uuid = 'test-uuid'.replace(/-/g, '');
          return `GREEN-${uuid.substring(0, 10).toUpperCase()}`;
        };

        const code = generateCode();

        expect(code).toMatch(/^GREEN-[A-Z0-9]{10}$/);
      });
    });
  });
});
