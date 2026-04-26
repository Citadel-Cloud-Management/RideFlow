import { Kafka, Producer, Consumer, Admin } from 'kafkajs';

const kafka = new Kafka({
  clientId: 'safety-service',
  brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
  retry: {
    initialRetryTime: 300,
    retries: 10,
  },
});

export class KafkaProducer {
  private producer: Producer;
  private isConnected: boolean = false;

  constructor() {
    this.producer = kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  async connect(): Promise<void> {
    if (!this.isConnected) {
      await this.producer.connect();
      this.isConnected = true;
      console.log('Kafka Producer connected');
    }
  }

  async disconnect(): Promise<void> {
    if (this.isConnected) {
      await this.producer.disconnect();
      this.isConnected = false;
      console.log('Kafka Producer disconnected');
    }
  }

  async publish(topic: string, message: any): Promise<void> {
    try {
      if (!this.isConnected) {
        await this.connect();
      }

      await this.producer.send({
        topic,
        messages: [
          {
            key: message.id || message.alertId || message.userId || Date.now().toString(),
            value: JSON.stringify({
              ...message,
              timestamp: message.timestamp || new Date().toISOString(),
              service: 'safety-service',
            }),
            headers: {
              'content-type': 'application/json',
            },
          },
        ],
      });

      console.log(`Published to Kafka topic: ${topic}`);
    } catch (error) {
      console.error('Error publishing to Kafka:', error);
      // Don't throw - allow service to continue even if Kafka fails
    }
  }

  async publishBatch(topic: string, messages: any[]): Promise<void> {
    try {
      if (!this.isConnected) {
        await this.connect();
      }

      await this.producer.send({
        topic,
        messages: messages.map((msg) => ({
          key: msg.id || msg.alertId || msg.userId || Date.now().toString(),
          value: JSON.stringify({
            ...msg,
            timestamp: msg.timestamp || new Date().toISOString(),
            service: 'safety-service',
          }),
          headers: {
            'content-type': 'application/json',
          },
        })),
      });

      console.log(`Published ${messages.length} messages to Kafka topic: ${topic}`);
    } catch (error) {
      console.error('Error publishing batch to Kafka:', error);
    }
  }
}

export class KafkaConsumer {
  private consumer: Consumer;
  private isConnected: boolean = false;

  constructor(groupId: string) {
    this.consumer = kafka.consumer({
      groupId,
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
    });
  }

  async connect(): Promise<void> {
    if (!this.isConnected) {
      await this.consumer.connect();
      this.isConnected = true;
      console.log('Kafka Consumer connected');
    }
  }

  async disconnect(): Promise<void> {
    if (this.isConnected) {
      await this.consumer.disconnect();
      this.isConnected = false;
      console.log('Kafka Consumer disconnected');
    }
  }

  async subscribe(topics: string[]): Promise<void> {
    await this.consumer.subscribe({
      topics,
      fromBeginning: false,
    });
  }

  async consume(handler: (topic: string, message: any) => Promise<void>): Promise<void> {
    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const value = message.value?.toString();
          if (value) {
            const parsedMessage = JSON.parse(value);
            await handler(topic, parsedMessage);
          }
        } catch (error) {
          console.error('Error processing Kafka message:', error);
        }
      },
    });
  }
}

// Initialize admin client for topic management
export class KafkaAdmin {
  private admin: Admin;

  constructor() {
    this.admin = kafka.admin();
  }

  async createTopics(topics: string[]): Promise<void> {
    try {
      await this.admin.connect();

      const topicConfigs = topics.map(topic => ({
        topic,
        numPartitions: 3,
        replicationFactor: 1,
        configEntries: [
          { name: 'retention.ms', value: '604800000' }, // 7 days
          { name: 'compression.type', value: 'snappy' },
        ],
      }));

      await this.admin.createTopics({
        topics: topicConfigs,
        waitForLeaders: true,
      });

      console.log('Kafka topics created successfully');
      await this.admin.disconnect();
    } catch (error) {
      console.error('Error creating Kafka topics:', error);
    }
  }
}

// Safety service Kafka topics
export const SAFETY_TOPICS = {
  // SOS Events
  SOS_TRIGGERED: 'safety.sos.triggered',
  SOS_ACKNOWLEDGED: 'safety.sos.acknowledged',
  SOS_RESOLVED: 'safety.sos.resolved',
  SOS_ESCALATED: 'safety.sos.escalated',
  SOS_LOCATION_UPDATE: 'safety.sos.location_update',
  SOS_AUTHORITIES_NOTIFIED: 'safety.sos.authorities_notified',
  SOS_SECURITY_DISPATCHED: 'safety.sos.security_dispatched',

  // Incident Events
  INCIDENT_REPORTED: 'safety.incident.reported',
  INCIDENT_ESCALATED: 'safety.incident.escalated',
  INCIDENT_RESOLVED: 'safety.incident.resolved',

  // Trip Sharing Events
  TRIP_SHARED: 'safety.trip.shared',
  TRIP_SHARE_VIEWED: 'safety.trip.share_viewed',
  TRIP_SHARE_STOPPED: 'safety.trip.share_stopped',

  // Safety Score Events
  SAFETY_SCORE_UPDATED: 'safety.score.updated',
  SAFETY_SCORE_THRESHOLD: 'safety.score.threshold_crossed',

  // Verification Events
  DRIVER_VERIFICATION_COMPLETED: 'safety.driver.verification_completed',
  DRIVER_VERIFICATION_FAILED: 'safety.driver.verification_failed',

  // Zone Events
  ZONE_ENTRY: 'safety.zone.entry',
  ZONE_EXIT: 'safety.zone.exit',
};

// Initialize Kafka topics on service startup
export async function initializeKafkaTopics(): Promise<void> {
  const admin = new KafkaAdmin();
  await admin.createTopics(Object.values(SAFETY_TOPICS));
}

// Singleton producer instance
export const kafkaProducer = new KafkaProducer();
