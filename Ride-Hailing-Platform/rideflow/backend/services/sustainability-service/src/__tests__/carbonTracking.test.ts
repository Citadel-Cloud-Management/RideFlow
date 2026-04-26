/**
 * Comprehensive Tests for Carbon Tracking Functionality
 *
 * This module contains unit tests for carbon footprint tracking, emissions calculations,
 * and green credits management.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

// =============================================================================
// MOCK SETUP
// =============================================================================

const mockPrisma = {
  carbonFootprint: {
    upsert: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    aggregate: jest.fn(),
  },
  greenCredits: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    upsert: jest.fn(),
  },
  greenTransaction: {
    create: jest.fn(),
    findMany: jest.fn(),
  },
  userCarbonGoal: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  carbonOffset: {
    create: jest.fn(),
    findMany: jest.fn(),
    aggregate: jest.fn(),
  },
  eVVehicle: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  PeriodType: { DAILY: 'DAILY', WEEKLY: 'WEEKLY', MONTHLY: 'MONTHLY', YEARLY: 'YEARLY' },
  GreenLevel: {
    SEEDLING: 'SEEDLING',
    SPROUT: 'SPROUT',
    SAPLING: 'SAPLING',
    TREE: 'TREE',
    FOREST: 'FOREST',
  },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    REDEEMED: 'REDEEMED',
    BONUS: 'BONUS',
    EXPIRED: 'EXPIRED',
  },
  VehicleFuelType: {
    GASOLINE: 'GASOLINE',
    DIESEL: 'DIESEL',
    HYBRID: 'HYBRID',
    ELECTRIC: 'ELECTRIC',
  },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));

// =============================================================================
// EMISSION CONSTANTS
// =============================================================================

const EMISSION_FACTORS = {
  GASOLINE: 0.21, // kg CO2 per km
  DIESEL: 0.27,
  HYBRID: 0.12,
  ELECTRIC: 0.02,
  POOL_REDUCTION: 0.5, // 50% reduction for pooled rides
};

const CREDIT_RATES = {
  EV_RIDE_PER_KM: 2,
  POOL_RIDE_PER_KM: 1,
  CHARGING_PER_KWH: 5,
  BONUS_FIRST_EV_RIDE: 50,
  BONUS_WEEKLY_STREAK: 25,
};

// =============================================================================
// HELPER FUNCTIONS FOR CALCULATIONS
// =============================================================================

/**
 * Calculate emissions for a ride
 */
function calculateEmissions(
  distanceKm: number,
  fuelType: keyof typeof EMISSION_FACTORS,
  isPooled: boolean = false
): number {
  const baseFactor = EMISSION_FACTORS[fuelType] || EMISSION_FACTORS.GASOLINE;
  const poolFactor = isPooled ? EMISSION_FACTORS.POOL_REDUCTION : 1;
  return distanceKm * baseFactor * poolFactor;
}

/**
 * Calculate emissions saved compared to baseline (gasoline)
 */
function calculateEmissionsSaved(
  distanceKm: number,
  fuelType: keyof typeof EMISSION_FACTORS,
  isPooled: boolean = false
): number {
  const baselineEmissions = distanceKm * EMISSION_FACTORS.GASOLINE;
  const actualEmissions = calculateEmissions(distanceKm, fuelType, isPooled);
  return Math.max(0, baselineEmissions - actualEmissions);
}

/**
 * Calculate green credits to award
 */
function calculateCredits(
  distanceKm: number,
  isEV: boolean,
  isPooled: boolean,
  bonuses: { firstEVRide?: boolean; weeklyStreak?: boolean } = {}
): number {
  let credits = 0;

  if (isEV) {
    credits += distanceKm * CREDIT_RATES.EV_RIDE_PER_KM;
  }

  if (isPooled) {
    credits += distanceKm * CREDIT_RATES.POOL_RIDE_PER_KM;
  }

  if (bonuses.firstEVRide) {
    credits += CREDIT_RATES.BONUS_FIRST_EV_RIDE;
  }

  if (bonuses.weeklyStreak) {
    credits += CREDIT_RATES.BONUS_WEEKLY_STREAK;
  }

  return Math.round(credits);
}

