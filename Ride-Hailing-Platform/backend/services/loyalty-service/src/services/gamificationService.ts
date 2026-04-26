import { v4 as uuidv4 } from 'uuid';
import { addDays, addHours, startOfDay, isToday } from 'date-fns';
import { logger } from '../config/logger';
import { config } from '../config/index';
import {
  Achievement,
  AchievementCategory,
  AchievementRarity,
  UserAchievement,
  LevelConfig,
  UserLevel,
  DailyMission,
  MissionType,
  MissionDifficulty,
  UserMission,
  SpinWheelPrize,
  SpinResult,
  UserSpinStatus,
  Milestone,
  UserMilestone,
  LoyaltyAccount,
  UserType,
  PointsTransactionType,
  RewardType,
} from '../types/index';
import { accountStore } from '../database/redis';
import { notificationClient } from './clients/notificationClient';
import { eventPublisher } from '../events/publisher';
import { loyaltyService } from './loyaltyService';

// ===========================================
// LEVEL CONFIGURATIONS
// ===========================================

const LEVELS: LevelConfig[] = [
  { level: 1, xpRequired: 0, title: 'Newcomer', icon: 'level-1', unlocks: [] },
  { level: 2, xpRequired: 100, title: 'Explorer', icon: 'level-2', unlocks: ['daily_missions'] },
  { level: 3, xpRequired: 300, title: 'Commuter', icon: 'level-3', unlocks: ['spin_wheel'] },
  { level: 4, xpRequired: 600, title: 'Regular', icon: 'level-4', unlocks: ['weekly_challenges'] },
  { level: 5, xpRequired: 1000, title: 'Frequent Rider', icon: 'level-5', unlocks: ['bonus_multiplier'] },
  { level: 6, xpRequired: 1500, title: 'Road Warrior', icon: 'level-6', unlocks: ['exclusive_rewards'] },
  { level: 7, xpRequired: 2200, title: 'VIP', icon: 'level-7', unlocks: ['vip_support'] },
  { level: 8, xpRequired: 3000, title: 'Elite', icon: 'level-8', unlocks: ['priority_matching'] },
  { level: 9, xpRequired: 4000, title: 'Champion', icon: 'level-9', unlocks: ['special_badges'] },
  { level: 10, xpRequired: 5500, title: 'Legend', icon: 'level-10', unlocks: ['all_features'] },
];

// ===========================================
// PREDEFINED ACHIEVEMENTS
// ===========================================

