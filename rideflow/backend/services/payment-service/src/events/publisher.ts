import { Kafka, Producer, ProducerRecord } from 'kafkajs';
import { config } from '../config';
import { logger } from '../config/logger';

const kafka = new Kafka({
  clientId: 'payment-service',
  brokers: config.kafka.brokers,
});

let producer: Producer | null = null;

export const PaymentEvents = {
  PAYMENT_INITIATED: 'payment.initiated',
  PAYMENT_COMPLETED: 'payment.completed',
  PAYMENT_FAILED: 'payment.failed',
  REFUND_INITIATED: 'refund.initiated',
  REFUND_COMPLETED: 'refund.completed',
  REFUND_FAILED: 'refund.failed',
  WALLET_TOPPED_UP: 'wallet.topped_up',
  WALLET_DEBITED: 'wallet.debited',
  PAYOUT_INITIATED: 'payout.initiated',
  PAYOUT_COMPLETED: 'payout.completed',
} as const;

export type PaymentEventType = typeof PaymentEvents[keyof typeof PaymentEvents];

interface PaymentEventPayload {
  eventType: PaymentEventType;
  transactionId: string;
  userId: string;
  amount: number;
  currency: string;
  provider?: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

export async function initializeProducer(): Promise<void> {
  if (producer) return;

  producer = kafka.producer();
  await producer.connect();
  logger.info('Payment Kafka producer connected');
}

export async function publishPaymentEvent(
  eventType: PaymentEventType,
  payload: Omit<PaymentEventPayload, 'eventType' | 'timestamp'>
): Promise<void> {
  if (!producer) {
    logger.warn('Kafka producer not initialized, skipping event publish');
    return;
  }

  const event: PaymentEventPayload = {
    ...payload,
    eventType,
    timestamp: new Date().toISOString(),
  };

  const record: ProducerRecord = {
    topic: 'payment-events',
    messages: [
      {
        key: payload.transactionId,
        value: JSON.stringify(event),
        headers: {
          eventType,
          correlationId: payload.transactionId,
        },
      },
    ],
  };

  try {
    await producer.send(record);
    logger.info({ eventType, transactionId: payload.transactionId }, 'Payment event published');
  } catch (error) {
    logger.error({ error, eventType }, 'Failed to publish payment event');
    throw error;
  }
}

export async function disconnectProducer(): Promise<void> {
  if (producer) {
    await producer.disconnect();
    producer = null;
    logger.info('Payment Kafka producer disconnected');
  }
}