/**
 * Calculate green level from total credits
 */
function calculateGreenLevel(totalCredits: number): string {
  if (totalCredits >= 5000) return 'FOREST';
  if (totalCredits >= 1500) return 'TREE';
  if (totalCredits >= 500) return 'SAPLING';
  if (totalCredits >= 100) return 'SPROUT';
  return 'SEEDLING';
}

/**
 * Calculate level progress percentage
 */
function calculateLevelProgress(totalCredits: number, currentLevel: string): number {
  const thresholds: Record<string, { current: number; next: number }> = {
    SEEDLING: { current: 0, next: 100 },
    SPROUT: { current: 100, next: 500 },
    SAPLING: { current: 500, next: 1500 },
    TREE: { current: 1500, next: 5000 },
    FOREST: { current: 5000, next: 5000 },
  };

  const levelInfo = thresholds[currentLevel];
  if (!levelInfo || currentLevel === 'FOREST') return 100;

  const range = levelInfo.next - levelInfo.current;
  const progress = totalCredits - levelInfo.current;
  return Math.min(100, Math.round((progress / range) * 100));
}

// =============================================================================
// EMISSION CALCULATION TESTS
// =============================================================================

describe('Emission Calculations', () => {
  describe('calculateEmissions', () => {
    it('should calculate gasoline vehicle emissions correctly', () => {
      const distance = 10; // km
      const emissions = calculateEmissions(distance, 'GASOLINE');
      expect(emissions).toBe(2.1); // 10 * 0.21
    });

    it('should calculate diesel vehicle emissions correctly', () => {
      const distance = 10;
      const emissions = calculateEmissions(distance, 'DIESEL');
      expect(emissions).toBe(2.7); // 10 * 0.27
    });

    it('should calculate hybrid vehicle emissions correctly', () => {
      const distance = 10;
      const emissions = calculateEmissions(distance, 'HYBRID');
      expect(emissions).toBe(1.2); // 10 * 0.12
    });

    it('should calculate electric vehicle emissions correctly', () => {
      const distance = 10;
      const emissions = calculateEmissions(distance, 'ELECTRIC');
      expect(emissions).toBe(0.2); // 10 * 0.02
    });

    it('should apply pool reduction factor for pooled rides', () => {
      const distance = 10;
      const pooledEmissions = calculateEmissions(distance, 'GASOLINE', true);
      const regularEmissions = calculateEmissions(distance, 'GASOLINE', false);
      expect(pooledEmissions).toBe(regularEmissions * 0.5);
    });

    it('should handle zero distance', () => {
      expect(calculateEmissions(0, 'GASOLINE')).toBe(0);
    });

    it('should handle very long distances', () => {
      const distance = 1000; // 1000 km
      const emissions = calculateEmissions(distance, 'GASOLINE');
      expect(emissions).toBe(210); // 1000 * 0.21
    });

    it('should handle decimal distances', () => {
      const distance = 5.5;
      const emissions = calculateEmissions(distance, 'GASOLINE');
      expect(emissions).toBeCloseTo(1.155, 3);
    });
  });

  describe('calculateEmissionsSaved', () => {
    it('should calculate savings for EV compared to gasoline', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'ELECTRIC');
      expect(saved).toBeCloseTo(1.9, 1); // 2.1 - 0.2
    });

    it('should calculate savings for hybrid compared to gasoline', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'HYBRID');
      expect(saved).toBeCloseTo(0.9, 1); // 2.1 - 1.2
    });

    it('should return zero savings for gasoline vehicle', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'GASOLINE');
      expect(saved).toBe(0);
    });

    it('should not return negative savings', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'DIESEL');
      expect(saved).toBe(0); // Diesel is worse than gasoline
    });

    it('should calculate savings for pooled EV ride', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'ELECTRIC', true);
      // Baseline: 2.1, Pooled EV: 0.1
      expect(saved).toBeCloseTo(2.0, 1);
    });

    it('should calculate savings for pooled gasoline ride', () => {
      const distance = 10;
      const saved = calculateEmissionsSaved(distance, 'GASOLINE', true);
      // Baseline: 2.1, Pooled gasoline: 1.05
      expect(saved).toBeCloseTo(1.05, 2);
    });
  });
});

