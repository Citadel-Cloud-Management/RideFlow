import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { Redis } from 'ioredis';
import pino from 'pino';
import {
  PaymentEvent,
  TripEvent,
  AccountEvent,
  PromoEvent,
  FraudDetectionResult,
} from '../types';
import { PaymentFraudDetector } from '../detectors/paymentFraud';
import { AccountFraudDetector } from '../detectors/accountFraud';
import { TripFraudDetector } from '../detectors/tripFraud';
import { PromoAbuseDetector } from '../detectors/promoAbuse';
import { IsolationForest, FeatureExtractor } from '../ml/anomalyDetection';
import { RuleEngine } from '../rules/ruleEngine';
import { RiskScoringEngine } from '../scoring/riskScoring';
import { AlertManager } from '../alerts/alertManager';

const logger = pino({ name: 'event-processor' });

export class EventProcessor {
  private kafka: Kafka;
  private consumer: Consumer;
  private redis: Redis;

  private paymentDetector: PaymentFraudDetector;
  private accountDetector: AccountFraudDetector;
  private tripDetector: TripFraudDetector;
  private promoDetector: PromoAbuseDetector;

  private mlModel: IsolationForest;
  private featureExtractor: FeatureExtractor;
  private ruleEngine: RuleEngine;
  private riskScoring: RiskScoringEngine;
  private alertManager: AlertManager;

  private isRunning: boolean = false;

  constructor(
    kafka: Kafka,
    redis: Redis,
    alertManager: AlertManager
  ) {
    this.kafka = kafka;
    this.redis = redis;
    this.alertManager = alertManager;

    this.consumer = this.kafka.consumer({
      groupId: 'fraud-detection-service',
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
    });

    this.paymentDetector = new PaymentFraudDetector(redis);
    this.accountDetector = new AccountFraudDetector(redis);
    this.tripDetector = new TripFraudDetector(redis);
    this.promoDetector = new PromoAbuseDetector(redis);

    this.mlModel = new IsolationForest();
    this.featureExtractor = new FeatureExtractor();
    this.ruleEngine = new RuleEngine(redis);
    this.riskScoring = new RiskScoringEngine(redis);
  }

  async initialize(): Promise<void> {
    logger.info('Initializing event processor...');

    // Initialize rule engine
    await this.ruleEngine.initialize();

    // Load ML model
    await this.loadMLModel();

    // Subscribe to topics
    await this.consumer.connect();
    await this.consumer.subscribe({
      topics: [
        'payment-events',
        'trip-events',
        'account-events',
        'promo-events',
      ],
      fromBeginning: false,
    });

    logger.info('Event processor initialized');
  }

