/**
 * A/B Testing Framework for ML vs Rule-Based Matching
 *
 * Enables controlled experiments to compare ML-based matching
 * with traditional rule-based approaches.
 */

import Redis from 'ioredis';
import { logger } from '../config/logger';
import { ABTestVariant, ABTestMetrics, MatchingResult } from '../types/ml';
import { KafkaClient } from '../events/kafka';

export interface ExperimentConfig {
  experimentId: string;
  name: string;
  description: string;
  variants: ABTestVariant[];
  startDate: Date;
  endDate: Date;
  targetPopulation: 'all' | 'new_users' | 'existing_users' | 'high_volume_areas';
  minimumSampleSize: number;
  successMetrics: string[];
  enabled: boolean;
}

export interface ExperimentResult {
  experimentId: string;
  variantMetrics: Map<string, ABTestMetrics>;
  winner?: string;
  confidence: number;
  statisticalSignificance: boolean;
  recommendations: string[];
}

export class ABTestingFramework {
  private redis: Redis;
  private kafka: KafkaClient;
  private experiments: Map<string, ExperimentConfig> = new Map();

  constructor(redis: Redis, kafka: KafkaClient) {
    this.redis = redis;
    this.kafka = kafka;
  }

  /**
   * Initialize framework and load experiments
   */
  async initialize(): Promise<void> {
    await this.loadExperiments();
    logger.info('A/B testing framework initialized', {
      experimentsCount: this.experiments.size,
    });
  }

  /**
   * Load experiments from storage
   */
  private async loadExperiments(): Promise<void> {
    const keys = await this.redis.keys('experiment:config:*');

    for (const key of keys) {
      const data = await this.redis.get(key);
      if (data) {
        const config: ExperimentConfig = JSON.parse(data);
        this.experiments.set(config.experimentId, config);
      }
    }
  }

  /**
   * Create new experiment
   */
  async createExperiment(config: ExperimentConfig): Promise<void> {
    // Validate config
    this.validateExperimentConfig(config);

    // Store experiment config
    const key = `experiment:config:${config.experimentId}`;
    await this.redis.set(key, JSON.stringify(config));

    this.experiments.set(config.experimentId, config);

    logger.info('Experiment created', {
      experimentId: config.experimentId,
      name: config.name,
      variants: config.variants.length,
    });

    // Publish event
    await this.kafka.publish('ab-test-events', {
      type: 'experiment_created',
      experimentId: config.experimentId,
      timestamp: Date.now(),
    });
  }

  /**
   * Validate experiment configuration
   */
  private validateExperimentConfig(config: ExperimentConfig): void {
    if (config.variants.length < 2) {
      throw new Error('Experiment must have at least 2 variants');
    }

    const totalAllocation = config.variants.reduce(
      (sum, v) => sum + v.trafficAllocation,
      0
    );

    if (Math.abs(totalAllocation - 1.0) > 0.01) {
      throw new Error(`Traffic allocation must sum to 1.0, got ${totalAllocation}`);
    }

    if (config.startDate >= config.endDate) {
      throw new Error('Start date must be before end date');
    }
  }

  /**
   * Assign user to variant
   */
  async assignVariant(
    userId: string,
    experimentId: string
  ): Promise<string | null> {
    const experiment = this.experiments.get(experimentId);

    if (!experiment || !experiment.enabled) {
      return null;
    }

    // Check if experiment is active
    const now = new Date();
    if (now < experiment.startDate || now > experiment.endDate) {
      return null;
    }

    // Check if user already assigned
    const existingAssignment = await this.getVariantAssignment(userId, experimentId);
    if (existingAssignment) {
      return existingAssignment;
    }

    // Assign variant based on traffic allocation
    const variantId = this.selectVariant(userId, experiment.variants);

    // Store assignment
    await this.storeVariantAssignment(userId, experimentId, variantId);

    logger.debug('User assigned to variant', {
      userId,
      experimentId,
      variantId,
    });

    return variantId;
  }

  /**
   * Select variant based on consistent hashing
   */
  private selectVariant(userId: string, variants: ABTestVariant[]): string {
    const hash = this.hashUserId(userId);
    const random = (hash % 10000) / 10000; // 0-1 range

    let cumulative = 0;
    for (const variant of variants) {
      if (!variant.enabled) continue;

      cumulative += variant.trafficAllocation;
      if (random < cumulative) {
        return variant.variantId;
      }
    }

    // Fallback to first enabled variant
    return variants.find(v => v.enabled)?.variantId || variants[0].variantId;
  }

