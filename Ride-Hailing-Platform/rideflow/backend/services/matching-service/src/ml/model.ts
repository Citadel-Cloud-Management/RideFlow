/**
 * ML Model Interface and Prediction Logic
 *
 * This module provides the core ML model interface for driver-rider matching
 * using TensorFlow.js with ONNX Runtime support for production inference.
 */

import * as tf from '@tensorflow/tfjs-node';
import * as ort from 'onnxruntime-node';
import { logger } from '../config/logger';
import { FeatureVector, PredictionResult, ModelMetadata } from '../types/ml';

export interface MLModelConfig {
  modelPath: string;
  modelFormat: 'tensorflow' | 'onnx';
  version: string;
  warmupSamples?: number;
  batchSize?: number;
  useGPU?: boolean;
}

export class MLMatchingModel {
  private tfModel?: tf.LayersModel | tf.GraphModel;
  private onnxSession?: ort.InferenceSession;
  private config: MLModelConfig;
  private isLoaded: boolean = false;
  private metadata: ModelMetadata;

  constructor(config: MLModelConfig) {
    this.config = config;
    this.metadata = {
      version: config.version,
      format: config.modelFormat,
      loadedAt: null,
      inputShape: [],
      outputShape: [],
    };
  }

  /**
   * Load the ML model from disk or remote storage
   */
  async load(): Promise<void> {
    try {
      logger.info(`Loading ${this.config.modelFormat} model from ${this.config.modelPath}`);

      if (this.config.modelFormat === 'tensorflow') {
        await this.loadTensorFlowModel();
      } else if (this.config.modelFormat === 'onnx') {
        await this.loadONNXModel();
      }

      this.isLoaded = true;
      this.metadata.loadedAt = new Date();

      // Warmup the model
      if (this.config.warmupSamples && this.config.warmupSamples > 0) {
        await this.warmup();
      }

      logger.info('ML model loaded successfully', { metadata: this.metadata });
    } catch (error) {
      logger.error('Failed to load ML model', { error });
      throw new Error(`Model loading failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Load TensorFlow.js model
   */
  private async loadTensorFlowModel(): Promise<void> {
    try {
      // Try loading as SavedModel format first
      this.tfModel = await tf.loadLayersModel(`file://${this.config.modelPath}/model.json`);

      // Extract metadata
      const inputShape = this.tfModel.inputs[0].shape;
      const outputShape = this.tfModel.outputs[0].shape;

      this.metadata.inputShape = inputShape.map(s => s || -1);
      this.metadata.outputShape = outputShape.map(s => s || -1);

      logger.info('TensorFlow model loaded', {
        inputShape: this.metadata.inputShape,
        outputShape: this.metadata.outputShape,
      });
    } catch (error) {
      logger.error('TensorFlow model loading failed', { error });
      throw error;
    }
  }

  /**
   * Load ONNX model
   */
  private async loadONNXModel(): Promise<void> {
    try {
      const sessionOptions: ort.InferenceSession.SessionOptions = {
        executionProviders: this.config.useGPU ? ['cuda', 'cpu'] : ['cpu'],
        graphOptimizationLevel: 'all',
        enableCpuMemArena: true,
        enableMemPattern: true,
      };

      this.onnxSession = await ort.InferenceSession.create(
        `${this.config.modelPath}/model.onnx`,
        sessionOptions
      );

      // Extract input/output metadata
      const inputNames = this.onnxSession.inputNames;
      const outputNames = this.onnxSession.outputNames;

      logger.info('ONNX model loaded', {
        inputs: inputNames,
        outputs: outputNames,
      });

      this.metadata.inputShape = [-1]; // Dynamic based on input
      this.metadata.outputShape = [-1];
    } catch (error) {
      logger.error('ONNX model loading failed', { error });
      throw error;
    }
  }

  /**
   * Warmup model with dummy predictions to optimize performance
   */
  private async warmup(): Promise<void> {
    logger.info('Warming up model...');
    const warmupStart = Date.now();

    const dummyFeatures: FeatureVector = {
      distance: 2.5,
      driverRating: 4.7,
      driverAcceptanceRate: 0.92,
      driverCancellationRate: 0.05,
      estimatedETA: 8,
      hourOfDay: 14,
      dayOfWeek: 3,
      isRushHour: 1,
      historicalAcceptanceProbability: 0.85,
      driverUtilizationRate: 0.75,
      geographicDemandScore: 0.6,
      trafficMultiplier: 1.2,
      weatherScore: 0.8,
      driverRecentRides: 5,
      avgCompletionTime: 18.5,
      surgeMultiplier: 1.0,
    };

    for (let i = 0; i < this.config.warmupSamples!; i++) {
      await this.predict(dummyFeatures);
    }

    const warmupTime = Date.now() - warmupStart;
    logger.info(`Model warmup completed in ${warmupTime}ms`);
  }

  /**
   * Make a prediction for a driver-rider match
   */
  async predict(features: FeatureVector): Promise<PredictionResult> {
    if (!this.isLoaded) {
      throw new Error('Model not loaded. Call load() first.');
    }

    try {
      const startTime = Date.now();

      let prediction: number;
      let confidence: number;

      if (this.config.modelFormat === 'tensorflow' && this.tfModel) {
        const result = await this.predictTensorFlow(features);
        prediction = result.prediction;
        confidence = result.confidence;
      } else if (this.config.modelFormat === 'onnx' && this.onnxSession) {
        const result = await this.predictONNX(features);
        prediction = result.prediction;
        confidence = result.confidence;
      } else {
        throw new Error('No valid model loaded');
      }

      const inferenceTime = Date.now() - startTime;

      return {
        matchScore: prediction,
        confidence,
        inferenceTimeMs: inferenceTime,
        modelVersion: this.config.version,
        features,
      };
    } catch (error) {
      logger.error('Prediction failed', { error, features });
      throw new Error(`Prediction error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Predict using TensorFlow.js
   */
  private async predictTensorFlow(features: FeatureVector): Promise<{ prediction: number; confidence: number }> {
    const inputArray = this.featureVectorToArray(features);
    const inputTensor = tf.tensor2d([inputArray]);

    const output = this.tfModel!.predict(inputTensor) as tf.Tensor;
    const outputArray = await output.data();

    // Clean up tensors
    inputTensor.dispose();
    output.dispose();

    // Assuming binary classification with sigmoid output
    const prediction = outputArray[0];
    const confidence = Math.abs(prediction - 0.5) * 2; // Convert to 0-1 confidence

    return { prediction, confidence };
  }

  /**
   * Predict using ONNX Runtime
   */
  private async predictONNX(features: FeatureVector): Promise<{ prediction: number; confidence: number }> {
    const inputArray = this.featureVectorToArray(features);
    const inputName = this.onnxSession!.inputNames[0];

    const inputTensor = new ort.Tensor('float32', inputArray, [1, inputArray.length]);
    const feeds = { [inputName]: inputTensor };

    const results = await this.onnxSession!.run(feeds);
    const outputName = this.onnxSession!.outputNames[0];
    const outputTensor = results[outputName];

    const prediction = outputTensor.data[0] as number;
    const confidence = Math.abs(prediction - 0.5) * 2;

    return { prediction, confidence };
  }

  /**
   * Batch prediction for multiple driver-rider pairs
   */
  async batchPredict(featureSets: FeatureVector[]): Promise<PredictionResult[]> {
    if (!this.isLoaded) {
      throw new Error('Model not loaded. Call load() first.');
    }

    const batchSize = this.config.batchSize || 32;
    const results: PredictionResult[] = [];

    // Process in batches
    for (let i = 0; i < featureSets.length; i += batchSize) {
      const batch = featureSets.slice(i, i + batchSize);
      const batchPromises = batch.map(features => this.predict(features));
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * Convert feature vector to array for model input
   */
  private featureVectorToArray(features: FeatureVector): number[] {
    return [
      features.distance,
      features.driverRating,
      features.driverAcceptanceRate,
      features.driverCancellationRate,
      features.estimatedETA,
      features.hourOfDay,
      features.dayOfWeek,
      features.isRushHour,
      features.historicalAcceptanceProbability,
      features.driverUtilizationRate,
      features.geographicDemandScore,
      features.trafficMultiplier,
      features.weatherScore,
      features.driverRecentRides,
      features.avgCompletionTime,
      features.surgeMultiplier,
    ];
  }

  /**
   * Get model metadata
   */
  getMetadata(): ModelMetadata {
    return { ...this.metadata };
  }

  /**
   * Unload model and free resources
   */
  async unload(): Promise<void> {
    if (this.tfModel) {
      this.tfModel.dispose();
      this.tfModel = undefined;
    }

    if (this.onnxSession) {
      // ONNX session cleanup (no explicit dispose needed)
      this.onnxSession = undefined;
    }

    this.isLoaded = false;
    logger.info('ML model unloaded');
  }

  /**
   * Check if model is ready
   */
  isReady(): boolean {
    return this.isLoaded;
  }

  /**
   * Get memory usage statistics
   */
  getMemoryStats(): any {
    if (this.config.modelFormat === 'tensorflow') {
      return tf.memory();
    }
    return { info: 'Memory stats only available for TensorFlow models' };
  }
}

/**
 * Model factory for creating model instances
 */
export class ModelFactory {
  private static instances: Map<string, MLMatchingModel> = new Map();

  static async createModel(config: MLModelConfig): Promise<MLMatchingModel> {
    const key = `${config.modelFormat}-${config.version}`;

    if (this.instances.has(key)) {
      return this.instances.get(key)!;
    }

    const model = new MLMatchingModel(config);
    await model.load();

    this.instances.set(key, model);
    return model;
  }

  static async getOrCreateModel(config: MLModelConfig): Promise<MLMatchingModel> {
    const key = `${config.modelFormat}-${config.version}`;

    if (this.instances.has(key)) {
      const model = this.instances.get(key)!;
      if (model.isReady()) {
        return model;
      }
    }

    return this.createModel(config);
  }

  static async unloadAll(): Promise<void> {
    for (const [key, model] of this.instances) {
      await model.unload();
      this.instances.delete(key);
    }
  }
}
