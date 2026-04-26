import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock Prisma
const mockPrisma = {
  greenCredits: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  achievement: {
    create: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  userAchievement: {
    create: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  GreenLevel: { SEEDLING: 'SEEDLING', SPROUT: 'SPROUT', SAPLING: 'SAPLING', TREE: 'TREE', FOREST: 'FOREST' },
  AchievementCategory: {
    EV_RIDES: 'EV_RIDES',
    POOLED_RIDES: 'POOLED_RIDES',
    CARBON_SAVINGS: 'CARBON_SAVINGS',
    CONSISTENCY: 'CONSISTENCY',
    GREEN_LEVEL: 'GREEN_LEVEL',
  },
}));

jest.mock('ioredis', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));

describe('Achievements System Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ===========================================
  // ACHIEVEMENT DEFINITIONS
  // ===========================================
  const ACHIEVEMENTS = {
    // EV Rides Achievements
    FIRST_EV_RIDE: { id: 'first-ev-ride', name: 'Electric Pioneer', description: 'Complete your first EV ride', category: 'EV_RIDES', threshold: 1, credits: 50 },
    EV_RIDES_10: { id: 'ev-rides-10', name: 'EV Enthusiast', description: 'Complete 10 EV rides', category: 'EV_RIDES', threshold: 10, credits: 100 },
    EV_RIDES_50: { id: 'ev-rides-50', name: 'EV Champion', description: 'Complete 50 EV rides', category: 'EV_RIDES', threshold: 50, credits: 250 },
    EV_RIDES_100: { id: 'ev-rides-100', name: 'EV Master', description: 'Complete 100 EV rides', category: 'EV_RIDES', threshold: 100, credits: 500 },

    // Pooled Rides Achievements
    FIRST_POOL: { id: 'first-pool', name: 'Pool Pioneer', description: 'Complete your first pooled ride', category: 'POOLED_RIDES', threshold: 1, credits: 25 },
    POOL_RIDES_10: { id: 'pool-rides-10', name: 'Pool Pro', description: 'Complete 10 pooled rides', category: 'POOLED_RIDES', threshold: 10, credits: 75 },
    POOL_RIDES_50: { id: 'pool-rides-50', name: 'Pool Master', description: 'Complete 50 pooled rides', category: 'POOLED_RIDES', threshold: 50, credits: 200 },

    // Carbon Savings Achievements
    CARBON_1KG: { id: 'carbon-1kg', name: 'Carbon Cutter', description: 'Save 1kg of CO2 emissions', category: 'CARBON_SAVINGS', threshold: 1, credits: 10 },
    CARBON_10KG: { id: 'carbon-10kg', name: 'Climate Hero', description: 'Save 10kg of CO2 emissions', category: 'CARBON_SAVINGS', threshold: 10, credits: 50 },
    CARBON_100KG: { id: 'carbon-100kg', name: 'Planet Protector', description: 'Save 100kg of CO2 emissions', category: 'CARBON_SAVINGS', threshold: 100, credits: 200 },
    CARBON_1000KG: { id: 'carbon-1000kg', name: 'Climate Champion', description: 'Save 1000kg of CO2 emissions', category: 'CARBON_SAVINGS', threshold: 1000, credits: 1000 },

    // Consistency Achievements
    STREAK_7: { id: 'streak-7', name: 'Week Warrior', description: '7 consecutive days with green rides', category: 'CONSISTENCY', threshold: 7, credits: 100 },
    STREAK_30: { id: 'streak-30', name: 'Month Master', description: '30 consecutive days with green rides', category: 'CONSISTENCY', threshold: 30, credits: 300 },

    // Green Level Achievements
    LEVEL_SPROUT: { id: 'level-sprout', name: 'Growing Green', description: 'Reach Sprout level', category: 'GREEN_LEVEL', threshold: 1, credits: 25 },
    LEVEL_SAPLING: { id: 'level-sapling', name: 'Sapling Star', description: 'Reach Sapling level', category: 'GREEN_LEVEL', threshold: 2, credits: 50 },
    LEVEL_TREE: { id: 'level-tree', name: 'Mighty Tree', description: 'Reach Tree level', category: 'GREEN_LEVEL', threshold: 3, credits: 100 },
    LEVEL_FOREST: { id: 'level-forest', name: 'Forest Guardian', description: 'Reach Forest level', category: 'GREEN_LEVEL', threshold: 4, credits: 250 },
  };

  // ===========================================
  // ACHIEVEMENT ELIGIBILITY TESTS
  // ===========================================
  describe('Achievement Eligibility', () => {
    const checkAchievementEligibility = (
      category: string,
      userStats: { evRides: number; pooledRides: number; carbonSavedKg: number; streakDays: number; greenLevel: string }
    ) => {
      const achievements = Object.values(ACHIEVEMENTS).filter(a => a.category === category);
      const eligible: any[] = [];

      for (const achievement of achievements) {
        let isEligible = false;

        switch (category) {
          case 'EV_RIDES':
            isEligible = userStats.evRides >= achievement.threshold;
            break;
          case 'POOLED_RIDES':
            isEligible = userStats.pooledRides >= achievement.threshold;
            break;
          case 'CARBON_SAVINGS':
            isEligible = userStats.carbonSavedKg >= achievement.threshold;
            break;
          case 'CONSISTENCY':
            isEligible = userStats.streakDays >= achievement.threshold;
            break;
          case 'GREEN_LEVEL':
            const levels = ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'];
            const userLevelIndex = levels.indexOf(userStats.greenLevel);
            isEligible = userLevelIndex >= achievement.threshold;
            break;
        }

        if (isEligible) {
          eligible.push(achievement);
        }
      }

      return eligible;
    };

    it('should find eligible EV ride achievements', () => {
      const stats = { evRides: 15, pooledRides: 0, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SEEDLING' };
      const eligible = checkAchievementEligibility('EV_RIDES', stats);

      expect(eligible).toHaveLength(2); // FIRST_EV_RIDE and EV_RIDES_10
      expect(eligible.map(a => a.id)).toContain('first-ev-ride');
      expect(eligible.map(a => a.id)).toContain('ev-rides-10');
    });

    it('should find eligible pooled ride achievements', () => {
      const stats = { evRides: 0, pooledRides: 55, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SEEDLING' };
      const eligible = checkAchievementEligibility('POOLED_RIDES', stats);

      expect(eligible).toHaveLength(3); // All pooled achievements
    });

    it('should find eligible carbon saving achievements', () => {
      const stats = { evRides: 0, pooledRides: 0, carbonSavedKg: 25, streakDays: 0, greenLevel: 'SEEDLING' };
      const eligible = checkAchievementEligibility('CARBON_SAVINGS', stats);

      expect(eligible).toHaveLength(2); // CARBON_1KG and CARBON_10KG
    });

    it('should find eligible streak achievements', () => {
      const stats = { evRides: 0, pooledRides: 0, carbonSavedKg: 0, streakDays: 10, greenLevel: 'SEEDLING' };
      const eligible = checkAchievementEligibility('CONSISTENCY', stats);

      expect(eligible).toHaveLength(1); // STREAK_7
    });

    it('should find eligible green level achievements', () => {
      const stats = { evRides: 0, pooledRides: 0, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SAPLING' };
      const eligible = checkAchievementEligibility('GREEN_LEVEL', stats);

      expect(eligible).toHaveLength(2); // LEVEL_SPROUT and LEVEL_SAPLING
    });

    it('should return empty for no eligible achievements', () => {
      const stats = { evRides: 0, pooledRides: 0, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SEEDLING' };
      const eligible = checkAchievementEligibility('EV_RIDES', stats);

      expect(eligible).toHaveLength(0);
    });
  });

  // ===========================================
  // ACHIEVEMENT UNLOCKING TESTS
  // ===========================================
  describe('Achievement Unlocking', () => {
    interface UnlockedAchievement {
      id: string;
      name: string;
      credits: number;
      unlockedAt: Date;
    }

    const unlockAchievement = async (
      userId: string,
      achievement: any,
      unlockedAchievements: Set<string>
    ): Promise<UnlockedAchievement | null> => {
      // Check if already unlocked
      if (unlockedAchievements.has(achievement.id)) {
        return null;
      }

      // Unlock the achievement
      unlockedAchievements.add(achievement.id);

      return {
        id: achievement.id,
        name: achievement.name,
        credits: achievement.credits,
        unlockedAt: new Date(),
      };
    };

    it('should unlock new achievement', async () => {
      const unlockedAchievements = new Set<string>();
      const result = await unlockAchievement('user-123', ACHIEVEMENTS.FIRST_EV_RIDE, unlockedAchievements);

      expect(result).not.toBeNull();
      expect(result?.id).toBe('first-ev-ride');
      expect(result?.credits).toBe(50);
      expect(unlockedAchievements.has('first-ev-ride')).toBe(true);
    });

    it('should not unlock already unlocked achievement', async () => {
      const unlockedAchievements = new Set<string>(['first-ev-ride']);
      const result = await unlockAchievement('user-123', ACHIEVEMENTS.FIRST_EV_RIDE, unlockedAchievements);

      expect(result).toBeNull();
    });

    it('should include unlock timestamp', async () => {
      const unlockedAchievements = new Set<string>();
      const before = new Date();
      const result = await unlockAchievement('user-123', ACHIEVEMENTS.EV_RIDES_10, unlockedAchievements);
      const after = new Date();

      expect(result?.unlockedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(result?.unlockedAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });
  });

  // ===========================================
  // BATCH ACHIEVEMENT CHECKING TESTS
  // ===========================================
  describe('Batch Achievement Checking', () => {
    const checkAndUnlockAchievements = async (
      userId: string,
      userStats: any,
      unlockedAchievements: Set<string>
    ) => {
      const newlyUnlocked: any[] = [];
      let totalCreditsEarned = 0;

      for (const [key, achievement] of Object.entries(ACHIEVEMENTS)) {
        if (unlockedAchievements.has(achievement.id)) continue;

        let isEligible = false;
        const ach = achievement as any;

        switch (ach.category) {
          case 'EV_RIDES':
            isEligible = userStats.evRides >= ach.threshold;
            break;
          case 'POOLED_RIDES':
            isEligible = userStats.pooledRides >= ach.threshold;
            break;
          case 'CARBON_SAVINGS':
            isEligible = userStats.carbonSavedKg >= ach.threshold;
            break;
          case 'CONSISTENCY':
            isEligible = userStats.streakDays >= ach.threshold;
            break;
          case 'GREEN_LEVEL':
            const levels = ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'];
            isEligible = levels.indexOf(userStats.greenLevel) >= ach.threshold;
            break;
        }

        if (isEligible) {
          unlockedAchievements.add(ach.id);
          newlyUnlocked.push(ach);
          totalCreditsEarned += ach.credits;
        }
      }

      return { newlyUnlocked, totalCreditsEarned };
    };

    it('should unlock multiple achievements at once', async () => {
      const unlockedAchievements = new Set<string>();
      const stats = {
        evRides: 10,
        pooledRides: 10,
        carbonSavedKg: 10,
        streakDays: 0,
        greenLevel: 'SPROUT',
      };

      const result = await checkAndUnlockAchievements('user-123', stats, unlockedAchievements);

      expect(result.newlyUnlocked.length).toBeGreaterThan(5);
      expect(result.totalCreditsEarned).toBeGreaterThan(0);
    });

    it('should not unlock previously unlocked achievements', async () => {
      const unlockedAchievements = new Set<string>(['first-ev-ride', 'first-pool']);
      const stats = {
        evRides: 1,
        pooledRides: 1,
        carbonSavedKg: 1,
        streakDays: 0,
        greenLevel: 'SEEDLING',
      };

      const result = await checkAndUnlockAchievements('user-123', stats, unlockedAchievements);

      expect(result.newlyUnlocked.find(a => a.id === 'first-ev-ride')).toBeUndefined();
      expect(result.newlyUnlocked.find(a => a.id === 'first-pool')).toBeUndefined();
    });

    it('should calculate total credits correctly', async () => {
      const unlockedAchievements = new Set<string>();
      const stats = {
        evRides: 1,
        pooledRides: 1,
        carbonSavedKg: 1,
        streakDays: 0,
        greenLevel: 'SEEDLING',
      };

      const result = await checkAndUnlockAchievements('user-123', stats, unlockedAchievements);

      // FIRST_EV_RIDE (50) + FIRST_POOL (25) + CARBON_1KG (10) = 85
      expect(result.totalCreditsEarned).toBe(85);
    });
  });

  // ===========================================
  // STREAK TRACKING TESTS
  // ===========================================
  describe('Streak Tracking', () => {
    const calculateStreak = (rideHistory: Date[]): number => {
      if (rideHistory.length === 0) return 0;

      // Sort rides by date descending
      const sortedRides = [...rideHistory].sort((a, b) => b.getTime() - a.getTime());

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let streak = 0;
      let currentDate = new Date(today);

      for (let i = 0; i < 365; i++) { // Check up to a year back
        const hasRideOnDay = sortedRides.some(ride => {
          const rideDate = new Date(ride);
          rideDate.setHours(0, 0, 0, 0);
          return rideDate.getTime() === currentDate.getTime();
        });

        if (hasRideOnDay) {
          streak++;
          currentDate.setDate(currentDate.getDate() - 1);
        } else {
          break;
        }
      }

      return streak;
    };

    it('should calculate current streak correctly', () => {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const twoDaysAgo = new Date(today);
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

      const rides = [today, yesterday, twoDaysAgo];
      const streak = calculateStreak(rides);

      expect(streak).toBe(3);
    });

    it('should break streak on missed day', () => {
      const today = new Date();
      const twoDaysAgo = new Date(today);
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

      const rides = [today, twoDaysAgo]; // Missing yesterday
      const streak = calculateStreak(rides);

      expect(streak).toBe(1); // Only today counts
    });

    it('should return 0 for no rides', () => {
      const streak = calculateStreak([]);
      expect(streak).toBe(0);
    });

    it('should return 0 if no ride today', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      const rides = [yesterday];
      const streak = calculateStreak(rides);

      expect(streak).toBe(0);
    });
  });

  // ===========================================
  // ACHIEVEMENT PROGRESS TESTS
  // ===========================================
  describe('Achievement Progress', () => {
    const calculateProgress = (current: number, threshold: number): number => {
      if (threshold === 0) return 100;
      return Math.min(100, Math.round((current / threshold) * 100));
    };

    it('should calculate 50% progress correctly', () => {
      expect(calculateProgress(5, 10)).toBe(50);
    });

    it('should calculate 100% progress at threshold', () => {
      expect(calculateProgress(10, 10)).toBe(100);
    });

    it('should cap progress at 100%', () => {
      expect(calculateProgress(15, 10)).toBe(100);
    });

    it('should handle zero current', () => {
      expect(calculateProgress(0, 10)).toBe(0);
    });

    it('should handle zero threshold', () => {
      expect(calculateProgress(5, 0)).toBe(100);
    });

    it('should round progress percentages', () => {
      expect(calculateProgress(1, 3)).toBe(33);
    });
  });

  // ===========================================
  // NEXT ACHIEVEMENT TESTS
  // ===========================================
  describe('Next Achievement', () => {
    const getNextAchievements = (category: string, currentValue: number, unlockedIds: Set<string>) => {
      const categoryAchievements = Object.values(ACHIEVEMENTS)
        .filter(a => a.category === category && !unlockedIds.has(a.id))
        .sort((a, b) => a.threshold - b.threshold);

      return categoryAchievements.map(a => ({
        ...a,
        progress: Math.min(100, Math.round((currentValue / a.threshold) * 100)),
        remaining: Math.max(0, a.threshold - currentValue),
      }));
    };

    it('should return next EV ride achievements', () => {
      const unlocked = new Set<string>(['first-ev-ride']);
      const next = getNextAchievements('EV_RIDES', 5, unlocked);

      expect(next.length).toBe(3);
      expect(next[0].id).toBe('ev-rides-10');
      expect(next[0].progress).toBe(50);
      expect(next[0].remaining).toBe(5);
    });

    it('should calculate remaining correctly', () => {
      const unlocked = new Set<string>();
      const next = getNextAchievements('CARBON_SAVINGS', 75, unlocked);

      const carbonHundred = next.find(a => a.id === 'carbon-100kg');
      expect(carbonHundred?.remaining).toBe(25);
    });

    it('should return empty for all unlocked', () => {
      const unlocked = new Set(['first-pool', 'pool-rides-10', 'pool-rides-50']);
      const next = getNextAchievements('POOLED_RIDES', 100, unlocked);

      expect(next).toHaveLength(0);
    });
  });

  // ===========================================
  // ACHIEVEMENT CATEGORIES TESTS
  // ===========================================
  describe('Achievement Categories', () => {
    const groupByCategory = (achievements: any[]) => {
      return achievements.reduce((acc, a) => {
        if (!acc[a.category]) {
          acc[a.category] = [];
        }
        acc[a.category].push(a);
        return acc;
      }, {} as Record<string, any[]>);
    };

    it('should group achievements by category', () => {
      const allAchievements = Object.values(ACHIEVEMENTS);
      const grouped = groupByCategory(allAchievements);

      expect(Object.keys(grouped)).toContain('EV_RIDES');
      expect(Object.keys(grouped)).toContain('POOLED_RIDES');
      expect(Object.keys(grouped)).toContain('CARBON_SAVINGS');
      expect(Object.keys(grouped)).toContain('CONSISTENCY');
      expect(Object.keys(grouped)).toContain('GREEN_LEVEL');
    });

    it('should have correct count per category', () => {
      const allAchievements = Object.values(ACHIEVEMENTS);
      const grouped = groupByCategory(allAchievements);

      expect(grouped['EV_RIDES'].length).toBe(4);
      expect(grouped['POOLED_RIDES'].length).toBe(3);
      expect(grouped['CARBON_SAVINGS'].length).toBe(4);
      expect(grouped['CONSISTENCY'].length).toBe(2);
      expect(grouped['GREEN_LEVEL'].length).toBe(4);
    });
  });

  // ===========================================
  // ACHIEVEMENT NOTIFICATION TESTS
  // ===========================================
  describe('Achievement Notifications', () => {
    const createAchievementNotification = (achievement: any, userId: string) => {
      return {
        userId,
        type: 'ACHIEVEMENT_UNLOCKED',
        title: 'Achievement Unlocked!',
        body: `You've earned "${achievement.name}" and ${achievement.credits} green credits!`,
        data: {
          achievementId: achievement.id,
          achievementName: achievement.name,
          credits: achievement.credits,
        },
        createdAt: new Date(),
      };
    };

    it('should create notification with correct format', () => {
      const notification = createAchievementNotification(ACHIEVEMENTS.FIRST_EV_RIDE, 'user-123');

      expect(notification.type).toBe('ACHIEVEMENT_UNLOCKED');
      expect(notification.title).toBe('Achievement Unlocked!');
      expect(notification.body).toContain('Electric Pioneer');
      expect(notification.body).toContain('50');
      expect(notification.data.achievementId).toBe('first-ev-ride');
    });

    it('should include credits in notification', () => {
      const notification = createAchievementNotification(ACHIEVEMENTS.CARBON_1000KG, 'user-123');

      expect(notification.data.credits).toBe(1000);
    });
  });

  // ===========================================
  // USER ACHIEVEMENT SUMMARY TESTS
  // ===========================================
  describe('User Achievement Summary', () => {
    const getAchievementSummary = (unlockedIds: Set<string>) => {
      const allAchievements = Object.values(ACHIEVEMENTS);
      const unlocked = allAchievements.filter(a => unlockedIds.has(a.id));
      const totalCreditsEarned = unlocked.reduce((sum, a) => sum + a.credits, 0);
      const totalPossibleCredits = allAchievements.reduce((sum, a) => sum + a.credits, 0);

      return {
        totalAchievements: allAchievements.length,
        unlockedCount: unlocked.length,
        lockedCount: allAchievements.length - unlocked.length,
        completionPercentage: Math.round((unlocked.length / allAchievements.length) * 100),
        totalCreditsEarned,
        totalPossibleCredits,
      };
    };

    it('should calculate summary correctly', () => {
      const unlocked = new Set(['first-ev-ride', 'first-pool', 'carbon-1kg']);
      const summary = getAchievementSummary(unlocked);

      expect(summary.unlockedCount).toBe(3);
      expect(summary.lockedCount).toBe(Object.keys(ACHIEVEMENTS).length - 3);
      expect(summary.totalCreditsEarned).toBe(85); // 50 + 25 + 10
    });

    it('should calculate completion percentage', () => {
      const unlocked = new Set(['first-ev-ride', 'first-pool']);
      const summary = getAchievementSummary(unlocked);

      const expectedPercentage = Math.round((2 / Object.keys(ACHIEVEMENTS).length) * 100);
      expect(summary.completionPercentage).toBe(expectedPercentage);
    });

    it('should handle no unlocked achievements', () => {
      const unlocked = new Set<string>();
      const summary = getAchievementSummary(unlocked);

      expect(summary.unlockedCount).toBe(0);
      expect(summary.completionPercentage).toBe(0);
      expect(summary.totalCreditsEarned).toBe(0);
    });

    it('should handle all achievements unlocked', () => {
      const unlocked = new Set(Object.values(ACHIEVEMENTS).map(a => a.id));
      const summary = getAchievementSummary(unlocked);

      expect(summary.unlockedCount).toBe(Object.keys(ACHIEVEMENTS).length);
      expect(summary.completionPercentage).toBe(100);
      expect(summary.lockedCount).toBe(0);
    });
  });

  // ===========================================
  // EDGE CASES TESTS
  // ===========================================
  describe('Edge Cases', () => {
    it('should handle achievements at exact threshold', () => {
      const stats = { evRides: 10, pooledRides: 0, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SEEDLING' };
      const isEligible = stats.evRides >= ACHIEVEMENTS.EV_RIDES_10.threshold;

      expect(isEligible).toBe(true);
    });

    it('should handle achievements just below threshold', () => {
      const stats = { evRides: 9, pooledRides: 0, carbonSavedKg: 0, streakDays: 0, greenLevel: 'SEEDLING' };
      const isEligible = stats.evRides >= ACHIEVEMENTS.EV_RIDES_10.threshold;

      expect(isEligible).toBe(false);
    });

    it('should handle very high values', () => {
      const stats = { evRides: 10000, pooledRides: 5000, carbonSavedKg: 50000, streakDays: 365, greenLevel: 'FOREST' };

      const eligibleEV = Object.values(ACHIEVEMENTS).filter(
        a => a.category === 'EV_RIDES' && stats.evRides >= a.threshold
      );

      expect(eligibleEV.length).toBe(4); // All EV achievements
    });

    it('should validate green level index correctly', () => {
      const levels = ['SEEDLING', 'SPROUT', 'SAPLING', 'TREE', 'FOREST'];

      expect(levels.indexOf('SEEDLING')).toBe(0);
      expect(levels.indexOf('FOREST')).toBe(4);
      expect(levels.indexOf('INVALID')).toBe(-1);
    });
  });
});