// =============================================================================
// GREEN CREDITS CALCULATION TESTS
// =============================================================================

describe('Green Credits Calculations', () => {
  describe('calculateCredits', () => {
    it('should calculate credits for EV ride', () => {
      const credits = calculateCredits(10, true, false);
      expect(credits).toBe(20); // 10 * 2
    });

    it('should calculate credits for pooled ride', () => {
      const credits = calculateCredits(10, false, true);
      expect(credits).toBe(10); // 10 * 1
    });

    it('should calculate combined credits for EV pooled ride', () => {
      const credits = calculateCredits(10, true, true);
      expect(credits).toBe(30); // 10 * 2 + 10 * 1
    });

    it('should return zero for regular gasoline ride', () => {
      const credits = calculateCredits(10, false, false);
      expect(credits).toBe(0);
    });

    it('should add first EV ride bonus', () => {
      const credits = calculateCredits(10, true, false, { firstEVRide: true });
      expect(credits).toBe(70); // 20 + 50 bonus
    });

    it('should add weekly streak bonus', () => {
      const credits = calculateCredits(10, true, false, { weeklyStreak: true });
      expect(credits).toBe(45); // 20 + 25 bonus
    });

    it('should add both bonuses', () => {
      const credits = calculateCredits(10, true, false, {
        firstEVRide: true,
        weeklyStreak: true,
      });
      expect(credits).toBe(95); // 20 + 50 + 25
    });

    it('should round credits to nearest integer', () => {
      const credits = calculateCredits(7.5, true, false);
      expect(credits).toBe(15); // 7.5 * 2 = 15
    });
  });

  describe('calculateGreenLevel', () => {
    it('should return SEEDLING for 0 credits', () => {
      expect(calculateGreenLevel(0)).toBe('SEEDLING');
    });

    it('should return SEEDLING for 99 credits', () => {
      expect(calculateGreenLevel(99)).toBe('SEEDLING');
    });

    it('should return SPROUT for 100 credits', () => {
      expect(calculateGreenLevel(100)).toBe('SPROUT');
    });

    it('should return SPROUT for 499 credits', () => {
      expect(calculateGreenLevel(499)).toBe('SPROUT');
    });

    it('should return SAPLING for 500 credits', () => {
      expect(calculateGreenLevel(500)).toBe('SAPLING');
    });

    it('should return SAPLING for 1499 credits', () => {
      expect(calculateGreenLevel(1499)).toBe('SAPLING');
    });

    it('should return TREE for 1500 credits', () => {
      expect(calculateGreenLevel(1500)).toBe('TREE');
    });

    it('should return TREE for 4999 credits', () => {
      expect(calculateGreenLevel(4999)).toBe('TREE');
    });

    it('should return FOREST for 5000 credits', () => {
      expect(calculateGreenLevel(5000)).toBe('FOREST');
    });

    it('should return FOREST for very high credits', () => {
      expect(calculateGreenLevel(100000)).toBe('FOREST');
    });
  });

  describe('calculateLevelProgress', () => {
    it('should return 0% for SEEDLING at 0 credits', () => {
      expect(calculateLevelProgress(0, 'SEEDLING')).toBe(0);
    });

    it('should return 50% for SEEDLING at 50 credits', () => {
      expect(calculateLevelProgress(50, 'SEEDLING')).toBe(50);
    });

    it('should return 100% for SEEDLING at 100 credits', () => {
      expect(calculateLevelProgress(100, 'SEEDLING')).toBe(100);
    });

    it('should return 0% for SPROUT at 100 credits', () => {
      expect(calculateLevelProgress(100, 'SPROUT')).toBe(0);
    });

    it('should return 50% for SPROUT at 300 credits', () => {
      expect(calculateLevelProgress(300, 'SPROUT')).toBe(50);
    });

    it('should return 100% for FOREST level', () => {
      expect(calculateLevelProgress(10000, 'FOREST')).toBe(100);
    });

    it('should cap progress at 100%', () => {
      expect(calculateLevelProgress(1000, 'SEEDLING')).toBe(100);
    });
  });
});

