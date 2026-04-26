import { Kafka, Producer, ProducerRecord, Message } from 'kafkajs';
import { logger } from '../config/logger';

/**
 * Kafka event types for sustainability service
 */
export enum SustainabilityEventType {
  // Green Credits Events
  CREDITS_EARNED = 'sustainability.credits.earned',
  CREDITS_REDEEMED = 'sustainability.credits.redeemed',
  LEVEL_UP = 'sustainability.level.upgraded',

  // Carbon Tracking Events
  EMISSIONS_TRACKED = 'sustainability.emissions.tracked',
  CARBON_GOAL_ACHIEVED = 'sustainability.carbon.goal_achieved',

  // EV Events
  EV_VEHICLE_REGISTERED = 'sustainability.ev.vehicle_registered',
  EV_RIDE_COMPLETED = 'sustainability.ev.ride_completed',
  CHARGING_SESSION_STARTED = 'sustainability.charging.session_started',
  CHARGING_SESSION_COMPLETED = 'sustainability.charging.session_completed',

  // Tree Planting Events
  TREE_PLANTED = 'sustainability.tree.planted',
  PLANTING_CONFIRMED = 'sustainability.tree.confirmed',

  // Achievements
  ACHIEVEMENT_UNLOCKED = 'sustainability.achievement.unlocked',
  MILESTONE_REACHED = 'sustainability.milestone.reached',

  // Rewards
  REWARD_REDEEMED = 'sustainability.reward.redeemed',
}

/**
 * Event payload interfaces
 */
export interface GreenCreditsEarnedEvent {
  userId: string;
  userType: string;
  amount: number;
  source: string;
  description: string;
  newBalance: number;
  timestamp: Date;
}

export interface EmissionsTrackedEvent {
  userId: string;
  userType: string;
  distanceKm: number;
  emissionsKg: number;
  emissionsSavedKg: number;
  isEV: boolean;
  isPooled: boolean;
  timestamp: Date;
}

export interface TreePlantedEvent {
  plantingId: string;
  userId: string;
  treesPlanted: number;
  creditsUsed: number;
  location: string;
  projectName: string;
  co2OffsetKgPerYear: number;
  timestamp: Date;
}

export interface AchievementUnlockedEvent {
  userId: string;
  achievementId: string;
  achievementName: string;
  creditsAwarded: number;
  timestamp: Date;
}

export interface ChargingSessionEvent {
  sessionId: string;
  driverId: string;
  stationId: string;
  vehicleId: string;
  energyConsumedKwh?: number;
  greenCreditsEarned?: number;
  timestamp: Date;
}

/**
 * Kafka Producer wrapper for sustainability events
 */
export class KafkaProducer {
  private kafka: Kafka;
  private producer: Producer;
  private isConnected: boolean = false;

