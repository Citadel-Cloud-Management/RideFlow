/**
 * Model Training Pipeline Configuration
 *
 * Handles model training, retraining, and continuous learning pipeline
 * for the ML-based driver-rider matching system.
 */

import * as tf from '@tensorflow/tfjs-node';
import { logger } from '../config/logger';
import { FeatureVector } from '../types/ml';
import Redis from 'ioredis';
import { KafkaClient } from '../events/kafka';

export interface TrainingConfig {
  modelType: 'neural_network' | 'gradient_boosting' | 'ensemble';
  learningRate: number;
  epochs: number;
  batchSize: number;
  validationSplit: number;
  earlyStoppingPatience: number;
  checkpointPath: string;
  useDataAugmentation: boolean;
  classWeights?: Record<number, number>;
}

export interface TrainingData {
  features: FeatureVector[];
  labels: number[]; // 1 = accepted, 0 = rejected
  weights?: number[];
}

export interface TrainingMetrics {
  epoch: number;
  loss: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  auc: number;
  validationLoss: number;
  validationAccuracy: number;
}

export class ModelTrainingPipeline {
  private config: TrainingConfig;
  private redis: Redis;
  private kafka: KafkaClient;
  private model?: tf.LayersModel;

  constructor(config: TrainingConfig, redis: Redis, kafka: KafkaClient) {
    this.config = config;
    this.redis = redis;
    this.kafka = kafka;
  }

  /**
   * Build neural network architecture
   */
  private buildNeuralNetwork(inputShape: number): tf.LayersModel {
    const model = tf.sequential();

    // Input layer + first hidden layer
    model.add(tf.layers.dense({
      units: 128,
      activation: 'relu',
      inputShape: [inputShape],
      kernelRegularizer: tf.regularizers.l2({ l2: 0.001 }),
    }));

    model.add(tf.layers.dropout({ rate: 0.3 }));

    // Second hidden layer
    model.add(tf.layers.dense({
      units: 64,
      activation: 'relu',
      kernelRegularizer: tf.regularizers.l2({ l2: 0.001 }),
    }));

    model.add(tf.layers.dropout({ rate: 0.2 }));

    // Third hidden layer
    model.add(tf.layers.dense({
      units: 32,
      activation: 'relu',
    }));

    model.add(tf.layers.dropout({ rate: 0.1 }));

    // Output layer (binary classification)
    model.add(tf.layers.dense({
      units: 1,
      activation: 'sigmoid',
    }));

    // Compile model
    model.compile({
      optimizer: tf.train.adam(this.config.learningRate),
      loss: 'binaryCrossentropy',
      metrics: ['accuracy', 'precision', 'recall'],
    });

    logger.info('Neural network model built', {
      layers: model.layers.length,
      trainableParams: model.countParams(),
    });

    return model;
  }

  /**
   * Train the model with provided data
   */
  async train(trainingData: TrainingData): Promise<void> {
    try {
      logger.info('Starting model training', {
        samples: trainingData.features.length,
        config: this.config,
      });

      // Convert training data to tensors
      const { xTrain, yTrain } = this.prepareTrainingData(trainingData);

      // Build model
      const inputShape = trainingData.features[0]
        ? Object.keys(trainingData.features[0]).length
        : 16;
      this.model = this.buildNeuralNetwork(inputShape);

      // Setup callbacks
      const callbacks = this.setupCallbacks();

      // Train model
      const history = await this.model.fit(xTrain, yTrain, {
        epochs: this.config.epochs,
        batchSize: this.config.batchSize,
        validationSplit: this.config.validationSplit,
        callbacks,
        shuffle: true,
        classWeight: this.config.classWeights,
      });

      // Log training results
      await this.logTrainingResults(history);

      // Save model
      await this.saveModel();

      // Cleanup tensors
      xTrain.dispose();
      yTrain.dispose();

      logger.info('Model training completed successfully');
    } catch (error) {
      logger.error('Model training failed', { error });
      throw error;
    }
  }

  /**
   * Prepare training data as tensors
   */
  private prepareTrainingData(data: TrainingData): {
    xTrain: tf.Tensor2D;
    yTrain: tf.Tensor2D;
  } {
    // Convert feature vectors to arrays
    const featureArrays = data.features.map(feature => this.featureVectorToArray(feature));

    const xTrain = tf.tensor2d(featureArrays);
    const yTrain = tf.tensor2d(data.labels.map(label => [label]));

    logger.info('Training data prepared', {
      xShape: xTrain.shape,
      yShape: yTrain.shape,
    });

    return { xTrain, yTrain };
  }

