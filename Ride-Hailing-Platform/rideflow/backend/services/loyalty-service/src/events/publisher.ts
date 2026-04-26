import { Kafka, Producer } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  PointsEarnedEvent,
  TierChangedEvent,
  ChallengeCompletedEvent,
  RewardRedeemedEvent,
  AchievementUnlockedEvent,
  LevelUpEvent,
  MissionCompletedEvent,
  SpinWheelEvent,
} from '../types/index';

// ===========================================
// KAFKA PRODUCER
// ===========================================

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let producer: Producer;

export async function initializeProducer(): Promise<void> {
  producer = kafka.producer();
  await producer.connect();
  logger.info('Kafka producer connected');
}

export async function disconnectProducer(): Promise<void> {
  if (producer) {
    await producer.disconnect();
    logger.info('Kafka producer disconnected');
  }
}

// ===========================================
// EVENT PUBLISHER
// ===========================================

export const eventPublisher = {
  /**
   * Publish points earned event
   */
  async publishPointsEarned(event: PointsEarnedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'loyalty.points_earned',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'loyalty.points_earned',
              eventId: `points_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId }, 'Published points_earned event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish points_earned event');
    }
  },

  /**
   * Publish tier changed event
   */
  async publishTierChanged(event: TierChangedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'loyalty.tier_changed',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'loyalty.tier_changed',
              eventId: `tier_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId }, 'Published tier_changed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish tier_changed event');
    }
  },

  /**
   * Publish challenge completed event
   */
  async publishChallengeCompleted(event: ChallengeCompletedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'loyalty.challenge_completed',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'loyalty.challenge_completed',
              eventId: `challenge_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId }, 'Published challenge_completed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish challenge_completed event');
    }
  },

  /**
   * Publish reward redeemed event
   */
  async publishRewardRedeemed(event: RewardRedeemedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'loyalty.reward_redeemed',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'loyalty.reward_redeemed',
              eventId: `reward_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId }, 'Published reward_redeemed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish reward_redeemed event');
    }
  },

  // ===========================================
  // GAMIFICATION EVENTS
  // ===========================================

  /**
   * Publish achievement unlocked event
   */
  async publishAchievementUnlocked(event: AchievementUnlockedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'gamification.achievement_unlocked',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'gamification.achievement_unlocked',
              eventId: `achievement_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId, achievement: event.achievementName }, 'Published achievement_unlocked event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish achievement_unlocked event');
    }
  },

  /**
   * Publish level up event
   */
  async publishLevelUp(event: LevelUpEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'gamification.level_up',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'gamification.level_up',
              eventId: `levelup_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId, newLevel: event.newLevel }, 'Published level_up event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish level_up event');
    }
  },

  /**
   * Publish mission completed event
   */
  async publishMissionCompleted(event: MissionCompletedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'gamification.mission_completed',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'gamification.mission_completed',
              eventId: `mission_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId, mission: event.missionTitle }, 'Published mission_completed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish mission_completed event');
    }
  },

  /**
   * Publish spin wheel event
   */
  async publishSpinWheel(event: SpinWheelEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'gamification.spin_wheel',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify({
              eventType: 'gamification.spin_wheel',
              eventId: `spin_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ userId: event.userId, prize: event.prizeName }, 'Published spin_wheel event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish spin_wheel event');
    }
  },
};