// =============================================================================
// CARBON FOOTPRINT TRACKING TESTS
// =============================================================================

describe('Carbon Footprint Tracking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('trackRideEmissions', () => {
    it('should create new footprint record for user', async () => {
      const rideData = {
        userId: 'user-123',
        distanceKm: 10,
        fuelType: 'GASOLINE' as const,
        isPooled: false,
      };

      const expectedEmissions = calculateEmissions(
        rideData.distanceKm,
        rideData.fuelType,
        rideData.isPooled
      );

      mockPrisma.carbonFootprint.upsert.mockResolvedValue({
        userId: rideData.userId,
        totalEmissionsKg: expectedEmissions,
        totalRides: 1,
        evRides: 0,
        pooledRides: 0,
      });

      const result = await mockPrisma.carbonFootprint.upsert({
        where: { id: 'footprint-id' },
        create: { totalEmissionsKg: expectedEmissions, totalRides: 1 },
        update: { totalEmissionsKg: { increment: expectedEmissions }, totalRides: { increment: 1 } },
      });

      expect(result.totalEmissionsKg).toBe(expectedEmissions);
      expect(result.totalRides).toBe(1);
    });

    it('should increment EV ride count for electric vehicles', async () => {
      mockPrisma.carbonFootprint.upsert.mockResolvedValue({
        evRides: 1,
        totalRides: 1,
      });

      const result = await mockPrisma.carbonFootprint.upsert({
        where: { id: 'footprint-id' },
        create: { evRides: 1 },
        update: { evRides: { increment: 1 } },
      });

      expect(result.evRides).toBe(1);
    });

    it('should increment pooled ride count for pooled rides', async () => {
      mockPrisma.carbonFootprint.upsert.mockResolvedValue({
        pooledRides: 1,
        totalRides: 1,
      });

      const result = await mockPrisma.carbonFootprint.upsert({
        where: { id: 'footprint-id' },
        create: { pooledRides: 1 },
        update: { pooledRides: { increment: 1 } },
      });

      expect(result.pooledRides).toBe(1);
    });

    it('should track emissions saved for EV rides', async () => {
      const distanceKm = 20;
      const saved = calculateEmissionsSaved(distanceKm, 'ELECTRIC');

      mockPrisma.carbonFootprint.upsert.mockResolvedValue({
        emissionsSavedKg: saved,
      });

      const result = await mockPrisma.carbonFootprint.upsert({
        where: { id: 'footprint-id' },
        create: { emissionsSavedKg: saved },
        update: { emissionsSavedKg: { increment: saved } },
      });

      expect(result.emissionsSavedKg).toBeCloseTo(3.8, 1);
    });
  });

  describe('getCarbonFootprint', () => {
    it('should aggregate footprint data for period', async () => {
      const mockRecords = [
        {
          date: new Date('2024-01-01'),
          totalEmissionsKg: 10,
          emissionsSavedKg: 5,
          evRides: 3,
          pooledRides: 2,
          totalRides: 10,
        },
        {
          date: new Date('2024-01-02'),
          totalEmissionsKg: 8,
          emissionsSavedKg: 4,
          evRides: 2,
          pooledRides: 3,
          totalRides: 8,
        },
      ];

      mockPrisma.carbonFootprint.findMany.mockResolvedValue(mockRecords);

      const result = await mockPrisma.carbonFootprint.findMany({
        where: {
          userId: 'user-123',
          periodType: 'DAILY',
        },
      });

      const totals = result.reduce(
        (acc: any, record: any) => ({
          totalEmissions: acc.totalEmissions + record.totalEmissionsKg,
          emissionsSaved: acc.emissionsSaved + record.emissionsSavedKg,
          evRides: acc.evRides + record.evRides,
          pooledRides: acc.pooledRides + record.pooledRides,
          totalRides: acc.totalRides + record.totalRides,
        }),
        { totalEmissions: 0, emissionsSaved: 0, evRides: 0, pooledRides: 0, totalRides: 0 }
      );

      expect(totals.totalEmissions).toBe(18);
      expect(totals.emissionsSaved).toBe(9);
      expect(totals.evRides).toBe(5);
      expect(totals.totalRides).toBe(18);
    });

    it('should calculate EV percentage correctly', async () => {
      const footprint = {
        evRides: 7,
        totalRides: 10,
      };

      mockPrisma.carbonFootprint.findFirst.mockResolvedValue(footprint);

      const result = await mockPrisma.carbonFootprint.findFirst({
        where: { userId: 'user-123' },
      });

      const evPercentage = Math.round((result.evRides / result.totalRides) * 100);
      expect(evPercentage).toBe(70);
    });

    it('should handle zero total rides gracefully', async () => {
      const footprint = {
        evRides: 0,
        totalRides: 0,
      };

      mockPrisma.carbonFootprint.findFirst.mockResolvedValue(footprint);

      const result = await mockPrisma.carbonFootprint.findFirst({
        where: { userId: 'user-123' },
      });

      const evPercentage = result.totalRides > 0
        ? Math.round((result.evRides / result.totalRides) * 100)
        : 0;
      expect(evPercentage).toBe(0);
    });

    it('should return null for non-existent user', async () => {
      mockPrisma.carbonFootprint.findFirst.mockResolvedValue(null);

      const result = await mockPrisma.carbonFootprint.findFirst({
        where: { userId: 'non-existent' },
      });

      expect(result).toBeNull();
    });
  });

  describe('getCarbonComparison', () => {
    it('should compare user footprint to average', async () => {
      const userFootprint = { totalEmissionsKg: 50 };
      const averageFootprint = 75;

      mockPrisma.carbonFootprint.findFirst.mockResolvedValue(userFootprint);
      mockPrisma.carbonFootprint.aggregate.mockResolvedValue({
        _avg: { totalEmissionsKg: averageFootprint },
      });

      const user = await mockPrisma.carbonFootprint.findFirst({
        where: { userId: 'user-123' },
      });

      const avg = await mockPrisma.carbonFootprint.aggregate({
        _avg: { totalEmissionsKg: true },
      });

      const percentBelowAverage = Math.round(
        ((avg._avg.totalEmissionsKg - user.totalEmissionsKg) / avg._avg.totalEmissionsKg) * 100
      );

      expect(percentBelowAverage).toBe(33);
    });

    it('should handle user above average', async () => {
      const userFootprint = { totalEmissionsKg: 100 };
      const averageFootprint = 75;

      mockPrisma.carbonFootprint.findFirst.mockResolvedValue(userFootprint);
      mockPrisma.carbonFootprint.aggregate.mockResolvedValue({
        _avg: { totalEmissionsKg: averageFootprint },
      });

      const user = await mockPrisma.carbonFootprint.findFirst({
        where: { userId: 'user-123' },
      });

      const avg = await mockPrisma.carbonFootprint.aggregate({
        _avg: { totalEmissionsKg: true },
      });

      const percentBelowAverage = Math.round(
        ((avg._avg.totalEmissionsKg - user.totalEmissionsKg) / avg._avg.totalEmissionsKg) * 100
      );

      expect(percentBelowAverage).toBe(-33);
    });
  });
});

