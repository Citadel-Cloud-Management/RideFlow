/**
 * Real-time Inference Engine with Caching
 *
 * Provides high-performance inference for ML-based driver-rider matching
 * with intelligent caching, batching, and fallback mechanisms.
 */

import { MLMatchingModel, ModelFactory } from './model';
import { FeatureExtractor } from './features';
import { logger } from '../config/logger';
import { FeatureVector, PredictionResult, Driver, RideRequest } from '../types/ml';
import Redis from 'ioredis';
import { LRUCache } from 'lru-cache';

export interface InferenceConfig {
  modelPath: string;
  modelVersion: string;
  modelFormat: 'tensorflow' | 'onnx';
  cacheTTL: number;
  maxBatchSize: number;
  batchWaitTime: number; // milliseconds
  enableCaching: boolean;
  enableBatching: boolean;
  fallbackToRuleBased: boolean;
  warmupOnStart: boolean;
}

export interface InferenceMetrics {
  totalPredictions: number;
  cacheHits: number;
  cacheMisses: number;
  averageLatency: number;
  p95Latency: number;
  p99Latency: number;
  errorRate: number;
  fallbackRate: number;
}

export class InferenceEngine {
  private model!: MLMatchingModel;
  private featureExtractor: FeatureExtractor;
  private config: InferenceConfig;
  private redis: Redis;
  private memoryCache: LRUCache<string, PredictionResult>;
  private batchQueue: Array<{
    features: FeatureVector;
    resolve: (result: PredictionResult) => void;
    reject: (error: Error) => void;
  }> = [];
  private batchTimer?: NodeJS.Timeout;
  private metrics: InferenceMetrics;
  private latencies: number[] = [];

  constructor(
    config: InferenceConfig,
    redis: Redis,
    featureExtractor: FeatureExtractor
  ) {
    this.config = config;
    this.redis = redis;
    this.featureExtractor = featureExtractor;

    // Initialize memory cache
    this.memoryCache = new LRUCache<string, PredictionResult>({
      max: 10000,
      ttl: config.cacheTTL * 1000,
    });

    // Initialize metrics
    this.metrics = {
      totalPredictions: 0,
      cacheHits: 0,
      cacheMisses: 0,
      averageLatency: 0,
      p95Latency: 0,
      p99Latency: 0,
      errorRate: 0,
      fallbackRate: 0,
    };
  }

  /**
   * Initialize inference engine
   */
  async initialize(): Promise<void> {
    try {
      logger.info('Initializing inference engine', { config: this.config });

      // Load ML model
      this.model = await ModelFactory.getOrCreateModel({
        modelPath: this.config.modelPath,
        modelFormat: this.config.modelFormat,
        version: this.config.modelVersion,
        warmupSamples: this.config.warmupOnStart ? 10 : 0,
        batchSize: this.config.maxBatchSize,
      });

      logger.info('Inference engine initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize inference engine', { error });
      throw error;
    }
  }

  /**
   * Predict match score for driver-request pair
   */
  async predict(driver: Driver, request: RideRequest): Promise<PredictionResult> {
    const startTime = Date.now();

    try {
      // Extract features
      const features = await this.featureExtractor.extractFeatures(driver, request);

      // Check cache first
      if (this.config.enableCaching) {
        const cachedResult = await this.getCachedPrediction(driver.id, request.id, features);
        if (cachedResult) {
          this.metrics.cacheHits++;
          this.updateMetrics(startTime);
          return cachedResult;
        }
        this.metrics.cacheMisses++;
      }

      // Make prediction
      let result: PredictionResult;

      if (this.config.enableBatching) {
        result = await this.batchPredict(features);
      } else {
        result = await this.model.predict(features);
      }

      // Cache result
      if (this.config.enableCaching) {
        await this.cachePrediction(driver.id, request.id, features, result);
      }

      this.metrics.totalPredictions++;
      this.updateMetrics(startTime);

      return result;
    } catch (error) {
      logger.error('Prediction failed', { error, driverId: driver.id, requestId: request.id });

      // Fallback to rule-based matching
      if (this.config.fallbackToRuleBased) {
        this.metrics.fallbackRate++;
        return this.fallbackPrediction(driver, request);
      }

      throw error;
    }
  }