const ACHIEVEMENTS: Achievement[] = [
  // Rides achievements
  {
    id: 'first_ride',
    name: 'First Ride',
    description: 'Complete your first ride',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.COMMON,
    iconUrl: '/badges/first-ride.png',
    requirement: { type: 'ride_count', value: 1 },
    rewards: { points: 50, xp: 25 },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'ride_10',
    name: 'Getting Started',
    description: 'Complete 10 rides',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.COMMON,
    iconUrl: '/badges/ride-10.png',
    requirement: { type: 'ride_count', value: 10 },
    rewards: { points: 100, xp: 50 },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'ride_50',
    name: 'Frequent Traveler',
    description: 'Complete 50 rides',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.UNCOMMON,
    iconUrl: '/badges/ride-50.png',
    requirement: { type: 'ride_count', value: 50 },
    rewards: { points: 250, xp: 100 },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'ride_100',
    name: 'Centurion',
    description: 'Complete 100 rides',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.RARE,
    iconUrl: '/badges/ride-100.png',
    requirement: { type: 'ride_count', value: 100 },
    rewards: { points: 500, xp: 200, badge: 'centurion' },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'ride_500',
    name: 'Road Master',
    description: 'Complete 500 rides',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.EPIC,
    iconUrl: '/badges/ride-500.png',
    requirement: { type: 'ride_count', value: 500 },
    rewards: { points: 1000, xp: 500, badge: 'road_master' },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'ride_1000',
    name: 'Legendary Rider',
    description: 'Complete 1000 rides',
    category: AchievementCategory.RIDES,
    rarity: AchievementRarity.LEGENDARY,
    iconUrl: '/badges/ride-1000.png',
    requirement: { type: 'ride_count', value: 1000 },
    rewards: { points: 2500, xp: 1000, badge: 'legendary_rider' },
    isSecret: false,
    isActive: true,
  },

  // Streak achievements
  {
    id: 'streak_7',
    name: 'Weekly Warrior',
    description: 'Maintain a 7-day ride streak',
    category: AchievementCategory.STREAKS,
    rarity: AchievementRarity.UNCOMMON,
    iconUrl: '/badges/streak-7.png',
    requirement: { type: 'streak_days', value: 7 },
    rewards: { points: 200, xp: 100 },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'streak_30',
    name: 'Monthly Champion',
    description: 'Maintain a 30-day ride streak',
    category: AchievementCategory.STREAKS,
    rarity: AchievementRarity.RARE,
    iconUrl: '/badges/streak-30.png',
    requirement: { type: 'streak_days', value: 30 },
    rewards: { points: 500, xp: 250, badge: 'monthly_champion' },
    isSecret: false,
    isActive: true,
  },

  // Referral achievements
  {
    id: 'referral_1',
    name: 'Networker',
    description: 'Refer your first friend',
    category: AchievementCategory.REFERRALS,
    rarity: AchievementRarity.COMMON,
    iconUrl: '/badges/referral-1.png',
    requirement: { type: 'referral_count', value: 1 },
    rewards: { points: 100, xp: 50 },
    isSecret: false,
    isActive: true,
  },
  {
    id: 'referral_10',
    name: 'Influencer',
    description: 'Refer 10 friends',
    category: AchievementCategory.REFERRALS,
    rarity: AchievementRarity.RARE,
    iconUrl: '/badges/referral-10.png',
    requirement: { type: 'referral_count', value: 10 },
    rewards: { points: 500, xp: 200, badge: 'influencer' },
    isSecret: false,
    isActive: true,
  },

  // Secret achievements
  {
    id: 'night_owl',
    name: 'Night Owl',
    description: 'Take 10 rides between midnight and 5am',
    category: AchievementCategory.SPECIAL,
    rarity: AchievementRarity.RARE,
    iconUrl: '/badges/night-owl.png',
    requirement: { type: 'night_rides', value: 10 },
    rewards: { points: 300, xp: 150, badge: 'night_owl' },
    isSecret: true,
    isActive: true,
  },
  {
    id: 'perfect_rating',
    name: 'Five Star',
    description: 'Maintain a 5.0 rating after 20 rides',
    category: AchievementCategory.SPECIAL,
    rarity: AchievementRarity.EPIC,
    iconUrl: '/badges/five-star.png',
    requirement: { type: 'perfect_rating_rides', value: 20 },
    rewards: { points: 500, xp: 250, badge: 'five_star' },
    isSecret: true,
    isActive: true,
  },
];

// ===========================================
// SPIN WHEEL PRIZES
// ===========================================

const SPIN_PRIZES: SpinWheelPrize[] = [
  { id: 'prize_50_points', name: '50 Points', type: 'points', value: 50, probability: 25, color: '#3498db', iconUrl: '/prizes/points-50.png' },
  { id: 'prize_100_points', name: '100 Points', type: 'points', value: 100, probability: 20, color: '#2ecc71', iconUrl: '/prizes/points-100.png' },
  { id: 'prize_200_points', name: '200 Points', type: 'points', value: 200, probability: 10, color: '#9b59b6', iconUrl: '/prizes/points-200.png' },
  { id: 'prize_500_points', name: '500 Points', type: 'points', value: 500, probability: 3, color: '#e74c3c', iconUrl: '/prizes/points-500.png' },
  { id: 'prize_10_discount', name: '10% Off', type: 'discount', value: 10, probability: 15, color: '#f39c12', iconUrl: '/prizes/discount-10.png' },
  { id: 'prize_20_discount', name: '20% Off', type: 'discount', value: 20, probability: 8, color: '#e67e22', iconUrl: '/prizes/discount-20.png' },
  { id: 'prize_free_ride', name: 'Free Ride', type: 'free_ride', value: 1, probability: 2, color: '#1abc9c', iconUrl: '/prizes/free-ride.png' },
  { id: 'prize_50_xp', name: '50 XP', type: 'xp', value: 50, probability: 12, color: '#34495e', iconUrl: '/prizes/xp-50.png' },
  { id: 'prize_nothing', name: 'Try Again', type: 'nothing', value: 0, probability: 5, color: '#95a5a6', iconUrl: '/prizes/try-again.png' },
];

// ===========================================
// IN-MEMORY STORES (would be Redis in production)
// ===========================================

