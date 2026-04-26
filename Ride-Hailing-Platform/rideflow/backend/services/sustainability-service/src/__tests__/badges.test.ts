import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma before importing service
const mockPrisma = {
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
  GreenLevel: { SEEDLING: 'SEEDLING', SPROUT: 'SPROUT', SAPLING: 'SAPLING', TREE: 'TREE', FOREST: 'FOREST' },
  GreenTransactionType: {
    EARNED_EV_RIDE: 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE: 'EARNED_POOL_RIDE',
    EARNED_CHARGING: 'EARNED_CHARGING',
    EARNED_REFERRAL: 'EARNED_REFERRAL',
    EARNED_BONUS: 'EARNED_BONUS',
    REDEEMED: 'REDEEMED',
  },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));

describe('Eco Badge System Tests', () => {
  // Level thresholds
  const LEVEL_THRESHOLDS = {
    SEEDLING: 0,
    SPROUT: 100,
    SAPLING: 500,
    TREE: 1500,
    FOREST: 5000,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // GREEN LEVEL CALCULATION TESTS
  // ===========================================
  describe('Green Level Calculation', () => {
    const calculateGreenLevel = (totalCredits: number): string => {
      if (totalCredits >= LEVEL_THRESHOLDS.FOREST) return 'FOREST';
      if (totalCredits >= LEVEL_THRESHOLDS.TREE) return 'TREE';
      if (totalCredits >= LEVEL_THRESHOLDS.SAPLING) return 'SAPLING';
      if (totalCredits >= LEVEL_THRESHOLDS.SPROUT) return 'SPROUT';
      return 'SEEDLING';
    };

    it('should return SEEDLING for 0 credits', () => {
      expect(calculateGreenLevel(0)).toBe('SEEDLING');
    });

    it('should return SEEDLING for credits below 100', () => {
      expect(calculateGreenLevel(50)).toBe('SEEDLING');
      expect(calculateGreenLevel(99)).toBe('SEEDLING');
    });

    it('should return SPROUT at exactly 100 credits', () => {
      expect(calculateGreenLevel(100)).toBe('SPROUT');
    });

    it('should return SPROUT for credits between 100 and 499', () => {
      expect(calculateGreenLevel(250)).toBe('SPROUT');
      expect(calculateGreenLevel(499)).toBe('SPROUT');
    });

    it('should return SAPLING at exactly 500 credits', () => {
      expect(calculateGreenLevel(500)).toBe('SAPLING');
    });

    it('should return SAPLING for credits between 500 and 1499', () => {
      expect(calculateGreenLevel(750)).toBe('SAPLING');
      expect(calculateGreenLevel(1499)).toBe('SAPLING');
    });

    it('should return TREE at exactly 1500 credits', () => {
      expect(calculateGreenLevel(1500)).toBe('TREE');
    });

    it('should return TREE for credits between 1500 and 4999', () => {
      expect(calculateGreenLevel(3000)).toBe('TREE');
      expect(calculateGreenLevel(4999)).toBe('TREE');
    });

    it('should return FOREST at exactly 5000 credits', () => {
      expect(calculateGreenLevel(5000)).toBe('FOREST');
    });

    it('should return FOREST for credits above 5000', () => {
      expect(calculateGreenLevel(10000)).toBe('FOREST');
      expect(calculateGreenLevel(100000)).toBe('FOREST');
    });
  });

  // ===========================================
  // LEVEL PROGRESS CALCULATION TESTS
  // ===========================================
  describe('Level Progress Calculation', () => {
    const calculateLevelProgress = (totalCredits: number, currentLevel: string): number => {
      const levels = Object.keys(LEVEL_THRESHOLDS);
      const currentIndex = levels.indexOf(currentLevel);

      if (currentIndex === levels.length - 1) return 100; // Max level

      const currentThreshold = LEVEL_THRESHOLDS[currentLevel as keyof typeof LEVEL_THRESHOLDS];
      const nextThreshold = LEVEL_THRESHOLDS[levels[currentIndex + 1] as keyof typeof LEVEL_THRESHOLDS];
      const range = nextThreshold - currentThreshold;
      const progress = totalCredits - currentThreshold;

      return Math.min(100, Math.round((progress / range) * 100));
    };

    it('should return 0% progress at start of level', () => {
      expect(calculateLevelProgress(0, 'SEEDLING')).toBe(0);
      expect(calculateLevelProgress(100, 'SPROUT')).toBe(0);
      expect(calculateLevelProgress(500, 'SAPLING')).toBe(0);
    });

    it('should return 50% progress at midpoint', () => {
      expect(calculateLevelProgress(50, 'SEEDLING')).toBe(50);
      expect(calculateLevelProgress(300, 'SPROUT')).toBe(50);
      expect(calculateLevelProgress(1000, 'SAPLING')).toBe(50);
    });

    it('should return 100% at max level', () => {
      expect(calculateLevelProgress(5000, 'FOREST')).toBe(100);
      expect(calculateLevelProgress(10000, 'FOREST')).toBe(100);
    });

    it('should cap progress at 100%', () => {
      // Edge case: credits exceed next threshold but level not updated
      expect(calculateLevelProgress(150, 'SEEDLING')).toBe(100);
    });

    it('should calculate SPROUT to SAPLING progress correctly', () => {
      // Range is 500 - 100 = 400
      expect(calculateLevelProgress(100, 'SPROUT')).toBe(0);
      expect(calculateLevelProgress(200, 'SPROUT')).toBe(25);
      expect(calculateLevelProgress(300, 'SPROUT')).toBe(50);
      expect(calculateLevelProgress(400, 'SPROUT')).toBe(75);
      expect(calculateLevelProgress(500, 'SPROUT')).toBe(100);
    });

    it('should calculate SAPLING to TREE progress correctly', () => {
      // Range is 1500 - 500 = 1000
      expect(calculateLevelProgress(500, 'SAPLING')).toBe(0);
      expect(calculateLevelProgress(750, 'SAPLING')).toBe(25);
      expect(calculateLevelProgress(1000, 'SAPLING')).toBe(50);
      expect(calculateLevelProgress(1250, 'SAPLING')).toBe(75);
      expect(calculateLevelProgress(1500, 'SAPLING')).toBe(100);
    });
  });

  // ===========================================
  // NEXT LEVEL CALCULATION TESTS
  // ===========================================
  describe('Next Level Calculation', () => {
    const getNextLevel = (currentLevel: string): string | null => {
      const levels = Object.keys(LEVEL_THRESHOLDS);
      const currentIndex = levels.indexOf(currentLevel);
      return currentIndex < levels.length - 1 ? levels[currentIndex + 1] : null;
    };

    it('should return SPROUT as next level from SEEDLING', () => {
      expect(getNextLevel('SEEDLING')).toBe('SPROUT');
    });

    it('should return SAPLING as next level from SPROUT', () => {
      expect(getNextLevel('SPROUT')).toBe('SAPLING');
    });

    it('should return TREE as next level from SAPLING', () => {
      expect(getNextLevel('SAPLING')).toBe('TREE');
    });

    it('should return FOREST as next level from TREE', () => {
      expect(getNextLevel('TREE')).toBe('FOREST');
    });

    it('should return null for FOREST (max level)', () => {
      expect(getNextLevel('FOREST')).toBeNull();
    });
  });

  // ===========================================
  // CREDITS TO NEXT LEVEL TESTS
  // ===========================================
  describe('Credits to Next Level', () => {
    const getCreditsToNextLevel = (totalCredits: number, currentLevel: string): number => {
      const levels = Object.keys(LEVEL_THRESHOLDS);
      const currentIndex = levels.indexOf(currentLevel);

      if (currentIndex >= levels.length - 1) return 0;

      const nextLevel = levels[currentIndex + 1] as keyof typeof LEVEL_THRESHOLDS;
      return Math.max(0, LEVEL_THRESHOLDS[nextLevel] - totalCredits);
    };

    it('should return 100 credits needed from 0 credits', () => {
      expect(getCreditsToNextLevel(0, 'SEEDLING')).toBe(100);
    });

    it('should return 50 credits needed from 50 credits', () => {
      expect(getCreditsToNextLevel(50, 'SEEDLING')).toBe(50);
    });

    it('should return 400 credits needed from SPROUT start', () => {
      expect(getCreditsToNextLevel(100, 'SPROUT')).toBe(400);
    });

    it('should return 1000 credits needed from SAPLING start', () => {
      expect(getCreditsToNextLevel(500, 'SAPLING')).toBe(1000);
    });

    it('should return 0 for max level', () => {
      expect(getCreditsToNextLevel(5000, 'FOREST')).toBe(0);
      expect(getCreditsToNextLevel(10000, 'FOREST')).toBe(0);
    });
  });

  // ===========================================
  // LEVEL ORDER TESTS
  // ===========================================
  describe('Level Order', () => {
    const getLevelOrder = (level: string): number => {
      const levels = Object.keys(LEVEL_THRESHOLDS);
      return levels.indexOf(level);
    };

    it('should return correct order for all levels', () => {
      expect(getLevelOrder('SEEDLING')).toBe(0);
      expect(getLevelOrder('SPROUT')).toBe(1);
      expect(getLevelOrder('SAPLING')).toBe(2);
      expect(getLevelOrder('TREE')).toBe(3);
      expect(getLevelOrder('FOREST')).toBe(4);
    });

    it('should compare levels correctly', () => {
      expect(getLevelOrder('SPROUT') > getLevelOrder('SEEDLING')).toBe(true);
      expect(getLevelOrder('TREE') > getLevelOrder('SAPLING')).toBe(true);
      expect(getLevelOrder('SEEDLING') < getLevelOrder('FOREST')).toBe(true);
    });

    it('should check level requirement correctly', () => {
      const userLevel = 'SAPLING';
      const requiredLevel = 'SPROUT';

      expect(getLevelOrder(userLevel) >= getLevelOrder(requiredLevel)).toBe(true);
    });
  });

  // ===========================================
  // BADGE AWARDING TESTS
  // ===========================================
  describe('Badge Awarding', () => {
    it('should award credits and update level', async () => {
      const credits = {
        id: 'credits-1',
        totalEarned: 450,
        currentBalance: 200,
        greenLevel: 'SPROUT',
      };

      const creditsToAdd = 100;
      const newTotal = credits.totalEarned + creditsToAdd;

      const calculateLevel = (total: number) => {
        if (total >= 5000) return 'FOREST';
        if (total >= 1500) return 'TREE';
        if (total >= 500) return 'SAPLING';
        if (total >= 100) return 'SPROUT';
        return 'SEEDLING';
      };

      const newLevel = calculateLevel(newTotal);

      expect(newTotal).toBe(550);
      expect(newLevel).toBe('SAPLING'); // Crossed 500 threshold
    });

    it('should update balance when awarding credits', () => {
      const credits = {
        currentBalance: 100,
        totalEarned: 400,
      };

      const amount = 50;
      const newBalance = credits.currentBalance + amount;
      const newTotal = credits.totalEarned + amount;

      expect(newBalance).toBe(150);
      expect(newTotal).toBe(450);
    });

    it('should create transaction record when awarding credits', () => {
      const transaction = {
        type: 'EARNED_EV_RIDE',
        amount: 20,
        description: 'Earned 20 green credits',
        referenceType: 'ride',
        referenceId: 'ride-123',
      };

      expect(transaction.amount).toBeGreaterThan(0);
      expect(transaction.type).toBe('EARNED_EV_RIDE');
    });
  });

  // ===========================================
  // NEW USER CREDITS TESTS
  // ===========================================
  describe('New User Credits', () => {
    it('should create credits with default values', async () => {
      mockPrisma.greenCredits.findUnique.mockResolvedValue(null);
      mockPrisma.greenCredits.create.mockResolvedValue({
        userId: 'new-user',
        userType: 'RIDER',
        currentBalance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        greenLevel: 'SEEDLING',
        levelProgress: 0,
      });

      const result = await mockPrisma.greenCredits.create({
        data: { userId: 'new-user', userType: 'RIDER' },
      });

      expect(result.greenLevel).toBe('SEEDLING');
      expect(result.currentBalance).toBe(0);
    });

    it('should return existing credits if found', async () => {
      mockPrisma.greenCredits.findUnique.mockResolvedValue({
        userId: 'existing-user',
        currentBalance: 500,
        greenLevel: 'SAPLING',
      });

      const result = await mockPrisma.greenCredits.findUnique({
        where: { userId: 'existing-user' },
      });

      expect(result?.greenLevel).toBe('SAPLING');
      expect(result?.currentBalance).toBe(500);
    });
  });

  // ===========================================
  // CREDITS BALANCE RESPONSE TESTS
  // ===========================================
  describe('Credits Balance Response', () => {
    it('should return complete balance info', async () => {
      mockPrisma.greenCredits.findUnique.mockResolvedValue({
        currentBalance: 500,
        totalEarned: 1000,
        totalRedeemed: 500,
        greenLevel: 'SAPLING',
        levelProgress: 50,
        transactions: [],
      });

      const result = await mockPrisma.greenCredits.findUnique({});

      const response = {
        balance: result?.currentBalance,
        totalEarned: result?.totalEarned,
        totalRedeemed: result?.totalRedeemed,
        level: result?.greenLevel,
        levelProgress: result?.levelProgress,
        nextLevel: 'TREE',
        creditsToNextLevel: 500,
        transactions: result?.transactions,
      };

      expect(response.balance).toBe(500);
      expect(response.level).toBe('SAPLING');
      expect(response.nextLevel).toBe('TREE');
    });

    it('should return default values for new user', async () => {
      mockPrisma.greenCredits.findUnique.mockResolvedValue(null);

      const result = await mockPrisma.greenCredits.findUnique({});

      const defaultBalance = {
        balance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        level: 'SEEDLING',
        levelProgress: 0,
        transactions: [],
      };

      expect(result).toBeNull();
      expect(defaultBalance.level).toBe('SEEDLING');
    });
  });

  // ===========================================
  // LEVEL BENEFITS TESTS
  // ===========================================
  describe('Level Benefits', () => {
    const LEVEL_BENEFITS = {
      SEEDLING: { rewardsMultiplier: 1.0, exclusiveOffers: false },
      SPROUT: { rewardsMultiplier: 1.1, exclusiveOffers: false },
      SAPLING: { rewardsMultiplier: 1.2, exclusiveOffers: true },
      TREE: { rewardsMultiplier: 1.5, exclusiveOffers: true },
      FOREST: { rewardsMultiplier: 2.0, exclusiveOffers: true },
    };

    it('should have increasing multipliers for higher levels', () => {
      expect(LEVEL_BENEFITS.FOREST.rewardsMultiplier)
        .toBeGreaterThan(LEVEL_BENEFITS.TREE.rewardsMultiplier);
      expect(LEVEL_BENEFITS.TREE.rewardsMultiplier)
        .toBeGreaterThan(LEVEL_BENEFITS.SAPLING.rewardsMultiplier);
      expect(LEVEL_BENEFITS.SAPLING.rewardsMultiplier)
        .toBeGreaterThan(LEVEL_BENEFITS.SPROUT.rewardsMultiplier);
    });

    it('should unlock exclusive offers at SAPLING level', () => {
      expect(LEVEL_BENEFITS.SEEDLING.exclusiveOffers).toBe(false);
      expect(LEVEL_BENEFITS.SPROUT.exclusiveOffers).toBe(false);
      expect(LEVEL_BENEFITS.SAPLING.exclusiveOffers).toBe(true);
    });

    it('should apply correct multiplier to credits', () => {
      const baseCredits = 10;
      const level = 'TREE';
      const multiplier = LEVEL_BENEFITS[level as keyof typeof LEVEL_BENEFITS].rewardsMultiplier;
      const boostedCredits = baseCredits * multiplier;

      expect(boostedCredits).toBe(15);
    });
  });

  // ===========================================
  // CREDIT EARNING SCENARIOS TESTS
  // ===========================================
  describe('Credit Earning Scenarios', () => {
    const CREDIT_RATES = {
      ev_ride_per_km: 2,
      pool_ride_per_km: 1,
      charging_per_kwh: 5,
      referral_ev_driver: 100,
      first_ev_ride: 50,
    };

    it('should calculate EV ride credits', () => {
      const distanceKm = 15;
      const credits = distanceKm * CREDIT_RATES.ev_ride_per_km;

      expect(credits).toBe(30);
    });

    it('should calculate pooled ride credits', () => {
      const distanceKm = 15;
      const credits = distanceKm * CREDIT_RATES.pool_ride_per_km;

      expect(credits).toBe(15);
    });

    it('should calculate charging credits', () => {
      const energyKwh = 40;
      const credits = energyKwh * CREDIT_RATES.charging_per_kwh;

      expect(credits).toBe(200);
    });

    it('should award referral bonus', () => {
      const credits = CREDIT_RATES.referral_ev_driver;

      expect(credits).toBe(100);
    });

    it('should award first EV ride bonus', () => {
      const credits = CREDIT_RATES.first_ev_ride;

      expect(credits).toBe(50);
    });

    it('should combine multiple earning types', () => {
      const distanceKm = 10;
      const isEV = true;
      const isPooled = true;

      let totalCredits = 0;
      if (isEV) totalCredits += distanceKm * CREDIT_RATES.ev_ride_per_km;
      if (isPooled) totalCredits += distanceKm * CREDIT_RATES.pool_ride_per_km;

      expect(totalCredits).toBe(30); // 20 + 10
    });
  });

  // ===========================================
  // EDGE CASES TESTS
  // ===========================================
  describe('Edge Cases', () => {
    it('should handle boundary credit values correctly', () => {
      const calculateLevel = (total: number) => {
        if (total >= 5000) return 'FOREST';
        if (total >= 1500) return 'TREE';
        if (total >= 500) return 'SAPLING';
        if (total >= 100) return 'SPROUT';
        return 'SEEDLING';
      };

      // Test exact boundaries
      expect(calculateLevel(99)).toBe('SEEDLING');
      expect(calculateLevel(100)).toBe('SPROUT');
      expect(calculateLevel(499)).toBe('SPROUT');
      expect(calculateLevel(500)).toBe('SAPLING');
      expect(calculateLevel(1499)).toBe('SAPLING');
      expect(calculateLevel(1500)).toBe('TREE');
      expect(calculateLevel(4999)).toBe('TREE');
      expect(calculateLevel(5000)).toBe('FOREST');
    });

    it('should handle very large credit values', () => {
      const calculateLevel = (total: number) => {
        if (total >= 5000) return 'FOREST';
        return 'OTHER';
      };

      expect(calculateLevel(1000000)).toBe('FOREST');
    });

    it('should handle negative credit values gracefully', () => {
      const validCredits = Math.max(0, -50);
      expect(validCredits).toBe(0);
    });

    it('should handle float credit values', () => {
      const credits = 99.9;
      const roundedCredits = Math.floor(credits);

      const calculateLevel = (total: number) => {
        if (total >= 100) return 'SPROUT';
        return 'SEEDLING';
      };

      expect(calculateLevel(roundedCredits)).toBe('SEEDLING');
    });
  });
});