  /**
   * Batch prediction with queuing
   */
  private batchPredict(features: FeatureVector): Promise<PredictionResult> {
    return new Promise((resolve, reject) => {
      // Add to batch queue
      this.batchQueue.push({ features, resolve, reject });

      // Process batch if queue is full
      if (this.batchQueue.length >= this.config.maxBatchSize) {
        this.processBatch();
      } else {
        // Set timer to process batch after wait time
        if (!this.batchTimer) {
          this.batchTimer = setTimeout(() => {
            this.processBatch();
          }, this.config.batchWaitTime);
        }
      }
    });
  }

  /**
   * Process batch of predictions
   */
  private async processBatch(): Promise<void> {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = undefined;
    }

    if (this.batchQueue.length === 0) {
      return;
    }

    const batch = this.batchQueue.splice(0, this.config.maxBatchSize);

    try {
      const features = batch.map(item => item.features);
      const results = await this.model.batchPredict(features);

      // Resolve all promises
      batch.forEach((item, index) => {
        item.resolve(results[index]);
      });
    } catch (error) {
      // Reject all promises
      batch.forEach(item => {
        item.reject(error as Error);
      });
    }
  }

  /**
   * Get cached prediction
   */
  private async getCachedPrediction(
    driverId: string,
    requestId: string,
    features: FeatureVector
  ): Promise<PredictionResult | null> {
    const cacheKey = this.getCacheKey(driverId, requestId, features);

    // Check memory cache first
    const memCached = this.memoryCache.get(cacheKey);
    if (memCached) {
      logger.debug('Memory cache hit', { cacheKey });
      return memCached;
    }

    // Check Redis cache
    const redisCached = await this.redis.get(cacheKey);
    if (redisCached) {
      logger.debug('Redis cache hit', { cacheKey });
      const result = JSON.parse(redisCached);

      // Populate memory cache
      this.memoryCache.set(cacheKey, result);

      return result;
    }

    return null;
  }

  /**
   * Cache prediction result
   */
  private async cachePrediction(
    driverId: string,
    requestId: string,
    features: FeatureVector,
    result: PredictionResult
  ): Promise<void> {
    const cacheKey = this.getCacheKey(driverId, requestId, features);

    // Store in memory cache
    this.memoryCache.set(cacheKey, result);

    // Store in Redis cache
    await this.redis.setex(
      cacheKey,
      this.config.cacheTTL,
      JSON.stringify(result)
    );
  }

  /**
   * Generate cache key
   */
  private getCacheKey(driverId: string, requestId: string, features: FeatureVector): string {
    // Create a deterministic hash of key features
    const keyFeatures = [
      features.distance.toFixed(2),
      features.driverRating.toFixed(1),
      features.estimatedETA.toFixed(0),
      features.hourOfDay,
      features.dayOfWeek,
    ].join(':');

    return `ml:prediction:${driverId}:${keyFeatures}`;
  }

  /**
   * Fallback to rule-based prediction
   */
  private async fallbackPrediction(driver: Driver, request: RideRequest): Promise<PredictionResult> {
    logger.warn('Using fallback rule-based prediction', {
      driverId: driver.id,
      requestId: request.id,
    });

    const features = await this.featureExtractor.extractFeatures(driver, request);

    // Simple rule-based scoring
    let score = 0.5;

    // Distance factor (closer is better)
    score += (1 - Math.min(features.distance / 10, 1)) * 0.3;

    // Driver rating factor
    score += (features.driverRating / 5) * 0.2;

    // Acceptance rate factor
    score += features.driverAcceptanceRate * 0.2;

    // ETA factor (faster is better)
    score += (1 - Math.min(features.estimatedETA / 30, 1)) * 0.2;

    // Demand factor
    score += features.geographicDemandScore * 0.1;

    // Normalize to 0-1 range
    score = Math.max(0, Math.min(1, score));

    return {
      matchScore: score,
      confidence: 0.5, // Lower confidence for rule-based
      inferenceTimeMs: 1,
      modelVersion: 'rule-based-fallback',
      features,
    };
  }

  /**
   * Update performance metrics
   */
  private updateMetrics(startTime: number): void {
    const latency = Date.now() - startTime;
    this.latencies.push(latency);

    // Keep only last 1000 latencies
    if (this.latencies.length > 1000) {
      this.latencies.shift();
    }

    // Calculate metrics
    const sum = this.latencies.reduce((a, b) => a + b, 0);
    this.metrics.averageLatency = sum / this.latencies.length;

    const sorted = [...this.latencies].sort((a, b) => a - b);
    this.metrics.p95Latency = sorted[Math.floor(sorted.length * 0.95)];
    this.metrics.p99Latency = sorted[Math.floor(sorted.length * 0.99)];
  }

  /**
   * Get inference metrics
   */
  getMetrics(): InferenceMetrics {
    return { ...this.metrics };
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = {
      totalPredictions: 0,
      cacheHits: 0,
      cacheMisses: 0,
      averageLatency: 0,
      p95Latency: 0,
      p99Latency: 0,
      errorRate: 0,
      fallbackRate: 0,
    };
    this.latencies = [];
  }

  /**
   * Warm up the inference engine
   */
  async warmup(samples: number = 10): Promise<void> {
    logger.info('Warming up inference engine', { samples });

    const dummyDriver: Driver = {
      id: 'warmup-driver',
      location: { lat: 37.7749, lng: -122.4194 },
      rating: 4.8,
      isAvailable: true,
    };

    const dummyRequest: RideRequest = {
      id: 'warmup-request',
      riderId: 'warmup-rider',
      pickupLocation: { lat: 37.7849, lng: -122.4094 },
      dropoffLocation: { lat: 37.7949, lng: -122.3994 },
      requestedAt: new Date(),
    };

    for (let i = 0; i < samples; i++) {
      await this.predict(dummyDriver, dummyRequest);
    }

    logger.info('Warmup completed');
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    modelLoaded: boolean;
    cacheAvailable: boolean;
    metrics: InferenceMetrics;
  }> {
    const modelLoaded = this.model && this.model.isReady();
    let cacheAvailable = false;

    try {
      await this.redis.ping();
      cacheAvailable = true;
    } catch (error) {
      logger.warn('Redis cache unavailable', { error });
    }

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    if (!modelLoaded) {
      status = 'unhealthy';
    } else if (!cacheAvailable) {
      status = 'degraded';
    }

    return {
      status,
      modelLoaded,
      cacheAvailable,
      metrics: this.getMetrics(),
    };
  }

  /**
   * Shutdown inference engine
   */
  async shutdown(): Promise<void> {
    logger.info('Shutting down inference engine');

    // Process remaining batch
    if (this.batchQueue.length > 0) {
      await this.processBatch();
    }

    // Clear timers
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
    }

    // Unload model
    if (this.model) {
      await this.model.unload();
    }

    logger.info('Inference engine shut down');
  }
}

