/**
 * Eco Score Service Tests
 * Tests for eco-score calculation, achievements, and sustainability insights
 */

import { jest } from '@jest/globals';

// Mock Prisma
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    greenTransaction: {
      count: jest.fn(),
    },
    treePlanting: {
      count: jest.fn(),
    },
    greenCredits: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $connect: jest.fn(),
    $disconnect: jest.fn(),
  })),
  UserType: {
    RIDER: 'RIDER',
    DRIVER: 'DRIVER',
  },
  PeriodType: {
    DAILY: 'DAILY',
    WEEKLY: 'WEEKLY',
    MONTHLY: 'MONTHLY',
    YEARLY: 'YEARLY',
  },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    EARNED_REFERRAL: 'EARNED_REFERRAL',
    EARNED_BONUS: 'EARNED_BONUS',
    REDEEMED: 'REDEEMED',
    EXPIRED: 'EXPIRED',
    ADJUSTED: 'ADJUSTED',
  },
  GreenLevel: {
    SEEDLING: 'SEEDLING',
    SPROUT: 'SPROUT',
    SAPLING: 'SAPLING',
    TREE: 'TREE',
    FOREST: 'FOREST',
  },
}));

// Mock sustainability service
jest.mock('../services/sustainabilityService', () => ({
  sustainabilityService: {
    getCarbonFootprint: jest.fn(),
    getOrCreateGreenCredits: jest.fn(),
    awardGreenCredits: jest.fn(),
  },
}));

import { EcoScoreService, ecoScoreService } from '../services/ecoScoreService';
import { sustainabilityService } from '../services/sustainabilityService';
import { PrismaClient, UserType, PeriodType, GreenTransactionType } from '@prisma/client';

