// ===========================================
// LOYALTY SERVICE TYPES
// ===========================================

import { UUID, BaseEntity, Money } from './common.js';

/**
 * Loyalty tier
 */
export enum LoyaltyTier {
  BRONZE = 'bronze',
  SILVER = 'silver',
  GOLD = 'gold',
  PLATINUM = 'platinum',
  DIAMOND = 'diamond',
}

/**
 * Points source
 */
export enum PointsSource {
  RIDE_COMPLETED = 'ride_completed',
  REFERRAL = 'referral',
  CHALLENGE = 'challenge',
  PROMOTION = 'promotion',
  BONUS = 'bonus',
  STREAK = 'streak',
  ACHIEVEMENT = 'achievement',
  MISSION = 'mission',
  SPIN_WHEEL = 'spin_wheel',
  REVIEW = 'review',
  BIRTHDAY = 'birthday',
  ANNIVERSARY = 'anniversary',
}

/**
 * Points transaction type
 */
export enum PointsTransactionType {
  EARNED = 'earned',
  REDEEMED = 'redeemed',
  EXPIRED = 'expired',
  ADJUSTED = 'adjusted',
  BONUS = 'bonus',
}

/**
 * User loyalty account
 */
export interface LoyaltyAccount extends BaseEntity {
  userId: UUID;
  tier: LoyaltyTier;
  currentPoints: number;
  lifetimePoints: number;
  tierPoints: number;
  tierExpiresAt?: Date;
  currentStreak: number;
  longestStreak: number;
  lastActivityAt?: Date;
  referralCode: string;
  totalReferrals: number;
  level?: number;
  xp?: number;
}

/**
 * Points transaction
 */
export interface PointsTransaction extends BaseEntity {
  userId: UUID;
  type: PointsTransactionType;
  source: PointsSource;
  points: number;
  balanceAfter: number;
  description: string;
  reference?: string;
  relatedEntityType?: string;
  relatedEntityId?: UUID;
  expiresAt?: Date;
  metadata?: Record<string, unknown>;
}

/**
 * Tier configuration
 */
export interface TierConfig {
  tier: LoyaltyTier;
  name: string;
  minPoints: number;
  maxPoints?: number;
  benefits: TierBenefit[];
  multiplier: number;
  icon: string;
  color: string;
}

/**
 * Tier benefit
 */
export interface TierBenefit {
  id: string;
  name: string;
  description: string;
  type: 'discount' | 'priority' | 'access' | 'reward' | 'feature';
  value: string | number;
}

/**
 * Reward
 */
export interface Reward extends BaseEntity {
  name: string;
  description: string;
  category: 'discount' | 'free_ride' | 'upgrade' | 'merchandise' | 'partner' | 'experience';
  pointsCost: number;
  value: Money | string;
  imageUrl?: string;
  termsAndConditions?: string;
  minTier?: LoyaltyTier;
  limitPerUser?: number;
  totalQuantity?: number;
  remainingQuantity?: number;
  validFrom: Date;
  validUntil: Date;
  isActive: boolean;
  partnerId?: UUID;
}

/**
 * Reward redemption
 */
export interface RewardRedemption extends BaseEntity {
  userId: UUID;
  rewardId: UUID;
  reward?: Reward;
  pointsSpent: number;
  redemptionCode: string;
  status: 'active' | 'used' | 'expired' | 'cancelled';
  usedAt?: Date;
  expiresAt: Date;
}

/**
 * Challenge
 */
export interface Challenge extends BaseEntity {
  title: string;
  description: string;
  type: 'rides' | 'spending' | 'referrals' | 'streak' | 'time_based' | 'location';
  targetValue: number;
  rewardPoints: number;
  bonusReward?: {
    type: 'discount' | 'free_ride' | 'multiplier';
    value: number;
  };
  startDate: Date;
  endDate: Date;
  isRecurring: boolean;
  recurringInterval?: 'daily' | 'weekly' | 'monthly';
  minTier?: LoyaltyTier;
  imageUrl?: string;
  isActive: boolean;
}

/**
 * User challenge progress
 */
export interface UserChallenge extends BaseEntity {
  userId: UUID;
  challengeId: UUID;
  challenge?: Challenge;
  currentProgress: number;
  targetValue: number;
  status: 'active' | 'completed' | 'failed' | 'claimed';
  completedAt?: Date;
  claimedAt?: Date;
  expiresAt: Date;
}

// ===========================================
// GAMIFICATION TYPES
// ===========================================

/**
 * Achievement category
 */
export enum AchievementCategory {
  RIDES = 'rides',
  SPENDING = 'spending',
  STREAKS = 'streaks',
  REFERRALS = 'referrals',
  SOCIAL = 'social',
  EXPLORER = 'explorer',
  SECRET = 'secret',
}