/**
 * Inference pool for managing multiple model versions
 */
export class InferencePool {
  private engines: Map<string, InferenceEngine> = new Map();
  private defaultEngine?: InferenceEngine;

  /**
   * Add inference engine to pool
   */
  addEngine(version: string, engine: InferenceEngine, isDefault: boolean = false): void {
    this.engines.set(version, engine);

    if (isDefault) {
      this.defaultEngine = engine;
    }

    logger.info('Inference engine added to pool', { version, isDefault });
  }

  /**
   * Get inference engine by version
   */
  getEngine(version?: string): InferenceEngine {
    if (!version && this.defaultEngine) {
      return this.defaultEngine;
    }

    if (version && this.engines.has(version)) {
      return this.engines.get(version)!;
    }

    throw new Error(`Inference engine not found: ${version}`);
  }

  /**
   * Get all engine versions
   */
  getVersions(): string[] {
    return Array.from(this.engines.keys());
  }

  /**
   * Remove engine from pool
   */
  async removeEngine(version: string): Promise<void> {
    const engine = this.engines.get(version);
    if (engine) {
      await engine.shutdown();
      this.engines.delete(version);
      logger.info('Inference engine removed from pool', { version });
    }
  }

  /**
   * Shutdown all engines
   */
  async shutdownAll(): Promise<void> {
    for (const [version, engine] of this.engines) {
      await engine.shutdown();
    }
    this.engines.clear();
    this.defaultEngine = undefined;
  }
}