const userAchievementStore = new Map<string, UserAchievement[]>();
const userLevelStore = new Map<string, UserLevel>();
const userMissionStore = new Map<string, UserMission[]>();
const userSpinStore = new Map<string, UserSpinStatus>();
const userMilestoneStore = new Map<string, UserMilestone[]>();

// ===========================================
// GAMIFICATION SERVICE
// ===========================================

export class GamificationService {
  // ===========================================
  // LEVELS & XP
  // ===========================================

  /**
   * Get user level info
   */
  async getUserLevel(userId: string): Promise<UserLevel> {
    let userLevel = userLevelStore.get(userId);

    if (!userLevel) {
      userLevel = {
        userId,
        currentLevel: 1,
        currentXp: 0,
        totalXp: 0,
        xpToNextLevel: LEVELS[1].xpRequired,
        levelProgress: 0,
        title: LEVELS[0].title,
      };
      userLevelStore.set(userId, userLevel);
    }

    return userLevel;
  }

  /**
   * Award XP to user
   */
  async awardXp(userId: string, xpAmount: number, source: string): Promise<{
    xpAwarded: number;
    leveledUp: boolean;
    newLevel?: number;
  }> {
    const userLevel = await this.getUserLevel(userId);
    const oldLevel = userLevel.currentLevel;

    userLevel.currentXp += xpAmount;
    userLevel.totalXp += xpAmount;

    // Check for level up
    let leveledUp = false;
    let newLevel: number | undefined;

    while (userLevel.currentLevel < LEVELS.length) {
      const nextLevelConfig = LEVELS[userLevel.currentLevel];
      if (userLevel.totalXp >= nextLevelConfig.xpRequired) {
        userLevel.currentLevel++;
        leveledUp = true;
        newLevel = userLevel.currentLevel;
      } else {
        break;
      }
    }

    // Update level progress
    const currentLevelConfig = LEVELS[userLevel.currentLevel - 1];
    const nextLevelConfig = LEVELS[userLevel.currentLevel] || LEVELS[LEVELS.length - 1];
    const xpInCurrentLevel = userLevel.totalXp - currentLevelConfig.xpRequired;
    const xpNeededForNext = nextLevelConfig.xpRequired - currentLevelConfig.xpRequired;

    userLevel.xpToNextLevel = Math.max(0, nextLevelConfig.xpRequired - userLevel.totalXp);
    userLevel.levelProgress = Math.min(100, (xpInCurrentLevel / xpNeededForNext) * 100);
    userLevel.title = currentLevelConfig.title;

    userLevelStore.set(userId, userLevel);

    if (leveledUp && newLevel) {
      const newLevelConfig = LEVELS[newLevel - 1];

      // Notify user
      await notificationClient.notifyLevelUp({
        userId,
        newLevel,
        title: newLevelConfig.title,
        unlocks: newLevelConfig.unlocks,
      });

      // Publish event
      await eventPublisher.publishLevelUp({
        userId,
        oldLevel,
        newLevel,
        title: newLevelConfig.title,
        unlocks: newLevelConfig.unlocks,
      });

      logger.info({ userId, oldLevel, newLevel }, 'User leveled up');
    }

    return { xpAwarded: xpAmount, leveledUp, newLevel };
  }

  /**
   * Get level config by level number
   */
  getLevelConfig(level: number): LevelConfig | null {
    return LEVELS[level - 1] || null;
  }

  /**
   * Get all levels
   */
  getAllLevels(): LevelConfig[] {
    return LEVELS;
  }

  // ===========================================
  // ACHIEVEMENTS
  // ===========================================

  /**
   * Get user achievements
   */
  async getUserAchievements(userId: string): Promise<{
    unlocked: UserAchievement[];
    inProgress: UserAchievement[];
    locked: Achievement[];
  }> {
    const userAchievements = userAchievementStore.get(userId) || [];

    const unlocked = userAchievements.filter((ua) => ua.unlockedAt);
    const inProgress = userAchievements.filter((ua) => !ua.unlockedAt && ua.progress > 0);

    const unlockedIds = new Set(userAchievements.map((ua) => ua.achievementId));
    const locked = ACHIEVEMENTS.filter(
      (a) => a.isActive && !unlockedIds.has(a.id) && !a.isSecret
    );

    return { unlocked, inProgress, locked };
  }