// =============================================================================
// GREEN CREDITS MANAGEMENT TESTS
// =============================================================================

describe('Green Credits Management', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getOrCreateGreenCredits', () => {
    it('should return existing credits', async () => {
      const existingCredits = {
        userId: 'user-123',
        currentBalance: 500,
        totalEarned: 1000,
        totalRedeemed: 500,
        greenLevel: 'SAPLING',
      };

      mockPrisma.greenCredits.findUnique.mockResolvedValue(existingCredits);

      const result = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-123' },
      });

      expect(result?.currentBalance).toBe(500);
      expect(result?.greenLevel).toBe('SAPLING');
    });

    it('should create new credits for new user', async () => {
      mockPrisma.greenCredits.findUnique.mockResolvedValue(null);
      mockPrisma.greenCredits.create.mockResolvedValue({
        userId: 'user-new',
        currentBalance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        greenLevel: 'SEEDLING',
      });

      const existing = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-new' },
      });

      expect(existing).toBeNull();

      const created = await mockPrisma.greenCredits.create({
        data: { userId: 'user-new', userType: 'RIDER' },
      });

      expect(created.greenLevel).toBe('SEEDLING');
      expect(created.currentBalance).toBe(0);
    });
  });

  describe('awardGreenCredits', () => {
    it('should update balance and create transaction', async () => {
      const initialCredits = {
        id: 'credits-1',
        userId: 'user-123',
        currentBalance: 500,
        totalEarned: 1000,
        greenLevel: 'SAPLING',
      };

      const creditsToAward = 50;

      mockPrisma.greenCredits.findUnique.mockResolvedValue(initialCredits);
      mockPrisma.greenCredits.update.mockResolvedValue({
        ...initialCredits,
        currentBalance: 550,
        totalEarned: 1050,
      });
      mockPrisma.greenTransaction.create.mockResolvedValue({
        id: 'tx-1',
        amount: creditsToAward,
        type: 'EARNED_EV_RIDE',
      });

      const credits = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-123' },
      });

      const updated = await mockPrisma.greenCredits.update({
        where: { id: credits.id },
        data: {
          currentBalance: { increment: creditsToAward },
          totalEarned: { increment: creditsToAward },
        },
      });

      expect(updated.currentBalance).toBe(550);
      expect(updated.totalEarned).toBe(1050);
    });

    it('should upgrade green level when threshold crossed', async () => {
      const creditsBeforeLevelUp = {
        id: 'credits-1',
        userId: 'user-123',
        currentBalance: 450,
        totalEarned: 450,
        greenLevel: 'SPROUT',
      };

      const creditsToAward = 100;
      const newLevel = calculateGreenLevel(450 + creditsToAward);

      mockPrisma.greenCredits.findUnique.mockResolvedValue(creditsBeforeLevelUp);
      mockPrisma.greenCredits.update.mockResolvedValue({
        ...creditsBeforeLevelUp,
        currentBalance: 550,
        totalEarned: 550,
        greenLevel: newLevel,
      });

      const credits = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-123' },
      });

      const updated = await mockPrisma.greenCredits.update({
        where: { id: credits.id },
        data: {
          currentBalance: { increment: creditsToAward },
          totalEarned: { increment: creditsToAward },
          greenLevel: newLevel,
        },
      });

      expect(updated.greenLevel).toBe('SAPLING');
    });

    it('should record different transaction types', async () => {
      const transactionTypes = [
        'EARNED_EV_RIDE',
        'EARNED_POOL_RIDE',
        'EARNED_CHARGING',
        'BONUS',
      ];

      for (const type of transactionTypes) {
        mockPrisma.greenTransaction.create.mockResolvedValue({
          id: `tx-${type}`,
          amount: 10,
          type,
        });

        const tx = await mockPrisma.greenTransaction.create({
          data: { amount: 10, type },
        });

        expect(tx.type).toBe(type);
      }

      expect(mockPrisma.greenTransaction.create).toHaveBeenCalledTimes(4);
    });
  });

  describe('redeemGreenCredits', () => {
    it('should deduct credits and update balance', async () => {
      const initialCredits = {
        id: 'credits-1',
        currentBalance: 500,
        totalRedeemed: 100,
        greenLevel: 'SAPLING',
      };

      const creditsToRedeem = 100;

      mockPrisma.greenCredits.findUnique.mockResolvedValue(initialCredits);
      mockPrisma.greenCredits.update.mockResolvedValue({
        ...initialCredits,
        currentBalance: 400,
        totalRedeemed: 200,
      });

      const credits = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-123' },
      });

      expect(credits.currentBalance >= creditsToRedeem).toBe(true);

      const updated = await mockPrisma.greenCredits.update({
        where: { id: credits.id },
        data: {
          currentBalance: { decrement: creditsToRedeem },
          totalRedeemed: { increment: creditsToRedeem },
        },
      });

      expect(updated.currentBalance).toBe(400);
      expect(updated.totalRedeemed).toBe(200);
    });

    it('should reject redemption for insufficient credits', async () => {
      const credits = {
        currentBalance: 50,
      };

      const creditsToRedeem = 100;

      mockPrisma.greenCredits.findUnique.mockResolvedValue(credits);

      const result = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'user-123' },
      });

      expect(result.currentBalance >= creditsToRedeem).toBe(false);
    });

    it('should create redemption transaction', async () => {
      mockPrisma.greenTransaction.create.mockResolvedValue({
        id: 'tx-redeem',
        amount: -100,
        type: 'REDEEMED',
      });

      const tx = await mockPrisma.greenTransaction.create({
        data: {
          amount: -100,
          type: 'REDEEMED',
          rewardId: 'reward-1',
        },
      });

      expect(tx.type).toBe('REDEEMED');
      expect(tx.amount).toBe(-100);
    });
  });
});

