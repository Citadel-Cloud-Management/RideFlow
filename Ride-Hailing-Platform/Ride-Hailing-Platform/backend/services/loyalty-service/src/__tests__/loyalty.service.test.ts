import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the loyalty tier configuration
enum LoyaltyTier {
  BRONZE = 'bronze',
  SILVER = 'silver',
  GOLD = 'gold',
  PLATINUM = 'platinum',
}

describe('Loyalty Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Tier Configuration', () => {
    const TIERS = {
      [LoyaltyTier.BRONZE]: {
        tier: LoyaltyTier.BRONZE,
        name: 'Bronze',
        minPoints: 0,
        maxPoints: 4999,
        benefits: {
          pointsMultiplier: 1.0,
          rideDiscountPercent: 0,
          freeRidesPerMonth: 0,
          priorityMatching: false,
          dedicatedSupport: false,
          surgeProtection: false,
          freeCancellations: 0,
          partnerDiscounts: false,
        },
      },
      [LoyaltyTier.SILVER]: {
        tier: LoyaltyTier.SILVER,
        name: 'Silver',
        minPoints: 5000,
        maxPoints: 14999,
        benefits: {
          pointsMultiplier: 1.25,
          rideDiscountPercent: 5,
          freeRidesPerMonth: 1,
          priorityMatching: false,
          dedicatedSupport: false,
          surgeProtection: false,
          freeCancellations: 1,
          partnerDiscounts: true,
        },
      },
      [LoyaltyTier.GOLD]: {
        tier: LoyaltyTier.GOLD,
        name: 'Gold',
        minPoints: 15000,
        maxPoints: 49999,
        benefits: {
          pointsMultiplier: 1.5,
          rideDiscountPercent: 10,
          freeRidesPerMonth: 2,
          priorityMatching: true,
          dedicatedSupport: false,
          surgeProtection: true,
          freeCancellations: 3,
          partnerDiscounts: true,
        },
      },
      [LoyaltyTier.PLATINUM]: {
        tier: LoyaltyTier.PLATINUM,
        name: 'Platinum',
        minPoints: 50000,
        maxPoints: null,
        benefits: {
          pointsMultiplier: 2.0,
          rideDiscountPercent: 15,
          freeRidesPerMonth: 4,
          priorityMatching: true,
          dedicatedSupport: true,
          surgeProtection: true,
          freeCancellations: 5,
          partnerDiscounts: true,
        },
      },
    };

    it('should have correct tier thresholds', () => {
      expect(TIERS[LoyaltyTier.BRONZE].minPoints).toBe(0);
      expect(TIERS[LoyaltyTier.SILVER].minPoints).toBe(5000);
      expect(TIERS[LoyaltyTier.GOLD].minPoints).toBe(15000);
      expect(TIERS[LoyaltyTier.PLATINUM].minPoints).toBe(50000);
    });

    it('should have increasing benefits with tier', () => {
      expect(TIERS[LoyaltyTier.BRONZE].benefits.pointsMultiplier).toBe(1.0);
      expect(TIERS[LoyaltyTier.SILVER].benefits.pointsMultiplier).toBe(1.25);
      expect(TIERS[LoyaltyTier.GOLD].benefits.pointsMultiplier).toBe(1.5);
      expect(TIERS[LoyaltyTier.PLATINUM].benefits.pointsMultiplier).toBe(2.0);
    });

    it('should have correct discount percentages', () => {
      expect(TIERS[LoyaltyTier.BRONZE].benefits.rideDiscountPercent).toBe(0);
      expect(TIERS[LoyaltyTier.SILVER].benefits.rideDiscountPercent).toBe(5);
      expect(TIERS[LoyaltyTier.GOLD].benefits.rideDiscountPercent).toBe(10);
      expect(TIERS[LoyaltyTier.PLATINUM].benefits.rideDiscountPercent).toBe(15);
    });

    it('should have premium features for higher tiers', () => {
      expect(TIERS[LoyaltyTier.BRONZE].benefits.priorityMatching).toBe(false);
      expect(TIERS[LoyaltyTier.GOLD].benefits.priorityMatching).toBe(true);
      expect(TIERS[LoyaltyTier.PLATINUM].benefits.dedicatedSupport).toBe(true);
    });
  });

  describe('Tier Determination', () => {
    const getTierByPoints = (points: number): LoyaltyTier => {
      if (points >= 50000) return LoyaltyTier.PLATINUM;
      if (points >= 15000) return LoyaltyTier.GOLD;
      if (points >= 5000) return LoyaltyTier.SILVER;
      return LoyaltyTier.BRONZE;
    };

    it('should determine Bronze tier correctly', () => {
      expect(getTierByPoints(0)).toBe(LoyaltyTier.BRONZE);
      expect(getTierByPoints(2500)).toBe(LoyaltyTier.BRONZE);
      expect(getTierByPoints(4999)).toBe(LoyaltyTier.BRONZE);
    });

    it('should determine Silver tier correctly', () => {
      expect(getTierByPoints(5000)).toBe(LoyaltyTier.SILVER);
      expect(getTierByPoints(10000)).toBe(LoyaltyTier.SILVER);
      expect(getTierByPoints(14999)).toBe(LoyaltyTier.SILVER);
    });

    it('should determine Gold tier correctly', () => {
      expect(getTierByPoints(15000)).toBe(LoyaltyTier.GOLD);
      expect(getTierByPoints(30000)).toBe(LoyaltyTier.GOLD);
      expect(getTierByPoints(49999)).toBe(LoyaltyTier.GOLD);
    });

    it('should determine Platinum tier correctly', () => {
      expect(getTierByPoints(50000)).toBe(LoyaltyTier.PLATINUM);
      expect(getTierByPoints(100000)).toBe(LoyaltyTier.PLATINUM);
      expect(getTierByPoints(1000000)).toBe(LoyaltyTier.PLATINUM);
    });
  });

  describe('Tier Progress Calculation', () => {
    const TIER_THRESHOLDS = {
      [LoyaltyTier.BRONZE]: { min: 0, max: 5000 },
      [LoyaltyTier.SILVER]: { min: 5000, max: 15000 },
      [LoyaltyTier.GOLD]: { min: 15000, max: 50000 },
      [LoyaltyTier.PLATINUM]: { min: 50000, max: null },
    };

    const getNextTier = (currentTier: LoyaltyTier): LoyaltyTier | null => {
      switch (currentTier) {
        case LoyaltyTier.BRONZE:
          return LoyaltyTier.SILVER;
        case LoyaltyTier.SILVER:
          return LoyaltyTier.GOLD;
        case LoyaltyTier.GOLD:
          return LoyaltyTier.PLATINUM;
        case LoyaltyTier.PLATINUM:
          return null;
      }
    };

    const getPointsToNextTier = (currentPoints: number, currentTier: LoyaltyTier): number | null => {
      const nextTier = getNextTier(currentTier);
      if (!nextTier) return null;
      return Math.max(0, TIER_THRESHOLDS[nextTier].min - currentPoints);
    };

    const getTierProgress = (currentPoints: number, currentTier: LoyaltyTier): number => {
      const tierConfig = TIER_THRESHOLDS[currentTier];
      const nextTier = getNextTier(currentTier);

      if (!nextTier) return 100;

      const nextTierMin = TIER_THRESHOLDS[nextTier].min;
      const tierRange = nextTierMin - tierConfig.min;
      const pointsInTier = currentPoints - tierConfig.min;

      return Math.min(100, Math.max(0, (pointsInTier / tierRange) * 100));
    };

    it('should calculate next tier correctly', () => {
      expect(getNextTier(LoyaltyTier.BRONZE)).toBe(LoyaltyTier.SILVER);
      expect(getNextTier(LoyaltyTier.SILVER)).toBe(LoyaltyTier.GOLD);
      expect(getNextTier(LoyaltyTier.GOLD)).toBe(LoyaltyTier.PLATINUM);
      expect(getNextTier(LoyaltyTier.PLATINUM)).toBeNull();
    });

    it('should calculate points to next tier', () => {
      expect(getPointsToNextTier(0, LoyaltyTier.BRONZE)).toBe(5000);
      expect(getPointsToNextTier(2500, LoyaltyTier.BRONZE)).toBe(2500);
      expect(getPointsToNextTier(5000, LoyaltyTier.SILVER)).toBe(10000);
      expect(getPointsToNextTier(50000, LoyaltyTier.PLATINUM)).toBeNull();
    });

    it('should calculate tier progress percentage', () => {
      expect(getTierProgress(0, LoyaltyTier.BRONZE)).toBe(0);
      expect(getTierProgress(2500, LoyaltyTier.BRONZE)).toBe(50);
      expect(getTierProgress(5000, LoyaltyTier.BRONZE)).toBe(100);
      expect(getTierProgress(50000, LoyaltyTier.PLATINUM)).toBe(100);
    });
  });

  describe('Points Calculation', () => {
    const POINTS_PER_DOLLAR = 10;
    const SIGNUP_BONUS = 500;

    const calculateBasePoints = (fareAmount: number): number => {
      return Math.round(fareAmount * POINTS_PER_DOLLAR);
    };

    const applyTierMultiplier = (points: number, multiplier: number): number => {
      return Math.round(points * multiplier);
    };

    const calculateStreakBonus = (streak: number, multiplierPerDay: number = 0.02, maxBonus: number = 0.5): number => {
      const bonus = streak * multiplierPerDay;
      return Math.min(bonus, maxBonus);
    };

    it('should calculate base points correctly', () => {
      expect(calculateBasePoints(10)).toBe(100);
      expect(calculateBasePoints(25.50)).toBe(255);
      expect(calculateBasePoints(100)).toBe(1000);
    });

    it('should apply tier multiplier correctly', () => {
      const basePoints = 100;
      expect(applyTierMultiplier(basePoints, 1.0)).toBe(100); // Bronze
      expect(applyTierMultiplier(basePoints, 1.25)).toBe(125); // Silver
      expect(applyTierMultiplier(basePoints, 1.5)).toBe(150); // Gold
      expect(applyTierMultiplier(basePoints, 2.0)).toBe(200); // Platinum
    });

    it('should calculate streak bonus correctly', () => {
      expect(calculateStreakBonus(0)).toBe(0);
      expect(calculateStreakBonus(5)).toBe(0.1); // 5 days = 10%
      expect(calculateStreakBonus(10)).toBe(0.2); // 10 days = 20%
      expect(calculateStreakBonus(50)).toBe(0.5); // Capped at 50%
    });

    it('should provide signup bonus', () => {
      expect(SIGNUP_BONUS).toBe(500);
    });
  });

  describe('Referral System', () => {
    const REFERRER_BONUS = 500;
    const REFERRED_BONUS = 250;

    const generateReferralCode = (userId: string): string => {
      const random = Math.random().toString(36).substring(2, 6).toUpperCase();
      return `RIDE${random}`;
    };

    const isValidReferralCode = (code: string): boolean => {
      return /^RIDE[A-Z0-9]{4}$/.test(code);
    };

    it('should generate valid referral codes', () => {
      const code = generateReferralCode('user123');
      expect(code.startsWith('RIDE')).toBe(true);
      expect(code.length).toBe(8);
    });

    it('should validate referral codes', () => {
      expect(isValidReferralCode('RIDEABCD')).toBe(true);
      expect(isValidReferralCode('RIDE1234')).toBe(true);
      expect(isValidReferralCode('RIDE')).toBe(false);
      expect(isValidReferralCode('INVALIDCODE')).toBe(false);
      expect(isValidReferralCode('')).toBe(false);
    });

    it('should have correct referral bonuses', () => {
      expect(REFERRER_BONUS).toBe(500);
      expect(REFERRED_BONUS).toBe(250);
      expect(REFERRER_BONUS).toBeGreaterThan(REFERRED_BONUS);
    });
  });

  describe('Reward Redemption', () => {
    interface Reward {
      id: string;
      name: string;
      pointsCost: number;
      isActive: boolean;
      tier?: LoyaltyTier;
      maxRedemptions?: number;
      currentRedemptions: number;
    }

    const canRedeemReward = (
      userPoints: number,
      userTier: LoyaltyTier,
      reward: Reward
    ): { canRedeem: boolean; error?: string } => {
      if (!reward.isActive) {
        return { canRedeem: false, error: 'Reward is no longer available' };
      }

      if (reward.tier) {
        const tierOrder = [LoyaltyTier.BRONZE, LoyaltyTier.SILVER, LoyaltyTier.GOLD, LoyaltyTier.PLATINUM];
        if (tierOrder.indexOf(userTier) < tierOrder.indexOf(reward.tier)) {
          return { canRedeem: false, error: `Requires ${reward.tier} tier or higher` };
        }
      }

      if (userPoints < reward.pointsCost) {
        return { canRedeem: false, error: 'Insufficient points' };
      }

      if (reward.maxRedemptions && reward.currentRedemptions >= reward.maxRedemptions) {
        return { canRedeem: false, error: 'Reward is sold out' };
      }

      return { canRedeem: true };
    };

    it('should allow redemption with sufficient points', () => {
      const reward: Reward = {
        id: 'r1',
        name: 'Free Ride',
        pointsCost: 1000,
        isActive: true,
        currentRedemptions: 0,
      };

      const result = canRedeemReward(1500, LoyaltyTier.BRONZE, reward);
      expect(result.canRedeem).toBe(true);
    });

    it('should reject redemption with insufficient points', () => {
      const reward: Reward = {
        id: 'r1',
        name: 'Free Ride',
        pointsCost: 1000,
        isActive: true,
        currentRedemptions: 0,
      };

      const result = canRedeemReward(500, LoyaltyTier.BRONZE, reward);
      expect(result.canRedeem).toBe(false);
      expect(result.error).toBe('Insufficient points');
    });

    it('should reject redemption for inactive rewards', () => {
      const reward: Reward = {
        id: 'r1',
        name: 'Free Ride',
        pointsCost: 1000,
        isActive: false,
        currentRedemptions: 0,
      };

      const result = canRedeemReward(1500, LoyaltyTier.BRONZE, reward);
      expect(result.canRedeem).toBe(false);
      expect(result.error).toBe('Reward is no longer available');
    });

    it('should reject redemption if tier requirement not met', () => {
      const reward: Reward = {
        id: 'r1',
        name: 'Premium Ride',
        pointsCost: 1000,
        isActive: true,
        tier: LoyaltyTier.GOLD,
        currentRedemptions: 0,
      };

      const result = canRedeemReward(1500, LoyaltyTier.SILVER, reward);
      expect(result.canRedeem).toBe(false);
      expect(result.error).toBe('Requires gold tier or higher');
    });

    it('should reject redemption if sold out', () => {
      const reward: Reward = {
        id: 'r1',
        name: 'Limited Edition',
        pointsCost: 1000,
        isActive: true,
        maxRedemptions: 100,
        currentRedemptions: 100,
      };

      const result = canRedeemReward(1500, LoyaltyTier.BRONZE, reward);
      expect(result.canRedeem).toBe(false);
      expect(result.error).toBe('Reward is sold out');
    });
  });

  describe('Challenge System', () => {
    enum ChallengeType {
      RIDE_COUNT = 'ride_count',
      SPENDING = 'spending',
      RATING = 'rating',
      REFERRAL = 'referral',
    }

    enum ChallengeStatus {
      ACTIVE = 'active',
      COMPLETED = 'completed',
      CLAIMED = 'claimed',
      EXPIRED = 'expired',
    }

    interface Challenge {
      id: string;
      type: ChallengeType;
      targetValue: number;
      currentValue: number;
      status: ChallengeStatus;
    }

    const updateChallengeProgress = (challenge: Challenge, value: number): Challenge => {
      const newValue = challenge.currentValue + value;
      const newStatus = newValue >= challenge.targetValue
        ? ChallengeStatus.COMPLETED
        : challenge.status;

      return {
        ...challenge,
        currentValue: newValue,
        status: newStatus,
      };
    };

    const getChallengeProgress = (challenge: Challenge): number => {
      return Math.min(100, (challenge.currentValue / challenge.targetValue) * 100);
    };

    it('should update challenge progress', () => {
      const challenge: Challenge = {
        id: 'c1',
        type: ChallengeType.RIDE_COUNT,
        targetValue: 10,
        currentValue: 5,
        status: ChallengeStatus.ACTIVE,
      };

      const updated = updateChallengeProgress(challenge, 3);
      expect(updated.currentValue).toBe(8);
      expect(updated.status).toBe(ChallengeStatus.ACTIVE);
    });

    it('should mark challenge as completed when target reached', () => {
      const challenge: Challenge = {
        id: 'c1',
        type: ChallengeType.RIDE_COUNT,
        targetValue: 10,
        currentValue: 8,
        status: ChallengeStatus.ACTIVE,
      };

      const updated = updateChallengeProgress(challenge, 5);
      expect(updated.currentValue).toBe(13);
      expect(updated.status).toBe(ChallengeStatus.COMPLETED);
    });

    it('should calculate challenge progress percentage', () => {
      const challenge: Challenge = {
        id: 'c1',
        type: ChallengeType.SPENDING,
        targetValue: 1000,
        currentValue: 250,
        status: ChallengeStatus.ACTIVE,
      };

      expect(getChallengeProgress(challenge)).toBe(25);
    });

    it('should cap progress at 100%', () => {
      const challenge: Challenge = {
        id: 'c1',
        type: ChallengeType.RIDE_COUNT,
        targetValue: 10,
        currentValue: 15,
        status: ChallengeStatus.COMPLETED,
      };

      expect(getChallengeProgress(challenge)).toBe(100);
    });
  });

  describe('Leaderboard', () => {
    interface LeaderboardEntry {
      userId: string;
      points: number;
      rank: number;
    }

    const sortLeaderboard = (entries: { userId: string; points: number }[]): LeaderboardEntry[] => {
      return entries
        .sort((a, b) => b.points - a.points)
        .map((entry, index) => ({
          ...entry,
          rank: index + 1,
        }));
    };

    const getUserRank = (entries: LeaderboardEntry[], userId: string): number | null => {
      const entry = entries.find(e => e.userId === userId);
      return entry?.rank || null;
    };

    it('should sort leaderboard by points descending', () => {
      const entries = [
        { userId: 'u1', points: 500 },
        { userId: 'u2', points: 1000 },
        { userId: 'u3', points: 750 },
      ];

      const sorted = sortLeaderboard(entries);
      expect(sorted[0].userId).toBe('u2');
      expect(sorted[1].userId).toBe('u3');
      expect(sorted[2].userId).toBe('u1');
    });

    it('should assign correct ranks', () => {
      const entries = [
        { userId: 'u1', points: 500 },
        { userId: 'u2', points: 1000 },
        { userId: 'u3', points: 750 },
      ];

      const sorted = sortLeaderboard(entries);
      expect(sorted[0].rank).toBe(1);
      expect(sorted[1].rank).toBe(2);
      expect(sorted[2].rank).toBe(3);
    });

    it('should find user rank', () => {
      const leaderboard = [
        { userId: 'u2', points: 1000, rank: 1 },
        { userId: 'u3', points: 750, rank: 2 },
        { userId: 'u1', points: 500, rank: 3 },
      ];

      expect(getUserRank(leaderboard, 'u3')).toBe(2);
      expect(getUserRank(leaderboard, 'u1')).toBe(3);
      expect(getUserRank(leaderboard, 'unknown')).toBeNull();
    });
  });
});
