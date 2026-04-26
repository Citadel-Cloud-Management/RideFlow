import { Kafka, Producer } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  NegotiationCreatedEvent,
  DriverOfferReceivedEvent,
  OfferAcceptedEvent,
  NegotiationExpiredEvent,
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
   * Publish negotiation created event
   */
  async publishNegotiationCreated(event: NegotiationCreatedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'negotiation.created',
        messages: [
          {
            key: event.negotiationId,
            value: JSON.stringify({
              eventType: 'negotiation.created',
              eventId: `neg_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ negotiationId: event.negotiationId }, 'Published negotiation.created event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish negotiation.created event');
    }
  },

  /**
   * Publish offer received event
   */
  async publishOfferReceived(event: DriverOfferReceivedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'negotiation.offer_received',
        messages: [
          {
            key: event.negotiationId,
            value: JSON.stringify({
              eventType: 'negotiation.offer_received',
              eventId: `offer_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ negotiationId: event.negotiationId }, 'Published offer_received event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish offer_received event');
    }
  },

  /**
   * Publish offer accepted event
   */
  async publishOfferAccepted(event: OfferAcceptedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'negotiation.offer_accepted',
        messages: [
          {
            key: event.negotiationId,
            value: JSON.stringify({
              eventType: 'negotiation.offer_accepted',
              eventId: `accept_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ negotiationId: event.negotiationId }, 'Published offer_accepted event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish offer_accepted event');
    }
  },

  /**
   * Publish negotiation expired event
   */
  async publishNegotiationExpired(event: NegotiationExpiredEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'negotiation.expired',
        messages: [
          {
            key: event.negotiationId,
            value: JSON.stringify({
              eventType: 'negotiation.expired',
              eventId: `exp_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ negotiationId: event.negotiationId }, 'Published negotiation.expired event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish negotiation.expired event');
    }
  },
};
