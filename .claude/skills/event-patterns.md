# Event-Driven Patterns

> Kafka + RabbitMQ patterns for the RideFlow platform's event-driven architecture.

## Kafka Producer

```typescript
// src/events/kafka/producer.ts
import { Kafka, Producer, CompressionTypes, Message } from 'kafkajs';
import { randomUUID } from 'crypto';
import pino from 'pino';

const logger = pino({ name: 'kafka-producer' });

export interface EventEnvelope<T = unknown> {
  eventId: string;
  eventType: string;
  source: string;
  timestamp: string;
  correlationId: string;
  version: number;
  data: T;
}

export class KafkaProducer {
  private producer: Producer;
  private isConnected = false;

  constructor(private readonly kafka: Kafka, private readonly serviceName: string) {
    this.producer = kafka.producer({
      idempotent: true,
      maxInFlightRequests: 5,
      transactionalId: `${serviceName}-producer`,
    });
  }

  async connect(): Promise<void> {
    await this.producer.connect();
    this.isConnected = true;
    logger.info('Kafka producer connected');
  }

  async emit<T>(
    topic: string,
    eventType: string,
    data: T,
    options?: { key?: string; correlationId?: string; partition?: number },
  ): Promise<void> {
    if (!this.isConnected) throw new Error('Producer not connected');

    const envelope: EventEnvelope<T> = {
      eventId: randomUUID(),
      eventType,
      source: this.serviceName,
      timestamp: new Date().toISOString(),
      correlationId: options?.correlationId ?? randomUUID(),
      version: 1,
      data,
    };

    await this.producer.send({
      topic,
      compression: CompressionTypes.GZIP,
      messages: [
        {
          key: options?.key ?? envelope.eventId,
          value: JSON.stringify(envelope),
          headers: {
            'event-type': eventType,
            'correlation-id': envelope.correlationId,
            'source': this.serviceName,
          },
          ...(options?.partition !== undefined && { partition: options.partition }),
        },
      ],
    });

    logger.debug({ topic, eventType, eventId: envelope.eventId }, 'Event published');
  }

  async emitBatch<T>(topic: string, events: Array<{ eventType: string; data: T; key?: string }>): Promise<void> {
    const messages: Message[] = events.map((event) => {
      const envelope: EventEnvelope<T> = {
        eventId: randomUUID(),
        eventType: event.eventType,
        source: this.serviceName,
        timestamp: new Date().toISOString(),
        correlationId: randomUUID(),
        version: 1,
        data: event.data,
      };
      return {
        key: event.key ?? envelope.eventId,
        value: JSON.stringify(envelope),
        headers: { 'event-type': event.eventType },
      };
    });

    await this.producer.send({ topic, messages, compression: CompressionTypes.GZIP });
  }

  async disconnect(): Promise<void> {
    await this.producer.disconnect();
    this.isConnected = false;
  }
}
```

## Kafka Consumer

```typescript
// src/events/kafka/consumer.ts
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import pino from 'pino';

const logger = pino({ name: 'kafka-consumer' });

type EventHandler<T = unknown> = (event: EventEnvelope<T>) => Promise<void>;

export class KafkaConsumer {
  private consumer: Consumer;
  private handlers: Map<string, EventHandler> = new Map();

  constructor(kafka: Kafka, groupId: string) {
    this.consumer = kafka.consumer({
      groupId,
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
      maxBytesPerPartition: 1048576, // 1MB
      retry: { retries: 5 },
    });
  }

  on<T>(eventType: string, handler: EventHandler<T>): void {
    this.handlers.set(eventType, handler as EventHandler);
  }

  async subscribe(topics: string[]): Promise<void> {
    await this.consumer.connect();
    for (const topic of topics) {
      await this.consumer.subscribe({ topic, fromBeginning: false });
    }
    logger.info({ topics }, 'Kafka consumer subscribed');
  }

  async start(): Promise<void> {
    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        const { topic, partition, message } = payload;
        const startTime = Date.now();

        try {
          if (!message.value) return;

          const envelope: EventEnvelope = JSON.parse(message.value.toString());
          const handler = this.handlers.get(envelope.eventType);

          if (!handler) {
            logger.debug({ eventType: envelope.eventType }, 'No handler for event type');
            return;
          }

          logger.info({
            eventType: envelope.eventType,
            eventId: envelope.eventId,
            correlationId: envelope.correlationId,
          }, 'Processing event');

          await handler(envelope);

          const duration = Date.now() - startTime;
          logger.info({
            eventType: envelope.eventType,
            eventId: envelope.eventId,
            duration,
            topic,
            partition,
          }, 'Event processed');
        } catch (error) {
          logger.error({
            error,
            topic,
            partition,
            offset: message.offset,
          }, 'Failed to process event');
          // Error handling strategy determines whether to retry, DLQ, or skip
          throw error; // Re-throw to trigger KafkaJS retry
        }
      },
    });
  }

  async disconnect(): Promise<void> {
    await this.consumer.disconnect();
  }
}
```