describe('EcoScoreService', () => {
  let service: EcoScoreService;
  let mockPrisma: any;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new EcoScoreService();
    mockPrisma = new PrismaClient();
  });

  describe('calculateEcoScore', () => {
    const mockFootprint = {
      evPercentage: 50,
      pooledPercentage: 30,
      evRides: 25,
      pooledRides: 15,
      totalRides: 50,
      totalEmissionsKg: 100,
      emissionsSavedKg: 50,
      treesEquivalent: 2.5,
      totalDistanceKm: 500,
    };

    const mockCredits = {
      id: 'credits-1',
      userId: 'user-1',
      totalEarned: 500,
      currentBalance: 200,
    };

    beforeEach(() => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue(mockFootprint);
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue(mockCredits);
      mockPrisma.greenTransaction.count.mockResolvedValue(10);
      mockPrisma.treePlanting.count.mockResolvedValue(5);
    });

    it('should calculate eco-score with all components', async () => {
      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result).toBeDefined();
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(result.rating).toBeDefined();
      expect(result.breakdown).toBeDefined();
    });

    it('should calculate EV usage component correctly', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        ...mockFootprint,
        evPercentage: 100, // 100% EV = max 20 points
      });

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.breakdown.evUsage).toBe(20);
    });

    it('should calculate pooling rate component correctly', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        ...mockFootprint,
        pooledPercentage: 100, // 100% pooled = max 20 points
      });

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.breakdown.poolingRate).toBe(20);
    });

    it('should assign correct rating for high scores', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        ...mockFootprint,
        evPercentage: 100,
        pooledPercentage: 100,
        emissionsSavedKg: 200,
      });
      mockPrisma.greenTransaction.count.mockResolvedValue(30);
      mockPrisma.treePlanting.count.mockResolvedValue(10);

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.score).toBeGreaterThanOrEqual(75);
      expect(['Eco Champion', 'Green Leader']).toContain(result.rating);
    });

    it('should assign correct rating for low scores', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        ...mockFootprint,
        evPercentage: 0,
        pooledPercentage: 0,
        emissionsSavedKg: 0,
        totalRides: 0,
      });
      mockPrisma.greenTransaction.count.mockResolvedValue(0);
      mockPrisma.treePlanting.count.mockResolvedValue(0);

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.score).toBeLessThanOrEqual(30);
      expect(['Getting Started', 'Eco Beginner']).toContain(result.rating);
    });

    it('should work for DRIVER user type', async () => {
      const result = await service.calculateEcoScore('driver-1', UserType.DRIVER);

      expect(result).toBeDefined();
      expect(sustainabilityService.getCarbonFootprint).toHaveBeenCalledWith(
        'driver-1',
        UserType.DRIVER,
        PeriodType.MONTHLY
      );
    });
  });

  describe('awardCreditsForAction', () => {
    beforeEach(() => {
      (sustainabilityService.awardGreenCredits as jest.Mock).mockResolvedValue(undefined);
    });

    it('should award credits for first EV ride', async () => {
      const result = await service.awardCreditsForAction(
        'user-1',
        UserType.RIDER,
        'first_ev_ride'
      );

      expect(result).toBe(50);
      expect(sustainabilityService.awardGreenCredits).toHaveBeenCalled();
    });

    it('should award credits for referral EV driver', async () => {
      const result = await service.awardCreditsForAction(
        'user-1',
        UserType.RIDER,
        'referral_ev_driver'
      );

      expect(result).toBe(100);
      expect(sustainabilityService.awardGreenCredits).toHaveBeenCalled();
    });

    it('should award credits for milestone achieved', async () => {
      const result = await service.awardCreditsForAction(
        'user-1',
        UserType.RIDER,
        'milestone_achieved',
        { creditsAwarded: 75, milestone: '100 EV rides' }
      );

      expect(result).toBe(75);
    });

    it('should award credits for streak bonus', async () => {
      const result = await service.awardCreditsForAction(
        'user-1',
        UserType.RIDER,
        'streak_bonus',
        { streakDays: 14 }
      );

      // 14 days * 5 credits = 70
      expect(result).toBe(70);
    });

    it('should use default streak days if not provided', async () => {
      const result = await service.awardCreditsForAction(
        'user-1',
        UserType.RIDER,
        'streak_bonus'
      );

      // Default 7 days * 5 credits = 35
      expect(result).toBe(35);
    });
  });

  describe('checkAndAwardAchievements', () => {
    beforeEach(() => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evRides: 150,
        pooledRides: 60,
        emissionsSavedKg: 150,
      });
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue({
        id: 'credits-1',
        totalEarned: 1500,
      });
      mockPrisma.treePlanting.count.mockResolvedValue(15);
      (sustainabilityService.awardGreenCredits as jest.Mock).mockResolvedValue(undefined);
    });

    it('should award EV master achievement', async () => {
      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result).toContain('EV Master - 100 EV rides');
    });

    it('should award pooling champion achievement', async () => {
      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result).toContain('Pooling Champion - 50 pooled rides');
    });

    it('should award tree planter achievement', async () => {
      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result).toContain('Tree Planter - Planted 10 trees');
    });

    it('should award carbon reducer achievement', async () => {
      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result).toContain('Carbon Reducer - Saved 100kg CO2');
    });

    it('should award green millionaire achievement', async () => {
      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result).toContain('Green Millionaire - Earned 1000 credits');
    });

    it('should not award achievements when conditions are not met', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evRides: 5,
        pooledRides: 2,
        emissionsSavedKg: 10,
      });
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue({
        id: 'credits-1',
        totalEarned: 50,
      });
      mockPrisma.treePlanting.count.mockResolvedValue(0);

      const result = await service.checkAndAwardAchievements('user-1', UserType.RIDER);

      expect(result.length).toBe(0);
    });
  });

  describe('getSustainabilityInsights', () => {
    beforeEach(() => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 60,
        pooledPercentage: 40,
        evRides: 30,
        pooledRides: 20,
        totalRides: 50,
        totalEmissionsKg: 50,
        emissionsSavedKg: 100,
        treesEquivalent: 5,
        totalDistanceKm: 500,
      });
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue({
        id: 'credits-1',
        totalEarned: 500,
      });
      mockPrisma.greenTransaction.count.mockResolvedValue(10);
      mockPrisma.treePlanting.count.mockResolvedValue(3);
    });

    it('should return insights based on EV usage', async () => {
      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.insights).toBeDefined();
      expect(result.insights.some(i => i.includes('EV'))).toBe(true);
    });

    it('should return insights based on pooling rate', async () => {
      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.insights.some(i => i.includes('pooled'))).toBe(true);
    });

    it('should return insights about emissions saved', async () => {
      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.insights.some(i => i.includes('saved'))).toBe(true);
    });

    it('should provide recommendations for low EV usage', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 20,
        pooledPercentage: 10,
        totalRides: 50,
      });

      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.recommendations.some(r => r.includes('EV'))).toBe(true);
    });

    it('should provide recommendations for low pooling rate', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 60,
        pooledPercentage: 10,
        totalRides: 50,
      });

      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.recommendations.some(r => r.includes('Pool'))).toBe(true);
    });

    it('should return predictions', async () => {
      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.predictions).toBeDefined();
      expect(result.predictions.monthlyEmissionsTrend).toBeDefined();
      expect(result.predictions.projectedYearlyEmissions).toBeGreaterThanOrEqual(0);
      expect(result.predictions.potentialSavings).toBeGreaterThanOrEqual(0);
    });

    it('should indicate improving trend for high EV/pooling usage', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 60,
        pooledPercentage: 40,
        totalDistanceKm: 500,
        totalEmissionsKg: 50,
      });

      const result = await service.getSustainabilityInsights('user-1', UserType.RIDER);

      expect(result.predictions.monthlyEmissionsTrend).toBe('improving');
    });
  });

  describe('Rating Thresholds', () => {
    it('should assign Eco Champion for score >= 90', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 100,
        pooledPercentage: 100,
        totalRides: 100,
        totalEmissionsKg: 10,
        emissionsSavedKg: 500,
      });
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue({
        id: 'credits-1',
      });
      mockPrisma.greenTransaction.count.mockResolvedValue(50);
      mockPrisma.treePlanting.count.mockResolvedValue(20);

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.rating).toBe('Eco Champion');
    });

    it('should cap individual components at 20 points', async () => {
      (sustainabilityService.getCarbonFootprint as jest.Mock).mockResolvedValue({
        evPercentage: 200, // Impossible but tests capping
        pooledPercentage: 200,
        totalRides: 100,
        totalEmissionsKg: 0,
        emissionsSavedKg: 1000,
      });
      (sustainabilityService.getOrCreateGreenCredits as jest.Mock).mockResolvedValue({
        id: 'credits-1',
      });
      mockPrisma.greenTransaction.count.mockResolvedValue(100);
      mockPrisma.treePlanting.count.mockResolvedValue(50);

      const result = await service.calculateEcoScore('user-1', UserType.RIDER);

      expect(result.breakdown.evUsage).toBeLessThanOrEqual(20);
      expect(result.breakdown.poolingRate).toBeLessThanOrEqual(20);
      expect(result.breakdown.consistency).toBeLessThanOrEqual(20);
      expect(result.breakdown.carbonReduction).toBeLessThanOrEqual(20);
      expect(result.breakdown.greenActions).toBeLessThanOrEqual(20);
    });
  });
});

describe('ecoScoreService instance', () => {
  it('should be a singleton instance', () => {
    expect(ecoScoreService).toBeDefined();
    expect(ecoScoreService).toBeInstanceOf(EcoScoreService);
  });
});
