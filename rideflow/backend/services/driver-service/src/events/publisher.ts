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
              eventId: "evt_" + Date.now(),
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

  async publishDocumentSubmitted(data: { driverId: string; documentId: string; documentType: string }): Promise<void> {
    await this.publish('driver.document.submitted', {
      eventType: 'driver.document_submitted',
      ...data,
    });
  },

  async publishDocumentVerified(data: {
    driverId: string;
    documentId: string;
    documentType: string;
    status: string;
    isAutomatic: boolean;
    reviewerId?: string;
  }): Promise<void> {
    await this.publish('driver.document.verified', {
      eventType: 'driver.document_verified',
      ...data,
    });
  },

  async publishDocumentExpiring(data: {
    driverId: string;
    documentId: string;
    documentType: string;
    expiryDate: Date;
    daysUntilExpiry: number;
  }): Promise<void> {
    await this.publish('driver.document.expiring', {
      eventType: 'driver.document_expiring',
      ...data,
    });
  },

  async publishDriverApproved(data: { driverId: string; approvedAt: Date }): Promise<void> {
    await this.publish('driver.approved', {
      eventType: 'driver.approved',
      ...data,
    });
  },
};