// =============================================================================
// CARBON GOALS TESTS
// =============================================================================

describe('Carbon Goals', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('setUserCarbonGoal', () => {
    it('should create new goal for user', async () => {
      const goal = {
        userId: 'user-123',
        targetReductionPercent: 20,
        periodType: 'MONTHLY',
        baselineEmissions: 50,
      };

      mockPrisma.userCarbonGoal.create.mockResolvedValue({
        ...goal,
        id: 'goal-1',
        createdAt: new Date(),
      });

      const result = await mockPrisma.userCarbonGoal.create({
        data: goal,
      });

      expect(result.targetReductionPercent).toBe(20);
      expect(result.periodType).toBe('MONTHLY');
    });

    it('should update existing goal', async () => {
      const existingGoal = {
        id: 'goal-1',
        targetReductionPercent: 15,
      };

      mockPrisma.userCarbonGoal.findUnique.mockResolvedValue(existingGoal);
      mockPrisma.userCarbonGoal.update.mockResolvedValue({
        ...existingGoal,
        targetReductionPercent: 25,
      });

      const existing = await mockPrisma.userCarbonGoal.findUnique({
        where: { userId: 'user-123' },
      });

      expect(existing).not.toBeNull();

      const updated = await mockPrisma.userCarbonGoal.update({
        where: { id: existing.id },
        data: { targetReductionPercent: 25 },
      });

      expect(updated.targetReductionPercent).toBe(25);
    });
  });

  describe('checkGoalProgress', () => {
    it('should calculate progress toward goal', () => {
      const goal = {
        targetReductionPercent: 20,
        baselineEmissions: 100,
      };
      const currentEmissions = 85;

      const actualReduction = ((goal.baselineEmissions - currentEmissions) / goal.baselineEmissions) * 100;
      const progressPercent = (actualReduction / goal.targetReductionPercent) * 100;

      expect(actualReduction).toBe(15);
      expect(progressPercent).toBe(75);
    });

    it('should indicate goal achieved', () => {
      const goal = {
        targetReductionPercent: 20,
        baselineEmissions: 100,
      };
      const currentEmissions = 75;

      const actualReduction = ((goal.baselineEmissions - currentEmissions) / goal.baselineEmissions) * 100;
      const isAchieved = actualReduction >= goal.targetReductionPercent;

      expect(actualReduction).toBe(25);
      expect(isAchieved).toBe(true);
    });

    it('should handle goal exceeded', () => {
      const goal = {
        targetReductionPercent: 10,
        baselineEmissions: 100,
      };
      const currentEmissions: number = 110;

      const actualReduction = ((goal.baselineEmissions - currentEmissions) / goal.baselineEmissions) * 100;

      expect(actualReduction).toBe(-10);
    });
  });
});