  /**
   * Convert feature vector to array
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
   * Setup training callbacks
   */
  private setupCallbacks(): tf.CustomCallbackArgs[] {
    const callbacks: tf.CustomCallbackArgs[] = [];

    // Early stopping
    callbacks.push({
      onEpochEnd: async (epoch, logs) => {
        if (logs && logs.val_loss) {
          await this.checkEarlyStopping(epoch, logs.val_loss as number);
        }
      },
    });

    // Model checkpoint
    callbacks.push({
      onEpochEnd: async (epoch, logs) => {
        if (epoch % 10 === 0) {
          await this.saveCheckpoint(epoch, logs);
        }
      },
    });

    // Metrics logging
    callbacks.push({
      onEpochEnd: async (epoch, logs) => {
        await this.logMetrics(epoch, logs);
      },
    });

    return callbacks;
  }

  /**
   * Check early stopping condition
   */
  private bestValLoss = Infinity;
  private patienceCounter = 0;

  private async checkEarlyStopping(epoch: number, valLoss: number): Promise<void> {
    if (valLoss < this.bestValLoss) {
      this.bestValLoss = valLoss;
      this.patienceCounter = 0;
      logger.info('New best validation loss', { epoch, valLoss });
    } else {
      this.patienceCounter++;
      if (this.patienceCounter >= this.config.earlyStoppingPatience) {
        logger.info('Early stopping triggered', { epoch, patience: this.patienceCounter });
        if (this.model) {
        this.model.stopTraining = true;
      }
      }
    }
  }

  /**
   * Save model checkpoint
   */
  private async saveCheckpoint(epoch: number, logs?: tf.Logs): Promise<void> {
    if (!this.model) return;

    const checkpointPath = `${this.config.checkpointPath}/checkpoint-epoch-${epoch}`;
    await this.model.save(`file://${checkpointPath}`);

    logger.info('Checkpoint saved', { epoch, path: checkpointPath, logs });
  }

  /**
   * Log training metrics
   */
  private async logMetrics(epoch: number, logs?: tf.Logs): Promise<void> {
    if (!logs) return;

    const metrics: TrainingMetrics = {
      epoch,
      loss: logs.loss as number,
      accuracy: logs.acc as number || logs.accuracy as number || 0,
      precision: logs.precision as number || 0,
      recall: logs.recall as number || 0,
      f1Score: this.calculateF1Score(logs.precision as number, logs.recall as number),
      auc: 0, // Would be calculated separately
      validationLoss: logs.val_loss as number || 0,
      validationAccuracy: logs.val_acc as number || logs.val_accuracy as number || 0,
    };

    // Store metrics in Redis
    await this.redis.zadd(
      'ml:training:metrics',
      epoch,
      JSON.stringify(metrics)
    );

    // Publish metrics to Kafka for monitoring
    await this.kafka.publish('ml-training-metrics', {
      timestamp: Date.now(),
      metrics,
    });

    logger.info('Training metrics', metrics);
  }

  /**
   * Calculate F1 score
   */
  private calculateF1Score(precision: number, recall: number): number {
    if (precision + recall === 0) return 0;
    return 2 * (precision * recall) / (precision + recall);
  }

  /**
   * Log final training results
   */
  private async logTrainingResults(history: tf.History): Promise<void> {
    const finalEpoch = history.epoch[history.epoch.length - 1];
    const finalLoss = history.history.loss[history.history.loss.length - 1];
    const finalAccuracy = history.history.acc?.[history.history.acc.length - 1]
      || history.history.accuracy?.[history.history.accuracy.length - 1];

    logger.info('Training completed', {
      totalEpochs: finalEpoch,
      finalLoss,
      finalAccuracy,
    });

    // Store training summary
    await this.redis.hset('ml:training:summary', {
      lastTrainedAt: new Date().toISOString(),
      epochs: finalEpoch.toString(),
      finalLoss: finalLoss.toString(),
      finalAccuracy: finalAccuracy?.toString() || '0',
    });
  }

  /**
   * Save trained model
   */
  private async saveModel(): Promise<void> {
    if (!this.model) {
      throw new Error('No model to save');
    }

    const modelPath = `${this.config.checkpointPath}/final-model`;
    await this.model.save(`file://${modelPath}`);

    logger.info('Model saved', { path: modelPath });

    // Update model registry
    await this.updateModelRegistry(modelPath);
  }

  /**
   * Update model registry with new model version
   */
  private async updateModelRegistry(modelPath: string): Promise<void> {
    const version = Date.now().toString();
    const registry = {
      version,
      path: modelPath,
      createdAt: new Date().toISOString(),
      config: this.config,
    };

    await this.redis.hset('ml:model:registry', version, JSON.stringify(registry));
    await this.redis.set('ml:model:latest', version);

    logger.info('Model registry updated', { version, path: modelPath });
  }

