import { Kafka, type Consumer, type Producer, type EachMessagePayload } from 'kafkajs';
import { randomUUID } from 'node:crypto';
import pino from 'pino';

const logger = pino({ name: 'message-bus' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MessageType = 'TaskRequest' | 'TaskResult' | 'AgentEvent' | 'SystemCommand';

export interface BusMessage {
  readonly id: string;
  readonly type: MessageType;
  readonly correlationId: string;
  readonly sourceAgentId: string;
  readonly targetAgentId?: string;
  readonly tenantId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly timestamp: Date;
}

export type MessageHandler = (message: BusMessage) => Promise<void>;

export interface MessageBusConfig {
  readonly brokers: ReadonlyArray<string>;
  readonly clientId: string;
  readonly groupId: string;
  readonly dlqTopicSuffix: string;
}

const DEFAULT_CONFIG: MessageBusConfig = {
  brokers: ['localhost:9092'],
  clientId: 'rideflow-ai-agents',
  groupId: 'ai-agent-bus',
  dlqTopicSuffix: '.dlq',
};

// ---------------------------------------------------------------------------
// Topic naming
// ---------------------------------------------------------------------------

const TOPICS: Readonly<Record<MessageType, string>> = {
  TaskRequest: 'ai.agent.task_request',
  TaskResult: 'ai.agent.task_result',
  AgentEvent: 'ai.agent.event',
  SystemCommand: 'ai.agent.system_command',
};

// ---------------------------------------------------------------------------
// Message Bus
// ---------------------------------------------------------------------------

export class MessageBus {
  private readonly kafka: Kafka;
  private readonly producer: Producer;
  private readonly consumer: Consumer;
  private readonly config: MessageBusConfig;
  private readonly handlers: Map<string, MessageHandler[]> = new Map();
  private connected = false;

  constructor(config: MessageBusConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.kafka = new Kafka({
      clientId: config.clientId,
      brokers: [...config.brokers],
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: config.groupId });
  }

  async connect(): Promise<void> {
    await this.producer.connect();
    await this.consumer.connect();
    this.connected = true;
    logger.info({ brokers: this.config.brokers, groupId: this.config.groupId }, 'MessageBus connected');
  }

  async disconnect(): Promise<void> {
    await this.consumer.disconnect();
    await this.producer.disconnect();
    this.connected = false;
    logger.info('MessageBus disconnected');
  }

  /**
   * Publish a message to the appropriate topic based on message type.
   */
  async publish(message: BusMessage): Promise<void> {
    this.ensureConnected();
    const topic = TOPICS[message.type];

    await this.producer.send({
      topic,
      messages: [{
        key: message.correlationId,
        value: JSON.stringify(message),
        headers: {
          correlationId: message.correlationId,
          tenantId: message.tenantId,
          sourceAgentId: message.sourceAgentId,
          messageType: message.type,
        },
      }],
    });

    logger.info({
      messageId: message.id,
      type: message.type,
      topic,
      correlationId: message.correlationId,
    }, 'Message published');
  }

  /**
   * Subscribe to a message type. Multiple handlers can be registered per type.
   */
  async subscribe(messageType: MessageType, handler: MessageHandler): Promise<void> {
    this.ensureConnected();
    const topic = TOPICS[messageType];

    const existing = this.handlers.get(topic);
    if (existing) {
      existing.push(handler);
    } else {
      this.handlers.set(topic, [handler]);
      await this.consumer.subscribe({ topic, fromBeginning: false });
    }

    logger.info({ topic, messageType }, 'Subscribed to topic');
  }

  /**
   * Start consuming messages and dispatching to registered handlers.
   */
  async startConsuming(): Promise<void> {
    this.ensureConnected();

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.handleMessage(payload);
      },
    });

    logger.info('MessageBus consuming started');
  }

  /**
   * Create a new message with a generated ID and timestamp.
   */
  static createMessage(
    type: MessageType,
    sourceAgentId: string,
    tenantId: string,
    payload: Readonly<Record<string, unknown>>,
    correlationId?: string,
    targetAgentId?: string,
  ): BusMessage {
    return {
      id: randomUUID(),
      type,
      correlationId: correlationId ?? randomUUID(),
      sourceAgentId,
      targetAgentId,
      tenantId,
      payload,
      timestamp: new Date(),
    };
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    const { topic, message, partition } = payload;
    const raw = message.value?.toString();
    if (!raw) return;

    let busMessage: BusMessage;
    try {
      busMessage = JSON.parse(raw) as BusMessage;
    } catch {
      logger.error({ topic, partition, offset: message.offset }, 'Failed to parse message');
      return;
    }

    const handlers = this.handlers.get(topic);
    if (!handlers || handlers.length === 0) return;

    for (const handler of handlers) {
      try {
        await handler(busMessage);
      } catch (error: unknown) {
        const errMsg = error instanceof Error ? error.message : String(error);
        logger.error({
          messageId: busMessage.id,
          topic,
          error: errMsg,
        }, 'Handler failed, sending to DLQ');

        await this.sendToDLQ(topic, busMessage, errMsg);
      }
    }
  }

  private async sendToDLQ(originalTopic: string, message: BusMessage, error: string): Promise<void> {
    const dlqTopic = `${originalTopic}${this.config.dlqTopicSuffix}`;
    try {
      await this.producer.send({
        topic: dlqTopic,
        messages: [{
          key: message.correlationId,
          value: JSON.stringify({ ...message, dlqReason: error, dlqTimestamp: new Date().toISOString() }),
          headers: {
            correlationId: message.correlationId,
            originalTopic,
            error,
          },
        }],
      });
      logger.info({ messageId: message.id, dlqTopic }, 'Message sent to DLQ');
    } catch (dlqError: unknown) {
      logger.error({ messageId: message.id, error: dlqError }, 'Failed to send to DLQ');
    }
  }

  private ensureConnected(): void {
    if (!this.connected) {
      throw new Error('MessageBus is not connected. Call connect() first.');
    }
  }
}
