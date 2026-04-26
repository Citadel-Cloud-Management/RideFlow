import { Kafka, Producer, CompressionTypes } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';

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
  }
}

export const eventPublisher = {
  async publish(topic: string, data: any): Promise<void> {
    if (!producer) return;

    try {
      await producer.send({
        topic,
        compression: CompressionTypes.GZIP,
        messages: [
          {
            key: data.driverId || data.eventId,
            value: JSON.stringify({
              eventId: `evt_${Date.now()}`,
              timestamp: new Date(),
              ...data,
            }),
          },
        ],
      });
    } catch (error) {
      logger.error({ error, topic }, 'Failed to publish event');
    }
  },

  async publishDriverLocationUpdated(driverId: string, location: any): Promise<void> {
    await this.publish('driver.location', {
      eventType: 'driver.location_updated',
      driverId,
      location: location,
      status: location.status,
      vehicleType: location.vehicleType,
    });
  },

  async publishDriverStatusChanged(driverId: string, status: string, vehicleType: string): Promise<void> {
    await this.publish('driver.status', {
      eventType: 'driver.status_changed',
      driverId,
      status,
      vehicleType,
    });
  },
};