  /**
   * Check and update achievements based on user stats
   */
  async checkAchievements(userId: string): Promise<UserAchievement[]> {
    const account = await accountStore.getByUserId(userId);
    if (!account) return [];

    const newlyUnlocked: UserAchievement[] = [];
    let userAchievements = userAchievementStore.get(userId) || [];

    for (const achievement of ACHIEVEMENTS) {
      if (!achievement.isActive) continue;

      let existingAchievement = userAchievements.find(
        (ua) => ua.achievementId === achievement.id
      );

      // Get current progress value
      let currentValue = 0;
      switch (achievement.requirement.type) {
        case 'ride_count':
          currentValue = account.totalRides;
          break;
        case 'streak_days':
          currentValue = account.longestStreak;
          break;
        case 'referral_count':
          currentValue = account.referralCount;
          break;
        case 'total_spending':
          currentValue = account.totalSpending;
          break;
        default:
          continue;
      }

      const progress = Math.min(
        100,
        (currentValue / achievement.requirement.value) * 100
      );

      if (!existingAchievement) {
        existingAchievement = {
          id: uuidv4(),
          userId,
          achievementId: achievement.id,
          achievement,
          progress,
          claimed: false,
          createdAt: new Date(),
        };
        userAchievements.push(existingAchievement);
      } else {
        existingAchievement.progress = progress;
      }

      // Check if newly unlocked
      if (!existingAchievement.unlockedAt && currentValue >= achievement.requirement.value) {
        existingAchievement.unlockedAt = new Date();
        newlyUnlocked.push(existingAchievement);

        // Award XP
        await this.awardXp(userId, achievement.rewards.xp, `achievement:${achievement.id}`);

        // Notify user
        await notificationClient.notifyAchievementUnlocked({
          userId,
          achievementName: achievement.name,
          rarity: achievement.rarity,
          points: achievement.rewards.points,
          xp: achievement.rewards.xp,
        });

        // Publish event
        await eventPublisher.publishAchievementUnlocked({
          userId,
          achievementId: achievement.id,
          achievementName: achievement.name,
          rarity: achievement.rarity,
          rewards: achievement.rewards,
        });

        logger.info(
          { userId, achievementId: achievement.id, achievementName: achievement.name },
          'Achievement unlocked'
        );
      }
    }

    userAchievementStore.set(userId, userAchievements);
    return newlyUnlocked;
  }

  /**
   * Claim achievement reward
   */
  async claimAchievementReward(userId: string, achievementId: string): Promise<UserAchievement> {
    const userAchievements = userAchievementStore.get(userId) || [];
    const userAchievement = userAchievements.find(
      (ua) => ua.achievementId === achievementId
    );

    if (!userAchievement) {
      throw new Error('Achievement not found');
    }

    if (!userAchievement.unlockedAt) {
      throw new Error('Achievement not unlocked yet');
    }

    if (userAchievement.claimed) {
      throw new Error('Reward already claimed');
    }

    // Award points
    const account = await accountStore.getByUserId(userId);
    if (account) {
      await loyaltyService.earnPoints({
        userId,
        userType: account.userType,
        type: PointsTransactionType.PROMO_BONUS,
        amount: userAchievement.achievement.rewards.points,
        referenceId: achievementId,
        referenceType: 'achievement',
        description: `Achievement reward: ${userAchievement.achievement.name}`,
      });
    }

    userAchievement.claimed = true;
    userAchievement.claimedAt = new Date();
    userAchievementStore.set(userId, userAchievements);

    return userAchievement;
  }

  // ===========================================
  // DAILY MISSIONS
  // ===========================================

  /**
   * Get or generate daily missions for user
   */
  async getDailyMissions(userId: string): Promise<UserMission[]> {
    let userMissions = userMissionStore.get(userId) || [];

    // Check if we need to generate new missions
    const today = startOfDay(new Date());
    const needsNewMissions = userMissions.length === 0 ||
      !userMissions.some((m) => isToday(m.assignedAt));

    if (needsNewMissions) {
      const account = await accountStore.getByUserId(userId);
      if (!account) return [];

      userMissions = await this.generateDailyMissions(userId, account.userType);
      userMissionStore.set(userId, userMissions);
    }

    return userMissions.filter((m) => isToday(m.assignedAt));
  }

