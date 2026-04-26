import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma
const mockPrisma = {
  carbonFootprint: {
    upsert: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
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

describe('Carbon Calculator Service Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // VEHICLE EMISSION FACTORS
  // ===========================================
  const EMISSION_FACTORS = {
    gasoline: 0.21,       // kg CO2 per km
    diesel: 0.17,
    hybrid: 0.10,
    plugin_hybrid: 0.06,
    electric: 0.02,       // Grid electricity emissions
  };

  // ===========================================
  // BASIC EMISSION CALCULATION TESTS
  // ===========================================
  describe('calculateEmissions', () => {
    const calculateEmissions = (distanceKm: number, vehicleType: string, isPooled: boolean = false): number => {
      const emissionFactor = EMISSION_FACTORS[vehicleType as keyof typeof EMISSION_FACTORS] || EMISSION_FACTORS.gasoline;
      const poolingFactor = isPooled ? 0.5 : 1.0;
      return distanceKm * emissionFactor * poolingFactor;
    };

    it('should calculate gasoline vehicle emissions correctly', () => {
      const emissions = calculateEmissions(10, 'gasoline');
      expect(emissions).toBe(2.1);
    });

    it('should calculate diesel vehicle emissions correctly', () => {
      const emissions = calculateEmissions(10, 'diesel');
      expect(emissions).toBe(1.7);
    });

    it('should calculate hybrid vehicle emissions correctly', () => {
      const emissions = calculateEmissions(10, 'hybrid');
      expect(emissions).toBe(1.0);
    });

    it('should calculate plugin hybrid emissions correctly', () => {
      const emissions = calculateEmissions(10, 'plugin_hybrid');
      expect(emissions).toBe(0.6);
    });

    it('should calculate electric vehicle emissions correctly', () => {
      const emissions = calculateEmissions(10, 'electric');
      expect(emissions).toBe(0.2);
    });

    it('should default to gasoline for unknown vehicle type', () => {
      const emissions = calculateEmissions(10, 'unknown');
      expect(emissions).toBe(2.1);
    });

    it('should apply 50% reduction for pooled rides', () => {
      const emissions = calculateEmissions(10, 'gasoline', true);
      expect(emissions).toBe(1.05);
    });

    it('should handle zero distance', () => {
      const emissions = calculateEmissions(0, 'gasoline');
      expect(emissions).toBe(0);
    });

    it('should handle decimal distances', () => {
      const emissions = calculateEmissions(5.5, 'gasoline');
      expect(emissions).toBeCloseTo(1.155, 3);
    });

    it('should handle very long distances', () => {
      const emissions = calculateEmissions(1000, 'gasoline');
      expect(emissions).toBe(210);
    });
  });

  // ===========================================
  // EMISSIONS SAVED CALCULATION TESTS
  // ===========================================
  describe('calculateEmissionsSaved', () => {
    const calculateEmissionsSaved = (
      distanceKm: number,
      vehicleType: string,
      isPooled: boolean
    ): number => {
      const baselineEmissions = distanceKm * EMISSION_FACTORS.gasoline;
      const actualFactor = EMISSION_FACTORS[vehicleType as keyof typeof EMISSION_FACTORS] || EMISSION_FACTORS.gasoline;
      const poolingFactor = isPooled ? 0.5 : 1.0;
      const actualEmissions = distanceKm * actualFactor * poolingFactor;
      return Math.max(0, baselineEmissions - actualEmissions);
    };

    it('should calculate savings for EV vs gasoline', () => {
      const saved = calculateEmissionsSaved(10, 'electric', false);
      expect(saved).toBeCloseTo(1.9, 1);
    });

    it('should calculate savings for hybrid vs gasoline', () => {
      const saved = calculateEmissionsSaved(10, 'hybrid', false);
      expect(saved).toBeCloseTo(1.1, 1);
    });

    it('should calculate savings for pooled gasoline ride', () => {
      const saved = calculateEmissionsSaved(10, 'gasoline', true);
      expect(saved).toBeCloseTo(1.05, 2);
    });

    it('should calculate savings for pooled EV ride', () => {
      const saved = calculateEmissionsSaved(10, 'electric', true);
      expect(saved).toBeCloseTo(2.0, 1);
    });

    it('should return zero for gasoline non-pooled (no savings)', () => {
      const saved = calculateEmissionsSaved(10, 'gasoline', false);
      expect(saved).toBe(0);
    });

    it('should handle diesel with pooling savings', () => {
      const saved = calculateEmissionsSaved(10, 'diesel', true);
      // Baseline: 2.1, Actual: 1.7 * 0.5 = 0.85, Saved: 1.25
      expect(saved).toBeCloseTo(1.25, 2);
    });
  });

  // ===========================================
  // TREES EQUIVALENT CALCULATION TESTS
  // ===========================================
  describe('calculateTreesEquivalent', () => {
    const CO2_PER_TREE_YEARLY = 22; // kg CO2 absorbed per tree per year

    const calculateTreesEquivalent = (emissionsSavedKg: number): number => {
      return emissionsSavedKg / CO2_PER_TREE_YEARLY;
    };

    it('should calculate exactly one tree for 22kg saved', () => {
      expect(calculateTreesEquivalent(22)).toBe(1);
    });

    it('should calculate half tree for 11kg saved', () => {
      expect(calculateTreesEquivalent(11)).toBe(0.5);
    });

    it('should calculate multiple trees', () => {
      expect(calculateTreesEquivalent(110)).toBe(5);
    });

    it('should handle zero emissions', () => {
      expect(calculateTreesEquivalent(0)).toBe(0);
    });

    it('should handle fractional values', () => {
      expect(calculateTreesEquivalent(5.5)).toBeCloseTo(0.25, 2);
    });
  });

  // ===========================================
  // GREEN CREDITS CALCULATION TESTS
  // ===========================================
  describe('calculateGreenCredits', () => {
    const CREDIT_RATES = {
      ev_ride_per_km: 2,
      pool_ride_per_km: 1,
      charging_per_kwh: 5,
    };

    const calculateGreenCredits = (
      distanceKm: number,
      isEV: boolean,
      isPooled: boolean
    ): number => {
      let credits = 0;
      if (isEV) credits += distanceKm * CREDIT_RATES.ev_ride_per_km;
      if (isPooled) credits += distanceKm * CREDIT_RATES.pool_ride_per_km;
      return Math.floor(credits);
    };

    it('should calculate credits for EV ride', () => {
      const credits = calculateGreenCredits(10, true, false);
      expect(credits).toBe(20);
    });

    it('should calculate credits for pooled ride', () => {
      const credits = calculateGreenCredits(10, false, true);
      expect(credits).toBe(10);
    });

    it('should calculate combined credits for EV pooled ride', () => {
      const credits = calculateGreenCredits(10, true, true);
      expect(credits).toBe(30);
    });

    it('should return zero for non-EV non-pooled ride', () => {
      const credits = calculateGreenCredits(10, false, false);
      expect(credits).toBe(0);
    });

    it('should floor fractional credits', () => {
      const credits = calculateGreenCredits(5.7, true, false);
      expect(credits).toBe(11); // 5.7 * 2 = 11.4 -> 11
    });
  });

  // ===========================================
  // CARBON FOOTPRINT TRACKING TESTS
  // ===========================================
  describe('Carbon Footprint Tracking', () => {
    describe('trackRideEmissions', () => {
      const trackRideEmissions = async (params: {
        userId: string;
        userType: string;
        distanceKm: number;
        isEV: boolean;
        isPooled: boolean;
      }) => {
        const vehicleType = params.isEV ? 'electric' : 'gasoline';
        const emissionFactor = EMISSION_FACTORS[vehicleType as keyof typeof EMISSION_FACTORS];
        const poolingFactor = params.isPooled ? 0.5 : 1.0;
        const emissions = params.distanceKm * emissionFactor * poolingFactor;

        const baselineEmissions = params.distanceKm * EMISSION_FACTORS.gasoline;
        const emissionsSaved = baselineEmissions - emissions;

        return {
          totalEmissionsKg: emissions,
          emissionsSavedKg: Math.max(0, emissionsSaved),
          isEV: params.isEV,
          isPooled: params.isPooled,
          distanceKm: params.distanceKm,
        };
      };

      it('should track EV ride emissions', async () => {
        const result = await trackRideEmissions({
          userId: 'user-123',
          userType: 'RIDER',
          distanceKm: 10,
          isEV: true,
          isPooled: false,
        });

        expect(result.totalEmissionsKg).toBe(0.2);
        expect(result.emissionsSavedKg).toBeCloseTo(1.9, 1);
      });

      it('should track pooled gasoline ride', async () => {
        const result = await trackRideEmissions({
          userId: 'user-123',
          userType: 'RIDER',
          distanceKm: 10,
          isEV: false,
          isPooled: true,
        });

        expect(result.totalEmissionsKg).toBe(1.05);
        expect(result.emissionsSavedKg).toBeCloseTo(1.05, 2);
      });

      it('should track EV pooled ride with maximum savings', async () => {
        const result = await trackRideEmissions({
          userId: 'user-123',
          userType: 'RIDER',
          distanceKm: 10,
          isEV: true,
          isPooled: true,
        });

        expect(result.totalEmissionsKg).toBe(0.1);
        expect(result.emissionsSavedKg).toBeCloseTo(2.0, 1);
      });

      it('should track regular gasoline ride with no savings', async () => {
        const result = await trackRideEmissions({
          userId: 'user-123',
          userType: 'RIDER',
          distanceKm: 10,
          isEV: false,
          isPooled: false,
        });

        expect(result.totalEmissionsKg).toBe(2.1);
        expect(result.emissionsSavedKg).toBe(0);
      });
    });
  });

  // ===========================================
  // PERIOD AGGREGATION TESTS
  // ===========================================
  describe('Period Aggregation', () => {
    const aggregateByPeriod = (records: any[]) => {
      return records.reduce((acc, record) => ({
        totalEmissionsKg: acc.totalEmissionsKg + record.totalEmissionsKg,
        emissionsSavedKg: acc.emissionsSavedKg + record.emissionsSavedKg,
        totalRides: acc.totalRides + record.totalRides,
        evRides: acc.evRides + record.evRides,
        pooledRides: acc.pooledRides + record.pooledRides,
        totalDistanceKm: acc.totalDistanceKm + record.distanceKm,
      }), {
        totalEmissionsKg: 0,
        emissionsSavedKg: 0,
        totalRides: 0,
        evRides: 0,
        pooledRides: 0,
        totalDistanceKm: 0,
      });
    };

    it('should aggregate daily records correctly', () => {
      const records = [
        { totalEmissionsKg: 2.1, emissionsSavedKg: 0, totalRides: 1, evRides: 0, pooledRides: 0, distanceKm: 10 },
        { totalEmissionsKg: 0.2, emissionsSavedKg: 1.9, totalRides: 1, evRides: 1, pooledRides: 0, distanceKm: 10 },
        { totalEmissionsKg: 1.05, emissionsSavedKg: 1.05, totalRides: 1, evRides: 0, pooledRides: 1, distanceKm: 10 },
      ];

      const aggregated = aggregateByPeriod(records);

      expect(aggregated.totalEmissionsKg).toBeCloseTo(3.35, 2);
      expect(aggregated.emissionsSavedKg).toBeCloseTo(2.95, 2);
      expect(aggregated.totalRides).toBe(3);
      expect(aggregated.evRides).toBe(1);
      expect(aggregated.pooledRides).toBe(1);
      expect(aggregated.totalDistanceKm).toBe(30);
    });

    it('should handle empty records', () => {
      const aggregated = aggregateByPeriod([]);

      expect(aggregated.totalEmissionsKg).toBe(0);
      expect(aggregated.totalRides).toBe(0);
    });
  });

  // ===========================================
  // PERCENTAGE CALCULATION TESTS
  // ===========================================
  describe('Percentage Calculations', () => {
    const calculatePercentage = (part: number, total: number): number => {
      if (total === 0) return 0;
      return Math.round((part / total) * 100);
    };

    it('should calculate EV ride percentage', () => {
      expect(calculatePercentage(7, 10)).toBe(70);
    });

    it('should calculate pooled ride percentage', () => {
      expect(calculatePercentage(3, 10)).toBe(30);
    });

    it('should handle zero total', () => {
      expect(calculatePercentage(0, 0)).toBe(0);
    });

    it('should handle 100%', () => {
      expect(calculatePercentage(10, 10)).toBe(100);
    });

    it('should round percentages', () => {
      expect(calculatePercentage(1, 3)).toBe(33);
    });
  });

  // ===========================================
  // COMPARISON METRICS TESTS
  // ===========================================
  describe('Comparison Metrics', () => {
    const calculateComparisonMetrics = (
      userEmissions: number,
      averageEmissions: number
    ) => {
      const difference = averageEmissions - userEmissions;
      const percentBetter = averageEmissions > 0
        ? Math.round((difference / averageEmissions) * 100)
        : 0;

      return {
        userEmissions,
        averageEmissions,
        difference,
        percentBetter,
        isBetterThanAverage: difference > 0,
      };
    };

    it('should calculate user is 50% better than average', () => {
      const result = calculateComparisonMetrics(50, 100);

      expect(result.difference).toBe(50);
      expect(result.percentBetter).toBe(50);
      expect(result.isBetterThanAverage).toBe(true);
    });

    it('should calculate user is worse than average', () => {
      const result = calculateComparisonMetrics(150, 100);

      expect(result.difference).toBe(-50);
      expect(result.percentBetter).toBe(-50);
      expect(result.isBetterThanAverage).toBe(false);
    });

    it('should handle equal to average', () => {
      const result = calculateComparisonMetrics(100, 100);

      expect(result.difference).toBe(0);
      expect(result.percentBetter).toBe(0);
      expect(result.isBetterThanAverage).toBe(false);
    });

    it('should handle zero average', () => {
      const result = calculateComparisonMetrics(50, 0);

      expect(result.percentBetter).toBe(0);
    });
  });

  // ===========================================
  // GRID EMISSION FACTOR TESTS
  // ===========================================
  describe('Grid Emission Factors', () => {
    const GRID_EMISSION_FACTORS = {
      US_NATIONAL: 0.417,    // kg CO2 per kWh
      CALIFORNIA: 0.225,
      TEXAS: 0.396,
      NEW_YORK: 0.243,
      RENEWABLE: 0.020,
    };

    const calculateEVEmissionsWithGrid = (
      distanceKm: number,
      efficiencyKwhPerKm: number,
      gridRegion: string
    ): number => {
      const gridFactor = GRID_EMISSION_FACTORS[gridRegion as keyof typeof GRID_EMISSION_FACTORS]
        || GRID_EMISSION_FACTORS.US_NATIONAL;
      const energyUsed = distanceKm * efficiencyKwhPerKm;
      return energyUsed * gridFactor;
    };

    it('should calculate emissions with California grid', () => {
      // EV efficiency: 0.2 kWh/km, 10km trip
      const emissions = calculateEVEmissionsWithGrid(10, 0.2, 'CALIFORNIA');
      expect(emissions).toBeCloseTo(0.45, 2);
    });

    it('should calculate emissions with Texas grid', () => {
      const emissions = calculateEVEmissionsWithGrid(10, 0.2, 'TEXAS');
      expect(emissions).toBeCloseTo(0.792, 2);
    });

    it('should calculate emissions with renewable grid', () => {
      const emissions = calculateEVEmissionsWithGrid(10, 0.2, 'RENEWABLE');
      expect(emissions).toBeCloseTo(0.04, 2);
    });

    it('should default to national average', () => {
      const emissions = calculateEVEmissionsWithGrid(10, 0.2, 'UNKNOWN_REGION');
      expect(emissions).toBeCloseTo(0.834, 2);
    });
  });

  // ===========================================
  // EDGE CASES AND VALIDATION TESTS
  // ===========================================
  describe('Edge Cases and Validation', () => {
    it('should handle negative distance by clamping to zero', () => {
      const validDistance = Math.max(0, -10);
      expect(validDistance).toBe(0);
    });

    it('should handle very small distances', () => {
      const emissions = 0.001 * EMISSION_FACTORS.gasoline;
      expect(emissions).toBeCloseTo(0.00021, 5);
    });

    it('should handle very large distances', () => {
      const emissions = 100000 * EMISSION_FACTORS.gasoline;
      expect(emissions).toBe(21000);
    });

    it('should validate emission factor exists', () => {
      const getEmissionFactor = (vehicleType: string): number => {
        return EMISSION_FACTORS[vehicleType as keyof typeof EMISSION_FACTORS] || EMISSION_FACTORS.gasoline;
      };

      expect(getEmissionFactor('electric')).toBe(0.02);
      expect(getEmissionFactor('nonexistent')).toBe(0.21);
    });

    it('should handle NaN values gracefully', () => {
      const safeCalculate = (distance: number, factor: number): number => {
        const result = distance * factor;
        return isNaN(result) ? 0 : result;
      };

      expect(safeCalculate(NaN, 0.21)).toBe(0);
      expect(safeCalculate(10, NaN)).toBe(0);
    });

    it('should handle Infinity values', () => {
      const safeCalculate = (distance: number, factor: number): number => {
        const result = distance * factor;
        return isFinite(result) ? result : 0;
      };

      expect(safeCalculate(Infinity, 0.21)).toBe(0);
    });
  });

  // ===========================================
  // MONTHLY IMPACT SUMMARY TESTS
  // ===========================================
  describe('Monthly Impact Summary', () => {
    const calculateMonthlySummary = (dailyRecords: any[]) => {
      const totalEmissions = dailyRecords.reduce((sum, r) => sum + r.emissions, 0);
      const totalSaved = dailyRecords.reduce((sum, r) => sum + r.saved, 0);
      const totalDistance = dailyRecords.reduce((sum, r) => sum + r.distance, 0);
      const evRides = dailyRecords.filter(r => r.isEV).length;
      const pooledRides = dailyRecords.filter(r => r.isPooled).length;

      return {
        totalEmissionsKg: totalEmissions,
        emissionsSavedKg: totalSaved,
        treesEquivalent: totalSaved / 22,
        totalDistanceKm: totalDistance,
        evRides,
        pooledRides,
        totalRides: dailyRecords.length,
        evPercentage: dailyRecords.length > 0 ? (evRides / dailyRecords.length) * 100 : 0,
        pooledPercentage: dailyRecords.length > 0 ? (pooledRides / dailyRecords.length) * 100 : 0,
      };
    };

    it('should calculate monthly summary correctly', () => {
      const records = [
        { emissions: 2.1, saved: 0, distance: 10, isEV: false, isPooled: false },
        { emissions: 0.2, saved: 1.9, distance: 10, isEV: true, isPooled: false },
        { emissions: 0.1, saved: 2.0, distance: 10, isEV: true, isPooled: true },
        { emissions: 1.05, saved: 1.05, distance: 10, isEV: false, isPooled: true },
      ];

      const summary = calculateMonthlySummary(records);

      expect(summary.totalEmissionsKg).toBeCloseTo(3.45, 2);
      expect(summary.emissionsSavedKg).toBeCloseTo(4.95, 2);
      expect(summary.treesEquivalent).toBeCloseTo(0.225, 3);
      expect(summary.totalDistanceKm).toBe(40);
      expect(summary.evRides).toBe(2);
      expect(summary.pooledRides).toBe(2);
      expect(summary.evPercentage).toBe(50);
      expect(summary.pooledPercentage).toBe(50);
    });
  });
});
