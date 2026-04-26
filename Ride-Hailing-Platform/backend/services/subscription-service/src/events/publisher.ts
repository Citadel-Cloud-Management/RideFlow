import { Kafka, Producer } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  SubscriptionCreatedEvent,
  SubscriptionCancelledEvent,
  SubscriptionRenewedEvent,
  PaymentFailedEvent,
  PlanChangedEvent,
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
   * Publish subscription created event
   */
  async publishSubscriptionCreated(event: SubscriptionCreatedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'subscription.created',
        messages: [
          {
            key: event.subscriptionId,
            value: JSON.stringify({
              eventType: 'subscription.created',
              eventId: `sub_created_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ subscriptionId: event.subscriptionId }, 'Published subscription.created event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish subscription.created event');
    }
  },

  /**
   * Publish subscription cancelled event
   */
  async publishSubscriptionCancelled(event: SubscriptionCancelledEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'subscription.cancelled',
        messages: [
          {
            key: event.subscriptionId,
            value: JSON.stringify({
              eventType: 'subscription.cancelled',
              eventId: `sub_cancelled_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ subscriptionId: event.subscriptionId }, 'Published subscription.cancelled event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish subscription.cancelled event');
    }
  },

  /**
   * Publish subscription renewed event
   */
  async publishSubscriptionRenewed(event: SubscriptionRenewedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'subscription.renewed',
        messages: [
          {
            key: event.subscriptionId,
            value: JSON.stringify({
              eventType: 'subscription.renewed',
              eventId: `sub_renewed_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ subscriptionId: event.subscriptionId }, 'Published subscription.renewed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish subscription.renewed event');
    }
  },

  /**
   * Publish payment failed event
   */
  async publishPaymentFailed(event: PaymentFailedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'subscription.payment_failed',
        messages: [
          {
            key: event.subscriptionId,
            value: JSON.stringify({
              eventType: 'subscription.payment_failed',
              eventId: `payment_failed_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug({ subscriptionId: event.subscriptionId }, 'Published payment_failed event');
    } catch (error) {
      logger.error({ error }, 'Failed to publish payment_failed event');
    }
  },

  /**
   * Publish plan changed event (upgrade/downgrade)
   */
  async publishPlanChanged(event: PlanChangedEvent): Promise<void> {
    try {
      await producer.send({
        topic: 'subscription.plan_changed',
        messages: [
          {
            key: event.subscriptionId,
            value: JSON.stringify({
              eventType: 'subscription.plan_changed',
              eventId: `plan_changed_${Date.now()}`,
              timestamp: new Date().toISOString(),
              data: event,
            }),
          },
        ],
      });
      logger.debug(
        {
          subscriptionId: event.subscriptionId,
          oldPlan: event.oldPlan,
          newPlan: event.newPlan,
          changeType: event.changeType,
        },
        'Published plan_changed event'
      );
    } catch (error) {
      logger.error({ error }, 'Failed to publish plan_changed event');
    }
  },
};