  /**
   * Generate daily missions
   */
  private async generateDailyMissions(userId: string, userType: UserType): Promise<UserMission[]> {
    const missions: UserMission[] = [];
    const today = startOfDay(new Date());
    const tomorrow = addDays(today, 1);

    // Generate 3 random missions
    const missionTemplates = [
      {
        type: MissionType.COMPLETE_RIDE,
        title: 'Daily Commute',
        description: 'Complete 1 ride today',
        difficulty: MissionDifficulty.EASY,
        targetValue: 1,
        rewards: { points: 25, xp: 15 },
      },
      {
        type: MissionType.COMPLETE_RIDE,
        title: 'Active Day',
        description: 'Complete 3 rides today',
        difficulty: MissionDifficulty.MEDIUM,
        targetValue: 3,
        rewards: { points: 75, xp: 40 },
      },
      {
        type: MissionType.RATE_RIDES,
        title: 'Share Your Experience',
        description: 'Rate your ride today',
        difficulty: MissionDifficulty.EASY,
        targetValue: 1,
        rewards: { points: 20, xp: 10 },
      },
      {
        type: MissionType.PEAK_HOUR_RIDE,
        title: 'Peak Performer',
        description: 'Take a ride during peak hours (7-9am or 5-7pm)',
        difficulty: MissionDifficulty.MEDIUM,
        targetValue: 1,
        rewards: { points: 50, xp: 25 },
      },
    ];

    // Select random missions
    const shuffled = missionTemplates.sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, 3);

    for (const template of selected) {
      const dailyMission: DailyMission = {
        id: uuidv4(),
        title: template.title,
        description: template.description,
        type: template.type,
        difficulty: template.difficulty,
        targetValue: template.targetValue,
        rewards: template.rewards,
        expiresAt: tomorrow,
        userType,
      };

      const userMission: UserMission = {
        id: uuidv4(),
        userId,
        missionId: dailyMission.id,
        mission: dailyMission,
        currentValue: 0,
        completed: false,
        claimed: false,
        assignedAt: new Date(),
      };

      missions.push(userMission);
    }