  /**
   * Hash user ID for consistent variant assignment
   */
  private hashUserId(userId: string): number {
    let hash = 0;
    for (let i = 0; i < userId.length; i++) {
      const char = userId.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  /**
   * Get user's variant assignment
   */
  private async getVariantAssignment(
    userId: string,
    experimentId: string
  ): Promise<string | null> {
    const key = `experiment:assignment:${experimentId}:${userId}`;
    return await this.redis.get(key);
  }

  /**
   * Store variant assignment
   */
  private async storeVariantAssignment(
    userId: string,
    experimentId: string,
    variantId: string
  ): Promise<void> {
    const key = `experiment:assignment:${experimentId}:${userId}`;
    const experiment = this.experiments.get(experimentId);

    if (!experiment) return;

    const ttl = Math.ceil(
      (experiment.endDate.getTime() - Date.now()) / 1000
    );

    await this.redis.setex(key, ttl, variantId);
  }

  /**
   * Track matching event for experiment
   */
  async trackEvent(
    userId: string,
    experimentId: string,
    eventType: 'match' | 'acceptance' | 'cancellation' | 'completion' | 'rating',
    data: {
      matchScore?: number;
      waitTime?: number;
      distance?: number;
      rating?: number;
      [key: string]: any;
    }
  ): Promise<void> {
    const variantId = await this.getVariantAssignment(userId, experimentId);

    if (!variantId) return;

    const event = {
      experimentId,
      variantId,
      userId,
      eventType,
      data,
      timestamp: Date.now(),
    };

    // Store event
    await this.storeEvent(event);

    // Update metrics
    await this.updateMetrics(experimentId, variantId, eventType, data);

    // Publish to Kafka for analysis
    await this.kafka.publish('ab-test-events', event);
  }

  /**
   * Store event
   */
  private async storeEvent(event: any): Promise<void> {
    const key = `experiment:events:${event.experimentId}:${event.variantId}`;
    await this.redis.lpush(key, JSON.stringify(event));

    // Trim to keep only recent events (last 100k)
    await this.redis.ltrim(key, 0, 99999);
  }

  /**
   * Update variant metrics
   */
  private async updateMetrics(
    experimentId: string,
    variantId: string,
    eventType: string,
    data: any
  ): Promise<void> {
    const key = `experiment:metrics:${experimentId}:${variantId}`;

    const pipeline = this.redis.pipeline();

    switch (eventType) {
      case 'match':
        pipeline.hincrby(key, 'totalMatches', 1);
        if (data.matchScore !== undefined) {
          pipeline.hincrbyfloat(key, 'totalMatchScore', data.matchScore);
        }
        if (data.waitTime !== undefined) {
          pipeline.hincrbyfloat(key, 'totalWaitTime', data.waitTime);
        }
        break;

      case 'acceptance':
        pipeline.hincrby(key, 'totalAcceptances', 1);
        break;

      case 'cancellation':
        pipeline.hincrby(key, 'totalCancellations', 1);
        break;

      case 'completion':
        pipeline.hincrby(key, 'totalCompletions', 1);
        break;

      case 'rating':
        if (data.rating !== undefined) {
          if (data.riderRating !== undefined) {
            pipeline.hincrbyfloat(key, 'totalRiderRating', data.riderRating);
            pipeline.hincrby(key, 'riderRatingCount', 1);
          }
          if (data.driverRating !== undefined) {
            pipeline.hincrbyfloat(key, 'totalDriverRating', data.driverRating);
            pipeline.hincrby(key, 'driverRatingCount', 1);
          }
        }
        break;
    }

    await pipeline.exec();
  }

  /**
   * Get variant metrics
   */
  async getVariantMetrics(
    experimentId: string,
    variantId: string
  ): Promise<ABTestMetrics> {
    const key = `experiment:metrics:${experimentId}:${variantId}`;
    const data = await this.redis.hgetall(key);

    const totalMatches = parseInt(data.totalMatches || '0', 10);
    const totalAcceptances = parseInt(data.totalAcceptances || '0', 10);
    const totalCancellations = parseInt(data.totalCancellations || '0', 10);
    const totalMatchScore = parseFloat(data.totalMatchScore || '0');
    const totalWaitTime = parseFloat(data.totalWaitTime || '0');
    const totalRiderRating = parseFloat(data.totalRiderRating || '0');
    const riderRatingCount = parseInt(data.riderRatingCount || '0', 10);
    const totalDriverRating = parseFloat(data.totalDriverRating || '0');
    const driverRatingCount = parseInt(data.driverRatingCount || '0', 10);

    return {
      variantId,
      totalMatches,
      acceptanceRate: totalMatches > 0 ? totalAcceptances / totalMatches : 0,
      cancellationRate: totalMatches > 0 ? totalCancellations / totalMatches : 0,
      avgWaitTime: totalMatches > 0 ? totalWaitTime / totalMatches : 0,
      avgMatchScore: totalMatches > 0 ? totalMatchScore / totalMatches : 0,
      riderSatisfaction: riderRatingCount > 0 ? totalRiderRating / riderRatingCount : 0,
      driverSatisfaction: driverRatingCount > 0 ? totalDriverRating / driverRatingCount : 0,
    };
  }

  /**
   * Analyze experiment results
   */
  async analyzeExperiment(experimentId: string): Promise<ExperimentResult> {
    const experiment = this.experiments.get(experimentId);

    if (!experiment) {
      throw new Error(`Experiment not found: ${experimentId}`);
    }

    // Get metrics for all variants
    const variantMetrics = new Map<string, ABTestMetrics>();

    for (const variant of experiment.variants) {
      const metrics = await this.getVariantMetrics(experimentId, variant.variantId);
      variantMetrics.set(variant.variantId, metrics);
    }

    // Determine winner
    const { winner, confidence } = this.determineWinner(variantMetrics, experiment.successMetrics);

    // Check statistical significance
    const significance = this.checkStatisticalSignificance(variantMetrics);

    // Generate recommendations
    const recommendations = this.generateRecommendations(
      variantMetrics,
      winner,
      confidence,
      significance
    );

    return {
      experimentId,
      variantMetrics,
      winner,
      confidence,
      statisticalSignificance: significance,
      recommendations,
    };
  }

  /**
   * Determine winning variant
   */
  private determineWinner(
    metrics: Map<string, ABTestMetrics>,
    successMetrics: string[]
  ): { winner?: string; confidence: number } {
    // Simple scoring based on primary metrics
    const scores = new Map<string, number>();

    for (const [variantId, m] of metrics) {
      let score = 0;

      // Weight different metrics
      score += m.acceptanceRate * 0.35;
      score += (1 - m.cancellationRate) * 0.25;
      score += m.avgMatchScore * 0.20;
      score += m.riderSatisfaction / 5 * 0.10;
      score += m.driverSatisfaction / 5 * 0.10;

      scores.set(variantId, score);
    }

    // Find highest score
    let winner: string | undefined;
    let maxScore = -1;
    let secondMaxScore = -1;

    for (const [variantId, score] of scores) {
      if (score > maxScore) {
        secondMaxScore = maxScore;
        maxScore = score;
        winner = variantId;
      } else if (score > secondMaxScore) {
        secondMaxScore = score;
      }
    }

    // Calculate confidence based on score gap
    const confidence = secondMaxScore > 0
      ? (maxScore - secondMaxScore) / maxScore
      : 0;

    return { winner, confidence };
  }

  /**
   * Check statistical significance (simplified)
   */
  private checkStatisticalSignificance(
    metrics: Map<string, ABTestMetrics>
  ): boolean {
    // Check if all variants have minimum sample size
    const minSampleSize = 100;

    for (const m of metrics.values()) {
      if (m.totalMatches < minSampleSize) {
        return false;
      }
    }

    // In production, use proper statistical tests (t-test, chi-square, etc.)
    return true;
  }

  /**
   * Generate recommendations
   */
  private generateRecommendations(
    metrics: Map<string, ABTestMetrics>,
    winner: string | undefined,
    confidence: number,
    significance: boolean
  ): string[] {
    const recommendations: string[] = [];

    if (!significance) {
      recommendations.push('Insufficient sample size - continue experiment');
      return recommendations;
    }

    if (confidence < 0.1) {
      recommendations.push('No clear winner - variants perform similarly');
      recommendations.push('Consider running longer or adjusting variants');
    } else if (confidence < 0.2) {
      recommendations.push(`Weak preference for ${winner} - monitor closely`);
    } else {
      recommendations.push(`Strong preference for ${winner} - consider gradual rollout`);
    }

    // Analyze specific metrics
    const metricsList = Array.from(metrics.values());
    const avgAcceptance = metricsList.reduce((s, m) => s + m.acceptanceRate, 0) / metricsList.length;

    if (avgAcceptance < 0.7) {
      recommendations.push('Low acceptance rates across all variants - review matching criteria');
    }

    return recommendations;
  }

  /**
   * Get active experiments
   */
  getActiveExperiments(): ExperimentConfig[] {
    const now = new Date();
    return Array.from(this.experiments.values()).filter(
      e => e.enabled && now >= e.startDate && now <= e.endDate
    );
  }

  /**
   * Stop experiment
   */
  async stopExperiment(experimentId: string): Promise<void> {
    const experiment = this.experiments.get(experimentId);

    if (!experiment) {
      throw new Error(`Experiment not found: ${experimentId}`);
    }

    experiment.enabled = false;
    experiment.endDate = new Date();

    const key = `experiment:config:${experimentId}`;
    await this.redis.set(key, JSON.stringify(experiment));

    logger.info('Experiment stopped', { experimentId });

    await this.kafka.publish('ab-test-events', {
      type: 'experiment_stopped',
      experimentId,
      timestamp: Date.now(),
    });
  }

  /**
   * Gradual rollout of winning variant
   */
  async gradualRollout(
    experimentId: string,
    winningVariantId: string,
    rolloutPercentage: number
  ): Promise<void> {
    if (rolloutPercentage < 0 || rolloutPercentage > 100) {
      throw new Error('Rollout percentage must be between 0 and 100');
    }

    const key = `rollout:${experimentId}:${winningVariantId}`;
    await this.redis.set(key, rolloutPercentage.toString());

    logger.info('Gradual rollout configured', {
      experimentId,
      variantId: winningVariantId,
      percentage: rolloutPercentage,
    });

    await this.kafka.publish('ab-test-events', {
      type: 'rollout_configured',
      experimentId,
      variantId: winningVariantId,
      percentage: rolloutPercentage,
      timestamp: Date.now(),
    });
  }
}
