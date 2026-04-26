// ===========================================
// LOYALTY PROGRAM TYPES
// ===========================================

export enum LoyaltyTier {
  BRONZE = 'bronze',
  SILVER = 'silver',
  GOLD = 'gold',
  PLATINUM = 'platinum',
}

export enum UserType {
  RIDER = 'rider',
  DRIVER = 'driver',
}

export enum PointsTransactionType {
  // Earning
  RIDE_COMPLETED = 'ride_completed',
  RIDE_BONUS = 'ride_bonus',
  REFERRAL_BONUS = 'referral_bonus',
  STREAK_BONUS = 'streak_bonus',
  CHALLENGE_COMPLETED = 'challenge_completed',
  RATING_BONUS = 'rating_bonus',
  PROMO_BONUS = 'promo_bonus',
  SIGNUP_BONUS = 'signup_bonus',

  // Spending
  REDEMPTION = 'redemption',
  RIDE_DISCOUNT = 'ride_discount',
  TRANSFER = 'transfer',

  // Adjustments
  EXPIRY = 'expiry',
  ADJUSTMENT = 'adjustment',
  TIER_RESET = 'tier_reset',
}

export enum ChallengeType {
  RIDE_COUNT = 'ride_count',
  SPENDING = 'spending',
  STREAK = 'streak',
  TIME_BASED = 'time_based',
  REFERRAL = 'referral',
  RATING = 'rating',
}

export enum ChallengeStatus {
  ACTIVE = 'active',
  COMPLETED = 'completed',
  EXPIRED = 'expired',
  CLAIMED = 'claimed',
}

export enum RewardType {
  RIDE_DISCOUNT_PERCENT = 'ride_discount_percent',
  RIDE_DISCOUNT_FLAT = 'ride_discount_flat',
  FREE_RIDE = 'free_ride',
  CASHBACK = 'cashback',
  PRIORITY_MATCHING = 'priority_matching',
  SURGE_PROTECTION = 'surge_protection',
  FREE_CANCELLATION = 'free_cancellation',
  PARTNER_DISCOUNT = 'partner_discount',
}

// ===========================================
// TIER CONFIGURATION
// ===========================================

export interface TierBenefits {
  pointsMultiplier: number;
  rideDiscountPercent: number;
  freeRidesPerMonth: number;
  priorityMatching: boolean;
  dedicatedSupport: boolean;
  surgeProtection: boolean;
  freeCancellations: number;
  partnerDiscounts: boolean;
}

export interface TierConfig {
  tier: LoyaltyTier;
  name: string;
  minPoints: number;
  maxPoints: number | null;
  color: string;
  icon: string;
  benefits: TierBenefits;
}

// ===========================================
// LOYALTY ACCOUNT
// ===========================================

export interface LoyaltyAccount {
  id: string;
  userId: string;
  userType: UserType;

  // Points
  currentPoints: number;
  lifetimePoints: number;
  pendingPoints: number;

  // Tier
  tier: LoyaltyTier;
  tierPoints: number; // Points earned this tier period
  tierExpiresAt: Date;

  // Streaks
  currentStreak: number;
  longestStreak: number;
  lastRideDate?: Date;

  // Referrals
  referralCode: string;
  referralCount: number;
  referralEarnings: number;

  // Stats
  totalRides: number;
  totalSpending: number;
  averageRating: number;

  createdAt: Date;
  updatedAt: Date;
}

// ===========================================
// POINTS TRANSACTION
// ===========================================

export interface PointsTransaction {
  id: string;
  accountId: string;
  userId: string;
  type: PointsTransactionType;
  points: number; // Positive for earning, negative for spending
  balance: number; // Balance after transaction
  description: string;
  referenceId?: string; // e.g., rideId, challengeId
  referenceType?: string;
  expiresAt?: Date;
  createdAt: Date;
}

// ===========================================
// CHALLENGES
// ===========================================

