import { Kafka, Producer, CompressionTypes } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { KafkaEvent, KafkaEventType } from '../types/index';

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let producer: Producer;

export async function initializeProducer(): Promise<void> {
  producer = kafka.producer({
    allowAutoTopicCreation: true,
  });

  await producer.connect();
  logger.info('Kafka producer connected');
}

export async function disconnectProducer(): Promise<void> {
  if (producer) {
    await producer.disconnect();
    logger.info('Kafka producer disconnected');
  }
}

const TOPICS = {
  MATCHING_EVENTS: 'matching.events',
  DRIVER_EVENTS: 'driver.events',
};

export const eventPublisher = {
  async publish(topic: string, event: KafkaEvent): Promise<void> {
    if (!producer) {
      logger.warn('Kafka producer not initialized');
      return;
    }

    try {
      await producer.send({
        topic,
        compression: CompressionTypes.GZIP,
        messages: [
          {
            key: event.eventId,
            value: JSON.stringify(event),
            headers: {
              eventType: event.eventType,
              timestamp: event.timestamp.toISOString(),
            },
          },
        ],
      });
    } catch (error) {
      logger.error({ error, topic }, 'Failed to publish event');
    }
  },

  async publishDriversFound(rideId: string, drivers: any[]): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KafkaEventType.MATCH_FOUND,
      timestamp: new Date(),
      data: { rideId, drivers },
    };

    await this.publish(TOPICS.MATCHING_EVENTS, event);
  },

  async publishNoDriversFound(rideId: string, reason: string): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KafkaEventType.MATCH_FAILED,
      timestamp: new Date(),
      data: { rideId, reason },
    };

    await this.publish(TOPICS.MATCHING_EVENTS, event);
  },

  async publishRideAssigned(rideId: string, driverId: string): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KafkaEventType.RIDE_ASSIGNED,
      timestamp: new Date(),
      data: { rideId, driverId },
    };

    await this.publish(TOPICS.MATCHING_EVENTS, event);
  },

  async publishRideCancelled(rideId: string, driverId?: string): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KafkaEventType.RIDE_CANCELLED,
      timestamp: new Date(),
      data: { rideId, driverId },
    };

    await this.publish(TOPICS.MATCHING_EVENTS, event);
  },

  async publishDriverLocationUpdated(driverId: string, location: any): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KafkaEventType.DRIVER_LOCATION_UPDATED,
      timestamp: new Date(),
      data: { driverId, location },
    };

    await this.publish(TOPICS.DRIVER_EVENTS, event);
  },
};