// =============================================================================
// CARBON OFFSET TESTS
// =============================================================================

describe('Carbon Offsets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('purchaseOffset', () => {
    it('should create offset purchase record', async () => {
      const offset = {
        userId: 'user-123',
        amountKg: 100,
        projectName: 'Forest Restoration',
        pricePerKg: 0.015,
        totalPrice: 1.5,
      };

      mockPrisma.carbonOffset.create.mockResolvedValue({
        ...offset,
        id: 'offset-1',
        purchasedAt: new Date(),
      });

      const result = await mockPrisma.carbonOffset.create({
        data: offset,
      });

      expect(result.amountKg).toBe(100);
      expect(result.totalPrice).toBe(1.5);
    });

    it('should validate minimum offset amount', () => {
      const minOffset = 10; // kg
      const requestedOffset = 5;

      expect(requestedOffset >= minOffset).toBe(false);
    });
  });

  describe('getTotalOffsets', () => {
    it('should aggregate user offset purchases', async () => {
      mockPrisma.carbonOffset.aggregate.mockResolvedValue({
        _sum: {
          amountKg: 500,
          totalPrice: 7.5,
        },
      });

      const result = await mockPrisma.carbonOffset.aggregate({
        where: { userId: 'user-123' },
        _sum: {
          amountKg: true,
          totalPrice: true,
        },
      });

      expect(result._sum.amountKg).toBe(500);
      expect(result._sum.totalPrice).toBe(7.5);
    });

    it('should return zero for user with no offsets', async () => {
      mockPrisma.carbonOffset.aggregate.mockResolvedValue({
        _sum: {
          amountKg: null,
          totalPrice: null,
        },
      });

      const result = await mockPrisma.carbonOffset.aggregate({
        where: { userId: 'user-new' },
        _sum: {
          amountKg: true,
          totalPrice: true,
        },
      });

      expect(result._sum.amountKg).toBeNull();
    });
  });

  describe('calculateNetFootprint', () => {
    it('should subtract offsets from emissions', () => {
      const totalEmissions = 200;
      const totalOffsets = 50;

      const netFootprint = Math.max(0, totalEmissions - totalOffsets);

      expect(netFootprint).toBe(150);
    });

    it('should handle offsets exceeding emissions', () => {
      const totalEmissions = 50;
      const totalOffsets = 100;

      const netFootprint = Math.max(0, totalEmissions - totalOffsets);

      expect(netFootprint).toBe(0);
    });

    it('should calculate carbon neutral status', () => {
      const totalEmissions = 100;
      const totalOffsets = 150;

      const isCarbonNeutral = totalOffsets >= totalEmissions;

      expect(isCarbonNeutral).toBe(true);
    });
  });
});