export interface Challenge {
  id: string;
  title: string;
  description: string;
  type: ChallengeType;
  userType: UserType;
  targetValue: number; // e.g., 10 rides, $100 spent
  reward: ChallengeReward;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  tier?: LoyaltyTier; // Optional tier requirement
}

export interface ChallengeReward {
  type: RewardType;
  value: number;
  pointsBonus: number;
}

export interface UserChallenge {
  id: string;
  userId: string;
  challengeId: string;
  challenge: Challenge;
  currentValue: number;
  status: ChallengeStatus;
  completedAt?: Date;
  claimedAt?: Date;
  createdAt: Date;
}

// ===========================================
// REWARDS
// ===========================================

export interface Reward {
  id: string;
  name: string;
  description: string;
  type: RewardType;
  value: number;
  pointsCost: number;
  tier?: LoyaltyTier; // Minimum tier required
  userType: UserType;
  isActive: boolean;
  expirationDays: number;
  maxRedemptions?: number;
  currentRedemptions: number;
  imageUrl?: string;
}

export interface UserReward {
  id: string;
  userId: string;
  rewardId: string;
  reward: Reward;
  code: string;
  status: 'available' | 'used' | 'expired';
  usedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
}

// ===========================================
// REFERRALS
// ===========================================

export interface Referral {
  id: string;
  referrerId: string;
  referredUserId: string;
  referralCode: string;
  status: 'pending' | 'completed' | 'rewarded';
  referrerBonus: number;
  referredBonus: number;
  completedAt?: Date;
  rewardedAt?: Date;
  createdAt: Date;
}

// ===========================================
// API REQUESTS/RESPONSES
// ===========================================

export interface EarnPointsRequest {
  userId: string;
  userType: UserType;
  type: PointsTransactionType;
  amount: number; // Base points before multipliers
  referenceId?: string;
  referenceType?: string;
  description?: string;
}

export interface RedeemPointsRequest {
  userId: string;
  rewardId: string;
}

export interface ApplyReferralRequest {
  userId: string;
  referralCode: string;
}

export interface GetLoyaltyStatusResponse {
  account: LoyaltyAccount;
  tierConfig: TierConfig;
  nextTier?: TierConfig;
  pointsToNextTier?: number;
  activeChallenges: UserChallenge[];
  availableRewards: UserReward[];
  recentTransactions: PointsTransaction[];
}

// ===========================================
// EVENTS
// ===========================================

export interface PointsEarnedEvent {
  userId: string;
  accountId: string;
  points: number;
  type: PointsTransactionType;
  newBalance: number;
  referenceId?: string;
}

export interface TierChangedEvent {
  userId: string;
  accountId: string;
  oldTier: LoyaltyTier;
  newTier: LoyaltyTier;
  lifetimePoints: number;
}

export interface ChallengeCompletedEvent {
  userId: string;
  challengeId: string;
  challengeTitle: string;
  reward: ChallengeReward;
}

export interface RewardRedeemedEvent {
  userId: string;
  rewardId: string;
  rewardName: string;
  pointsSpent: number;
  rewardCode: string;
}

// ===========================================
// GAMIFICATION - ACHIEVEMENTS/BADGES
// ===========================================

export enum AchievementCategory {
  RIDES = 'rides',
  SPENDING = 'spending',
  STREAKS = 'streaks',
  REFERRALS = 'referrals',
  SOCIAL = 'social',
  SPECIAL = 'special',
}

export enum AchievementRarity {
  COMMON = 'common',
  UNCOMMON = 'uncommon',
  RARE = 'rare',
  EPIC = 'epic',
  LEGENDARY = 'legendary',
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  iconUrl: string;
  requirement: {
    type: string; // e.g., 'ride_count', 'total_spending', 'streak_days'
    value: number;
  };
  rewards: {
    points: number;
    xp: number;
    badge?: string;
  };
  isSecret: boolean; // Hidden until unlocked
  isActive: boolean;
}

