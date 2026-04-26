import { Kafka, Producer, CompressionTypes } from 'kafkajs';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  Ride,
  RideStatus,
  Location,
  KafkaEvent,
  KafkaEventType,
  KAFKA_EVENT_TYPES,
} from '../types/index';

// ===========================================
// KAFKA PRODUCER SETUP
// ===========================================
const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
});

let producer: Producer;

export async function initializeProducer(): Promise<void> {
  producer = kafka.producer({
    allowAutoTopicCreation: true,
    transactionTimeout: 30000,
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

// ===========================================
// TOPIC DEFINITIONS
// ===========================================
const TOPICS = {
  RIDE_EVENTS: 'ride.events',
  RIDE_CREATED: 'ride.created',
  RIDE_UPDATED: 'ride.updated',
  RIDE_COMPLETED: 'ride.completed',
  RIDE_CANCELLED: 'ride.cancelled',
  DRIVER_EVENTS: 'driver.events',
  PAYMENT_EVENTS: 'payment.events',
  ANALYTICS_EVENTS: 'analytics.events',
  NOTIFICATION_EVENTS: 'notification.events',
};

// ===========================================
// EVENT PUBLISHER
// ===========================================
export const eventPublisher = {
  /**
   * Publish a generic event to Kafka
   */
  async publish(topic: string, event: KafkaEvent): Promise<void> {
    if (!producer) {
      logger.warn('Kafka producer not initialized, skipping event publish');
      return;
    }

    try {
      await producer.send({
        topic,
        compression: CompressionTypes.GZIP,
        messages: [
          {
            key: event.rideId || event.eventId,
            value: JSON.stringify(event),
            headers: {
              eventType: event.eventType,
              timestamp: event.timestamp.toISOString(),
            },
          },
        ],
      });

      logger.debug({ topic, eventType: event.eventType, eventId: event.eventId }, 'Event published');
    } catch (error) {
      logger.error({ error, topic, eventType: event.eventType }, 'Failed to publish event');
    }
  },

  /**
   * Publish ride created event
   */
  async publishRideCreated(ride: Ride): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_CREATED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        ride: {
          id: ride.id,
          riderId: ride.riderId,
          status: ride.status,
          vehicleType: ride.vehicleType,
          pickup: ride.pickup,
          dropoff: ride.dropoff,
          pickupAddress: ride.pickupAddress,
          dropoffAddress: ride.dropoffAddress,
          estimatedFare: ride.estimatedFare,
          estimatedDistance: ride.estimatedDistance,
          estimatedDuration: ride.estimatedDuration,
          scheduledAt: ride.scheduledAt,
          requestedAt: ride.requestedAt,
        },
      },
    };

    await this.publish(TOPICS.RIDE_CREATED, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
  },

  /**
   * Publish ride status changed event
   */
  async publishRideStatusChanged(
    ride: Ride,
    previousStatus: RideStatus,
    triggeredBy: string
  ): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_STATUS_CHANGED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        previousStatus,
        newStatus: ride.status,
        triggeredBy,
        driverId: ride.driverId,
        riderId: ride.riderId,
      },
    };

    await this.publish(TOPICS.RIDE_UPDATED, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
  },

  /**
   * Publish driver assigned event
   */
  async publishDriverAssigned(ride: Ride, eta: number): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_DRIVER_ASSIGNED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId,
        eta,
        assignedAt: ride.driverAssignedAt,
      },
    };

    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.DRIVER_EVENTS, event);
  },

  /**
   * Publish driver arrived event
   */
  async publishDriverArrived(ride: Ride): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_DRIVER_ARRIVED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId,
        arrivedAt: ride.driverArrivedAt,
        pickup: ride.pickup,
      },
    };

    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.DRIVER_EVENTS, event);
  },

  /**
   * Publish ride started event
   */
  async publishRideStarted(ride: Ride): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_STARTED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId,
        startedAt: ride.startedAt,
        pickup: ride.pickup,
        dropoff: ride.dropoff,
      },
    };

    await this.publish(TOPICS.RIDE_EVENTS, event);
  },

  /**
   * Publish ride completed event
   */
  async publishRideCompleted(ride: Ride): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_COMPLETED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId,
        completedAt: ride.completedAt,
        actualFare: ride.actualFare,
        platformFee: ride.platformFee,         // Platform commission for revenue tracking
        driverEarnings: ride.driverEarnings,   // Driver's payout after platform fee
        actualDistance: ride.actualDistance,
        actualDuration: ride.actualDuration,
        pickup: ride.pickup,
        dropoff: ride.dropoff,
        paymentStatus: ride.paymentStatus,
      },
    };

    await this.publish(TOPICS.RIDE_COMPLETED, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.PAYMENT_EVENTS, event);   // Also publish to payment events for processing
    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish ride cancelled event
   */
  async publishRideCancelled(
    ride: Ride,
    cancelledBy: 'rider' | 'driver' | 'system',
    reason?: string
  ): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_CANCELLED,
      timestamp: new Date(),
      rideId: ride.id,
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId,
        cancelledBy,
        cancelledAt: ride.cancelledAt,
        cancellationReason: reason || ride.cancellationReason,
        refundAmount: ride.refundAmount,
      },
    };

    await this.publish(TOPICS.RIDE_CANCELLED, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish cancellation fee charged event
   */
  async publishCancellationFeeCharged(params: {
    rideId: string;
    riderId: string;
    driverId?: string;
    amount: number;
    currency: string;
    cancelledBy: 'rider' | 'driver' | 'system';
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: 'cancellation_fee_charged' as KafkaEventType,
      timestamp: new Date(),
      rideId: params.rideId,
      data: {
        rideId: params.rideId,
        riderId: params.riderId,
        driverId: params.driverId,
        amount: params.amount,
        currency: params.currency,
        cancelledBy: params.cancelledBy,
        chargedAt: new Date(),
      },
    };

    await this.publish(TOPICS.PAYMENT_EVENTS, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish payment processed event
   */
  async publishPaymentProcessed(params: {
    rideId: string;
    riderId: string;
    driverId: string;
    transactionId: string;
    amount: number;
    status: string;
    paymentMethod: string;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.PAYMENT_COMPLETED,
      timestamp: new Date(),
      rideId: params.rideId,
      data: params,
    };

    await this.publish(TOPICS.PAYMENT_EVENTS, event);
    await this.publish(TOPICS.RIDE_EVENTS, event);
  },

  /**
   * Publish driver location update event
   */
  async publishDriverLocationUpdate(params: {
    rideId: string;
    driverId: string;
    location: Location;
    eta: number;
    speed?: number;
    heading?: number;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.DRIVER_LOCATION_UPDATED,
      timestamp: new Date(),
      rideId: params.rideId,
      data: params,
    };

    await this.publish(TOPICS.DRIVER_EVENTS, event);
  },

  /**
   * Publish rating submitted event
   */
  async publishRatingSubmitted(params: {
    rideId: string;
    riderId: string;
    driverId: string;
    ratedBy: 'rider' | 'driver';
    rating: number;
    review?: string;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: KAFKA_EVENT_TYPES.RIDE_RATING_RECEIVED,
      timestamp: new Date(),
      rideId: params.rideId,
      data: params,
    };

    await this.publish(TOPICS.RIDE_EVENTS, event);
    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish surge pricing update
   */
  async publishSurgePricingUpdate(params: {
    location: Location;
    multiplier: number;
    reason: string;
    activeUntil: Date;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: 'surge_pricing_update' as KafkaEventType,
      timestamp: new Date(),
      data: params,
    };

    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish notification request
   */
  async publishNotificationRequest(params: {
    userId: string;
    type: 'push' | 'sms' | 'email';
    title?: string;
    body: string;
    data?: Record<string, any>;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: 'notification_request' as KafkaEventType,
      timestamp: new Date(),
      data: params,
    };

    await this.publish(TOPICS.NOTIFICATION_EVENTS, event);
  },

  /**
   * Publish analytics event
   */
  async publishAnalyticsEvent(params: {
    eventName: string;
    userId?: string;
    rideId?: string;
    properties: Record<string, any>;
  }): Promise<void> {
    const event: KafkaEvent = {
      eventId: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      eventType: 'analytics_event' as KafkaEventType,
      timestamp: new Date(),
      rideId: params.rideId,
      data: params,
    };

    await this.publish(TOPICS.ANALYTICS_EVENTS, event);
  },

  /**
   * Publish batch events
   */
  async publishBatch(topic: string, events: KafkaEvent[]): Promise<void> {
    if (!producer) {
      logger.warn('Kafka producer not initialized, skipping batch publish');
      return;
    }

    try {
      await producer.send({
        topic,
        compression: CompressionTypes.GZIP,
        messages: events.map((event) => ({
          key: event.rideId || event.eventId,
          value: JSON.stringify(event),
          headers: {
            eventType: event.eventType,
            timestamp: event.timestamp.toISOString(),
          },
        })),
      });

      logger.debug({ topic, count: events.length }, 'Batch events published');
    } catch (error) {
      logger.error({ error, topic, count: events.length }, 'Failed to publish batch events');
    }
  },
};
