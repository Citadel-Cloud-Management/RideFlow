import { Kafka, Producer, KafkaConfig } from 'kafkajs';
import { config } from '../config';

class KafkaProducer {
  private kafka: Kafka;
  private producer: Producer;
  private connected: boolean = false;

  constructor() {
    const kafkaConfig: KafkaConfig = {
      clientId: config.kafka.clientId,
      brokers: config.kafka.brokers,
      retry: {
        retries: 5,
        initialRetryTime: 300,
        maxRetryTime: 30000,
      },
    };

    this.kafka = new Kafka(kafkaConfig);
    this.producer = this.kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  async connect(): Promise<void> {
    if (this.connected) return;

    try {
      await this.producer.connect();
      this.connected = true;
      console.log('Kafka producer connected successfully');
    } catch (error) {
      console.error('Failed to connect Kafka producer:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return;

    try {
      await this.producer.disconnect();
      this.connected = false;
      console.log('Kafka producer disconnected');
    } catch (error) {
      console.error('Failed to disconnect Kafka producer:', error);
      throw error;
    }
  }

  async publishEvent(topic: string, event: string, data: any): Promise<void> {
    if (!this.connected) {
      await this.connect();
    }

    try {
      const message = {
        key: event,
        value: JSON.stringify({
          event,
          data,
          timestamp: new Date().toISOString(),
          service: 'pooling-service',
        }),
        headers: {
          'event-type': event,
          'service': 'pooling-service',
        },
      };

      await this.producer.send({
        topic,
        messages: [message],
      });

      console.log(`Event published: ${event} to topic: ${topic}`);
    } catch (error) {
      console.error(`Failed to publish event ${event}:`, error);
      // Don't throw - event publishing should not break the main flow
    }
  }

  async publishPoolCreated(poolRideId: string, data: any): Promise<void> {
    await this.publishEvent('pooling-events', 'pool_created', {
      poolRideId,
      ...data,
    });
  }

  async publishPassengerJoined(poolRideId: string, passengerId: string, riderId: string): Promise<void> {
    await this.publishEvent('pooling-events', 'passenger_joined', {
      poolRideId,
      passengerId,
      riderId,
    });
  }

  async publishPoolStarted(poolRideId: string, driverId: string, passengers: any[]): Promise<void> {
    await this.publishEvent('pooling-events', 'pool_started', {
      poolRideId,
      driverId,
      passengerCount: passengers.length,
      passengers: passengers.map(p => ({
        passengerId: p.id,
        riderId: p.riderId,
      })),
    });
  }

  async publishPoolCompleted(poolRideId: string, stats: any): Promise<void> {
    await this.publishEvent('pooling-events', 'pool_completed', {
      poolRideId,
      ...stats,
    });
  }

  async publishPoolConfirmed(poolRideId: string, data: any): Promise<void> {
    await this.publishEvent('pooling-events', 'pool_confirmed', {
      poolRideId,
      ...data,
    });
  }

  async publishDriverAssigned(poolRideId: string, driverId: string): Promise<void> {
    await this.publishEvent('pooling-events', 'driver_assigned', {
      poolRideId,
      driverId,
    });
  }

  async publishPassengerPickedUp(poolRideId: string, passengerId: string): Promise<void> {
    await this.publishEvent('pooling-events', 'passenger_picked_up', {
      poolRideId,
      passengerId,
    });
  }

  async publishPassengerDroppedOff(poolRideId: string, passengerId: string): Promise<void> {
    await this.publishEvent('pooling-events', 'passenger_dropped_off', {
      poolRideId,
      passengerId,
    });
  }
}

// Export singleton instance
export const kafkaProducer = new KafkaProducer();

// Initialize on module load
if (process.env.NODE_ENV !== 'test') {
  kafkaProducer.connect().catch(console.error);
}

// Graceful shutdown
process.on('SIGINT', async () => {
  await kafkaProducer.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await kafkaProducer.disconnect();
  process.exit(0);
});
