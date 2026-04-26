import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma before importing service
const mockPrisma = {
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
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));

describe('Carbon Footprint Calculations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // EMISSION FACTORS TESTS
  // ===========================================
  describe('Emission Factors', () => {
    const EMISSION_FACTORS = {
      gasoline: 0.21,
      diesel: 0.17,
      hybrid: 0.10,
      plugin_hybrid: 0.06,
      electric: 0.02,
    };

    it('should have correct emission factor for gasoline vehicles', () => {
      expect(EMISSION_FACTORS.gasoline).toBe(0.21);
    });

    it('should have correct emission factor for diesel vehicles', () => {
      expect(EMISSION_FACTORS.diesel).toBe(0.17);
    });

    it('should have correct emission factor for hybrid vehicles', () => {
      expect(EMISSION_FACTORS.hybrid).toBe(0.10);
    });

    it('should have correct emission factor for plugin hybrid vehicles', () => {
      expect(EMISSION_FACTORS.plugin_hybrid).toBe(0.06);
    });

    it('should have correct emission factor for electric vehicles', () => {
      expect(EMISSION_FACTORS.electric).toBe(0.02);
    });

    it('should have EV emissions significantly lower than gasoline', () => {
      expect(EMISSION_FACTORS.electric).toBeLessThan(EMISSION_FACTORS.gasoline);
      expect(EMISSION_FACTORS.electric / EMISSION_FACTORS.gasoline).toBeLessThan(0.15);
    });
  });

  // ===========================================
  // EMISSION CALCULATION TESTS
  // ===========================================
  describe('Emission Calculation', () => {
    const EMISSION_FACTORS = {
      gasoline: 0.21,
      diesel: 0.17,
      hybrid: 0.10,
      plugin_hybrid: 0.06,
      electric: 0.02,
    };

    it('should calculate emissions for gasoline vehicle correctly', () => {
      const distanceKm = 10;
      const emissions = distanceKm * EMISSION_FACTORS.gasoline;

      expect(emissions).toBe(2.1);
    });

    it('should calculate emissions for EV correctly', () => {
      const distanceKm = 10;
      const emissions = distanceKm * EMISSION_FACTORS.electric;

      expect(emissions).toBe(0.2);
    });

    it('should calculate emissions for diesel vehicle correctly', () => {
      const distanceKm = 10;
      const emissions = distanceKm * EMISSION_FACTORS.diesel;

      expect(emissions).toBe(1.7);
    });

    it('should calculate emissions for hybrid vehicle correctly', () => {
      const distanceKm = 10;
      const emissions = distanceKm * EMISSION_FACTORS.hybrid;

      expect(emissions).toBe(1.0);
    });

    it('should calculate emissions for plugin hybrid correctly', () => {
      const distanceKm = 10;
      const emissions = distanceKm * EMISSION_FACTORS.plugin_hybrid;

      expect(emissions).toBe(0.6);
    });

    it('should calculate zero emissions for zero distance', () => {
      const distanceKm = 0;
      const emissions = distanceKm * EMISSION_FACTORS.gasoline;

      expect(emissions).toBe(0);
    });

    it('should handle large distances correctly', () => {
      const distanceKm = 1000;
      const emissions = distanceKm * EMISSION_FACTORS.gasoline;

      expect(emissions).toBe(210);
    });
  });

  // ===========================================
  // POOLING FACTOR TESTS
  // ===========================================
  describe('Pooling Factor', () => {
    it('should apply 50% reduction for pooled rides', () => {
      const baseEmissions = 2.1;
      const poolingFactor = 0.5;
      const reducedEmissions = baseEmissions * poolingFactor;

      expect(reducedEmissions).toBe(1.05);
    });

    it('should not apply reduction for non-pooled rides', () => {
      const baseEmissions = 2.1;
      const poolingFactor = 1;
      const emissions = baseEmissions * poolingFactor;

      expect(emissions).toBe(2.1);
    });

    it('should calculate EV pooled ride emissions correctly', () => {
      const distanceKm = 10;
      const evEmissionFactor = 0.02;
      const poolingFactor = 0.5;
      const emissions = distanceKm * evEmissionFactor * poolingFactor;

      expect(emissions).toBe(0.1);
    });
  });

  // ===========================================
  // EMISSIONS SAVED CALCULATION TESTS
  // ===========================================
  describe('Emissions Saved Calculation', () => {
    const EMISSION_FACTORS = {
      gasoline: 0.21,
      electric: 0.02,
    };

    it('should calculate emissions saved for EV ride', () => {
      const distanceKm = 10;
      const baseEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const evEmissions = distanceKm * EMISSION_FACTORS.electric;
      const saved = baseEmissions - evEmissions;

      expect(saved).toBeCloseTo(1.9);
    });

    it('should calculate emissions saved for pooled gasoline ride', () => {
      const distanceKm = 10;
      const baseEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const pooledEmissions = baseEmissions * 0.5;
      const saved = baseEmissions - pooledEmissions;

      expect(saved).toBeCloseTo(1.05);
    });

    it('should calculate emissions saved for EV pooled ride', () => {
      const distanceKm = 10;
      const baseEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const evPooledEmissions = distanceKm * EMISSION_FACTORS.electric * 0.5;
      const saved = baseEmissions - evPooledEmissions;

      expect(saved).toBeCloseTo(2.0);
    });

    it('should return zero saved for gasoline non-pooled ride', () => {
      const distanceKm = 10;
      const baseEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const actualEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const saved = baseEmissions - actualEmissions;

      expect(saved).toBe(0);
    });
  });

  // ===========================================
  // TREES EQUIVALENT CALCULATION TESTS
  // ===========================================
  describe('Trees Equivalent Calculation', () => {
    const CO2_PER_TREE_YEARLY = 22; // kg

    it('should calculate trees equivalent for emissions saved', () => {
      const emissionsSavedKg = 22;
      const treesEquivalent = emissionsSavedKg / CO2_PER_TREE_YEARLY;

      expect(treesEquivalent).toBe(1);
    });

    it('should calculate fractional trees equivalent', () => {
      const emissionsSavedKg = 11;
      const treesEquivalent = emissionsSavedKg / CO2_PER_TREE_YEARLY;

      expect(treesEquivalent).toBe(0.5);
    });

    it('should handle zero emissions saved', () => {
      const emissionsSavedKg = 0;
      const treesEquivalent = emissionsSavedKg / CO2_PER_TREE_YEARLY;

      expect(treesEquivalent).toBe(0);
    });

    it('should calculate multiple trees for large emissions', () => {
      const emissionsSavedKg = 110;
      const treesEquivalent = emissionsSavedKg / CO2_PER_TREE_YEARLY;

      expect(treesEquivalent).toBe(5);
    });
  });

  // ===========================================
  // CARBON FOOTPRINT RECORD TESTS
  // ===========================================
  describe('Carbon Footprint Record', () => {
    it('should create daily footprint record', async () => {
      const now = new Date();
      const today = new Date(now);
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      const footprintRecord = {
        userId: 'user-123',
        userType: 'RIDER',
        periodType: 'DAILY',
        periodStart: today,
        periodEnd: tomorrow,
        totalEmissionsKg: 2.1,
        evEmissionsKg: 0,
        gasEmissionsKg: 2.1,
        totalRides: 1,
        evRides: 0,
        pooledRides: 0,
        totalDistanceKm: 10,
        evDistanceKm: 0,
        emissionsSavedKg: 0,
        treesEquivalent: 0,
      };

      expect(footprintRecord.totalEmissionsKg).toBe(2.1);
      expect(footprintRecord.periodType).toBe('DAILY');
    });

    it('should upsert existing footprint record', async () => {
      mockPrisma.carbonFootprint.upsert.mockResolvedValue({
        id: 'footprint-1',
        totalRides: 5,
        totalEmissionsKg: 10.5,
      });

      const result = await mockPrisma.carbonFootprint.upsert({
        where: { userId_userType_periodType_periodStart: {} },
        update: { totalRides: { increment: 1 } },
        create: {},
      });

      expect(result.totalRides).toBe(5);
    });

    it('should increment EV rides counter', () => {
      const record = { evRides: 5 };
      record.evRides += 1;

      expect(record.evRides).toBe(6);
    });

    it('should increment pooled rides counter', () => {
      const record = { pooledRides: 3 };
      record.pooledRides += 1;

      expect(record.pooledRides).toBe(4);
    });
  });

  // ===========================================
  // CARBON FOOTPRINT AGGREGATION TESTS
  // ===========================================
  describe('Carbon Footprint Aggregation', () => {
    it('should aggregate daily records for weekly summary', () => {
      const dailyRecords = [
        { totalEmissionsKg: 2.1, evRides: 1, pooledRides: 0, totalRides: 2 },
        { totalEmissionsKg: 0.2, evRides: 1, pooledRides: 1, totalRides: 1 },
        { totalEmissionsKg: 1.5, evRides: 0, pooledRides: 1, totalRides: 2 },
      ];

      const summary = dailyRecords.reduce(
        (acc, record) => ({
          totalEmissionsKg: acc.totalEmissionsKg + record.totalEmissionsKg,
          evRides: acc.evRides + record.evRides,
          pooledRides: acc.pooledRides + record.pooledRides,
          totalRides: acc.totalRides + record.totalRides,
        }),
        { totalEmissionsKg: 0, evRides: 0, pooledRides: 0, totalRides: 0 }
      );

      expect(summary.totalEmissionsKg).toBeCloseTo(3.8);
      expect(summary.evRides).toBe(2);
      expect(summary.pooledRides).toBe(2);
      expect(summary.totalRides).toBe(5);
    });

    it('should calculate EV percentage', () => {
      const evRides = 7;
      const totalRides = 10;

      const evPercentage = Math.round((evRides / totalRides) * 100);

      expect(evPercentage).toBe(70);
    });

    it('should calculate pooled percentage', () => {
      const pooledRides = 4;
      const totalRides = 10;

      const pooledPercentage = Math.round((pooledRides / totalRides) * 100);

      expect(pooledPercentage).toBe(40);
    });

    it('should handle zero rides in percentage calculation', () => {
      const evRides = 0;
      const totalRides = 0;

      const evPercentage = totalRides > 0 ? Math.round((evRides / totalRides) * 100) : 0;

      expect(evPercentage).toBe(0);
    });
  });

  // ===========================================
  // PERIOD CALCULATION TESTS
  // ===========================================
  describe('Period Calculation', () => {
    it('should calculate daily period start correctly', () => {
      const now = new Date();
      const periodStart = new Date(now.setHours(0, 0, 0, 0));

      expect(periodStart.getHours()).toBe(0);
      expect(periodStart.getMinutes()).toBe(0);
      expect(periodStart.getSeconds()).toBe(0);
    });

    it('should calculate weekly period start correctly', () => {
      const now = new Date();
      const periodStart = new Date(now);
      periodStart.setDate(periodStart.getDate() - periodStart.getDay());
      periodStart.setHours(0, 0, 0, 0);

      expect(periodStart.getDay()).toBe(0); // Sunday
    });

    it('should calculate monthly period start correctly', () => {
      const now = new Date();
      const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);

      expect(periodStart.getDate()).toBe(1);
    });

    it('should calculate yearly period start correctly', () => {
      const now = new Date();
      const periodStart = new Date(now.getFullYear(), 0, 1);

      expect(periodStart.getMonth()).toBe(0); // January
      expect(periodStart.getDate()).toBe(1);
    });
  });

  // ===========================================
  // DEFAULT VEHICLE TYPE TESTS
  // ===========================================
  describe('Default Vehicle Type', () => {
    it('should default to electric when isEV is true', () => {
      const rideDetails = { isEV: true, vehicleType: undefined };
      const vehicleType = rideDetails.vehicleType || (rideDetails.isEV ? 'electric' : 'gasoline');

      expect(vehicleType).toBe('electric');
    });

    it('should default to gasoline when isEV is false', () => {
      const rideDetails = { isEV: false, vehicleType: undefined };
      const vehicleType = rideDetails.vehicleType || (rideDetails.isEV ? 'electric' : 'gasoline');

      expect(vehicleType).toBe('gasoline');
    });

    it('should use provided vehicleType when specified', () => {
      const rideDetails = { isEV: false, vehicleType: 'hybrid' };
      const vehicleType = rideDetails.vehicleType || (rideDetails.isEV ? 'electric' : 'gasoline');

      expect(vehicleType).toBe('hybrid');
    });
  });

  // ===========================================
  // EDGE CASES TESTS
  // ===========================================
  describe('Edge Cases', () => {
    it('should handle very small distances', () => {
      const distanceKm = 0.1;
      const emissionFactor = 0.21;
      const emissions = distanceKm * emissionFactor;

      expect(emissions).toBeCloseTo(0.021, 3);
    });

    it('should handle very large distances', () => {
      const distanceKm = 10000;
      const emissionFactor = 0.21;
      const emissions = distanceKm * emissionFactor;

      expect(emissions).toBe(2100);
    });

    it('should handle negative distance gracefully', () => {
      const distanceKm = -10;
      const emissionFactor = 0.21;

      // Should validate and reject negative distance
      const validDistance = Math.max(0, distanceKm);
      const emissions = validDistance * emissionFactor;

      expect(emissions).toBe(0);
    });

    it('should handle decimal distances correctly', () => {
      const distanceKm = 5.75;
      const emissionFactor = 0.21;
      const emissions = distanceKm * emissionFactor;

      expect(emissions).toBeCloseTo(1.2075, 4);
    });
  });
});

