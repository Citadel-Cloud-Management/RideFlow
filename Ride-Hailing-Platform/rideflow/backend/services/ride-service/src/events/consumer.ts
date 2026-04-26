import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { rideService } from '../services/rideService';
import { rideCache } from '../services/rideCache';
import { KafkaEvent, KafkaEventType } from '../types/index';

// ===========================================
// KAFKA CONSUMER SETUP
// ===========================================
const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let consumer: Consumer;

// ===========================================
// TOPIC SUBSCRIPTIONS
// ===========================================
const SUBSCRIBED_TOPICS = [
  'driver.status',
  'driver.location',
  'payment.completed',
  'payment.failed',
  'matching.driver_found',
  'matching.no_drivers',
];

// ===========================================
// EVENT HANDLERS
// ===========================================
const eventHandlers: Record<string, (event: KafkaEvent) => Promise<void>> = {
  /**
   * Handle driver status change events
   */
  'driver.status_changed': async (event) => {
    const { driverId, status, rideId } = event.data;

    if (status === 'offline' && rideId) {
      logger.warn({ driverId, rideId }, 'Driver went offline during active ride');

      // Get ride and handle accordingly
      const ride = await rideCache.getRide(rideId);
      if (ride && ride.driverId === driverId) {
        // Cancel ride and reassign
        await rideService.cancelRide(rideId, driverId, 'system', 'Driver went offline');
      }
    }
  },

  /**
   * Handle driver location updates
   */
  'driver.location_updated': async (event) => {
    const { driverId, location, rideId, eta } = event.data;

    if (rideId) {
      await rideCache.setDriverLocation(rideId, location, eta || 0);
    }
  },

  /**
   * Handle payment completed events
   */
  'payment.completed': async (event) => {
    const { rideId, transactionId, amount } = event.data;

    logger.info({ rideId, transactionId, amount }, 'Payment completed');

    // Update ride payment status
    const ride = await rideCache.getRide(rideId);
    if (ride) {
      ride.paymentStatus = 'captured';
      await rideCache.setRide(ride);
    }
  },

  /**
   * Handle payment failed events
   */
  'payment.failed': async (event) => {
    const { rideId, error } = event.data;

    logger.error({ rideId, error }, 'Payment failed');

    // Update ride payment status
    const ride = await rideCache.getRide(rideId);
    if (ride) {
      ride.paymentStatus = 'failed';
      await rideCache.setRide(ride);
    }
  },

  /**
   * Handle matching service found driver
   */
  'matching.driver_found': async (event) => {
    const { rideId, driverId, eta, distance } = event.data;

    logger.info({ rideId, driverId, eta }, 'Driver found by matching service');

    // Send ride request to driver via WebSocket
    // This is handled by the ride service
    try {
      const ride = await rideCache.getRide(rideId);
      if (ride) {
        // The ride service will handle sending the request
        // This event is just for logging/tracking
      }
    } catch (error) {
      logger.error({ error, rideId, driverId }, 'Failed to process driver found event');
    }
  },

  /**
   * Handle no drivers available
   */
  'matching.no_drivers': async (event) => {
    const { rideId, reason } = event.data;

    logger.warn({ rideId, reason }, 'No drivers available');

    try {
      // Cancel the ride due to no drivers - using 'system' as user ID
      const ride = await rideCache.getRide(rideId);
      if (ride) {
        await rideService.cancelRide(rideId, 'system', 'system', 'No drivers available');
      }
    } catch (error) {
      logger.error({ error, rideId }, 'Failed to cancel ride after no drivers found');
    }
  },

  /**
   * Handle surge pricing updates
   */
  'pricing.surge_updated': async (event) => {
    const { location, multiplier, expiresAt } = event.data;

    logger.info({ location, multiplier, expiresAt }, 'Surge pricing updated');
    // Could update local cache or notify relevant services
  },

  /**
   * Handle fraud detection alerts
   */
  'fraud.alert': async (event) => {
    const { rideId, userId, alertType, severity } = event.data;

    logger.warn({ rideId, userId, alertType, severity }, 'Fraud alert received');

    if (severity === 'high' && rideId) {
      // Cancel ride due to fraud
      await rideService.cancelRide(rideId, 'system', 'system', 'Security concern detected');
    }
  },
};

// ===========================================
// CONSUMER INITIALIZATION
// ===========================================
export async function initializeConsumer(): Promise<void> {
  consumer = kafka.consumer({
    groupId: config.kafka.groupId,
    maxWaitTimeInMs: 100,
    retry: {
      retries: 5,
    },
  });

  await consumer.connect();
  logger.info('Kafka consumer connected');

  // Subscribe to topics
  for (const topic of SUBSCRIBED_TOPICS) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }

  logger.info({ topics: SUBSCRIBED_TOPICS }, 'Subscribed to Kafka topics');

  // Start consuming
  await consumer.run({
    eachMessage: handleMessage,
  });
}

export async function disconnectConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    logger.info('Kafka consumer disconnected');
  }
}

// ===========================================
// MESSAGE HANDLER
// ===========================================
async function handleMessage(payload: EachMessagePayload): Promise<void> {
  const { topic, partition, message } = payload;

  try {
    if (!message.value) {
      logger.warn({ topic, partition }, 'Received empty message');
      return;
    }

    const event: KafkaEvent = JSON.parse(message.value.toString());
    event.timestamp = new Date(event.timestamp);

    logger.debug(
      { topic, eventType: event.eventType, eventId: event.eventId },
      'Received Kafka message'
    );

    // Get handler for event type
    const handler = eventHandlers[event.eventType];

    if (handler) {
      await handler(event);
    } else {
      logger.debug({ eventType: event.eventType }, 'No handler for event type');
    }
  } catch (error) {
    logger.error(
      { error, topic, partition, offset: message.offset },
      'Failed to process Kafka message'
    );
  }
}

// ===========================================
// HEALTH CHECK
// ===========================================
export function isConsumerHealthy(): boolean {
  return consumer !== undefined;
}