  /**
   * Evaluate model on test data
   */
  async evaluate(testData: TrainingData): Promise<{
    loss: number;
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
  }> {
    if (!this.model) {
      throw new Error('Model not trained');
    }

    const { xTest, yTest } = this.prepareTestData(testData);

    const evaluation = await this.model.evaluate(xTest, yTest) as tf.Scalar[];
    const loss = await evaluation[0].data();
    const accuracy = await evaluation[1].data();

    // Calculate additional metrics
    const predictions = this.model.predict(xTest) as tf.Tensor;
    const metrics = await this.calculateDetailedMetrics(predictions, yTest);

    xTest.dispose();
    yTest.dispose();
    predictions.dispose();

    return {
      loss: loss[0],
      accuracy: accuracy[0],
      ...metrics,
    };
  }

  /**
   * Prepare test data
   */
  private prepareTestData(data: TrainingData): {
    xTest: tf.Tensor2D;
    yTest: tf.Tensor2D;
  } {
    const featureArrays = data.features.map(feature => this.featureVectorToArray(feature));
    const xTest = tf.tensor2d(featureArrays);
    const yTest = tf.tensor2d(data.labels.map(label => [label]));

    return { xTest, yTest };
  }

  /**
   * Calculate detailed evaluation metrics
   */
  private async calculateDetailedMetrics(
    predictions: tf.Tensor,
    labels: tf.Tensor2D
  ): Promise<{
    precision: number;
    recall: number;
    f1Score: number;
  }> {
    const predArray = await predictions.data();
    const labelArray = await labels.data();

    let tp = 0, fp = 0, fn = 0, tn = 0;

    for (let i = 0; i < predArray.length; i++) {
      const pred = predArray[i] > 0.5 ? 1 : 0;
      const label = labelArray[i];

      if (pred === 1 && label === 1) tp++;
      else if (pred === 1 && label === 0) fp++;
      else if (pred === 0 && label === 1) fn++;
      else tn++;
    }

    const precision = tp / (tp + fp) || 0;
    const recall = tp / (tp + fn) || 0;
    const f1Score = this.calculateF1Score(precision, recall);

    return { precision, recall, f1Score };
  }

  /**
   * Online learning - update model with new data
   */
  async updateWithNewData(newData: TrainingData): Promise<void> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    logger.info('Starting online learning update', {
      newSamples: newData.features.length,
    });

    const { xTrain, yTrain } = this.prepareTrainingData(newData);

    // Fine-tune with lower learning rate
    const optimizer = tf.train.adam(this.config.learningRate * 0.1);
    this.model.compile({
      optimizer,
      loss: 'binaryCrossentropy',
      metrics: ['accuracy'],
    });

    await this.model.fit(xTrain, yTrain, {
      epochs: 5,
      batchSize: this.config.batchSize,
      verbose: 0,
    });

    xTrain.dispose();
    yTrain.dispose();

    logger.info('Online learning update completed');
  }

  /**
   * Export model to ONNX format
   */
  async exportToONNX(outputPath: string): Promise<void> {
    // Note: TensorFlow.js to ONNX conversion requires additional tooling
    // This is a placeholder for the export pipeline
    logger.info('ONNX export initiated', { outputPath });

    // In production, this would use tfjs-to-onnx converter
    // or save in TF SavedModel format and use tf2onnx
    throw new Error('ONNX export not implemented - use tf2onnx converter');
  }
}

/**
 * Data collection pipeline for continuous learning
 */
export class TrainingDataCollector {
  private redis: Redis;
  private kafka: KafkaClient;

  constructor(redis: Redis, kafka: KafkaClient) {
    this.redis = redis;
    this.kafka = kafka;
  }

  /**
   * Collect matching outcomes for training
   */
  async collectMatchingOutcome(
    features: FeatureVector,
    accepted: boolean,
    driverId: string,
    requestId: string
  ): Promise<void> {
    const outcome = {
      features,
      label: accepted ? 1 : 0,
      driverId,
      requestId,
      timestamp: Date.now(),
    };

    // Store in Redis for batch processing
    await this.redis.lpush('ml:training:queue', JSON.stringify(outcome));

    // Publish to Kafka for real-time processing
    await this.kafka.publish('matching-outcomes', outcome);

    logger.debug('Matching outcome collected', {
      driverId,
      requestId,
      accepted,
    });
  }

  /**
   * Get training batch from collected data
   */
  async getTrainingBatch(batchSize: number): Promise<TrainingData> {
    const rawData = await this.redis.lrange('ml:training:queue', 0, batchSize - 1);

    const outcomes = rawData.map(data => JSON.parse(data));

    const features = outcomes.map(o => o.features);
    const labels = outcomes.map(o => o.label);

    return { features, labels };
  }

  /**
   * Clear processed training data
   */
  async clearProcessedData(count: number): Promise<void> {
    await this.redis.ltrim('ml:training:queue', count, -1);
  }
}