  async start(): Promise<void> {
    this.isRunning = true;
    logger.info('Starting event processor...');

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        try {
          await this.processMessage(payload);
        } catch (error) {
          logger.error({
            event: 'message-processing-error',
            topic: payload.topic,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
    });

    // Start background jobs
    this.startBackgroundJobs();

    logger.info('Event processor started');
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    logger.info('Stopping event processor...');
    await this.consumer.disconnect();
    logger.info('Event processor stopped');
  }

  private async processMessage(payload: EachMessagePayload): Promise<void> {
    const { topic, partition, message } = payload;

    if (!message.value) {
      return;
    }

    const startTime = Date.now();
    const event = JSON.parse(message.value.toString());

    logger.debug({
      event: 'processing-message',
      topic,
      partition,
      offset: message.offset,
    });

    let result: FraudDetectionResult | null = null;

    switch (topic) {
      case 'payment-events':
        result = await this.processPaymentEvent(event);
        break;

      case 'trip-events':
        result = await this.processTripEvent(event);
        break;

      case 'account-events':
        result = await this.processAccountEvent(event);
        break;

      case 'promo-events':
        result = await this.processPromoEvent(event);
        break;

      default:
        logger.warn(`Unknown topic: ${topic}`);
    }

    if (result) {
      await this.handleDetectionResult(result, event, topic);
    }

    const processingTime = Date.now() - startTime;

    // Track metrics
    await this.trackMetrics(topic, processingTime, result?.riskScore || 0);

    logger.debug({
      event: 'message-processed',
      topic,
      processingTime,
      riskScore: result?.riskScore,
    });
  }

  private async processPaymentEvent(event: PaymentEvent): Promise<FraudDetectionResult> {
    const detectorResults = [];

    // Run payment fraud detector
    detectorResults.push(await this.paymentDetector.detect(event));

    // Extract features for ML model
    const features = this.featureExtractor.extractPaymentFeatures(event);
    const mlResult = this.mlModel.detect({ features, metadata: event.metadata });

    // Evaluate rules
    const rulesResult = await this.ruleEngine.evaluate(event, 'payment');

    // Get user profile
    const userProfile = await this.riskScoring.getUserRiskProfile(event.userId);

    // Calculate risk score
    const result = await this.riskScoring.calculateRiskScore(
      detectorResults,
      mlResult,
      rulesResult.triggered.length * 10,
      userProfile,
      { ...event.metadata, eventType: 'payment' }
    );

    return result;
  }

  private async processTripEvent(event: TripEvent): Promise<FraudDetectionResult> {
    const detectorResults = [];

    // Run trip fraud detector
    detectorResults.push(await this.tripDetector.detect(event));

    // Extract features for ML model
    const features = this.featureExtractor.extractTripFeatures(event);
    const mlResult = this.mlModel.detect({ features, metadata: event.metadata });

    // Evaluate rules
    const rulesResult = await this.ruleEngine.evaluate(event, 'trip');

    // Get user profile
    const userProfile = await this.riskScoring.getUserRiskProfile(event.userId);

    // Calculate risk score
    const result = await this.riskScoring.calculateRiskScore(
      detectorResults,
      mlResult,
      rulesResult.triggered.length * 10,
      userProfile,
      { ...event.metadata, eventType: 'trip' }
    );

    return result;
  }

  private async processAccountEvent(event: AccountEvent): Promise<FraudDetectionResult> {
    const detectorResults = [];

    // Run account fraud detector
    detectorResults.push(await this.accountDetector.detect(event));

    // Extract features for ML model
    const features = this.featureExtractor.extractAccountFeatures(event);
    const mlResult = this.mlModel.detect({ features, metadata: event.metadata });

    // Evaluate rules
    const rulesResult = await this.ruleEngine.evaluate(event, 'account');

    // Get user profile
    const userProfile = await this.riskScoring.getUserRiskProfile(event.userId);

    // Calculate risk score
    const result = await this.riskScoring.calculateRiskScore(
      detectorResults,
      mlResult,
      rulesResult.triggered.length * 10,
      userProfile,
      { ...event.metadata, eventType: 'account' }
    );

    return result;
  }

  private async processPromoEvent(event: PromoEvent): Promise<FraudDetectionResult> {
    const detectorResults = [];

    // Run promo abuse detector
    detectorResults.push(await this.promoDetector.detect(event));

    // Extract features for ML model
    const features = this.featureExtractor.extractPromoFeatures(event);
    const mlResult = this.mlModel.detect({ features, metadata: event.metadata });

    // Evaluate rules
    const rulesResult = await this.ruleEngine.evaluate(event, 'promo');

    // Get user profile
    const userProfile = await this.riskScoring.getUserRiskProfile(event.userId);

    // Calculate risk score
    const result = await this.riskScoring.calculateRiskScore(
      detectorResults,
      mlResult,
      rulesResult.triggered.length * 10,
      userProfile,
      { ...event.metadata, eventType: 'promo' }
    );

    return result;
  }

  private async handleDetectionResult(
    result: FraudDetectionResult,
    event: any,
    topic: string
  ): Promise<void> {
    // Create alert for high-risk events
    if (result.recommendation === 'BLOCK' || result.recommendation === 'REVIEW') {
      const eventType = this.getEventType(topic);
      const entityId = event.paymentId || event.tripId || event.eventId;

      await this.alertManager.createAlert(
        result,
        entityId,
        eventType,
        event.userId,
        event.driverId
      );
    }

    // Execute recommendation
    await this.executeRecommendation(result, event);

    // Store result for analytics
    await this.storeAnalytics(result, event, topic);
  }

  private getEventType(topic: string): 'PAYMENT' | 'TRIP' | 'ACCOUNT' | 'PROMO' {
    if (topic.includes('payment')) return 'PAYMENT';
    if (topic.includes('trip')) return 'TRIP';
    if (topic.includes('account')) return 'ACCOUNT';
    return 'PROMO';
  }

  private async executeRecommendation(
    result: FraudDetectionResult,
    event: any
  ): Promise<void> {
    switch (result.recommendation) {
      case 'BLOCK':
        await this.blockEntity(event);
        break;

      case 'CHALLENGE':
        await this.challengeEntity(event);
        break;

      case 'REVIEW':
        // Already handled by alert creation
        break;

      case 'ALLOW':
        // No action needed
        break;
    }
  }

  private async blockEntity(event: any): Promise<void> {
    if (event.userId) {
      await this.redis.sadd('blocked:users', event.userId);
      logger.warn({ event: 'user-blocked', userId: event.userId });
    }

    if (event.ipAddress) {
      await this.redis.sadd('blocked:ips', event.ipAddress);
      logger.warn({ event: 'ip-blocked', ipAddress: event.ipAddress });
    }
  }

  private async challengeEntity(event: any): Promise<void> {
    if (event.userId) {
      await this.redis.sadd('challenge:users', event.userId);
      logger.info({ event: 'user-challenged', userId: event.userId });
    }
  }

  private async storeAnalytics(
    result: FraudDetectionResult,
    event: any,
    topic: string
  ): Promise<void> {
    const analyticsKey = `analytics:fraud:${new Date().toISOString().split('T')[0]}`;

    await this.redis.hincrby(analyticsKey, 'total_events', 1);
    await this.redis.hincrby(analyticsKey, `${topic}_events`, 1);

    if (result.isFraudulent) {
      await this.redis.hincrby(analyticsKey, 'fraud_detected', 1);
      await this.redis.hincrby(analyticsKey, `${topic}_fraud`, 1);
    }

    await this.redis.expire(analyticsKey, 86400 * 90); // 90 days
  }

  private async trackMetrics(
    topic: string,
    processingTime: number,
    riskScore: number
  ): Promise<void> {
    // Track processing time
    const timeKey = `metrics:processing-time:${topic}`;
    await this.redis.lpush(timeKey, processingTime.toString());
    await this.redis.ltrim(timeKey, 0, 999); // Keep last 1000
    await this.redis.expire(timeKey, 3600);

    // Track risk scores
    const scoreKey = `metrics:risk-scores:${topic}`;
    await this.redis.lpush(scoreKey, riskScore.toString());
    await this.redis.ltrim(scoreKey, 0, 999);
    await this.redis.expire(scoreKey, 3600);
  }

  private async loadMLModel(): Promise<void> {
    try {
      // In production, load from file system or object storage
      // For now, we'll initialize with default parameters
      logger.info('ML model loaded (using default parameters)');
    } catch (error) {
      logger.warn('Could not load ML model, using default configuration');
    }
  }

  private startBackgroundJobs(): void {
    // Process alert escalations every minute
    setInterval(async () => {
      if (this.isRunning) {
        try {
          await this.alertManager.processEscalations();
        } catch (error) {
          logger.error({
            event: 'escalation-processing-error',
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    }, 60000);

    // Cleanup old data every hour
    setInterval(async () => {
      if (this.isRunning) {
        try {
          await this.cleanupOldData();
        } catch (error) {
          logger.error({
            event: 'cleanup-error',
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    }, 3600000);
  }

  private async cleanupOldData(): Promise<void> {
    const cutoff = Date.now() - (86400000 * 30); // 30 days ago

    // Cleanup old velocity tracking data
    const velocityKeys = await this.redis.keys('*:velocity:*');
    for (const key of velocityKeys) {
      await this.redis.zremrangebyscore(key, 0, cutoff);
    }

    logger.info('Old data cleanup completed');
  }
}
