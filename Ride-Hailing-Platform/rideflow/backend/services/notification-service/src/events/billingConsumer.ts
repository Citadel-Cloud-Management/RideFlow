import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { config } from '../config';
import { logger } from '../config/logger';
import {
  billingNotificationService,
  TrialStartingEvent,
  TrialEndingEvent,
  PaymentSucceededEvent,
  PaymentFailedEvent,
  SubscriptionUpgradedEvent,
  SubscriptionDowngradedEvent,
  SubscriptionCancelledEvent,
  InvoiceCreatedEvent,
} from '../services/billingNotificationService';

const TOPIC = 'billing-events';
const GROUP_ID = 'notification-service.billing-events';

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let consumer: Consumer | null = null;

// ---------------------------------------------------------------------------
// Event type → handler mapping
// ---------------------------------------------------------------------------

type BillingEventType =
  | 'billing.trial_starting'
  | 'billing.trial_ending'
  | 'billing.payment_succeeded'
  | 'billing.payment_failed'
  | 'billing.subscription_upgraded'
  | 'billing.subscription_downgraded'
  | 'billing.subscription_cancelled'
  | 'billing.invoice_created';

async function routeEvent(eventType: BillingEventType, data: unknown): Promise<void> {
  switch (eventType) {
    case 'billing.trial_starting':
      await billingNotificationService.handleTrialStarting(data as TrialStartingEvent);
      break;
    case 'billing.trial_ending':
      await billingNotificationService.handleTrialEnding(data as TrialEndingEvent);
      break;
    case 'billing.payment_succeeded':
      await billingNotificationService.handlePaymentSucceeded(data as PaymentSucceededEvent);
      break;
    case 'billing.payment_failed':
      await billingNotificationService.handlePaymentFailed(data as PaymentFailedEvent);
      break;
    case 'billing.subscription_upgraded':
      await billingNotificationService.handleSubscriptionUpgraded(data as SubscriptionUpgradedEvent);
      break;
    case 'billing.subscription_downgraded':
      await billingNotificationService.handleSubscriptionDowngraded(data as SubscriptionDowngradedEvent);
      break;
    case 'billing.subscription_cancelled':
      await billingNotificationService.handleSubscriptionCancelled(data as SubscriptionCancelledEvent);
      break;
    case 'billing.invoice_created':
      await billingNotificationService.handleInvoiceCreated(data as InvoiceCreatedEvent);
      break;
    default: {
      const _exhaustive: never = eventType;
      logger.warn({ eventType: _exhaustive }, 'Unhandled billing event type');
    }
  }
}

// ---------------------------------------------------------------------------
// Consumer lifecycle
// ---------------------------------------------------------------------------

export async function initializeBillingConsumer(): Promise<void> {
  if (consumer) return;

  consumer = kafka.consumer({ groupId: GROUP_ID });
  await consumer.connect();
  await consumer.subscribe({ topic: TOPIC, fromBeginning: false });

  await consumer.run({
    eachMessage: async (payload: EachMessagePayload) => {
      const { message, partition, heartbeat } = payload;

      try {
        const eventData = JSON.parse(message.value?.toString() || '{}');
        const eventType = (
          message.headers?.eventType?.toString() ?? eventData.eventType
        ) as BillingEventType | undefined;

        if (!eventType) {
          logger.warn(
            { offset: message.offset, partition },
            'Billing event missing eventType — skipping',
          );
          return;
        }

        const tenantId: string | undefined = eventData.tenantId;

        logger.info(
          { eventType, tenantId, partition, offset: message.offset },
          'Processing billing event',
        );

        await routeEvent(eventType, eventData);

        // Keep the broker happy on longer processing chains
        await heartbeat();
      } catch (error) {
        logger.error(
          { error, partition, offset: message.offset },
          'Failed to process billing event',
        );
        // Non-retryable errors are logged and the offset advances.
        // A dead-letter-queue strategy can be layered on top when needed.
      }
    },
  });

  logger.info({ topic: TOPIC, groupId: GROUP_ID }, 'Billing Kafka consumer started');
}

export async function disconnectBillingConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    consumer = null;
    logger.info('Billing Kafka consumer disconnected');
  }
}