## Event Schemas

### RideFlow Domain Events

```typescript
// src/events/schemas/ride.events.ts
export const RIDE_TOPICS = {
  RIDE_EVENTS: 'rideflow.rides',
  PAYMENT_EVENTS: 'rideflow.payments',
  DRIVER_EVENTS: 'rideflow.drivers',
  NOTIFICATION_EVENTS: 'rideflow.notifications',
} as const;

// Ride lifecycle events
export interface RideRequestedEvent {
  rideId: string;
  riderId: string;
  pickupLocation: { lat: number; lng: number; address: string };
  dropoffLocation: { lat: number; lng: number; address: string };
  estimatedFare: number;
  vehicleType: string;
}

export interface RideAcceptedEvent {
  rideId: string;
  driverId: string;
  estimatedArrival: number; // minutes
}

export interface RideCompletedEvent {
  rideId: string;
  driverId: string;
  riderId: string;
  fareAmount: number;
  distanceKm: number;
  durationMinutes: number;
}

export interface RideCancelledEvent {
  rideId: string;
  cancelledBy: 'rider' | 'driver' | 'system';
  reason: string;
  cancellationFee: number;
}
```

## Dead Letter Queue (DLQ)

```typescript
// src/events/kafka/dlq.ts
export class DeadLetterQueue {
  constructor(
    private readonly producer: KafkaProducer,
    private readonly maxRetries: number = 3,
  ) {}

  async handleFailedEvent(
    originalTopic: string,
    event: EventEnvelope,
    error: Error,
    retryCount: number,
  ): Promise<void> {
    if (retryCount < this.maxRetries) {
      // Retry with exponential backoff
      const retryTopic = `${originalTopic}.retry`;
      const delayMs = Math.pow(2, retryCount) * 1000;

      await this.producer.emit(retryTopic, event.eventType, {
        originalEvent: event,
        retryCount: retryCount + 1,
        nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
        error: error.message,
      });
    } else {
      // Send to DLQ for manual review
      const dlqTopic = `${originalTopic}.dlq`;

      await this.producer.emit(dlqTopic, 'dead_letter', {
        originalTopic,
        originalEvent: event,
        totalRetries: retryCount,
        finalError: error.message,
        failedAt: new Date().toISOString(),
      });

      logger.error({
        eventId: event.eventId,
        eventType: event.eventType,
        originalTopic,
        totalRetries: retryCount,
      }, 'Event sent to DLQ after max retries');
    }
  }
}
```

## Exactly-Once Delivery

```typescript
// src/events/kafka/idempotent.ts
import Redis from 'ioredis';

export class IdempotentConsumer {
  constructor(
    private readonly redis: Redis,
    private readonly ttlSeconds: number = 86400, // 24 hours
  ) {}

  async processOnce<T>(
    eventId: string,
    handler: () => Promise<T>,
  ): Promise<T | null> {
    // Use Redis SETNX for atomic check-and-set
    const lockKey = `event:processed:${eventId}`;
    const acquired = await this.redis.set(lockKey, '1', 'EX', this.ttlSeconds, 'NX');

    if (!acquired) {
      // Event already processed - skip
      logger.debug({ eventId }, 'Duplicate event, skipping');
      return null;
    }

    try {
      const result = await handler();
      return result;
    } catch (error) {
      // Remove the lock so the event can be retried
      await this.redis.del(lockKey);
      throw error;
    }
  }
}

// Usage in consumer
consumer.on<RideCompletedEvent>('ride.completed', async (event) => {
  await idempotentConsumer.processOnce(event.eventId, async () => {
    await paymentService.chargeRider(event.data);
  });
});
```

## Saga Pattern