/**
 * Achievement rarity
 */
export enum AchievementRarity {
  COMMON = 'common',
  UNCOMMON = 'uncommon',
  RARE = 'rare',
  EPIC = 'epic',
  LEGENDARY = 'legendary',
}

/**
 * Achievement
 */
export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  icon: string;
  pointsReward: number;
  xpReward: number;
  requirement: {
    type: string;
    value: number;
  };
  isSecret: boolean;
}

/**
 * User achievement
 */
export interface UserAchievement extends BaseEntity {
  userId: UUID;
  achievementId: string;
  achievement?: Achievement;
  unlockedAt: Date;
  claimed: boolean;
  claimedAt?: Date;
}

/**
 * Level configuration
 */
export interface LevelConfig {
  level: number;
  xpRequired: number;
  title: string;
  icon: string;
  unlocks: string[];
}

/**
 * User level
 */
export interface UserLevel {
  userId: UUID;
  level: number;
  currentXp: number;
  xpToNextLevel: number;
  title: string;
  unlocks: string[];
  leveledUpAt?: Date;
}

/**
 * Mission type
 */
export enum MissionType {
  RIDE = 'ride',
  RATING = 'rating',
  SOCIAL = 'social',
  EXPLORE = 'explore',
  PAYMENT = 'payment',
  REFERRAL = 'referral',
}

/**
 * Mission difficulty
 */
export enum MissionDifficulty {
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard',
}

/**
 * Daily mission
 */
export interface DailyMission {
  id: string;
  title: string;
  description: string;
  type: MissionType;
  difficulty: MissionDifficulty;
  requirement: {
    type: string;
    value: number;
  };
  pointsReward: number;
  xpReward: number;
  bonusReward?: {
    type: string;
    value: number;
  };
}

/**
 * User mission
 */
export interface UserMission extends BaseEntity {
  userId: UUID;
  missionId: string;
  mission?: DailyMission;
  currentProgress: number;
  targetValue: number;
  status: 'active' | 'completed' | 'claimed' | 'expired';
  completedAt?: Date;
  claimedAt?: Date;
  expiresAt: Date;
}

/**
 * Spin wheel prize
 */
export interface SpinWheelPrize {
  id: string;
  name: string;
  type: 'points' | 'discount' | 'free_ride' | 'xp' | 'nothing';
  value: number;
  probability: number;
  icon: string;
  color: string;
}

/**
 * Spin result
 */
export interface SpinResult {
  prizeId: string;
  prizeName: string;
  prizeType: string;
  prizeValue: number;
  spinsRemaining: number;
  nextFreeSpinAt?: Date;
}

/**
 * User spin status
 */
export interface UserSpinStatus {
  userId: UUID;
  freeSpinsAvailable: number;
  paidSpinsAvailable: number;
  lastFreeSpinAt?: Date;
  nextFreeSpinAt?: Date;
  spinCostPoints: number;
  totalSpins: number;
  totalWinnings: number;
}

/**
 * Milestone
 */
export interface Milestone {
  id: string;
  title: string;
  description: string;
  type: 'rides' | 'points' | 'referrals' | 'streak' | 'level' | 'spending';
  targetValue: number;
  reward: {
    points?: number;
    badge?: string;
    discount?: number;
    freeRides?: number;
  };
  icon: string;
}

/**
 * User milestone
 */
export interface UserMilestone extends BaseEntity {
  userId: UUID;
  milestoneId: string;
  milestone?: Milestone;
  currentProgress: number;
  achieved: boolean;
  achievedAt?: Date;
  rewardClaimed: boolean;
  claimedAt?: Date;
}

/**
 * Leaderboard entry
 */
export interface LeaderboardEntry {
  rank: number;
  userId: UUID;
  userName: string;
  avatar?: string;
  score: number;
  tier?: LoyaltyTier;
  level?: number;
}

/**
 * Leaderboard
 */
export interface Leaderboard {
  type: 'points' | 'rides' | 'referrals' | 'streak';
  period: 'daily' | 'weekly' | 'monthly' | 'all_time';
  entries: LeaderboardEntry[];
  userRank?: LeaderboardEntry;
  updatedAt: Date;
}

/**
 * Loyalty statistics
 */
export interface LoyaltyStats {
  userId: UUID;
  account: LoyaltyAccount;
  level: UserLevel;
  recentAchievements: UserAchievement[];
  activeChallenges: UserChallenge[];
  activeMissions: UserMission[];
  milestoneProgress: UserMilestone[];
  spinStatus: UserSpinStatus;
  leaderboardPosition?: {
    weekly: number;
    monthly: number;
    allTime: number;
  };
}