    return missions;
  }

  /**
   * Update mission progress
   */
  async updateMissionProgress(
    userId: string,
    type: MissionType,
    increment: number = 1
  ): Promise<UserMission[]> {
    const userMissions = await this.getDailyMissions(userId);
    const completedMissions: UserMission[] = [];

    for (const mission of userMissions) {
      if (mission.mission.type === type && !mission.completed) {
        mission.currentValue += increment;

        if (mission.currentValue >= mission.mission.targetValue) {
          mission.completed = true;
          mission.completedAt = new Date();
          completedMissions.push(mission);

          // Notify user
          await notificationClient.notifyMissionCompleted({
            userId,
            missionTitle: mission.mission.title,
            points: mission.mission.rewards.points,
            xp: mission.mission.rewards.xp,
          });
        }
      }
    }

    userMissionStore.set(userId, userMissions);
    return completedMissions;
  }

  /**
   * Claim mission reward
   */
  async claimMissionReward(userId: string, missionId: string): Promise<UserMission> {
    const userMissions = userMissionStore.get(userId) || [];
    const mission = userMissions.find((m) => m.missionId === missionId);

    if (!mission) {
      throw new Error('Mission not found');
    }

    if (!mission.completed) {
      throw new Error('Mission not completed');
    }

    if (mission.claimed) {
      throw new Error('Reward already claimed');
    }

    // Award rewards
    const account = await accountStore.getByUserId(userId);
    if (account) {
      await loyaltyService.earnPoints({
        userId,
        userType: account.userType,
        type: PointsTransactionType.PROMO_BONUS,
        amount: mission.mission.rewards.points,
        referenceId: missionId,
        referenceType: 'mission',
        description: `Mission completed: ${mission.mission.title}`,
      });
    }

    await this.awardXp(userId, mission.mission.rewards.xp, `mission:${missionId}`);

    mission.claimed = true;
    mission.claimedAt = new Date();
    userMissionStore.set(userId, userMissions);

    return mission;
  }

  // ===========================================
  // SPIN WHEEL
  // ===========================================

  /**
   * Get user spin status
   */
  async getSpinStatus(userId: string): Promise<UserSpinStatus> {
    let status = userSpinStore.get(userId);

    if (!status) {
      status = {
        userId,
        freeSpinsAvailable: 1,
        totalSpins: 0,
        totalWinnings: 0,
        spinHistory: [],
      };
      userSpinStore.set(userId, status);
    }

    // Check if free spin should be restored
    if (status.nextFreeSpinAt && new Date() >= status.nextFreeSpinAt) {
      status.freeSpinsAvailable = Math.min(3, status.freeSpinsAvailable + 1);
      status.nextFreeSpinAt = undefined;
    }

    return status;
  }

  /**
   * Spin the wheel
   */
  async spinWheel(userId: string, useFreeSpin: boolean = true): Promise<SpinResult> {
    const status = await this.getSpinStatus(userId);

    if (useFreeSpin) {
      if (status.freeSpinsAvailable <= 0) {
        throw new Error('No free spins available');
      }
      status.freeSpinsAvailable--;
    }

    // Select prize based on probabilities
    const prize = this.selectPrize();

    // Create result
    const result: SpinResult = {
      prizeId: prize.id,
      prize,
      spinTime: new Date(),
      claimed: false,
    };

    // Update status
    status.lastSpinAt = new Date();
    status.totalSpins++;
    status.spinHistory.unshift(result);
    status.spinHistory = status.spinHistory.slice(0, 20); // Keep last 20

    // Set next free spin time (4 hours)
    if (status.freeSpinsAvailable === 0 && !status.nextFreeSpinAt) {
      status.nextFreeSpinAt = addHours(new Date(), 4);
    }

    userSpinStore.set(userId, status);

    // Award prize immediately if it's points or XP
    if (prize.type === 'points' && prize.value > 0) {
      const account = await accountStore.getByUserId(userId);
      if (account) {
        await loyaltyService.earnPoints({
          userId,
          userType: account.userType,
          type: PointsTransactionType.PROMO_BONUS,
          amount: prize.value,
          referenceId: result.prizeId,
          referenceType: 'spin_wheel',
          description: `Spin wheel prize: ${prize.name}`,
        });
        result.claimed = true;
        status.totalWinnings += prize.value;
      }
    } else if (prize.type === 'xp' && prize.value > 0) {
      await this.awardXp(userId, prize.value, 'spin_wheel');
      result.claimed = true;
    }

    userSpinStore.set(userId, status);

    // Publish event
    await eventPublisher.publishSpinWheel({
      userId,
      prizeId: prize.id,
      prizeName: prize.name,
      prizeType: prize.type,
      prizeValue: prize.value,
    });

    logger.info({ userId, prizeId: prize.id, prizeName: prize.name }, 'User spun wheel');

    return result;
  }

  /**
   * Select prize based on probabilities
   */
  private selectPrize(): SpinWheelPrize {
    const totalProbability = SPIN_PRIZES.reduce((sum, p) => sum + p.probability, 0);
    let random = Math.random() * totalProbability;

    for (const prize of SPIN_PRIZES) {
      random -= prize.probability;
      if (random <= 0) {
        return prize;
      }
    }

    return SPIN_PRIZES[SPIN_PRIZES.length - 1];
  }

  /**
   * Get spin wheel prizes
   */
  getSpinPrizes(): SpinWheelPrize[] {
    return SPIN_PRIZES;
  }

  // ===========================================
  // HELPER - Process ride completion for gamification
  // ===========================================

  /**
   * Process ride completion for all gamification systems
   */
  async processRideCompletion(
    userId: string,
    rideId: string,
    rideData: {
      fare: number;
      rating?: number;
      isPeakHour?: boolean;
      isNightRide?: boolean;
    }
  ): Promise<{
    xpEarned: number;
    achievementsUnlocked: UserAchievement[];
    missionsCompleted: UserMission[];
    leveledUp: boolean;
    newLevel?: number;
  }> {
    // Award XP for ride
    const baseXp = Math.round(rideData.fare * 0.5); // 0.5 XP per unit spent
    const { xpAwarded, leveledUp, newLevel } = await this.awardXp(
      userId,
      baseXp,
      `ride:${rideId}`
    );

    // Check achievements
    const achievementsUnlocked = await this.checkAchievements(userId);

    // Update missions
    let missionsCompleted: UserMission[] = [];
    missionsCompleted = await this.updateMissionProgress(
      userId,
      MissionType.COMPLETE_RIDE
    );

    if (rideData.rating) {
      const ratingMissions = await this.updateMissionProgress(
        userId,
        MissionType.RATE_RIDES
      );
      missionsCompleted = [...missionsCompleted, ...ratingMissions];
    }

    if (rideData.isPeakHour) {
      const peakMissions = await this.updateMissionProgress(
        userId,
        MissionType.PEAK_HOUR_RIDE
      );
      missionsCompleted = [...missionsCompleted, ...peakMissions];
    }

    return {
      xpEarned: xpAwarded,
      achievementsUnlocked,
      missionsCompleted,
      leveledUp,
      newLevel,
    };
  }
}

export const gamificationService = new GamificationService();