```typescript
// src/events/sagas/rideCompletionSaga.ts

interface SagaStep {
  name: string;
  execute: () => Promise<void>;
  compensate: () => Promise<void>;
}

class RideCompletionSaga {
  private executedSteps: SagaStep[] = [];

  constructor(
    private readonly prisma: PrismaClient,
    private readonly producer: KafkaProducer,
  ) {}

  async execute(rideId: string, fareAmount: number): Promise<void> {
    const steps: SagaStep[] = [
      {
        name: 'complete_ride',
        execute: async () => {
          await this.prisma.ride.update({
            where: { id: rideId },
            data: { status: 'COMPLETED', fareAmount },
          });
        },
        compensate: async () => {
          await this.prisma.ride.update({
            where: { id: rideId },
            data: { status: 'IN_PROGRESS', fareAmount: null },
          });
        },
      },
      {
        name: 'charge_payment',
        execute: async () => {
          await this.producer.emit(RIDE_TOPICS.PAYMENT_EVENTS, 'payment.charge', {
            rideId,
            amount: fareAmount,
          });
        },
        compensate: async () => {
          await this.producer.emit(RIDE_TOPICS.PAYMENT_EVENTS, 'payment.refund', {
            rideId,
            amount: fareAmount,
          });
        },
      },
      {
        name: 'update_driver_earnings',
        execute: async () => {
          await this.prisma.driverEarning.update({
            where: { driverId: rideId },
            data: { totalEarnings: { increment: fareAmount * 0.8 } },
          });
        },
        compensate: async () => {
          await this.prisma.driverEarning.update({
            where: { driverId: rideId },
            data: { totalEarnings: { decrement: fareAmount * 0.8 } },
          });
        },
      },
      {
        name: 'send_notification',
        execute: async () => {
          await this.producer.emit(RIDE_TOPICS.NOTIFICATION_EVENTS, 'notification.send', {
            type: 'ride_completed',
            rideId,
          });
        },
        compensate: async () => {
          // Notifications are fire-and-forget, no compensation needed
        },
      },
    ];

    for (const step of steps) {
      try {
        await step.execute();
        this.executedSteps.push(step);
      } catch (error) {
        logger.error({ step: step.name, error }, 'Saga step failed, compensating');
        await this.compensate();
        throw error;
      }
    }
  }

  private async compensate(): Promise<void> {
    // Execute compensations in reverse order
    for (const step of [...this.executedSteps].reverse()) {
      try {
        await step.compensate();
        logger.info({ step: step.name }, 'Compensation executed');
      } catch (error) {
        logger.error({ step: step.name, error }, 'Compensation failed');
        // Log for manual intervention
      }
    }
  }
}
```

## RabbitMQ for Task Queues

```typescript
// src/events/rabbitmq/taskQueue.ts
import amqp from 'amqplib';

export class TaskQueue {
  private connection: amqp.Connection | null = null;
  private channel: amqp.Channel | null = null;

  async connect(): Promise<void> {
    this.connection = await amqp.connect(process.env.RABBITMQ_URL!);
    this.channel = await this.connection.createChannel();
    await this.channel.prefetch(10); // Process 10 messages at a time
  }

  async publish(queue: string, task: unknown, options?: { priority?: number; delay?: number }): Promise<void> {
    await this.channel!.assertQueue(queue, { durable: true, maxPriority: 10 });

    const headers: Record<string, unknown> = {};
    if (options?.delay) {
      headers['x-delay'] = options.delay;
    }

    this.channel!.sendToQueue(queue, Buffer.from(JSON.stringify(task)), {
      persistent: true,
      priority: options?.priority ?? 0,
      headers,
    });
  }

  async consume(queue: string, handler: (task: unknown) => Promise<void>): Promise<void> {
    await this.channel!.assertQueue(queue, { durable: true });

    this.channel!.consume(queue, async (msg) => {
      if (!msg) return;

      try {
        const task = JSON.parse(msg.content.toString());
        await handler(task);
        this.channel!.ack(msg);
      } catch (error) {
        // Negative acknowledge - requeue once, then DLQ
        const redelivered = msg.fields.redelivered;
        this.channel!.nack(msg, false, !redelivered);
      }
    });
  }

  async disconnect(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}
```

## Topic Organization

| Topic | Producers | Consumers |
|-------|-----------|-----------|
| `rideflow.rides` | ride-service | payment-service, notification-service, analytics-service |
| `rideflow.payments` | payment-service | ride-service, notification-service |
| `rideflow.drivers` | driver-service | ride-service, admin-service |
| `rideflow.notifications` | any service | notification-service |
| `rideflow.analytics` | all services | analytics-service |
| `rideflow.audit` | all services | admin-service |
