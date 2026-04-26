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

interface UserEvent {
  eventType: string;
  userId: string;
  timestamp: string;
  data?: {
    email?: string;
    phone?: string;
    reason?: string;
    [key: string]: any;
  };
}

interface DriverEvent {
  eventType: string;
  driverId: string;
  timestamp: string;
  data?: {
    documentType?: string;
    amount?: number;
    currency?: string;
    reason?: string;
    rating?: number;
    vehicleType?: string;
    [key: string]: any;
  };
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
            await handleUserEvent(eventData as UserEvent);
            break;
          case 'driver-events':
            await handleDriverEvent(eventData as DriverEvent);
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

async function handleUserEvent(event: UserEvent): Promise<void> {
  const { eventType, userId, data } = event;

  logger.info({ eventType, userId }, 'Processing user event');

  try {
    switch (eventType) {
      case 'user.created':
        await notificationService.sendPush({
          userId,
          title: 'Welcome to RideFlow!',
          body: 'Your account has been created. Start your first ride today!',
          data: { type: 'welcome' },
        });
        break;

      case 'user.verified':
        await notificationService.sendPush({
          userId,
          title: 'Account Verified',
          body: 'Your account has been verified successfully.',
          data: { type: 'verification' },
        });
        break;

      case 'user.suspended':
        await notificationService.sendPush({
          userId,
          title: 'Account Suspended',
          body: 'Your account has been suspended. Contact support for more information.',
          data: { type: 'suspension', reason: data?.reason },
          priority: 'high',
        });
        break;

      case 'user.reactivated':
        await notificationService.sendPush({
          userId,
          title: 'Account Reactivated',
          body: 'Your account has been reactivated. You can now use RideFlow again!',
          data: { type: 'reactivation' },
        });
        break;

      case 'user.password_changed':
        await notificationService.sendPush({
          userId,
          title: 'Password Changed',
          body: 'Your password has been changed successfully. If you did not make this change, contact support immediately.',
          data: { type: 'security' },
          priority: 'high',
        });
        break;

      case 'user.profile_updated':
        await notificationService.sendPush({
          userId,
          title: 'Profile Updated',
          body: 'Your profile information has been updated successfully.',
          data: { type: 'profile_update' },
        });
        break;

      case 'user.payment_method_added':
        await notificationService.sendPush({
          userId,
          title: 'Payment Method Added',
          body: 'A new payment method has been added to your account.',
          data: { type: 'payment_method' },
        });
        break;

      case 'user.payment_method_removed':
        await notificationService.sendPush({
          userId,
          title: 'Payment Method Removed',
          body: 'A payment method has been removed from your account.',
          data: { type: 'payment_method' },
        });
        break;

      default:
        logger.debug({ eventType, userId }, 'Unhandled user event type');
    }
  } catch (error) {
    logger.error({ error, eventType, userId }, 'Failed to send user notification');
  }
}

async function handleDriverEvent(event: DriverEvent): Promise<void> {
  const { eventType, driverId, data } = event;

  logger.info({ eventType, driverId }, 'Processing driver event');

  try {
    switch (eventType) {
      case 'driver.approved':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Application Approved!',
          body: 'Congratulations! You can now start accepting rides.',
          data: { type: 'driver_approved' },
          priority: 'high',
        });
        break;

      case 'driver.rejected':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Application Not Approved',
          body: 'Unfortunately, your driver application was not approved. Please contact support for more details.',
          data: { type: 'driver_rejected', reason: data?.reason },
          priority: 'high',
        });
        break;

      case 'driver.document_approved':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Document Approved',
          body: `Your ${data?.documentType || 'document'} has been approved.`,
          data: { type: 'document_approved', documentType: data?.documentType },
        });
        break;

      case 'driver.document_rejected':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Document Review Required',
          body: `Your ${data?.documentType || 'document'} was not approved. Please resubmit.`,
          data: { type: 'document_rejected', documentType: data?.documentType, reason: data?.reason },
          priority: 'high',
        });
        break;

      case 'driver.document_expiring':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Document Expiring Soon',
          body: `Your ${data?.documentType || 'document'} is expiring soon. Please update it to continue driving.`,
          data: { type: 'document_expiring', documentType: data?.documentType },
          priority: 'high',
        });
        break;

      case 'driver.payout_completed':
        const amount = data?.amount ? `${data.currency || '$'}${data.amount.toFixed(2)}` : 'your earnings';
        await notificationService.sendPush({
          userId: driverId,
          title: 'Payout Processed',
          body: `Your payout of ${amount} has been sent to your account.`,
          data: { type: 'payout', amount: data?.amount, currency: data?.currency },
        });
        break;

      case 'driver.payout_failed':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Payout Failed',
          body: 'Your payout could not be processed. Please check your bank details.',
          data: { type: 'payout_failed', reason: data?.reason },
          priority: 'high',
        });
        break;

      case 'driver.suspended':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Account Suspended',
          body: 'Your driver account has been suspended. Contact support for more information.',
          data: { type: 'driver_suspended', reason: data?.reason },
          priority: 'high',
        });
        break;

      case 'driver.reactivated':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Account Reactivated',
          body: 'Your driver account has been reactivated. You can now accept rides again!',
          data: { type: 'driver_reactivated' },
        });
        break;

      case 'driver.rating_updated':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Rating Updated',
          body: `Your driver rating is now ${data?.rating?.toFixed(1) || 'updated'}. Keep up the great work!`,
          data: { type: 'rating_updated', rating: data?.rating },
        });
        break;

      case 'driver.new_ride_request':
        await notificationService.sendPush({
          userId: driverId,
          title: 'New Ride Request',
          body: 'You have a new ride request nearby!',
          data: { type: 'new_ride_request' },
          priority: 'high',
        });
        break;

      case 'driver.vehicle_approved':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Vehicle Approved',
          body: `Your ${data?.vehicleType || 'vehicle'} has been approved for rides.`,
          data: { type: 'vehicle_approved', vehicleType: data?.vehicleType },
        });
        break;

      case 'driver.vehicle_rejected':
        await notificationService.sendPush({
          userId: driverId,
          title: 'Vehicle Not Approved',
          body: `Your ${data?.vehicleType || 'vehicle'} was not approved. Please review the requirements.`,
          data: { type: 'vehicle_rejected', vehicleType: data?.vehicleType, reason: data?.reason },
          priority: 'high',
        });
        break;

      default:
        logger.debug({ eventType, driverId }, 'Unhandled driver event type');
    }
  } catch (error) {
    logger.error({ error, eventType, driverId }, 'Failed to send driver notification');
  }
}

export async function disconnectConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    consumer = null;
    logger.info('Notification Kafka consumer disconnected');
  }
}
