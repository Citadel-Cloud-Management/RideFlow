import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { config } from '../config';
import { logger } from '../config/logger';
import { notificationService } from '../services/notificationService';

const kafka = new Kafka({
  clientId: 'notification-service',
  brokers: config.kafka.brokers,
});

let consumer: Consumer | null = null;

const TOPICS = [
  'ride-events',
  'payment-events',
  'user-events',
  'driver-events',
];

interface RideEvent {
  eventType: string;
  rideId: string;
  riderId: string;
  driverId?: string;
  status: string;
  timestamp: string;
}

interface PaymentEvent {
  eventType: string;
  transactionId: string;
  userId: string;
  amount: number;
  currency: string;
  timestamp: string;
}

export async function initializeConsumer(): Promise<void> {
  if (consumer) return;

  consumer = kafka.consumer({ groupId: 'notification-service-group' });
  await consumer.connect();

  await consumer.subscribe({ topics: TOPICS, fromBeginning: false });

  await consumer.run({
    eachMessage: async (payload: EachMessagePayload) => {
      const { topic, message } = payload;

      try {
        const eventData = JSON.parse(message.value?.toString() || '{}');
        const eventType = message.headers?.eventType?.toString();

        logger.info({ topic, eventType }, 'Processing notification event');

        switch (topic) {
          case 'ride-events':
            await handleRideEvent(eventData as RideEvent);
            break;
          case 'payment-events':
            await handlePaymentEvent(eventData as PaymentEvent);
            break;
          case 'user-events':
            await handleUserEvent(eventData);
            break;
          case 'driver-events':
            await handleDriverEvent(eventData);
            break;
        }
      } catch (error) {
        logger.error({ error, topic }, 'Failed to process notification event');
      }
    },
  });

  logger.info('Notification Kafka consumer started');
}

async function handleRideEvent(event: RideEvent): Promise<void> {
  const { eventType, riderId, driverId, rideId } = event;

  switch (eventType) {
    case 'ride.driver_assigned':
      await notificationService.sendPush({
        userId: riderId,
        title: 'Driver Assigned',
        body: 'Your driver is on the way!',
        data: { rideId, type: 'ride_update' },
      });
      break;

    case 'ride.driver_arrived':
      await notificationService.sendPush({
        userId: riderId,
        title: 'Driver Arrived',
        body: 'Your driver has arrived at the pickup location.',
        data: { rideId, type: 'ride_update' },
      });
      break;

    case 'ride.started':
      await notificationService.sendPush({
        userId: riderId,
        title: 'Ride Started',
        body: 'Your ride has begun. Enjoy your trip!',
        data: { rideId, type: 'ride_update' },
      });
      break;

    case 'ride.completed':
      await notificationService.sendPush({
        userId: riderId,
        title: 'Ride Completed',
        body: 'Your ride has ended. Thank you for riding with us!',
        data: { rideId, type: 'ride_complete' },
      });
      if (driverId) {
        await notificationService.sendPush({
          userId: driverId,
          title: 'Ride Completed',
          body: 'Great job! Ride completed successfully.',
          data: { rideId, type: 'ride_complete' },
        });
      }
      break;

    case 'ride.cancelled':
      if (driverId) {
        await notificationService.sendPush({
          userId: driverId,
          title: 'Ride Cancelled',
          body: 'The ride has been cancelled by the rider.',
          data: { rideId, type: 'ride_cancelled' },
        });
      }
      break;
  }
}

async function handlePaymentEvent(event: PaymentEvent): Promise<void> {
  const { eventType, userId, amount, currency } = event;

  switch (eventType) {
    case 'payment.completed':
      await notificationService.sendPush({
        userId,
        title: 'Payment Successful',
        body: `Payment of ${currency} ${amount.toFixed(2)} completed.`,
        data: { type: 'payment_success' },
      });
      break;

    case 'payment.failed':
      await notificationService.sendPush({
        userId,
        title: 'Payment Failed',
        body: 'Your payment could not be processed. Please try again.',
        data: { type: 'payment_failed' },
      });
      break;

    case 'refund.completed':
      await notificationService.sendPush({
        userId,
        title: 'Refund Processed',
        body: `Refund of ${currency} ${amount.toFixed(2)} has been processed.`,
        data: { type: 'refund_success' },
      });
      break;

    case 'wallet.topped_up':
      await notificationService.sendPush({
        userId,
        title: 'Wallet Top-Up Successful',
        body: `${currency} ${amount.toFixed(2)} added to your wallet.`,
        data: { type: 'wallet_topup' },
      });
      break;
  }
}

async function handleUserEvent(event: any): Promise<void> {
  // Handle user registration, profile updates, etc.
  logger.info({ event }, 'User event received');
}

async function handleDriverEvent(event: any): Promise<void> {
  // Handle driver verification, status changes, etc.
  logger.info({ event }, 'Driver event received');
}

export async function disconnectConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    consumer = null;
    logger.info('Notification Kafka consumer disconnected');
  }
}