export interface UserAchievement {
  id: string;
  userId: string;
  achievementId: string;
  achievement: Achievement;
  progress: number;
  unlockedAt?: Date;
  claimed: boolean;
  claimedAt?: Date;
  createdAt: Date;
}

// ===========================================
// GAMIFICATION - LEVELS & XP
// ===========================================

export interface LevelConfig {
  level: number;
  xpRequired: number;
  title: string;
  icon: string;
  unlocks: string[]; // Features/rewards unlocked at this level
}

export interface UserLevel {
  userId: string;
  currentLevel: number;
  currentXp: number;
  totalXp: number;
  xpToNextLevel: number;
  levelProgress: number; // 0-100%
  title: string;
}

// ===========================================
// GAMIFICATION - DAILY MISSIONS
// ===========================================

export enum MissionType {
  COMPLETE_RIDE = 'complete_ride',
  RATE_RIDES = 'rate_rides',
  SHARE_APP = 'share_app',
  PEAK_HOUR_RIDE = 'peak_hour_ride',
  INVITE_FRIEND = 'invite_friend',
  TRY_NEW_VEHICLE = 'try_new_vehicle',
  SAVE_MONEY = 'save_money',
}

export enum MissionDifficulty {
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard',
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  type: MissionType;
  difficulty: MissionDifficulty;
  targetValue: number;
  rewards: {
    points: number;
    xp: number;
    bonusReward?: {
      type: RewardType;
      value: number;
    };
  };
  expiresAt: Date;
  userType: UserType;
}

export interface UserMission {
  id: string;
  userId: string;
  missionId: string;
  mission: DailyMission;
  currentValue: number;
  completed: boolean;
  completedAt?: Date;
  claimed: boolean;
  claimedAt?: Date;
  assignedAt: Date;
}

// ===========================================
// GAMIFICATION - SPIN WHEEL
// ===========================================

export interface SpinWheelPrize {
  id: string;
  name: string;
  type: 'points' | 'discount' | 'free_ride' | 'badge' | 'xp' | 'nothing';
  value: number;
  probability: number; // 0-100
  color: string;
  iconUrl: string;
}

export interface SpinResult {
  prizeId: string;
  prize: SpinWheelPrize;
  spinTime: Date;
  claimed: boolean;
}

export interface UserSpinStatus {
  userId: string;
  freeSpinsAvailable: number;
  lastSpinAt?: Date;
  nextFreeSpinAt?: Date;
  totalSpins: number;
  totalWinnings: number;
  spinHistory: SpinResult[];
}

// ===========================================
// GAMIFICATION - MILESTONES
// ===========================================

export interface Milestone {
  id: string;
  name: string;
  description: string;
  type: 'rides' | 'points' | 'spending' | 'referrals' | 'streak';
  targetValue: number;
  rewards: {
    points: number;
    xp: number;
    badge?: Achievement;
    specialReward?: {
      type: RewardType;
      value: number;
      description: string;
    };
  };
  iconUrl: string;
}

export interface UserMilestone {
  id: string;
  userId: string;
  milestoneId: string;
  milestone: Milestone;
  currentValue: number;
  progress: number; // 0-100
  completedAt?: Date;
  claimed: boolean;
  claimedAt?: Date;
}

// ===========================================
// GAMIFICATION - EVENTS
// ===========================================

export interface AchievementUnlockedEvent {
  userId: string;
  achievementId: string;
  achievementName: string;
  rarity: AchievementRarity;
  rewards: {
    points: number;
    xp: number;
  };
}

export interface LevelUpEvent {
  userId: string;
  oldLevel: number;
  newLevel: number;
  title: string;
  unlocks: string[];
}

export interface MissionCompletedEvent {
  userId: string;
  missionId: string;
  missionTitle: string;
  rewards: {
    points: number;
    xp: number;
  };
}

export interface SpinWheelEvent {
  userId: string;
  prizeId: string;
  prizeName: string;
  prizeType: string;
  prizeValue: number;
}
