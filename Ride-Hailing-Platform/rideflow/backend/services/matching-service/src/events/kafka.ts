/**
 * Kafka Client Wrapper for ML Events
 */

import { Kafka, Producer, Consumer } from 'kafkajs';
import { logger } from '../config/logger';

export class KafkaClient {
  private kafka: Kafka;
  private producer?: Producer;
  private consumer?: Consumer;

  constructor(brokers: string[], clientId: string = 'matching-service') {
    this.kafka = new Kafka({
      clientId,
      brokers,
    });
  }

  /**
   * Initialize producer
   */
  async initProducer(): Promise<void> {
    this.producer = this.kafka.producer();
    await this.producer.connect();
    logger.info('Kafka producer connected');
  }

  /**
   * Initialize consumer
   */
  async initConsumer(groupId: string): Promise<void> {
    this.consumer = this.kafka.consumer({ groupId });
    await this.consumer.connect();
    logger.info('Kafka consumer connected', { groupId });
  }

  /**
   * Publish message to topic
   */
  async publish(topic: string, message: any): Promise<void> {
    if (!this.producer) {
      await this.initProducer();
    }

    try {
      await this.producer!.send({
        topic,
        messages: [
          {
            value: JSON.stringify(message),
            timestamp: Date.now().toString(),
          },
        ],
      });
    } catch (error) {
      logger.error('Failed to publish message', { error, topic });
      throw error;
    }
  }

  /**
   * Subscribe to topic
   */
  async subscribe(topic: string, callback: (message: any) => Promise<void>): Promise<void> {
    if (!this.consumer) {
      throw new Error('Consumer not initialized');
    }

    await this.consumer.subscribe({ topic, fromBeginning: false });

    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const value = message.value?.toString();
          if (value) {
            const data = JSON.parse(value);
            await callback(data);
          }
        } catch (error) {
          logger.error('Error processing message', { error, topic, partition });
        }
      },
    });
  }

  /**
   * Disconnect all clients
   */
  async disconnect(): Promise<void> {
    if (this.producer) {
      await this.producer.disconnect();
    }
    if (this.consumer) {
      await this.consumer.disconnect();
    }
    logger.info('Kafka clients disconnected');
  }
}
