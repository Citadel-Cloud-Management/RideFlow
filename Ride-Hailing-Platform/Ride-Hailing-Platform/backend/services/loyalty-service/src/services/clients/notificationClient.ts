import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';
import { LoyaltyTier } from '../../types/index';

const client = axios.create({
  baseURL: config.services.notification,
  timeout: 5000,
});

export const notificationClient = {
  /**
   * Notify user of tier change
   */
  async notifyTierChanged(params: {
    userId: string;
    oldTier: LoyaltyTier;
    newTier: LoyaltyTier;
    tierName: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Tier Upgrade!',
        body: `Congratulations! You've been upgraded to ${params.tierName} tier. Enjoy your new benefits!`,
        data: {
          type: 'tier_upgraded',
          oldTier: params.oldTier,
          newTier: params.newTier,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send tier changed notification');
    }
  },

  /**
   * Notify user of reward redemption
   */
  async notifyRewardRedeemed(params: {
    userId: string;
    rewardName: string;
    code: string;
    expiresAt: Date;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Reward Redeemed!',
        body: `Your ${params.rewardName} is ready to use. Code: ${params.code}`,
        data: {
          type: 'reward_redeemed',
          rewardName: params.rewardName,
          code: params.code,
          expiresAt: params.expiresAt.toISOString(),
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send reward redeemed notification');
    }
  },

  /**
   * Notify user of challenge completion
   */
  async notifyChallengeCompleted(params: {
    userId: string;
    challengeTitle: string;
    pointsEarned: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Challenge Complete!',
        body: `You completed "${params.challengeTitle}" and earned ${params.pointsEarned} points!`,
        data: {
          type: 'challenge_completed',
          challengeTitle: params.challengeTitle,
          pointsEarned: params.pointsEarned,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send challenge completed notification');
    }
  },

  /**
   * Notify user of referral completion
   */
  async notifyReferralCompleted(params: {
    userId: string;
    points: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Referral Bonus!',
        body: `Your friend completed their first ride! You earned ${params.points} points.`,
        data: {
          type: 'referral_completed',
          points: params.points,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send referral completed notification');
    }
  },

  /**
   * Notify user of streak milestone
   */
  async notifyStreakMilestone(params: {
    userId: string;
    streak: number;
    bonusPoints: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `${params.streak}-Day Streak!`,
        body: `You're on fire! Keep riding to earn more bonus points.`,
        data: {
          type: 'streak_milestone',
          streak: params.streak,
          bonusPoints: params.bonusPoints,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send streak milestone notification');
    }
  },

  /**
   * Notify user of points expiring
   */
  async notifyPointsExpiring(params: {
    userId: string;
    points: number;
    expiresAt: Date;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Points Expiring Soon',
        body: `${params.points} points will expire on ${params.expiresAt.toLocaleDateString()}. Use them before they're gone!`,
        data: {
          type: 'points_expiring',
          points: params.points,
          expiresAt: params.expiresAt.toISOString(),
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send points expiring notification');
    }
  },

  /**
   * Send weekly summary
   */
  async sendWeeklySummary(params: {
    userId: string;
    pointsEarned: number;
    currentPoints: number;
    tier: string;
    rank?: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Your Weekly Rewards Summary',
        body: `You earned ${params.pointsEarned} points this week! Current balance: ${params.currentPoints}`,
        data: {
          type: 'weekly_summary',
          pointsEarned: params.pointsEarned,
          currentPoints: params.currentPoints,
          tier: params.tier,
          rank: params.rank,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send weekly summary notification');
    }
  },

  // ===========================================
  // GAMIFICATION NOTIFICATIONS
  // ===========================================

  /**
   * Notify user of level up
   */
  async notifyLevelUp(params: {
    userId: string;
    newLevel: number;
    title: string;
    unlocks: string[];
  }): Promise<void> {
    try {
      const unlocksText = params.unlocks.length > 0
        ? ` You unlocked: ${params.unlocks.join(', ')}`
        : '';

      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `Level Up! You're now Level ${params.newLevel}`,
        body: `Congratulations, ${params.title}!${unlocksText}`,
        data: {
          type: 'level_up',
          level: params.newLevel,
          title: params.title,
          unlocks: params.unlocks,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send level up notification');
    }
  },

  /**
   * Notify user of achievement unlocked
   */
  async notifyAchievementUnlocked(params: {
    userId: string;
    achievementName: string;
    rarity: string;
    points: number;
    xp: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `Achievement Unlocked!`,
        body: `You earned "${params.achievementName}" (${params.rarity}). +${params.points} points, +${params.xp} XP`,
        data: {
          type: 'achievement_unlocked',
          achievementName: params.achievementName,
          rarity: params.rarity,
          points: params.points,
          xp: params.xp,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send achievement notification');
    }
  },

  /**
   * Notify user of mission completion
   */
  async notifyMissionCompleted(params: {
    userId: string;
    missionTitle: string;
    points: number;
    xp: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `Mission Complete!`,
        body: `You completed "${params.missionTitle}". Claim your reward: +${params.points} points, +${params.xp} XP`,
        data: {
          type: 'mission_completed',
          missionTitle: params.missionTitle,
          points: params.points,
          xp: params.xp,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send mission notification');
    }
  },

  /**
   * Notify user of daily missions available
   */
  async notifyDailyMissionsAvailable(params: {
    userId: string;
    missionCount: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `New Daily Missions!`,
        body: `${params.missionCount} new missions are waiting for you. Complete them to earn rewards!`,
        data: {
          type: 'daily_missions_available',
          missionCount: params.missionCount,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send daily missions notification');
    }
  },

  /**
   * Notify user of free spin available
   */
  async notifyFreeSpinAvailable(params: {
    userId: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: `Free Spin Ready!`,
        body: `Your free spin has recharged. Spin the wheel now for a chance to win rewards!`,
        data: {
          type: 'free_spin_available',
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send free spin notification');
    }
  },
};