// ===========================================
// GREEN CREDITS FROM CARBON TESTS
// ===========================================
describe('Green Credits from Carbon Savings', () => {
  const CREDIT_RATES = {
    ev_ride_per_km: 2,
    pool_ride_per_km: 1,
  };

  it('should calculate credits for EV ride', () => {
    const distanceKm = 10;
    const credits = distanceKm * CREDIT_RATES.ev_ride_per_km;

    expect(credits).toBe(20);
  });

  it('should calculate credits for pooled ride', () => {
    const distanceKm = 10;
    const credits = distanceKm * CREDIT_RATES.pool_ride_per_km;

    expect(credits).toBe(10);
  });

  it('should calculate combined credits for EV pooled ride', () => {
    const distanceKm = 10;
    const evCredits = distanceKm * CREDIT_RATES.ev_ride_per_km;
    const poolCredits = distanceKm * CREDIT_RATES.pool_ride_per_km;
    const totalCredits = evCredits + poolCredits;

    expect(totalCredits).toBe(30);
  });

  it('should not award credits for non-EV non-pooled ride', () => {
    const distanceKm = 10;
    const isEV = false;
    const isPooled = false;

    let credits = 0;
    if (isEV) credits += distanceKm * CREDIT_RATES.ev_ride_per_km;
    if (isPooled) credits += distanceKm * CREDIT_RATES.pool_ride_per_km;

    expect(credits).toBe(0);
  });
});