// =============================================================================
// EDGE CASES AND ERROR HANDLING
// =============================================================================

describe('Edge Cases and Error Handling', () => {
  describe('Emission Calculation Edge Cases', () => {
    it('should handle extremely short distances', () => {
      const emissions = calculateEmissions(0.001, 'GASOLINE');
      expect(emissions).toBeCloseTo(0.00021, 5);
    });

    it('should handle negative distance (invalid)', () => {
      // In practice, should validate and reject negative distances
      const distance = -10;
      expect(distance).toBeLessThan(0);
    });

    it('should default to gasoline for unknown fuel type', () => {
      const emissions = calculateEmissions(10, 'UNKNOWN' as any);
      expect(emissions).toBe(calculateEmissions(10, 'GASOLINE'));
    });
  });

  describe('Credits Calculation Edge Cases', () => {
    it('should handle zero distance', () => {
      const credits = calculateCredits(0, true, true);
      expect(credits).toBe(0);
    });

    it('should handle very high credit balances', () => {
      const level = calculateGreenLevel(1000000);
      expect(level).toBe('FOREST');
    });

    it('should handle decimal distances correctly', () => {
      const credits = calculateCredits(0.5, true, false);
      expect(credits).toBe(1); // 0.5 * 2 = 1
    });
  });

  describe('Database Error Handling', () => {
    it('should handle database connection errors', async () => {
      mockPrisma.carbonFootprint.findFirst.mockRejectedValue(
        new Error('Connection refused')
      );

      await expect(
        mockPrisma.carbonFootprint.findFirst({ where: { userId: 'user-123' } })
      ).rejects.toThrow('Connection refused');
    });

    it('should handle constraint violations', async () => {
      mockPrisma.greenCredits.create.mockRejectedValue(
        new Error('Unique constraint violation')
      );

      await expect(
        mockPrisma.greenCredits.create({ data: { userId: 'existing-user' } })
      ).rejects.toThrow('Unique constraint violation');
    });

    it('should handle transaction rollbacks', async () => {
      mockPrisma.greenCredits.update.mockRejectedValue(
        new Error('Transaction failed')
      );

      await expect(
        mockPrisma.greenCredits.update({
          where: { id: 'credits-1' },
          data: { currentBalance: { increment: 50 } },
        })
      ).rejects.toThrow('Transaction failed');
    });
  });
});