  constructor() {
    // Initialize Kafka client
    this.kafka = new Kafka({
      clientId: 'sustainability-service',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  /**
   * Connect to Kafka
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    try {
      await this.producer.connect();
      this.isConnected = true;
      logger.info('Kafka producer connected successfully');
    } catch (error) {
      logger.error({ error }, 'Failed to connect to Kafka');
      // In development, don't throw error - allow service to run without Kafka
      if (process.env.NODE_ENV === 'production') {
        throw error;
      }
    }
  }

  /**
   * Disconnect from Kafka
   */
  async disconnect(): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      await this.producer.disconnect();
      this.isConnected = false;
      logger.info('Kafka producer disconnected');
    } catch (error) {
      logger.error({ error }, 'Error disconnecting from Kafka');
    }
  }

  /**
   * Publish an event to Kafka
   */
  async publishEvent<T = any>(
    eventType: SustainabilityEventType,
    payload: T,
    key?: string
  ): Promise<void> {
    // If not connected and not in production, just log and return
    if (!this.isConnected) {
      logger.debug({ eventType, payload }, 'Kafka not connected. Event would be published');

      if (process.env.NODE_ENV !== 'production') {
        return;
      }

      // In production, try to connect
      await this.connect();
    }

    try {
      const message: Message = {
        key: key || undefined,
        value: JSON.stringify({
          type: eventType,
          payload,
          timestamp: new Date().toISOString(),
          service: 'sustainability-service',
        }),
        headers: {
          'event-type': eventType,
          'service': 'sustainability-service',
        },
      };

      const record: ProducerRecord = {
        topic: 'sustainability-events',
        messages: [message],
      };

      await this.producer.send(record);

      logger.debug({ eventType, key }, 'Event published');
    } catch (error) {
      logger.error({ error }, 'Failed to publish event');
      // Don't throw in development to prevent service crashes
      if (process.env.NODE_ENV === 'production') {
        throw error;
      }
    }
  }

  /**
   * Publish batch of events
   */
  async publishBatch(events: Array<{
    eventType: SustainabilityEventType;
    payload: any;
    key?: string;
  }>): Promise<void> {
    if (!this.isConnected) {
      logger.debug({ eventCount: events.length }, 'Kafka not connected. Batch events would be published');
      if (process.env.NODE_ENV !== 'production') {
        return;
      }
      await this.connect();
    }

    try {
      const messages: Message[] = events.map(event => ({
        key: event.key || undefined,
        value: JSON.stringify({
          type: event.eventType,
          payload: event.payload,
          timestamp: new Date().toISOString(),
          service: 'sustainability-service',
        }),
        headers: {
          'event-type': event.eventType,
          'service': 'sustainability-service',
        },
      }));

      await this.producer.send({
        topic: 'sustainability-events',
        messages,
      });

      logger.debug({ eventCount: events.length }, 'Published events in batch');
    } catch (error) {
      logger.error({ error }, 'Failed to publish batch');
      if (process.env.NODE_ENV === 'production') {
        throw error;
      }
    }
  }

  // ============================================
  // Convenience methods for common events
  // ============================================

  async publishCreditsEarned(data: GreenCreditsEarnedEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.CREDITS_EARNED,
      data,
      data.userId
    );
  }

  async publishEmissionsTracked(data: EmissionsTrackedEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.EMISSIONS_TRACKED,
      data,
      data.userId
    );
  }

  async publishTreePlanted(data: TreePlantedEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.TREE_PLANTED,
      data,
      data.userId
    );
  }

  async publishAchievementUnlocked(data: AchievementUnlockedEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.ACHIEVEMENT_UNLOCKED,
      data,
      data.userId
    );
  }

  async publishChargingSessionStarted(data: ChargingSessionEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.CHARGING_SESSION_STARTED,
      data,
      data.driverId
    );
  }

  async publishChargingSessionCompleted(data: ChargingSessionEvent): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.CHARGING_SESSION_COMPLETED,
      data,
      data.driverId
    );
  }

  async publishEVRideCompleted(data: {
    userId: string;
    rideId: string;
    distanceKm: number;
    creditsEarned: number;
    emissionsSaved: number;
  }): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.EV_RIDE_COMPLETED,
      data,
      data.userId
    );
  }

  async publishLevelUp(data: {
    userId: string;
    oldLevel: string;
    newLevel: string;
    totalCredits: number;
  }): Promise<void> {
    await this.publishEvent(
      SustainabilityEventType.LEVEL_UP,
      data,
      data.userId
    );
  }
}

// Singleton instance
let kafkaProducerInstance: KafkaProducer | null = null;

/**
 * Get the Kafka producer singleton instance
 */
export const getKafkaProducer = (): KafkaProducer => {
  if (!kafkaProducerInstance) {
    kafkaProducerInstance = new KafkaProducer();
  }
  return kafkaProducerInstance;
};

/**
 * Initialize Kafka producer on service startup
 */
export const initializeKafka = async (): Promise<void> => {
  const producer = getKafkaProducer();
  await producer.connect();
};

/**
 * Cleanup Kafka producer on service shutdown
 */
export const cleanupKafka = async (): Promise<void> => {
  if (kafkaProducerInstance) {
    await kafkaProducerInstance.disconnect();
    kafkaProducerInstance = null;
  }
};
