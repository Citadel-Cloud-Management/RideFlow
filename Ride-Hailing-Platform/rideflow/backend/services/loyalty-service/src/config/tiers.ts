import { LoyaltyTier, TierConfig } from '../types/index';

// ===========================================
// TIER CONFIGURATIONS
// ===========================================

export const TIERS: Record<LoyaltyTier, TierConfig> = {
  [LoyaltyTier.BRONZE]: {
    tier: LoyaltyTier.BRONZE,
    name: 'Bronze',
    minPoints: 0,
    maxPoints: 4999,
    color: '#CD7F32',
    icon: 'bronze-badge',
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
    color: '#C0C0C0',
    icon: 'silver-badge',
    benefits: {
      pointsMultiplier: 1.25, // 25% bonus points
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
    color: '#FFD700',
    icon: 'gold-badge',
    benefits: {
      pointsMultiplier: 1.5, // 50% bonus points
      rideDiscountPercent: 10,
      freeRidesPerMonth: 2,
      priorityMatching: true,
      dedicatedSupport: false,
      surgeProtection: true, // Surge capped at 1.5x
      freeCancellations: 3,
      partnerDiscounts: true,
    },
  },

  [LoyaltyTier.PLATINUM]: {
    tier: LoyaltyTier.PLATINUM,
    name: 'Platinum',
    minPoints: 50000,
    maxPoints: null, // No upper limit
    color: '#E5E4E2',
    icon: 'platinum-badge',
    benefits: {
      pointsMultiplier: 2.0, // 100% bonus points
      rideDiscountPercent: 15,
      freeRidesPerMonth: 4,
      priorityMatching: true,
      dedicatedSupport: true,
      surgeProtection: true, // No surge pricing
      freeCancellations: 5,
      partnerDiscounts: true,
    },
  },
};

// ===========================================
// HELPER FUNCTIONS
// ===========================================

export function getTierByPoints(points: number): TierConfig {
  if (points >= TIERS[LoyaltyTier.PLATINUM].minPoints) {
    return TIERS[LoyaltyTier.PLATINUM];
  }
  if (points >= TIERS[LoyaltyTier.GOLD].minPoints) {
    return TIERS[LoyaltyTier.GOLD];
  }
  if (points >= TIERS[LoyaltyTier.SILVER].minPoints) {
    return TIERS[LoyaltyTier.SILVER];
  }
  return TIERS[LoyaltyTier.BRONZE];
}

export function getNextTier(currentTier: LoyaltyTier): TierConfig | null {
  switch (currentTier) {
    case LoyaltyTier.BRONZE:
      return TIERS[LoyaltyTier.SILVER];
    case LoyaltyTier.SILVER:
      return TIERS[LoyaltyTier.GOLD];
    case LoyaltyTier.GOLD:
      return TIERS[LoyaltyTier.PLATINUM];
    case LoyaltyTier.PLATINUM:
      return null; // Already at highest tier
  }
}

export function getPointsToNextTier(currentPoints: number, currentTier: LoyaltyTier): number | null {
  const nextTier = getNextTier(currentTier);
  if (!nextTier) return null;
  return Math.max(0, nextTier.minPoints - currentPoints);
}

export function getTierProgress(currentPoints: number, currentTier: LoyaltyTier): number {
  const tierConfig = TIERS[currentTier];
  const nextTier = getNextTier(currentTier);

  if (!nextTier) return 100; // At platinum

  const tierRange = nextTier.minPoints - tierConfig.minPoints;
  const pointsInTier = currentPoints - tierConfig.minPoints;

  return Math.min(100, Math.max(0, (pointsInTier / tierRange) * 100));
}

export function getAllTiers(): TierConfig[] {
  return [
    TIERS[LoyaltyTier.BRONZE],
    TIERS[LoyaltyTier.SILVER],
    TIERS[LoyaltyTier.GOLD],
    TIERS[LoyaltyTier.PLATINUM],
  ];
}
